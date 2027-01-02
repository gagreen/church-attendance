import { createHash } from 'node:crypto';
import type { AttendanceStatus } from '@/lib/db/attendance';

// 출석(학생·교사) 변경분의 조건부 저장. 네트워크에서 늦어진 요청이 같은 사람이 나중에 저장한 값을 덮지 않게, 화면이 본 기록의
// 버전(last_modified_at, 기록이 없었으면 null)과 지금 기록을 UPDATE 조건으로 비교한다. 비교와 쓰기가 한 문장이라 동시에 도착해도 안전하다.
export type VersionedEntry = {
  status: AttendanceStatus;
  comment: string | null;
  version: string | null;
  predecessors?: string[]; // 이 입력보다 먼저 보냈지만 결과를 아직 모르는 요청의 id(이탈 전송만 보낸다)
};

// strict: 버전이 다르면 저장하지 않고 충돌로 알린다. 화면이 살아 있으면 최신 입력을 새 버전으로 다시 보낸다.
// hidden: 본인이 그 사이 저장한 기록만 지킨다. 답을 못 받고 끝날 수 있어, 다른 사람의 기록 위에는 명시적 입력을 바로 쓴다.
export type WriteMode = 'strict' | 'hidden';

export type IdVersion = [id: string, version: string | null];

// versions: 저장한 대상의 새 버전과, 충돌한 대상의 현재 버전. conflictIds: 저장하지 않은 대상.
export type WriteOutcome = { versions: IdVersion[]; conflictIds: string[] };

// recordedAt: 처음 기록된 시각. version과 같으면 만들어진 뒤 고쳐진 적이 없다.
export type CurrentRecord = { id: string; rowId: string; version: string; recordedAt: string };

export type VersionedTable<E> = {
  idColumn: string;
  insert: (entries: E[]) => Promise<IdVersion[]>; // 기록이 없는 대상만 넣고, 실제로 쓴 행만 돌려준다
  update: (values: Pick<VersionedEntry, 'status' | 'comment'>, filter: string) => Promise<IdVersion[]>; // filter는 PostgREST or 조건
  current: (ids: string[]) => Promise<CurrentRecord[]>;
};

// 요청이 새로 만드는 기록의 기본키. 요청마다 달라, 지금 있는 기록을 어느 요청이 만들었는지 나중에 확인할 수 있다.
export function recordRowId(requestId: string, date: string, id: string): string {
  const hex = createHash('sha256').update(JSON.stringify([requestId, date, id])).digest('hex');
  return hex.slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

// 필터 문자열에 들어가는 값이므로 시각 형식만 허용한다.
export function isVersion(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-][\d:]+)$/.test(value));
}

export async function writeVersioned<E extends VersionedEntry>(
  table: VersionedTable<E>,
  { date, entries, idOf, mode, userId }: { date: string; entries: E[]; idOf: (entry: E) => string; mode: WriteMode; userId: string }
): Promise<WriteOutcome> {
  if (entries.length === 0) return { versions: [], conflictIds: [] };
  if (!entries.every((e) => isVersion(e.version))) throw new Error('잘못된 출석 버전입니다.');

  const unrecorded = entries.filter((e) => e.version === null);
  const written = new Map(unrecorded.length > 0 ? await table.insert(unrecorded) : []);

  // 값이 같은 대상끼리 한 문장으로 고친다.
  const update = async (targets: E[], writeMode: WriteMode) => {
    const groups = new Map<string, E[]>();
    for (const entry of targets) {
      const key = JSON.stringify([entry.status, entry.comment]);
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    }
    for (const group of groups.values()) {
      const { status, comment } = group[0];
      const filter = group.map((e) => rowCondition(table.idColumn, idOf(e), e.version, writeMode, userId)).join(',');
      for (const [id, version] of await table.update({ status, comment }, filter)) written.set(id, version);
    }
  };
  await update(
    entries.filter((e) => !written.has(idOf(e)) && (mode === 'hidden' || e.version !== null)),
    mode
  );

  const unwritten = entries.filter((e) => !written.has(idOf(e)));
  if (unwritten.length === 0) return { versions: [...written], conflictIds: [] };
  const current = new Map((await table.current(unwritten.map(idOf))).map((r) => [r.id, r]));

  // 지금 기록이 화면의 앞선 요청이 만든 그대로면 그 버전과 비교해 이어서 고친다. 조회 뒤에 또 바뀌었으면 쓰지 않는다.
  const continued = unwritten.flatMap((entry) => {
    const record = current.get(idOf(entry));
    return record && isPredecessor(date, entry, record) ? [{ ...entry, version: record.version }] : [];
  });
  await update(continued, 'strict');

  const conflictIds = unwritten.map(idOf).filter((id) => !written.has(id));
  return {
    versions: [...written, ...conflictIds.map((id): IdVersion => [id, current.get(id)?.version ?? null])],
    conflictIds,
  };
}

// 앞선 요청이 만들었고 그 뒤 아무도 고치지 않은 기록인지 본다. 값이 같은지로는 판단하지 않는다(다른 화면에서 같은 값을 저장했을 수 있다).
// shortcut: 기존 기록을 고친 요청은 흔적이 남지 않아 확인할 수 없으므로 저장하지 않는다. 기록에 마지막 요청 id 열을 두면 확인할 수 있다.
function isPredecessor(date: string, entry: VersionedEntry, record: CurrentRecord): boolean {
  return (
    record.version === record.recordedAt &&
    (entry.predecessors ?? []).some((requestId) => recordRowId(requestId, date, record.id) === record.rowId)
  );
}

function rowCondition(idColumn: string, id: string, version: string | null, mode: WriteMode, userId: string): string {
  const sameVersion = version === null ? [] : [`last_modified_at.eq."${version}"`];
  const allowed = mode === 'hidden' ? [`last_modified_by.neq.${userId}`, ...sameVersion] : sameVersion;
  return `and(${idColumn}.eq.${id},or(${allowed.join(',')}))`;
}
