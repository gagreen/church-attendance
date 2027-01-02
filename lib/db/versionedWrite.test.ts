import { describe, expect, it, vi } from 'vitest';
import { recordRowId, writeVersioned, type CurrentRecord, type IdVersion, type VersionedEntry, type VersionedTable } from './versionedWrite';

type Entry = VersionedEntry & { id: string };
const V1 = '2027-01-03T01:00:00.1+00:00';
const V2 = '2027-01-03T01:00:05.2+00:00';
const V3 = '2027-01-03T01:00:09.3+00:00';
const entry = (id: string, version: string | null, status: Entry['status'] = '출석'): Entry => ({ id, version, status, comment: null });

const DATE = '2027-01-03';
// 기본은 요청 req-1이 V2에 만든 그대로인 기록
const record = (id: string, patch: Partial<CurrentRecord> = {}): CurrentRecord => ({
  id,
  rowId: recordRowId('req-1', DATE, id),
  version: V2,
  recordedAt: V2,
  ...patch,
});

function fakeTable(results: { inserted?: IdVersion[]; updated?: IdVersion[]; current?: CurrentRecord[] }) {
  return {
    idColumn: 'student_id',
    insert: vi.fn<VersionedTable<Entry>['insert']>(async () => results.inserted ?? []),
    update: vi.fn<VersionedTable<Entry>['update']>(async () => results.updated ?? []),
    current: vi.fn<VersionedTable<Entry>['current']>(async () => results.current ?? []),
  };
}
const options = { date: DATE, idOf: (e: Entry) => e.id, userId: 'me' };

describe('writeVersioned', () => {
  it('strict: 본 버전 그대로인 기록만 고치고, 나머지는 현재 버전과 함께 충돌로 알린다', async () => {
    const table = fakeTable({ inserted: [['new', V1]], updated: [['same', V2]], current: [record('taken')] });
    const entries = [entry('new', null), entry('taken', null), entry('same', V1)];
    const outcome = await writeVersioned(table, { ...options, entries, mode: 'strict' });

    expect(table.insert).toHaveBeenCalledWith([entries[0], entries[1]]);
    expect(table.update.mock.calls).toEqual([
      [{ status: '출석', comment: null }, `and(student_id.eq.same,or(last_modified_at.eq."${V1}"))`],
    ]);
    expect(outcome).toEqual({
      versions: [
        ['new', V1],
        ['same', V2],
        ['taken', V2],
      ],
      conflictIds: ['taken'],
    });
  });

  it('hidden: 다른 사람의 기록 위에는 쓰되 본인이 나중에 저장한 기록은 지킨다', async () => {
    const table = fakeTable({ updated: [['a', V2]], current: [record('b')] });
    const outcome = await writeVersioned(table, { ...options, entries: [entry('a', V1), entry('b', null)], mode: 'hidden' });

    expect(table.update.mock.calls[0][1]).toBe(
      `and(student_id.eq.a,or(last_modified_by.neq.me,last_modified_at.eq."${V1}")),and(student_id.eq.b,or(last_modified_by.neq.me))`
    );
    expect(outcome.conflictIds).toEqual(['b']);
  });

  describe('결과를 모르는 선행 요청이 있을 때', () => {
    const write = async (current: CurrentRecord, version: string | null = null) => {
      const table = fakeTable({ current: [current] });
      table.update.mockImplementation(async (_, filter) => (filter.includes(V2) ? [['a', V3]] : []));
      const entries = [{ ...entry('a', version, '공예배'), predecessors: ['req-0', 'req-1'] }];
      return { table, outcome: await writeVersioned(table, { ...options, entries, mode: 'strict' }) };
    };

    it('그 요청이 만든 그대로인 기록은 지금 버전과 비교해 이어서 고친다', async () => {
      const { table, outcome } = await write(record('a'));
      expect(table.update.mock.calls).toEqual([
        [{ status: '공예배', comment: null }, `and(student_id.eq.a,or(last_modified_at.eq."${V2}"))`],
      ]);
      expect(outcome).toEqual({ versions: [['a', V3]], conflictIds: [] });
    });

    it.each([
      ['다른 요청이 만든 기록(값이 같아도)', record('a', { rowId: recordRowId('req-2', DATE, 'a') }), null],
      ['그 요청이 만든 뒤 다시 고쳐진 기록', record('a', { recordedAt: V1 }), null],
      ['누가 고쳤는지 알 수 없는 기존 기록', record('a', { rowId: 'old', recordedAt: V1 }), V1],
    ])('%s은 지키고 충돌로 알린다', async (_, current, version) => {
      const { outcome } = await write(current, version);
      expect(outcome).toEqual({ versions: [['a', V2]], conflictIds: ['a'] });
    });
  });

  it('기본키는 요청·날짜·대상마다 다르고, 같은 요청이면 같다', () => {
    const id = recordRowId('req-1', DATE, 'a');
    expect(id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(recordRowId('req-1', DATE, 'a')).toBe(id);
    expect(new Set([id, recordRowId('req-2', DATE, 'a'), recordRowId('req-1', '2027-01-10', 'a'), recordRowId('req-1', DATE, 'b')]).size).toBe(4);
  });

  it('값이 같은 대상은 한 문장으로 묶고, 형식이 잘못된 버전은 거부한다', async () => {
    const table = fakeTable({ updated: [['a', V2], ['b', V2], ['c', V2]] });
    const entries = [entry('a', V1), entry('b', V1), entry('c', V1, '결석')];
    await writeVersioned(table, { ...options, entries, mode: 'strict' });
    expect(table.update).toHaveBeenCalledTimes(2);

    const forged = [entry('a', `${V1}"),last_modified_by.neq."x`)];
    await expect(writeVersioned(table, { ...options, entries: forged, mode: 'strict' })).rejects.toThrow('버전');
  });
});
