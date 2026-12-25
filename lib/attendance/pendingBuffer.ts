// 아직 서버에 못 보낸 출석 입력 버퍼. 입력한 날짜를 함께 담아, 저장이 늦거나 실패한 뒤 화면 날짜가 바뀌어도
// 원래 날짜로만 보낸다.
export type PendingBatch<T> = { date: string; entries: T[] };

export function createPendingBuffer<T>() {
  const items = new Map<string, { date: string; id: string; entry: T }>();

  function batches(): PendingBatch<T>[] {
    const byDate = new Map<string, T[]>();
    for (const { date, entry } of items.values()) byDate.set(date, [...(byDate.get(date) ?? []), entry]);
    return [...byDate].map(([date, entries]) => ({ date, entries }));
  }

  // sent에 든 엔트리만 비운다. 저장 응답을 기다리는 동안 새로 입력된 값은 버퍼에 남는다.
  function clear(sent: T[]) {
    for (const [key, { entry }] of items) {
      if (sent.includes(entry)) items.delete(key);
    }
  }

  return {
    set: (date: string, id: string, entry: T) => void items.set(`${date}|${id}`, { date, id, entry }),
    ids: (date: string) => new Set([...items.values()].filter((i) => i.date === date).map((i) => i.id)),
    entries: (date: string) => batches().find((b) => b.date === date)?.entries ?? [],
    size: () => items.size,
    batches,
    clear,
    // 날짜별로 저장한다. 실패한 날짜는 남겨 두고 나머지는 계속 보낸다. 모두 저장됐으면 true.
    async flush(save: (batch: PendingBatch<T>) => Promise<boolean>): Promise<boolean> {
      let allSaved = true;
      for (const batch of batches()) {
        if (await save(batch)) clear(batch.entries);
        else allSaved = false;
      }
      return allSaved;
    },
  };
}
