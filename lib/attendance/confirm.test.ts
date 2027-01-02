import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AttendanceStatus } from '@/lib/db/attendance';
import { confirmKey, matchesTargets, saveStep, summarizeAttendance, writeConfirmed } from './confirm';

const rows = (...statuses: (AttendanceStatus | null)[]) => statuses.map((status) => ({ status }));

describe('summarizeAttendance', () => {
  it('미선택은 결석에 한 번만 더하고 새로 결석 처리할 인원은 따로 센다', () => {
    expect(summarizeAttendance(rows('출석', '결석', null, null, '공예배'))).toEqual({
      counts: { 출석: 1, 지각: 0, 결석: 3, 공예배: 1 },
      total: 5,
      missing: 2,
    });
  });
});

describe('saveStep', () => {
  const base = {
    saving: false,
    loadState: 'ready' as const,
    rowCount: 2,
    summary: summarizeAttendance(rows('출석', null)),
    failed: false,
    pendingCount: 1,
  };
  const complete = summarizeAttendance(rows('출석', '결석'));

  it('저장 중 → 조회 → 대상 없음 → 실패 → 미선택 → 변경분 → 완료 순으로 판정한다', () => {
    expect(saveStep({ ...base, saving: true, loadState: 'error', failed: true })).toBe('saving');
    expect(saveStep({ ...base, loadState: 'loading', failed: true })).toBe('loading');
    expect(saveStep({ ...base, loadState: 'error', failed: true })).toBe('loadError');
    expect(saveStep({ ...base, rowCount: 0, summary: summarizeAttendance([]), failed: true })).toBe('empty');
    expect(saveStep({ ...base, rowCount: 1, summary: summarizeAttendance([]) })).toBe('readOnly');
    expect(saveStep({ ...base, failed: true })).toBe('retry');
    expect(saveStep(base)).toBe('confirm');
    expect(saveStep({ ...base, summary: complete })).toBe('save');
    expect(saveStep({ ...base, summary: complete, pendingCount: 0 })).toBe('done');
  });
});

describe('대상 비교', () => {
  it('순서가 달라도 같은 대상이면 같고, 날짜·반·대상·미선택이 바뀌면 다르다', () => {
    const key = confirmKey('c1|2027-01-03', ['a', 'b'], ['b']);
    expect(confirmKey('c1|2027-01-03', ['b', 'a'], ['b'])).toBe(key);
    expect(confirmKey('c1|2026-12-27', ['a', 'b'], ['b'])).not.toBe(key);
    expect(confirmKey('c1|2027-01-03', ['a', 'b', 'c'], ['b'])).not.toBe(key);
    expect(confirmKey('c1|2027-01-03', ['a', 'b'], ['a', 'b'])).not.toBe(key);
  });

  it('쓸 대상까지 모두 서버 명단 안에 한 번씩만 있어야 확정할 수 있다', () => {
    expect(matchesTargets(['a', 'b'], ['b', 'a'], ['a', 'b'])).toBe(true);
    expect(matchesTargets(['a', 'b'], ['a', 'c'], ['a'])).toBe(false); // 명단이 바뀜
    expect(matchesTargets(['a', 'b'], ['a'], ['a'])).toBe(false); // 새 대상이 추가됨
    expect(matchesTargets(['a', 'b'], ['a', 'b'], ['a', 'x'])).toBe(false); // 다른 부서·반 대상을 끼워 넣음
    expect(matchesTargets(['a', 'b'], ['a', 'a'], ['a'])).toBe(false); // 중복 대상
    expect(matchesTargets(['a', 'b'], ['a', 'b'], ['a', 'a'])).toBe(false); // 중복 쓰기
  });
});

describe('writeConfirmed', () => {
  afterEach(() => vi.restoreAllMocks());
  const base = { skippedIds: ['s'], missingIds: ['a', 'b'], saveEntries: async () => ({ versions: [['e', 'v1']] as [string, string][], conflictIds: ['c'] }) };

  it('다른 사용자가 먼저 기록해 채우지 못한 대상을 알려 준다', async () => {
    expect(await writeConfirmed({ ...base, fillMissing: async () => [['a', 'v2']] })).toEqual({
      ok: true,
      skippedIds: ['s'],
      alreadyRecordedIds: ['b'],
      versions: [
        ['e', 'v1'],
        ['a', 'v2'],
      ],
      conflictIds: ['c'],
    });
  });

  it('결석 채우기만 실패하면 변경분은 저장됐다고 구분해 알린다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await writeConfirmed({ ...base, fillMissing: () => Promise.reject(new Error('insert')) });
    expect(result).toMatchObject({ ok: false, entriesSaved: true, skippedIds: ['s'], conflictIds: ['c'] });
  });

  it('변경분 저장이 실패하면 결석을 채우지 않는다', async () => {
    const fillMissing = vi.fn();
    await expect(
      writeConfirmed({ ...base, saveEntries: () => Promise.reject(new Error('upsert')), fillMissing })
    ).rejects.toThrow('upsert');
    expect(fillMissing).not.toHaveBeenCalled();
  });
});
