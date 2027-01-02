import { describe, expect, it } from 'vitest';
import { createPendingBuffer, type PendingBatch, type SaveOutcome } from './pendingBuffer';

const SAVED: SaveOutcome = { ok: true, versions: [], conflictIds: [] };
const FAILED: SaveOutcome = { ok: false };

describe('createPendingBuffer', () => {
  it('저장에 실패한 이전 날짜의 입력은 다음 저장에서도 원래 날짜로 보낸다', async () => {
    const buffer = createPendingBuffer<string>();
    buffer.set('2026-12-20', 's1', '출석');
    await buffer.flush(async () => FAILED);

    buffer.set('2026-12-13', 's1', '결석');
    const sent: PendingBatch<string>[] = [];
    await buffer.flush(async (batch) => {
      sent.push(batch);
      return SAVED;
    });

    expect(sent).toEqual([
      { date: '2026-12-20', entries: ['출석'] },
      { date: '2026-12-13', entries: ['결석'] },
    ]);
    expect(buffer.size()).toBe(0);
  });

  it('한 날짜가 실패해도 다른 날짜는 저장하고 실패분만 남긴다', async () => {
    const buffer = createPendingBuffer<string>();
    buffer.set('2026-12-20', 's1', '출석');
    buffer.set('2026-12-13', 's2', '지각');

    expect(await buffer.flush(async (b) => (b.date === '2026-12-13' ? SAVED : FAILED))).toBe(false);
    expect(buffer.batches()).toEqual([{ date: '2026-12-20', entries: ['출석'] }]);
  });

  it('응답을 기다리는 동안 새로 입력한 값은 비우지 않는다', async () => {
    const buffer = createPendingBuffer<{ status: string }>();
    buffer.set('2026-12-20', 's1', { status: '출석' });

    await buffer.flush(async () => {
      buffer.set('2026-12-20', 's1', { status: '지각' });
      return SAVED;
    });

    expect(buffer.entries('2026-12-20')).toEqual([{ status: '지각' }]);
    expect(buffer.ids('2026-12-20')).toEqual(new Set(['s1']));
    expect(buffer.ids('2026-12-13')).toEqual(new Set());
  });

  it('앞선 저장이 늦어져도 다음 저장은 기다렸다가 최신 값만 한 번 보낸다', async () => {
    const buffer = createPendingBuffer<{ status: string }>();
    const sent: string[] = [];
    let finishFirst: (outcome: SaveOutcome) => void = () => {};
    const save = (batch: PendingBatch<{ status: string }>) => {
      sent.push(batch.entries[0].status);
      return sent.length === 1 ? new Promise<SaveOutcome>((resolve) => (finishFirst = resolve)) : Promise.resolve(SAVED);
    };

    buffer.set('2026-12-20', 's1', { status: '출석' });
    const first = buffer.flush(save);
    await Promise.resolve();
    buffer.set('2026-12-20', 's1', { status: '지각' });
    const second = buffer.flush(save); // 전환 시의 저장
    const third = buffer.flush(save); // 이어진 재시도
    await new Promise((resolve) => setTimeout(resolve));
    expect(sent).toEqual(['출석']);

    finishFirst(SAVED);
    await Promise.all([first, second, third]);
    expect(sent).toEqual(['출석', '지각']);
    expect(buffer.size()).toBe(0);
  });

  it('앞선 저장이 실패하거나 예외를 던져도 다음 저장이 그 입력을 다시 보낸다', async () => {
    const buffer = createPendingBuffer<string>();
    buffer.set('2026-12-20', 's1', '출석');

    const failed = buffer.enqueue(() => Promise.reject(new Error('network')));
    const retried = buffer.flush(async (batch) => (batch.entries[0] === '출석' ? SAVED : FAILED));
    await expect(failed).rejects.toThrow('network');
    expect(await retried).toBe(true);
    await buffer.settled();
    expect(buffer.size()).toBe(0);
  });

  it('그 사이 기록이 바뀐 대상은 새 버전으로 최신 입력만 다시 보내고, 저장된 대상은 비운다', async () => {
    const buffer = createPendingBuffer<string>();
    buffer.learn('2026-12-20', [['s1', 'v1']]);
    buffer.set('2026-12-20', 's1', '출석');
    buffer.set('2026-12-20', 's2', '결석');

    const sent: [string[], string | null][] = [];
    const saved = await buffer.flush(async ({ date, entries }) => {
      sent.push([entries, buffer.version(date, 's1')]);
      if (sent.length > 1) return { ok: true, versions: [['s1', 'v3']], conflictIds: [] };
      buffer.set('2026-12-20', 's1', '지각'); // 응답을 기다리는 동안 다시 고침
      return { ok: true, versions: [['s1', 'v2'], ['s2', 'v1']], conflictIds: ['s1'] };
    });

    expect(saved).toBe(true);
    expect(sent).toEqual([
      [['출석', '결석'], 'v1'],
      [['지각'], 'v2'],
    ]);
    expect(buffer.size()).toBe(0);
  });

  it('충돌이 계속되면 몇 번만 다시 보내고 입력을 남긴다', async () => {
    const buffer = createPendingBuffer<string>();
    buffer.set('2026-12-20', 's1', '출석');
    let calls = 0;
    const saved = await buffer.flush(async () => {
      calls += 1;
      return { ok: true, versions: [['s1', `v${calls}`]], conflictIds: ['s1'] };
    });

    expect(saved).toBe(false);
    expect(calls).toBe(3);
    expect(buffer.entries('2026-12-20')).toEqual(['출석']);
  });

  it('이탈 전송은 보내는 중인 같은 값을 다시 보내지 않고, 그 뒤 바뀐 값은 보낸다', () => {
    const buffer = createPendingBuffer<{ status: string }>();
    buffer.set('2026-12-20', 's1', { status: '출석' });
    const [first] = buffer.takeLeaving();
    expect(buffer.takeLeaving()).toEqual([]);

    buffer.set('2026-12-20', 's1', { status: '지각' });
    expect(buffer.takeLeaving()).toEqual([{ date: '2026-12-20', entries: [{ status: '지각' }] }]);

    buffer.doneLeaving(first.entries);
    buffer.accept('2026-12-20', first.entries, { versions: [['s1', 'v1']], conflictIds: [] });
    expect(buffer.entries('2026-12-20')).toEqual([{ status: '지각' }]); // 저장된 것은 이전 값뿐
  });

  it('결과를 모르는 요청은 실패해도 기억하고, 새 버전을 알게 되면 잊는다', () => {
    const buffer = createPendingBuffer<string>();
    const date = '2026-12-20';
    const first = buffer.startRequest(date, ['s1', 's2']);
    const second = buffer.startRequest(date, ['s1']);
    buffer.learn(date, [['s1', null]]); // 아직 기록이 없다면 늦게 도착할 수 있다
    expect(buffer.unanswered(date, 's1')).toEqual([first, second]);
    expect(first).not.toBe(second);

    buffer.accept(date, ['지각'], { versions: [['s1', '2026-12-20T03:00:01+00:00']], conflictIds: [] });
    expect(buffer.unanswered(date, 's1')).toEqual([]);
    expect(buffer.unanswered(date, 's2')).toEqual([first]);
  });

  it('늦게 돌아온 조회는 이미 아는 더 새로운 버전을 되돌리지 않는다', () => {
    const buffer = createPendingBuffer<string>();
    buffer.accept('2026-12-20', [], { versions: [['s1', '2026-12-20T03:00:01.5+00:00']], conflictIds: [] });
    buffer.learn('2026-12-20', [['s1', '2026-12-20T03:00:01+00:00']]);
    expect(buffer.version('2026-12-20', 's1')).toBe('2026-12-20T03:00:01.5+00:00');
    buffer.learn('2026-12-20', [['s1', null]]);
    expect(buffer.version('2026-12-20', 's1')).toBe('2026-12-20T03:00:01.5+00:00');
  });
});
