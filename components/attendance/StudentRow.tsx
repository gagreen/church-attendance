'use client';

import Link from 'next/link';
import type { AttendanceStatus, AttendanceViewRow } from '@/app/actions/attendance';
import { AttendanceStatusRow } from '@/components/shared/AttendanceStatusRow';
import { useTerms } from '@/components/shared/terms';

export function StudentRow({
  row,
  showClassTag,
  showLateButton,
  saving,
  dirty,
  commentOpen,
  onToggleComment,
  onCommentBlockedTap,
  onStatusChange,
  onCommentCommit,
}: {
  row: AttendanceViewRow;
  showClassTag: boolean;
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
  const leading = (
    <div className="w-16 shrink-0 sm:w-40">
      <p className="truncate text-xs text-zinc-400">
        {row.gradeLabel ?? '미지정'}
        {showClassTag ? ` · ${row.className}` : ''}
      </p>
      <Link
        href={`/students/${row.studentId}`}
        className="block truncate text-sm font-medium text-blue-700 hover:underline dark:text-blue-400"
      >
        {row.studentName}
      </Link>
    </div>
  );

  // 같은 날짜 기록이 이전 부서나 볼 수 없는 반(재편성 전 반 등)에 있으면 이 화면에서는 읽기 전용이다.
  if (row.recordedInOtherDepartment) {
    return (
      <li className="rounded-xl border border-zinc-200 p-2 sm:p-3 dark:border-zinc-800">
        <div className="flex items-center gap-x-2 sm:gap-x-3">
          {leading}
          <p className="flex-1 text-xs text-zinc-500">이전 부서·{terms.class}에서 기록됨 · 이 날짜는 수정할 수 없습니다</p>
        </div>
      </li>
    );
  }

  return (
    <AttendanceStatusRow
      leading={leading}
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
