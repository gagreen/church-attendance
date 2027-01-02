'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTerms } from '@/components/shared/terms';
import { confirmKey, saveStep, summarizeAttendance, type ConfirmResult } from '@/lib/attendance/confirm';
import { formatDateLabel } from '@/lib/date';
import type { AttendanceStatus } from '@/lib/db/attendance';
import type { WriteOutcome } from '@/lib/db/versionedWrite';
import type { PendingBatch, SaveOutcome } from '@/lib/attendance/pendingBuffer';
import type { PendingAttendance } from './usePendingAttendance';

export type AttendanceScope = { departmentId: string; classId: string; date: string };
export type AttendancePanelRow = { status: AttendanceStatus | null; comment: string | null; version: string | null };
type VersionOf<R> = (row: R) => string | null;
type SaveChangesResult = ({ ok: true; skippedIds: string[] } & WriteOutcome) | { ok: false; error: string };
type LoadState = 'loading' | 'ready' | 'error';

// 학생·교사 출석의 차이(행 id, 조회·저장 액션). 렌더마다 바뀌지 않도록 모듈 상수로 만든다.
export type AttendanceSource<R extends AttendancePanelRow> = {
  kind: 'student' | 'teacher';
  idOf: (row: R) => string;
  isReadOnly: (row: R) => boolean;
  fetchRows: (scope: AttendanceScope) => Promise<R[]>;
  saveChanges: (date: string, requestId: string, changed: R[], versionOf: VersionOf<R>) => Promise<SaveChangesResult>;
  confirm: (
    scope: AttendanceScope,
    params: { requestId: string; targetIds: string[]; missing: R[]; changed: R[] },
    versionOf: VersionOf<R>
  ) => Promise<ConfirmResult>;
};

const SAVE_ERROR = '연결 오류로 저장하지 못했습니다. 입력은 그대로 있습니다.';
const CONFLICT_ERROR = '같은 출석이 다른 곳에서 계속 바뀌어 저장하지 못했습니다. 입력은 그대로 있습니다.';

