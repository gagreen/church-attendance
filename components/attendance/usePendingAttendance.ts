'use client';

import { useCallback, useState } from 'react';
import type { PendingBatch, PendingBuffer, SaveOutcome } from '@/lib/attendance/pendingBuffer';
import type { WriteOutcome } from '@/lib/db/versionedWrite';

// 상태 버튼/코멘트 변경을 탭마다 즉시 저장하지 않고 쌓아두는 버퍼(API 호출 절약). 실제 서버 전송 시점은 쓰는 쪽
// (useAttendancePanel, AttendanceScreen)이 정하고, 여기서는 "무엇이 아직 안 보내졌는지"만 관리한다.
// 탭이나 메뉴를 옮겨도 저장하지 못한 입력이 남도록 버퍼 자체는 AttendanceScreen이 화면 밖에 둔다.
export function usePendingAttendance<T>(buffer: PendingBuffer<T>) {
  const [, setVersion] = useState(0);
  const [flushCount, setFlushCount] = useState(0);
  const rerender = useCallback(() => setVersion((v) => v + 1), []);

  const markDirty = useCallback(
    (entryDate: string, id: string, entry: T) => {
      buffer.set(entryDate, id, entry);
      rerender();
    },
    [buffer, rerender]
  );

  const getPendingEntries = useCallback((entryDate: string) => buffer.entries(entryDate), [buffer]);

  const accept = useCallback(
    (entryDate: string, sent: T[], outcome: WriteOutcome) => {
      const rest = buffer.accept(entryDate, sent, outcome);
      rerender();
      return rest;
    },
    [buffer, rerender]
  );

  const send = useCallback(
    async (batch: PendingBatch<T>, save: (batch: PendingBatch<T>) => Promise<SaveOutcome>) => {
      const saved = await buffer.send(batch, save);
      rerender();
      return saved;
    },
    [buffer, rerender]
  );

  const flushBuffer = useCallback(
    async (save: (batch: PendingBatch<T>) => Promise<SaveOutcome>) => {
      if (buffer.size() === 0) return true;
      setFlushCount((c) => c + 1);
      try {
        return await buffer.flush(save);
      } finally {
        setFlushCount((c) => c - 1);
      }
    },
    [buffer]
  );

  return {
    pendingCount: buffer.size(),
    flushing: flushCount > 0,
    markDirty,
    getPendingEntries,
    accept,
    send,
    versionOf: buffer.version,
    learnVersions: buffer.learn,
    startRequest: buffer.startRequest,
    unanswered: buffer.unanswered,
    takeLeaving: buffer.takeLeaving,
    doneLeaving: buffer.doneLeaving,
    flushBuffer,
    enqueue: buffer.enqueue,
    settled: buffer.settled,
  };
}

export type PendingAttendance<T> = ReturnType<typeof usePendingAttendance<T>>;

// 탭이 백그라운드로 가거나(다른 앱 전환, 화면 잠금) 페이지가 사라질 때(닫기·새로고침·다른 주소로 이동)
// 대기 중인 변경분을 흘려보낸다. 숨김은 문서가 살아 있어 차례를 기다릴 수 있고(hidden), pagehide는 그럴 수 없다(final).
export function registerLeaveFlush(flush: (mode: 'hidden' | 'final') => void): () => void {
  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') flush('hidden');
  }
  const onPageHide = () => flush('final');
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
  };
}
