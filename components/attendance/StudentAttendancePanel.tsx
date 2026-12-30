'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  closeAttendanceAsAbsent,
  getAttendanceView,
  saveAttendanceBatch,
  type AttendanceBatchEntry,
  type AttendanceInitialContext,
  type AttendanceStatus,
  type AttendanceViewRow,
} from '@/app/actions/attendance';
import { useTerms } from '@/components/shared/terms';
import { NewcomerSheet } from './NewcomerSheet';
import { StudentRow } from './StudentRow';
import { registerAttendanceBeaconFlush, usePendingAttendance } from './usePendingAttendance';
import { WeeklyReviewPanel } from './WeeklyReviewPanel';

type LoadState = 'loading' | 'ready' | 'error';

const FLUSH_BEACON_URL = '/api/attendance/flush';

// 학생 탭. 탭·반·날짜 선택은 부모(AttendanceScreen)가 갖고, 컨텍스트 바는 `header`로 받아 요약 바와 함께
// 하나의 sticky 영역으로 그린다.
//
// 저장은 탭마다 즉시 하지 않는다(API 호출 절약) — 상태/코멘트 변경은 로컬에만 반영하고
// usePendingAttendance 버퍼에 쌓아뒀다가, ① 반/날짜 전환·이 탭을 벗어남(언마운트), ② 브라우저 탭을
// 숨기거나 닫음(sendBeacon), ③ "출석 종료" 버튼, 세 시점에만 서버로 흘려보낸다.
export function StudentAttendancePanel({
  initialContext,
  reviewReadOnly,
  classId,
  date,
  header,
}: {
  initialContext: AttendanceInitialContext;
  reviewReadOnly: boolean;
  classId: string;
  date: string;
  header: ReactNode;
}) {
  const terms = useTerms();
  const [rows, setRows] = useState<AttendanceViewRow[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [commentOpenIds, setCommentOpenIds] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [addingNewcomer, setAddingNewcomer] = useState(false);
  const requestId = useRef(0);

  // 화면의 rows가 속한 날짜. 새 날짜를 불러오는 동안에는 이전 날짜의 목록이 남아 있어 입력을 막는다.
  const [rowsDate, setRowsDate] = useState(date);
  const stale = rowsDate !== date;

  const { dirtyIds, pendingCount, markDirty, getPendingBatches, getPendingEntries, clearPending, flushBuffer } =
    usePendingAttendance<AttendanceBatchEntry>(date);

  const load = useCallback((targetClassId: string, targetDate: string) => {
    const myRequestId = ++requestId.current;
    setLoadState((prev) => (prev === 'ready' ? prev : 'loading'));
    getAttendanceView({ classId: targetClassId, date: targetDate })
      .then((data) => {
        if (myRequestId !== requestId.current) return;
        // 아직 저장 못 한 입력은 조회 결과 위에 다시 보여준다.
        const pending = new Map(getPendingEntries(targetDate).map((e) => [e.studentId, e]));
        setRows(
          data.map((r) => {
            const entry = r.recordedInOtherDepartment ? undefined : pending.get(r.studentId);
            return entry ? { ...r, status: entry.status, comment: entry.comment } : r;
          })
        );
        setRowsDate(targetDate);
        setLoadState('ready');
      })
      .catch((e) => {
        if (myRequestId !== requestId.current) return;
        console.error('출석 조회 실패:', e);
        setLoadState('error');
      });
  }, [getPendingEntries]);

  // 진행 중인 조회·내보내기의 결과를 버린다.
  const cancelRequests = useCallback(() => {
    requestId.current++;
  }, []);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => setToast((current) => (current === message ? null : current)), 3000);
  }

  // 지금 보고 있는 날짜. 반·날짜를 바꾸는 순간의 플러시 결과가 새 날짜 목록에 잘못 반영되지 않게 비교한다.
  const dateRef = useRef(date);
  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  // 이전 부서·볼 수 없는 반의 기록이 있어 서버가 저장하지 않은 학생: 낙관적으로 바꾼 표시를 되돌리고 읽기 전용으로 바꾼다.
  const markSkipped = useCallback((targetDate: string, skippedIds: string[]) => {
    if (skippedIds.length === 0) return;
    showToast(`이전 부서·${terms.class}에서 이미 기록된 ${terms.student} ${skippedIds.length}명은 저장하지 않았습니다.`);
    if (targetDate !== dateRef.current) return;
    const skipped = new Set(skippedIds);
    setRows((current) =>
      current.map((r) =>
        skipped.has(r.studentId) ? { ...r, status: null, comment: null, recordedInOtherDepartment: true } : r
      )
    );
  }, [terms]);

  // 지금까지 쌓인 변경분을 입력한 날짜별로 서버에 보낸다. 실패해도 로컬 입력(rows)은 그대로 두고 버퍼에
  // 남겨서 다음 플러시 시점에 다시 시도한다 — 반/날짜를 바꾸거나 화면을 벗어나는 순간 되돌리면 교사가 방금
  // 누른 내용이 사라져 보이므로, 실패 신호만 토스트로 준다. 남은 변경분 없이 저장됐으면 true.
  const flushPending = useCallback(
    () =>
      flushBuffer(async ({ date: entryDate, entries }) => {
        try {
          const result = await saveAttendanceBatch({ date: entryDate, entries });
          if (result.ok) {
            markSkipped(entryDate, result.skippedStudentIds);
            return true;
          }
          showToast(result.error);
        } catch {
          showToast('저장에 실패했습니다. 다시 시도해 주세요.');
        }
        return false;
      }),
    [flushBuffer, markSkipped]
  );

  // 반/날짜 변경 시 재조회 시작을 알리는 로딩 상태 전환(load 내부 setLoadState) — 실제 데이터는 비동기
  // 콜백에서 반영된다. cleanup은 다음 반/날짜로 넘어가기 직전이나 이 탭을 벗어날 때(언마운트) 쌓인 변경분을
  // 흘려보낸다.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(classId, date);
    return () => {
      cancelRequests();
      flushPending();
    };
  }, [classId, date, load, flushPending, cancelRequests]);

  // 탭 숨김·페이지 닫기 시 sendBeacon으로 흘려보낸다(Server Action은 이 시점에 응답을 기다릴 수 없음).
  useEffect(() => {
    return registerAttendanceBeaconFlush(() => {
      for (const batch of getPendingBatches()) {
        const blob = new Blob([JSON.stringify({ kind: 'student', ...batch })], { type: 'application/json' });
        navigator.sendBeacon(FLUSH_BEACON_URL, blob);
      }
    });
  }, [getPendingBatches]);

  function handleStatusChange(row: AttendanceViewRow, status: AttendanceStatus) {
    if (stale) return;
    setRows((current) => current.map((r) => (r.studentId === row.studentId ? { ...r, status } : r)));
    markDirty(date, row.studentId, { studentId: row.studentId, classId: row.classId, status, comment: row.comment });
  }

  function handleCommentCommit(row: AttendanceViewRow, comment: string) {
    if (stale || row.status === null) return; // 상태 선택 전에는 코멘트 입력 자체가 막혀 있어 정상 흐름에선 안 옴
    const trimmed = comment.trim();
    const nextComment = trimmed || null;
    setRows((current) =>
      current.map((r) => (r.studentId === row.studentId ? { ...r, comment: nextComment } : r))
    );
    markDirty(date, row.studentId, {
      studentId: row.studentId,
      classId: row.classId,
      status: row.status,
      comment: nextComment,
    });
  }

  function handleCloseAttendance() {
    const missing = rows.filter((r) => r.status === null && !r.recordedInOtherDepartment);
    const entries = getPendingEntries(date);
    if (closing) return;
    if (missing.length === 0 && entries.length === 0) {
      flushPending(); // 다른 날짜에 남은 입력 재시도
      return;
    }
    if (missing.length > 0 && !window.confirm(`입력하지 않은 ${missing.length}명을 모두 결석으로 저장할까요?`))
      return;

    const missingIds = new Set(missing.map((r) => r.studentId));
    setClosing(true);
    if (missingIds.size > 0) {
      setRows((current) => current.map((r) => (missingIds.has(r.studentId) ? { ...r, status: '결석' } : r)));
    }
    const rollbackMissing = () => {
      if (missingIds.size === 0 || dateRef.current !== date) return;
      setRows((current) => current.map((r) => (missingIds.has(r.studentId) ? { ...r, status: null } : r)));
    };

    closeAttendanceAsAbsent({
      date,
      students: missing.map((r) => ({ studentId: r.studentId, classId: r.classId })),
      entries,
    })
      .then((result) => {
        if (result.ok) {
          clearPending(entries);
          markSkipped(date, result.skippedStudentIds);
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

  // 고른 날짜가 속한 달의 저장된 기록을 받는다. 화면의 미저장 입력이 빠진 파일이 나가지 않도록 먼저 저장한다.
  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      // 반/날짜 전환이나 탭 이탈은 조회 요청 번호를 바꾼다.
      const startedAt = requestId.current;
      const switched = () => requestId.current !== startedAt;
      const switchedMessage = `${terms.class}이나 날짜가 바뀌어 내보내기를 중단했습니다.`;

      if (!(await flushPending())) return; // 실패 안내는 flushPending이 띄운다
      if (switched()) return showToast(switchedMessage);

      const res = await fetch(`/attendance/export?classId=${encodeURIComponent(classId)}&date=${date}`);
      // 세션이 만료되면 로그인 화면(200)으로 리다이렉트되므로 함께 거른다.
      if (!res.ok || res.redirected) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (switched()) return showToast(switchedMessage);

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `출석기록_${date.slice(0, 7)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('출석 기록 엑셀 내보내기 실패:', e);
      showToast('엑셀 내보내기에 실패했습니다. 다시 시도해 주세요.');
    } finally {
      setExporting(false);
    }
  }

  function handleNewcomerAdded(className: string) {
    setAddingNewcomer(false);
    showToast(`${className} ${terms.class}에 추가했습니다`);
    load(classId, date);
  }

  function toggleComment(studentId: string) {
    setCommentOpenIds((current) => {
      const next = new Set(current);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  const summary = rows.reduce(
    (acc, r) => {
      if (r.recordedInOtherDepartment) return acc; // 이전 부서 기록은 이 부서 집계에서 뺀다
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
            {(initialContext.showLateButton || summary.지각 > 0) && <> · 지각 {summary.지각}</>} · 결석 {summary.결석} ·
            공예배 {summary.공예배}
            {pendingCount > 0 && (
              <span className="text-amber-600 dark:text-amber-400"> · 저장 대기 {pendingCount}</span>
            )}
          </span>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => setAddingNewcomer(true)}
              disabled={closing || stale || loadState !== 'ready'}
              className="shrink-0 rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              새가족 추가
            </button>
            <button
              type="button"
              onClick={handleCloseAttendance}
              disabled={closing || stale || loadState !== 'ready' || (!rows.some((r) => r.status === null && !r.recordedInOtherDepartment) && pendingCount === 0)}
              className="shrink-0 rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {closing ? '처리 중…' : '출석 종료'}
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-3">
        {loadState === 'loading' && rows.length === 0 && (
          <ul className="flex flex-col gap-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <li key={i} className="h-16 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" />
            ))}
          </ul>
        )}

        {loadState === 'error' && (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-6 text-center text-sm text-red-700 dark:border-red-950/40 dark:bg-red-950/20 dark:text-red-300">
            <p>출석 목록을 불러오지 못했습니다.</p>
            <button
              type="button"
              onClick={() => load(classId, date)}
              className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-medium hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-950/40"
            >
              다시 시도
            </button>
          </div>
        )}

        {loadState === 'ready' && rows.length === 0 && (
          <p className="py-8 text-center text-sm text-zinc-400">{terms.student}이 없습니다.</p>
        )}

        {rows.length > 0 && (
          <ul inert={stale} className={`flex flex-col gap-2 ${stale || loadState === 'loading' ? 'opacity-60' : ''}`}>
            {rows.map((row) => (
              <StudentRow
                key={`${rowsDate}:${row.studentId}`}
                row={row}
                showClassTag={classId === 'all'}
                showLateButton={initialContext.showLateButton}
                saving={false}
                dirty={dirtyIds.has(row.studentId)}
                commentOpen={commentOpenIds.has(row.studentId)}
                onToggleComment={() => toggleComment(row.studentId)}
                onCommentBlockedTap={() => showToast('상태를 먼저 선택하세요')}
                onStatusChange={(status) => handleStatusChange(row, status)}
                onCommentCommit={(comment) => handleCommentCommit(row, comment)}
              />
            ))}
          </ul>
        )}

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || closing || stale || loadState !== 'ready'}
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {exporting ? '만드는 중…' : '엑셀로 내보내기'}
          </button>
        </div>

        {/* '전체' 보기에서는 어느 반의 총평인지 모호해지므로 숨긴다(docs/screens/weekly-review.md). */}
        {classId !== 'all' && (
          <WeeklyReviewPanel
            classId={classId}
            className={initialContext.classOptions.find((c) => c.id === classId)?.name ?? ''}
            date={date}
            readOnly={reviewReadOnly}
          />
        )}
      </div>

      {addingNewcomer && (
        <NewcomerSheet
          departmentId={initialContext.departmentId}
          date={date}
          onClose={() => setAddingNewcomer(false)}
          onAdded={handleNewcomerAdded}
        />
      )}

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
