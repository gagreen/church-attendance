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
        <div className="w-16 shrink-0 sm:w-40">
          <p className="truncate text-xs text-zinc-400">
            {row.classNames.length > 0 ? row.classNames.join(', ') : `담당 ${terms.class} 없음`}
          </p>
          <p className="flex items-center gap-1 text-sm font-medium">
            <span className="truncate">{row.teacherName}</span>
            {row.isPending && (
              <span
                className="shrink-0 rounded bg-zinc-100 px-1 text-[10px] font-normal text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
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
