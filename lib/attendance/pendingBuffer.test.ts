import { describe, expect, it } from 'vitest';
import { createPendingBuffer, type PendingBatch } from './pendingBuffer';

describe('createPendingBuffer', () => {
  it('저장에 실패한 이전 날짜의 입력은 다음 저장에서도 원래 날짜로 보낸다', async () => {
    const buffer = createPendingBuffer<string>();
    buffer.set('2026-12-20', 's1', '출석');
    await buffer.flush(async () => false);

    buffer.set('2026-12-13', 's1', '결석');
    const sent: PendingBatch<string>[] = [];
    await buffer.flush(async (batch) => {
      sent.push(batch);
      return true;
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

    expect(await buffer.flush(async (b) => b.date === '2026-12-13')).toBe(false);
    expect(buffer.batches()).toEqual([{ date: '2026-12-20', entries: ['출석'] }]);
  });

  it('응답을 기다리는 동안 새로 입력한 값은 비우지 않는다', async () => {
    const buffer = createPendingBuffer<{ status: string }>();
    buffer.set('2026-12-20', 's1', { status: '출석' });

    await buffer.flush(async () => {
      buffer.set('2026-12-20', 's1', { status: '지각' });
      return true;
    });

    expect(buffer.entries('2026-12-20')).toEqual([{ status: '지각' }]);
    expect(buffer.ids('2026-12-20')).toEqual(new Set(['s1']));
    expect(buffer.ids('2026-12-13')).toEqual(new Set());
  });
});