// 학생·교사 탭이 함께 쓰는 조회·입력·저장 흐름.
//
// 저장은 탭마다 즉시 하지 않는다(API 호출 절약) — 상태/코멘트 변경은 로컬에만 반영하고 버퍼(pending)에 쌓아뒀다가
// ① 반/날짜 전환·이 탭을 벗어남(언마운트), ② 브라우저 탭을 숨기거나 닫음(AttendanceScreen의 이탈 전송),
// ③ 저장 버튼, 세 시점에만 서버로 보낸다. 선택하지 않은 대상을 결석으로 채우는 것은 ③에서 확인을 받은 때뿐이다.
export function useAttendancePanel<R extends AttendancePanelRow>(
  source: AttendanceSource<R>,
  { departmentId, classId, date }: AttendanceScope,
  pending: PendingAttendance<R>,
  showToast: (message: string) => void
) {
  const subject = useTerms()[source.kind];
  const scopeKey = `${classId}|${date}`;
  const { pendingCount, flushing, markDirty, getPendingEntries, flushBuffer, enqueue, settled } = pending;
  const { accept, send, versionOf, learnVersions, startRequest } = pending;

  const [rows, setRows] = useState<R[]>([]);
  // 화면의 rows가 속한 반·날짜. 새 범위를 불러오는 동안에는 이전 목록이 남아 있어 입력을 막는다.
  const [rowsKey, setRowsKey] = useState(scopeKey);
  const [requestState, setRequestState] = useState<LoadState>('loading');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  // 열려 있는 확인창이 보여 준 대상. changed는 여는 동안 대상이 바뀌어 다시 확인해야 한다는 뜻.
  const [dialog, setDialog] = useState<{ key: string; changed: boolean } | null>(null);

  const requestId = useRef(0);
  const savingRef = useRef(false);
  const approvedKey = useRef<string | null>(null); // 마지막으로 확인받은 대상. 실패 후 재시도 때 같으면 다시 묻지 않는다
  const currentScope = useRef<{ key: string; date: string; reload: () => void } | null>(null); // null = 언마운트됨

  const stale = rowsKey !== scopeKey;
  const loadState: LoadState = stale && requestState === 'ready' ? 'loading' : requestState;

  const load = useCallback(() => {
    const myRequestId = ++requestId.current;
    setRequestState('loading');
    // 앞선 저장이 끝난 뒤 조회해야 저장 직전의 값이 화면에 남지 않는다.
    settled()
      .then(() => (myRequestId === requestId.current ? source.fetchRows({ departmentId, classId, date }) : []))
      .then((data) => {
        if (myRequestId !== requestId.current) return;
        learnVersions(date, data.map((r) => [source.idOf(r), r.version]));
        // 아직 저장 못 한 입력은 조회 결과 위에 다시 보여준다.
        const edits = new Map(getPendingEntries(date).map((r) => [source.idOf(r), r]));
        setRows(
          data.map((r) => {
            const edit = source.isReadOnly(r) ? undefined : edits.get(source.idOf(r));
            return edit ? { ...r, status: edit.status, comment: edit.comment } : r;
          })
        );
        setRowsKey(`${classId}|${date}`);
        setRequestState('ready');
      })
      .catch((e) => {
        if (myRequestId !== requestId.current) return;
        console.error('출석 조회 실패:', e);
        setRequestState('error');
      });
  }, [source, departmentId, classId, date, getPendingEntries, learnVersions, settled]);

  // 저장하지 않고 건너뛴 대상은 안내하고, 지금 보는 날짜면 실제 기록을 다시 불러온다.
  const reportSkipped = useCallback(
    (targetDate: string, skippedCount: number, alreadyRecordedCount: number) => {
      const messages = [
        skippedCount > 0 && `이전 부서 등 다른 곳에 기록된 ${subject} ${skippedCount}명은 저장하지 않았습니다.`,
        alreadyRecordedCount > 0 && `다른 사용자가 먼저 기록한 ${subject} ${alreadyRecordedCount}명은 그 기록을 유지했습니다.`,
      ].filter(Boolean);
      if (messages.length === 0) return;
      showToast(messages.join(' '));
      if (currentScope.current?.date === targetDate) currentScope.current.reload();
    },
    [subject, showToast]
  );

  // 진행 중인 조회의 결과를 버린다.
  const cancelLoad = useCallback(() => {
    requestId.current++;
  }, []);

  // 한 날짜의 변경분을 저장하고, 건너뛴 대상을 안내한다. 실패하면 그 이유를 errors에 담는다.
  const saveBatch = useCallback(
    async (batch: PendingBatch<R>, errors: string[]): Promise<SaveOutcome> => {
      const requestId = startRequest(batch.date, batch.entries.map(source.idOf));
      const result = await source
        .saveChanges(batch.date, requestId, batch.entries, (r) => versionOf(batch.date, source.idOf(r)))
        .catch((e) => {
          console.error('출석 저장 실패:', e);
          return { ok: false as const, error: SAVE_ERROR };
        });
      if (result.ok) reportSkipped(batch.date, result.skippedIds.length, 0);
      else errors.push(result.error);
      return result;
    },
    [source, versionOf, startRequest, reportSkipped]
  );

  // 쌓인 변경분을 입력한 날짜별로 보낸다. 실패한 날짜는 버퍼에 남아 다음에 다시 보낸다. 실패하면 그 이유를 돌려준다.
  const flushPending = useCallback(async (): Promise<string | null> => {
    const errors: string[] = [];
    const saved = await flushBuffer((batch) => saveBatch(batch, errors));
    return saved ? null : (errors[0] ?? CONFLICT_ERROR);
  }, [flushBuffer, saveBatch]);

  const flushWithToast = useCallback(() => {
    void flushPending().then((error) => error && showToast(error));
  }, [flushPending, showToast]);

  // 반/날짜가 바뀌면 다시 조회한다. cleanup은 다음 범위로 넘어가기 직전이나 이 탭을 벗어날 때 쌓인 변경분을 보낸다.
  useEffect(() => {
    currentScope.current = { key: `${classId}|${date}`, date, reload: load };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 재조회 시작을 알리는 로딩 전환
    load();
    return () => {
      currentScope.current = null;
      cancelLoad();
      flushWithToast();
    };
  }, [classId, date, load, cancelLoad, flushWithToast]);

  const editable = rows.filter((r) => !source.isReadOnly(r));
  const editableIds = editable.map(source.idOf);
  const missing = editable.filter((r) => r.status === null);
  const missingIds = missing.map(source.idOf);
  const summary = summarizeAttendance(editable);
  // 이 반·날짜의 명단을 받은 적이 있을 때만 집계를 보인다. 조회 중이거나 실패했으면 rows는 이전 범위의 것이다.
  const summaryKnown = !stale && (requestState === 'ready' || rows.length > 0);
  const currentKey = confirmKey(scopeKey, editableIds, missingIds);
  const failureMessage = failure?.key === scopeKey ? failure.message : null;

  const visibleIds = new Set(stale ? [] : editableIds);
  const changed = getPendingEntries(date).filter((r) => visibleIds.has(source.idOf(r)));

  const step = saveStep({
    saving,
    loadState,
    rowCount: rows.length,
    summary,
    failed: failureMessage !== null,
    pendingCount,
  });

  function edit(row: R, patch: Partial<AttendancePanelRow>) {
    if (stale) return;
    const next = { ...row, ...patch };
    setRows((current) => current.map((r) => (source.idOf(r) === source.idOf(row) ? next : r)));
    setFailure(null);
    markDirty(date, source.idOf(row), next);
  }

  function changeStatus(row: R, status: AttendanceStatus) {
    edit(row, { status });
  }

  function changeComment(row: R, value: string) {
    const comment = value.trim() || null;
    // 상태 선택 전에는 코멘트 입력이 막혀 있다. 값이 그대로면(입력란을 열었다 닫음) 변경으로 세지 않는다.
    if (row.status !== null && comment !== row.comment) edit(row, { comment });
  }

  async function save() {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setFailure(null);

    // 앞선 저장을 기다리는 동안 입력이 바뀔 수 있으므로 보낼 변경분은 실제로 보내는 순간에 읽는다.
    // 저장된 값만 비우는 것도 큐 안에서 해야 다음 저장이 같은 값을 다시 보내지 않는다.
    const result = await enqueue(async (): Promise<ConfirmResult> => {
      const targets = new Set(editableIds);
      const sent = getPendingEntries(date).filter((r) => targets.has(source.idOf(r)));
      const sendChanges = async (changes: R[]): Promise<ConfirmResult> => {
        const errors: string[] = [];
        const saved = await send({ date, entries: changes }, (batch) => saveBatch(batch, errors));
        if (!saved) return { ok: false, error: errors[0] ?? CONFLICT_ERROR };
        return { ok: true, skippedIds: [], alreadyRecordedIds: [], versions: [], conflictIds: [] };
      };
      if (missing.length === 0) return sendChanges(sent);

      const chosen = new Set(sent.map(source.idOf));
      const stillMissing = missing.filter((r) => !chosen.has(source.idOf(r)));
      const requestId = startRequest(date, [...sent, ...stillMissing].map(source.idOf));
      const params = { requestId, targetIds: editableIds, missing: stillMissing, changed: sent };
      const confirmed = await source.confirm({ departmentId, classId, date }, params, (r) =>
        versionOf(date, source.idOf(r))
      );
      if (!confirmed.ok && !('entriesSaved' in confirmed)) return confirmed;

      // 그 사이 기록이 바뀐 대상은 최신 입력을 새 버전으로 다시 보낸다.
      const rest = accept(date, sent, confirmed);
      const resent = await sendChanges(rest);
      // 나머지는 이미 저장됐으므로 다시 불러와 실제 기록을 보인다.
      return resent.ok ? confirmed : { ...resent, stale: true };
    }).catch((e): ConfirmResult => {
      console.error('출석 저장 실패:', e);
      return { ok: false, error: SAVE_ERROR };
    });
    savingRef.current = false;
    setSaving(false);

    // 응답을 기다리는 동안 다른 반·날짜로 옮겼으면 그 화면의 행과 오류를 건드리지 않는다.
    const isCurrent = currentScope.current?.key === scopeKey;
    if (!result.ok) {
      if ('entriesSaved' in result) {
        reportSkipped(date, result.skippedIds.length, 0);
      }
      if (!isCurrent) return showToast(`${formatDateLabel(date)} 출석: ${result.error}`);
      setFailure({ key: scopeKey, message: result.error });
      if ('stale' in result) load();
      return;
    }

    if (isCurrent) {
      const notFilled = new Set([...result.skippedIds, ...result.alreadyRecordedIds]);
      const filled = new Set(missingIds.filter((id) => !notFilled.has(id)));
      setRows((current) =>
        current.map((r) => (r.status === null && filled.has(source.idOf(r)) ? { ...r, status: '결석' } : r))
      );
    }
    reportSkipped(date, result.skippedIds.length, result.alreadyRecordedIds.length);
    flushWithToast(); // 다른 날짜·반에 남은 입력
  }

  function requestSave() {
    if (missing.length === 0 || (step === 'retry' && approvedKey.current === currentKey)) return void save();
    setDialog({ key: currentKey, changed: false });
  }

  function approve() {
    if (!dialog) return;
    if (dialog.key !== currentKey || loadState !== 'ready') return setDialog({ key: currentKey, changed: true });
    setDialog(null);
    approvedKey.current = currentKey;
    void save();
  }

  // 내려받기처럼 저장이 끝난 뒤에만 할 수 있는 일 앞에서 부른다.
  async function flushBeforeExport(): Promise<boolean> {
    const error = await flushPending();
    if (error && currentScope.current?.key === scopeKey) setFailure({ key: scopeKey, message: error });
    return error === null;
  }

  return {
    rows,
    rowsKey,
    loadState,
    stale,
    saving,
    step,
    summary,
    summaryKnown,
    failure: failureMessage,
    changedIds: new Set(changed.map(source.idOf)),
    // 지금 목록에 없는 변경분(다른 날짜·반). 보내는 중이면 결과가 나올 때까지 알리지 않는다.
    otherPendingCount: flushing ? 0 : pendingCount - changed.length,
    dialog,
    reload: load,
    changeStatus,
    changeComment,
    requestSave,
    approve,
    closeDialog: () => setDialog(null),
    retryOthers: flushWithToast,
    flushBeforeExport,
    isCurrentScope: () => currentScope.current?.key === scopeKey,
  };
}

export type AttendancePanelState<R extends AttendancePanelRow> = ReturnType<typeof useAttendancePanel<R>>;
