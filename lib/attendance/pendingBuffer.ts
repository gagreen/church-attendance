import type { IdVersion, WriteOutcome } from '@/lib/db/versionedWrite';

// 아직 서버에 못 보낸 출석 입력 버퍼. 입력한 날짜를 함께 담아, 저장이 늦거나 실패한 뒤 화면 날짜가 바뀌어도
// 원래 날짜로만 보낸다. 저장 요청은 한 번에 하나씩 순서대로 보내(enqueue), 늦게 끝난 이전 저장이 같은 대상의 최신 값을 덮지
// 않게 한다.
export type PendingBatch<T> = { date: string; entries: T[] };
export type SaveOutcome = ({ ok: true } & WriteOutcome) | { ok: false };

export type PendingBuffer<T> = ReturnType<typeof createPendingBuffer<T>>;

// 다른 기기 등에서 같은 기록을 계속 바꾸는 동안 끝없이 다시 보내지 않게 한다.
const MAX_ATTEMPTS = 3;

export function createPendingBuffer<T>() {
  const items = new Map<string, { date: string; id: string; entry: T }>();
  const versions = new Map<string, string | null>(); // 화면이 아는 서버 기록의 버전
  // 결과를 모르는 요청의 id. 응답을 못 받았어도 서버에는 저장됐을 수 있다.
  const unanswered = new Map<string, string[]>();
  const leaving = new Set<T>(); // 이탈 전송으로 보내고 결과를 기다리는 값

  let tail: Promise<unknown> = Promise.resolve();

  // 앞선 요청이 끝난 뒤 실행한다. 보낼 내용은 task 안에서 읽어야 그 사이 저장됐거나 바뀐 입력이 반영된다.
  function enqueue<R>(task: () => Promise<R>): Promise<R> {
    const run = tail.then(task);
    tail = run.catch(() => {});
    return run;
  }

  // 새 버전을 알게 되면 그보다 앞서 보낸 요청은 더 볼 필요가 없다(늦게 도착해도 서버가 버전을 비교해 거른다).
  function setVersion(key: string, version: string | null) {
    versions.set(key, version);
    if (version !== null) unanswered.delete(key);
  }

  function batches(): PendingBatch<T>[] {
    const byDate = new Map<string, T[]>();
    for (const { date, entry } of items.values()) byDate.set(date, [...(byDate.get(date) ?? []), entry]);
    return [...byDate].map(([date, entries]) => ({ date, entries }));
  }

  function entries(date: string): T[] {
    return batches().find((b) => b.date === date)?.entries ?? [];
  }

  // 서버의 결과를 반영한다. sent 중 저장된 값만 비우므로 응답을 기다리는 동안 새로 입력된 값은 남는다.
  // 저장하지 않은(충돌) 대상의 최신 입력을 돌려준다.
  function accept(date: string, sent: T[], outcome: WriteOutcome): T[] {
    for (const [id, version] of outcome.versions) setVersion(`${date}|${id}`, version);
    const conflicts = new Set(outcome.conflictIds);
    const rest: T[] = [];
    for (const [key, item] of items) {
      if (item.date !== date) continue;
      if (conflicts.has(item.id)) rest.push(item.entry);
      else if (sent.includes(item.entry)) items.delete(key);
    }
    return rest;
  }

  // 한 날짜의 변경분을 저장한다. 그 사이 기록이 바뀐 대상은 최신 입력을 새 버전으로 다시 보낸다(명시적 입력은 마지막 저장이 이긴다).
  async function send(batch: PendingBatch<T>, save: (batch: PendingBatch<T>) => Promise<SaveOutcome>): Promise<boolean> {
    let rest = batch.entries;
    for (let attempt = 0; attempt < MAX_ATTEMPTS && rest.length > 0; attempt++) {
      const outcome = await save({ date: batch.date, entries: rest });
      if (!outcome.ok) return false;
      rest = accept(batch.date, rest, outcome);
    }
    return rest.length === 0;
  }

  // 이탈 전송으로 보낼 변경분. 이미 보내고 결과를 기다리는 값은 빼서 같은 값을 두 번 보내지 않는다.
  function takeLeaving(): PendingBatch<T>[] {
    const taken = batches()
      .map(({ date, entries }) => ({ date, entries: entries.filter((e) => !leaving.has(e)) }))
      .filter(({ entries }) => entries.length > 0);
    for (const { entries } of taken) entries.forEach((e) => leaving.add(e));
    return taken;
  }

  return {
    set: (date: string, id: string, entry: T) => void items.set(`${date}|${id}`, { date, id, entry }),
    ids: (date: string) => new Set([...items.values()].filter((i) => i.date === date).map((i) => i.id)),
    entries,
    size: () => items.size,
    batches,
    // 대상들의 값을 보내기 직전에 불러 그 요청의 id를 받는다. 로컬 네트워크의 http 주소에서는 crypto.randomUUID를 쓸 수 없다.
    startRequest(date: string, ids: string[]): string {
      const requestId = crypto.getRandomValues(new Uint32Array(4)).join('-');
      for (const id of ids) unanswered.set(`${date}|${id}`, [...(unanswered.get(`${date}|${id}`) ?? []), requestId]);
      return requestId;
    },
    unanswered: (date: string, id: string): string[] => unanswered.get(`${date}|${id}`) ?? [],
    version: (date: string, id: string) => versions.get(`${date}|${id}`) ?? null,
    // 조회한 버전을 기억한다. 조회가 저장보다 늦게 돌아왔을 수 있으므로 아는 것보다 오래된 버전으로는 되돌리지 않는다
    // (서버가 늘 같은 형식·시간대로 주어 문자열로 비교할 수 있다).
    learn(date: string, loaded: IdVersion[]) {
      for (const [id, version] of loaded) {
        const known = versions.get(`${date}|${id}`) ?? null;
        if (known === null || (version !== null && version > known)) setVersion(`${date}|${id}`, version);
      }
    },
    accept,
    send,
    enqueue,
    takeLeaving,
    doneLeaving: (entries: T[]) => entries.forEach((e) => leaving.delete(e)),
    // 지금까지 맡긴 저장이 모두 끝나면(성공·실패 무관) 이행된다.
    settled: () => tail.then(() => {}),
    // 날짜별로 저장한다. 실패한 날짜는 남겨 두고 나머지는 계속 보낸다. 모두 저장됐으면 true.
    flush: (save: (batch: PendingBatch<T>) => Promise<SaveOutcome>): Promise<boolean> =>
      enqueue(async () => {
        let allSaved = true;
        for (const batch of batches()) allSaved = (await send(batch, save)) && allSaved;
        return allSaved;
      }),
  };
}
