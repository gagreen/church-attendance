'use client';

import type { AttendanceInitialContext } from '@/app/actions/attendance';
import {
  confirmTeacherAttendance,
  getTeacherAttendanceView,
  saveTeacherAttendanceBatch,
  type TeacherAttendanceBatchEntry,
  type TeacherAttendanceRow,
} from '@/app/actions/teacherAttendance';
import { useTerms } from '@/components/shared/terms';
import { formatMonthDay } from '@/lib/date';
import { AttendancePanelLayout } from './AttendancePanelLayout';
import { AttendanceSavePanel } from './AttendanceSavePanel';
import { TeacherRow } from './TeacherRow';
import { useAttendancePanel, type AttendanceSource } from './useAttendancePanel';
import { useCommentToggle } from './useCommentToggle';
import type { PendingAttendance } from './usePendingAttendance';

// 버퍼에는 상태를 고른 행만 들어간다.
export function toTeacherEntry(row: TeacherAttendanceRow, version: string | null): TeacherAttendanceBatchEntry {
  return { memberId: row.memberId, status: row.status!, comment: row.comment, version };
}

const TEACHER_SOURCE: AttendanceSource<TeacherAttendanceRow> = {
  kind: 'teacher',
  idOf: (row) => row.memberId,
  isReadOnly: () => false,
  fetchRows: ({ date }) => getTeacherAttendanceView({ date }),
  saveChanges: async (date, requestId, changed, versionOf) => {
    const result = await saveTeacherAttendanceBatch({ date, requestId, entries: changed.map((r) => toTeacherEntry(r, versionOf(r))) });
    return result.ok ? { ...result, skippedIds: [] } : result;
  },
  confirm: ({ departmentId, date }, { requestId, targetIds, missing, changed }, versionOf) =>
    confirmTeacherAttendance({
      departmentId,
      date,
      requestId,
      targetIds,
      missingIds: missing.map((r) => r.memberId),
      entries: changed.map((r) => toTeacherEntry(r, versionOf(r))),
    }),
};

// 교사 탭. 대상은 반 선택과 무관하게 부서 전체 교사이고, 목사님도 입력할 수 있다.
export function TeacherAttendancePanel({
  initialContext,
  date,
  picker,
  pending,
  showToast,
}: {
  initialContext: AttendanceInitialContext;
  date: string;
  picker: React.ReactNode;
  pending: PendingAttendance<TeacherAttendanceRow>;
  showToast: (message: string) => void;
}) {
  const terms = useTerms();
  const { departmentId, departmentName, showLateButton } = initialContext;
  const panel = useAttendancePanel(TEACHER_SOURCE, { departmentId, classId: 'all', date }, pending, showToast);
  const comments = useCommentToggle();

  return (
    <AttendancePanelLayout
      panel={panel}
      filters={picker}
      savePanel={
        <AttendanceSavePanel
          panel={panel}
          dateLabel={formatMonthDay(date)}
          scopeLabel={`${departmentName} 전체`}
          subject={terms.teacher}
          showLate={showLateButton}
        />
      }
      emptyMessage={`출석을 관리할 ${terms.teacher}가 없습니다.`}
      renderRow={(row) => (
        <TeacherRow
          key={`${panel.rowsKey}:${row.memberId}`}
          row={row}
          showLateButton={showLateButton}
          saving={false}
          dirty={panel.changedIds.has(row.memberId)}
          commentOpen={comments.isOpen(row.memberId)}
          onToggleComment={() => comments.toggle(row.memberId)}
          onCommentBlockedTap={() => showToast('상태를 먼저 선택하세요')}
          onStatusChange={(status) => panel.changeStatus(row, status)}
          onCommentCommit={(comment) => panel.changeComment(row, comment)}
        />
      )}
    />
  );
}
