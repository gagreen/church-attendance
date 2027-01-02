'use client';

import { useState } from 'react';
import {
  confirmAttendance,
  getAttendanceView,
  saveAttendanceBatch,
  type AttendanceBatchEntry,
  type AttendanceInitialContext,
  type AttendanceViewRow,
} from '@/app/actions/attendance';
import { DownloadButton } from '@/components/shared/DownloadButton';
import { useTerms } from '@/components/shared/terms';
import { secondaryButtonClass } from '@/components/shared/ui';
import { formatMonthDay, formatMonthLabel } from '@/lib/date';
import { AttendancePanelLayout } from './AttendancePanelLayout';
import { AttendanceSavePanel } from './AttendanceSavePanel';
import { NewcomerSheet } from './NewcomerSheet';
import { StudentRow } from './StudentRow';
import { useAttendancePanel, type AttendanceSource } from './useAttendancePanel';
import { useCommentToggle } from './useCommentToggle';
import type { PendingAttendance } from './usePendingAttendance';
import { WeeklyReviewPanel } from './WeeklyReviewPanel';

// 버퍼에는 상태를 고른 행만 들어간다(코멘트도 상태가 있어야 입력할 수 있다).
export function toStudentEntry(row: AttendanceViewRow, version: string | null): AttendanceBatchEntry {
  return { studentId: row.studentId, classId: row.classId, status: row.status!, comment: row.comment, version };
}

const STUDENT_SOURCE: AttendanceSource<AttendanceViewRow> = {
  kind: 'student',
  idOf: (row) => row.studentId,
  isReadOnly: (row) => row.recordedInOtherDepartment,
  fetchRows: ({ classId, date }) => getAttendanceView({ classId, date }),
  saveChanges: async (date, requestId, changed, versionOf) => {
    const result = await saveAttendanceBatch({ date, requestId, entries: changed.map((r) => toStudentEntry(r, versionOf(r))) });
    return result.ok ? { ...result, skippedIds: result.skippedStudentIds } : result;
  },
  confirm: (scope, { requestId, targetIds, missing, changed }, versionOf) =>
    confirmAttendance({
      ...scope,
      requestId,
      targetIds,
      missing: missing.map(({ studentId, classId }) => ({ studentId, classId })),
      entries: changed.map((r) => toStudentEntry(r, versionOf(r))),
    }),
};

// 학생 탭. 날짜·반 선택은 부모(AttendanceScreen)가 갖고 선택 컨트롤을 `picker`로 내려준다.
export function StudentAttendancePanel({
  initialContext,
  reviewReadOnly,
  classId,
  date,
  picker,
  pending,
  reviewDrafts,
  showToast,
}: {
  initialContext: AttendanceInitialContext;
  reviewReadOnly: boolean;
  classId: string;
  date: string;
  picker: React.ReactNode;
  pending: PendingAttendance<AttendanceViewRow>;
  reviewDrafts: Map<string, string>;
  showToast: (message: string) => void;
}) {
  const terms = useTerms();
  const { departmentId, classOptions, showLateButton } = initialContext;
  const panel = useAttendancePanel(STUDENT_SOURCE, { departmentId, classId, date }, pending, showToast);
  const comments = useCommentToggle();
  const [exporting, setExporting] = useState(false);
  const [addingNewcomer, setAddingNewcomer] = useState(false);
  const className = classOptions.find((c) => c.id === classId)?.name;
  const scopeLabel = className ?? `전체 ${terms.class}`;
  const blocked = panel.saving || panel.loadState !== 'ready';

  // 고른 날짜가 속한 달의 저장된 기록을 받는다. 화면의 미저장 입력이 빠진 파일이 나가지 않도록 먼저 저장한다.
  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    const switchedMessage = `${terms.class}이나 날짜가 바뀌어 내보내기를 중단했습니다.`;
    try {
      if (!(await panel.flushBeforeExport())) return showToast('저장하지 못한 입력이 있어 내보내기를 중단했습니다.');
      if (!panel.isCurrentScope()) return showToast(switchedMessage);

      const res = await fetch(`/attendance/export?classId=${encodeURIComponent(classId)}&date=${date}`);
      // 세션이 만료되면 로그인 화면(200)으로 리다이렉트되므로 함께 거른다.
      if (!res.ok || res.redirected) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (!panel.isCurrentScope()) return showToast(switchedMessage);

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

  function handleNewcomerAdded(newcomerClassName: string) {
    setAddingNewcomer(false);
    showToast(`${newcomerClassName} ${terms.class}에 추가했습니다`);
    panel.reload();
  }

  return (
    <>
      <AttendancePanelLayout
        panel={panel}
        filters={
          <div className="flex flex-wrap items-center gap-2.5">
            {picker}
            <button type="button" onClick={() => setAddingNewcomer(true)} disabled={blocked} className={secondaryButtonClass}>
              ＋ 새가족
            </button>
          </div>
        }
        savePanel={
          <AttendanceSavePanel
            panel={panel}
            dateLabel={formatMonthDay(date)}
            scopeLabel={scopeLabel}
            subject={terms.student}
            showLate={showLateButton}
          />
        }
        emptyMessage={`${terms.student}이 없습니다.`}
        renderRow={(row) => (
          <StudentRow
            key={`${panel.rowsKey}:${row.studentId}`}
            row={row}
            showClassTag={classId === 'all'}
            showLateButton={showLateButton}
            saving={false}
            dirty={panel.changedIds.has(row.studentId)}
            commentOpen={comments.isOpen(row.studentId)}
            onToggleComment={() => comments.toggle(row.studentId)}
            onCommentBlockedTap={() => showToast('상태를 먼저 선택하세요')}
            onStatusChange={(status) => panel.changeStatus(row, status)}
            onCommentCommit={(comment) => panel.changeComment(row, comment)}
          />
        )}
        belowList={
          <DownloadButton
            label="출석 원본 다운로드"
            scope={`${formatMonthLabel(date.slice(0, 7))} · ${scopeLabel}`}
            exporting={exporting}
            disabled={blocked}
            onClick={handleExport}
          />
        }
        review={
          // '전체' 보기에서는 어느 반의 총평인지 모호해지므로 숨긴다.
          classId !== 'all' && (
            <WeeklyReviewPanel
              classId={classId}
              className={className ?? ''}
              date={date}
              readOnly={reviewReadOnly}
              drafts={reviewDrafts}
              showToast={showToast}
            />
          )
        }
      />

      {addingNewcomer && (
        <NewcomerSheet
          departmentId={departmentId}
          date={date}
          onClose={() => setAddingNewcomer(false)}
          onAdded={handleNewcomerAdded}
        />
      )}
    </>
  );
}
