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
    <div className="flex min-w-0 items-center justify-between gap-2 md:flex-col md:items-start md:gap-0">
      <p className="shrink-0 text-xs text-dim md:order-2">
        {row.gradeLabel ?? '미지정'}
        {showClassTag ? ` · ${row.className}` : ''}
      </p>
      <Link
        href={`/students/${row.studentId}`}
        className="inline-flex min-h-11 min-w-0 items-center text-[17px] max-md:order-first font-semibold text-ink underline decoration-edge underline-offset-4 hover:decoration-accent"
      >
        {row.studentName}
      </Link>
    </div>
  );

  // 같은 날짜 기록이 이전 부서나 볼 수 없는 반(재편성 전 반 등)에 있으면 이 화면에서는 읽기 전용이다.
  if (row.recordedInOtherDepartment) {
    return (
      <li className="rounded-card border border-edge bg-paper p-3.5 md:p-4">
        <div className="flex flex-col gap-1 md:flex-row md:items-center md:gap-3">
          <div className="min-w-0 md:flex-1">{leading}</div>
          <p className="text-sm text-dim md:flex-[1.8]">이전 부서·{terms.class}에서 기록됨 · 이 날짜는 수정할 수 없습니다</p>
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
