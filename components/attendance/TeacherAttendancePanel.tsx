'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AttendanceStatus } from '@/app/actions/attendance';
import {
  closeTeacherAttendanceAsAbsent,
  getTeacherAttendanceView,
  saveTeacherAttendanceBatch,
  type TeacherAttendanceBatchEntry,
  type TeacherAttendanceRow,
} from '@/app/actions/teacherAttendance';
import { useTerms } from '@/components/shared/terms';
import { TeacherRow } from './TeacherRow';
import { registerAttendanceBeaconFlush, usePendingAttendance } from './usePendingAttendance';

type LoadState = 'loading' | 'ready' | 'error';

const FLUSH_BEACON_URL = '/api/attendance/flush';

// 교사 탭(docs/screens/teacher-attendance.md). 저장 시점은 StudentAttendancePanel과 동일하게 탭마다
// 즉시가 아니라 날짜 전환·화면 이탈·탭 숨김/닫기·출석 종료 시점에만 일괄 저장한다(API 호출 절약).
// 읽기 전용이 없다(목사님 포함 모두 입력 가능). 날짜와 컨텍스트 바(`header`)는 부모가 관리한다.
export function TeacherAttendancePanel({
  date,
  showLateButton,
  header,
}: {
  date: string;
  showLateButton: boolean;
  header: ReactNode;
}) {
  const terms = useTerms();
  const [rows, setRows] = useState<TeacherAttendanceRow[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [commentOpenIds, setCommentOpenIds] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const requestId = useRef(0);

  // 화면의 rows가 속한 날짜. 새 날짜를 불러오는 동안에는 이전 날짜의 목록이 남아 있어 입력을 막는다.
  const [rowsDate, setRowsDate] = useState(date);
  const stale = rowsDate !== date;
  const dateRef = useRef(date);
  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  const { dirtyIds, pendingCount, markDirty, getPendingBatches, getPendingEntries, clearPending, flushBuffer } =
    usePendingAttendance<TeacherAttendanceBatchEntry>(date);

  const load = useCallback((targetDate: string) => {
    const myRequestId = ++requestId.current;
    setLoadState((prev) => (prev === 'ready' ? prev : 'loading'));
    getTeacherAttendanceView({ date: targetDate })
      .then((data) => {
        if (myRequestId !== requestId.current) return;
        // 아직 저장 못 한 입력은 조회 결과 위에 다시 보여준다.
        const pending = new Map(getPendingEntries(targetDate).map((e) => [e.memberId, e]));
        setRows(
          data.map((r) => {
            const entry = pending.get(r.memberId);
            return entry ? { ...r, status: entry.status, comment: entry.comment } : r;
          })
        );
        setRowsDate(targetDate);
        setLoadState('ready');
      })
      .catch((e) => {
        if (myRequestId !== requestId.current) return;
        console.error('교사 출석 조회 실패:', e);
        setLoadState('error');
      });
  }, [getPendingEntries]);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => setToast((current) => (current === message ? null : current)), 3000);
  }

  // 학생 탭과 동일한 이유로 둔다(StudentAttendancePanel 참고) — 실패해도 로컬 입력은 유지하고 버퍼에
  // 남겨서 다음 플러시 때 입력한 날짜로 재시도한다.
  const flushPending = useCallback(
    () =>
      flushBuffer(async ({ date: entryDate, entries }) => {
        try {
          const result = await saveTeacherAttendanceBatch({ date: entryDate, entries });
          if (result.ok) return true;
          showToast(result.error);
        } catch {
          showToast('저장에 실패했습니다. 다시 시도해 주세요.');
        }
        return false;
      }),
    [flushBuffer]
  );

  // 날짜 변경 시 재조회 시작을 알리는 로딩 상태 전환(load 내부 setLoadState) — 실제 데이터는 비동기 콜백에서
  // 반영된다. cleanup은 다음 날짜로 넘어가기 직전이나 이 탭을 벗어날 때(언마운트) 쌓인 변경분을 흘려보낸다.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(date);
    return () => {
      flushPending();
    };
  }, [date, load, flushPending]);

  // 탭 숨김·페이지 닫기 시 sendBeacon으로 흘려보낸다(Server Action은 이 시점에 응답을 기다릴 수 없음).
  useEffect(() => {
    return registerAttendanceBeaconFlush(() => {
      for (const batch of getPendingBatches()) {
        const blob = new Blob([JSON.stringify({ kind: 'teacher', ...batch })], { type: 'application/json' });
        navigator.sendBeacon(FLUSH_BEACON_URL, blob);
      }
    });
  }, [getPendingBatches]);

  function updateRow(memberId: string, patch: Partial<TeacherAttendanceRow>) {
    setRows((current) => current.map((r) => (r.memberId === memberId ? { ...r, ...patch } : r)));
  }

  function handleStatusChange(row: TeacherAttendanceRow, status: AttendanceStatus) {
    if (stale) return;
    updateRow(row.memberId, { status });
    markDirty(date, row.memberId, { memberId: row.memberId, status, comment: row.comment });
  }

  function handleCommentCommit(row: TeacherAttendanceRow, comment: string) {
    if (stale || row.status === null) return; // 상태 선택 전에는 코멘트 입력 자체가 막혀 있어 정상 흐름에선 안 옴
    const trimmed = comment.trim();
    const nextComment = trimmed || null;
    updateRow(row.memberId, { comment: nextComment });
    markDirty(date, row.memberId, { memberId: row.memberId, status: row.status, comment: nextComment });
  }

  function handleCloseAttendance() {
    const missing = rows.filter((r) => r.status === null);
    const entries = getPendingEntries(date);
    if (closing) return;
    if (missing.length === 0 && entries.length === 0) {
      flushPending(); // 다른 날짜에 남은 입력 재시도
      return;
    }
    if (
      missing.length > 0 &&
      !window.confirm(`입력하지 않은 ${terms.teacher} ${missing.length}명을 모두 결석으로 저장할까요?`)
    )
      return;

    const missingKeys = new Set(missing.map((r) => r.memberId));
    setClosing(true);
    if (missingKeys.size > 0) {
      setRows((current) => current.map((r) => (missingKeys.has(r.memberId) ? { ...r, status: '결석' } : r)));
    }
    const rollbackMissing = () => {
      if (missingKeys.size === 0 || dateRef.current !== date) return;
      setRows((current) => current.map((r) => (missingKeys.has(r.memberId) ? { ...r, status: null } : r)));
    };

    closeTeacherAttendanceAsAbsent({ date, memberIds: missing.map((r) => r.memberId), entries })
      .then((result) => {
        if (result.ok) {
          clearPending(entries);
          flushPending();
        } else {
          rollbackMissing();
          showToast(result.error);
        }
      })
      .catch(() => {
        rollbackMissing();
        showToast('출석 종료 처리에 실패했습니다. 다시 시도해 주세요.');
      })
      .finally(() => setClosing(false));
  }

  function toggleComment(key: string) {
    setCommentOpenIds((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const summary = rows.reduce(
    (acc, r) => {
      if (r.status === '출석') acc.출석 += 1;
      else if (r.status === '지각') acc.지각 += 1;
      else if (r.status === '공예배') acc.공예배 += 1;
      else acc.결석 += 1; // 결석 + 미체크(null)
      return acc;
    },
    { 출석: 0, 지각: 0, 결석: 0, 공예배: 0 }
  );

  return (
    <div className="flex flex-1 flex-col">
      <div className="sticky top-0 z-10 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        {header}
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-4 pb-2 text-xs text-zinc-500">
          <span>
            출석 {summary.출석}
            {(showLateButton || summary.지각 > 0) && <> · 지각 {summary.지각}</>} · 결석 {summary.결석} · 공예배{' '}
            {summary.공예배}
            {pendingCount > 0 && (
              <span className="text-amber-600 dark:text-amber-400"> · 저장 대기 {pendingCount}</span>
            )}
          </span>
          <button
            type="button"
            onClick={handleCloseAttendance}
            disabled={closing || stale || loadState !== 'ready' || (!rows.some((r) => r.status === null) && pendingCount === 0)}
            className="shrink-0 rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {closing ? '처리 중…' : '출석 종료'}
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-3">
        {loadState === 'loading' && rows.length === 0 && (
          <ul className="flex flex-col gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <li key={i} className="h-16 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" />
            ))}
          </ul>
        )}

        {loadState === 'error' && (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-6 text-center text-sm text-red-700 dark:border-red-950/40 dark:bg-red-950/20 dark:text-red-300">
            <p>{terms.teacher} 출석 목록을 불러오지 못했습니다.</p>
            <button
              type="button"
              onClick={() => load(date)}
              className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-medium hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-950/40"
            >
              다시 시도
            </button>
          </div>
        )}

        {loadState === 'ready' && rows.length === 0 && (
          <p className="py-8 text-center text-sm text-zinc-400">출석을 관리할 {terms.teacher}가 없습니다.</p>
        )}

        {rows.length > 0 && (
          <ul inert={stale} className={`flex flex-col gap-2 ${stale || loadState === 'loading' ? 'opacity-60' : ''}`}>
            {rows.map((row) => (
              <TeacherRow
                key={`${rowsDate}:${row.memberId}`}
                row={row}
                showLateButton={showLateButton}
                saving={false}
                dirty={dirtyIds.has(row.memberId)}
                commentOpen={commentOpenIds.has(row.memberId)}
                onToggleComment={() => toggleComment(row.memberId)}
                onCommentBlockedTap={() => showToast('상태를 먼저 선택하세요')}
                onStatusChange={(status) => handleStatusChange(row, status)}
                onCommentCommit={(comment) => handleCommentCommit(row, comment)}
              />
            ))}
          </ul>
        )}
      </div>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="pointer-events-auto rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}
