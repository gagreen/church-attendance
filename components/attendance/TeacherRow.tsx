'use client';

import type { AttendanceStatus } from '@/app/actions/attendance';
import type { TeacherAttendanceRow } from '@/app/actions/teacherAttendance';
import { AttendanceStatusRow } from '@/components/shared/AttendanceStatusRow';
import { useTerms } from '@/components/shared/terms';

export function TeacherRow({
  row,
  showLateButton,
  saving,
  dirty,
  commentOpen,
  onToggleComment,
  onCommentBlockedTap,
  onStatusChange,
  onCommentCommit,
}: {
  row: TeacherAttendanceRow;
  showLateButton: boolean;
  saving: boolean;
  dirty?: boolean;
  commentOpen: boolean;
  onToggleComment: () => void;
  onCommentBlockedTap: () => void;
  onStatusChange: (status: AttendanceStatus) => void;
  onCommentCommit: (comment: string) => void;
}) {
  const terms = useTerms();
  return (
    <AttendanceStatusRow
      leading={
        <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 md:min-h-0 md:flex-col md:items-start md:justify-center md:gap-0.5">
          <p className="min-w-0 text-xs text-dim max-md:text-right md:order-2">
            {row.classNames.length > 0 ? row.classNames.join(', ') : `담당 ${terms.class} 없음`}
          </p>
          <p className="flex min-w-0 items-center gap-1 text-[17px] font-semibold max-md:order-first">
            <span>{row.teacherName}</span>
            {row.isPending && (
              <span
                className="shrink-0 rounded bg-mint px-1 text-xs font-normal text-dim"
                title={`아직 Google 로그인을 하지 않은 사전 등록 ${terms.teacher}입니다. 첫 로그인 후에도 이 기록이 그대로 이어집니다.`}
              >
                로그인 전
              </span>
            )}
          </p>
        </div>
      }
      status={row.status}
      showLateButton={showLateButton}
      comment={row.comment}
      saving={saving}
      dirty={dirty}
      commentOpen={commentOpen}
      onToggleComment={onToggleComment}
      onCommentBlockedTap={onCommentBlockedTap}
      onStatusChange={onStatusChange}
      onCommentCommit={onCommentCommit}
    />
  );
}
