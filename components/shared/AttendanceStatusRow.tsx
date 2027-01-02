"use client";

import { useEffect, useRef, useState } from "react";
import type { AttendanceStatus } from "@/app/actions/attendance";

export const STATUS_ORDER: AttendanceStatus[] = [
  "출석",
  "지각",
  "결석",
  "공예배",
];

// 선택된 버튼·상태 배지의 채움색(흰 글자와 4.5:1 이상)과 요약 숫자의 글자색. 어두운 화면의 숫자는 본문 색을 쓴다.
export const STATUS_STYLE: Record<AttendanceStatus, { fill: string; text: string }> = {
  출석: { fill: "border-transparent bg-[#087452] text-white", text: "text-[#087452] dark:text-ink" },
  지각: { fill: "border-transparent bg-[#a45c00] text-white", text: "text-[#9a5600] dark:text-ink" },
  결석: { fill: "border-transparent bg-[#bd443e] text-white", text: "text-[#b53f39] dark:text-ink" },
  공예배: { fill: "border-transparent bg-[#315fa1] text-white", text: "text-[#315fa1] dark:text-ink" },
};

const COMMENT_DEBOUNCE_MS = 500;

// 화면에 렌더링할 상태 버튼. `지각` 표시를 끈 경우(부서 설정 show_late_button)에도, 이 행이 이미 `지각`으로
// 저장돼 있으면 선택된 채로 계속 보여준다 — 기존 기록이 사라지거나 미체크처럼 보이면 안 된다.
// 다른 상태로 바꾸면 그 행에서도 사라진다. 두 화면이 공유하므로 필터링은 여기서 한 번만 한다.
export function visibleStatuses(showLate: boolean, current: AttendanceStatus | null): AttendanceStatus[] {
  return STATUS_ORDER.filter((s) => s !== "지각" || showLate || current === "지각");
}

// 출석 입력 화면(StudentRow)과 학생 상세 화면(AttendanceHistoryRow)이 공유하는 "상태 버튼 4개 +
// 코멘트 펼침" 한 줄. `leading`에 이름/학년(출석 입력) 또는 날짜(학생 상세)처럼 화면마다 다른 선행
// 라벨을 끼워 넣는다 — 저장 로직·색상 규칙·코멘트 동작은 두 화면이 완전히 동일해야 하므로 여기서만 짠다.
export function AttendanceStatusRow({
  leading,
  status,
  showLateButton,
  comment,
  saving,
  dirty,
  commentOpen,
  onToggleComment,
  onCommentBlockedTap,
  onStatusChange,
  onCommentCommit,
}: {
  leading: React.ReactNode;
  status: AttendanceStatus | null;
  showLateButton: boolean;
  comment: string | null;
  saving: boolean;
  // true면 로컬에만 반영되고 아직 서버에 보내지 않은 변경이 있다는 뜻(API 호출 절약을 위한 일괄 저장
  // 화면 전용). saving(실시간 저장 중)과는 별개 표시라 둘 다 전달되면 saving을 우선한다.
  dirty?: boolean;
  commentOpen: boolean;
  onToggleComment: () => void;
  onCommentBlockedTap: () => void;
  onStatusChange: (status: AttendanceStatus) => void;
  onCommentCommit: (comment: string) => void;
}) {
  const [draft, setDraft] = useState(comment ?? "");
  // comment가 바뀌면(저장 실패로 부모가 롤백했거나, 조회 대상이 교체된 경우) 렌더 중에 draft를 다시
  // 맞춘다 — effect가 아니라 렌더 시점에 동기화해 한 프레임 지연 없이 즉시 반영한다.
  const [syncedComment, setSyncedComment] = useState(comment);
  if (comment !== syncedComment) {
    setSyncedComment(comment);
    setDraft(comment ?? "");
  }
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  function scheduleCommit(value: string) {
    setDraft(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(
      () => onCommentCommit(value),
      COMMENT_DEBOUNCE_MS,
    );
  }

  function commitNow(value: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    onCommentCommit(value);
  }

  const unchecked = status === null;
  const commentDisabled = unchecked;

  // 이미 처리된 출석은 실수로 바꾸지 않도록 확인을 받는다. 이 화면에서 직접 고른 값은 잘못 누른 것을
  // 바로 고칠 수 있게 묻지 않는다(반·날짜를 바꾸거나 화면을 벗어나면 다시 묻는다).
  const [pickedStatus, setPickedStatus] = useState<AttendanceStatus | null>(null);

  function handleStatusClick(next: AttendanceStatus) {
    if (next === status) return;
    if (!unchecked && status !== pickedStatus && !window.confirm('이미 처리된 출석입니다. 정말로 변경하시겠습니까?')) return;
    setPickedStatus(next);
    onStatusChange(next);
  }

  return (
    <li
      className={`relative rounded-card border border-edge p-3.5 shadow-[0_4px_15px_#55442d08] md:p-4 ${unchecked ? "bg-missing" : "bg-paper"}`}
    >
      {/* 모바일은 이름을 첫 줄, 상태 버튼과 코멘트를 다음 줄에 둔다. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 md:flex-nowrap md:gap-x-3">
        <div className="min-w-0 max-md:w-full md:flex-1">{leading}</div>

        <div data-tour="status" className="flex min-w-0 flex-1 gap-1 md:flex-[1.8] md:gap-1.5">
          {visibleStatuses(showLateButton, status).map((s) => {
            const active = status === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => handleStatusClick(s)}
                aria-pressed={active}
                className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-0.5 whitespace-nowrap rounded-full border px-0.5 text-[13px] font-semibold transition md:text-sm ${
                  active ? STATUS_STYLE[s].fill : "border-line bg-paper text-ink hover:bg-mint"
                }`}
              >
                {active && (
                  <span aria-hidden="true" className="text-[11px]">
                    ✓
                  </span>
                )}
                {s}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={commentDisabled ? onCommentBlockedTap : onToggleComment}
          aria-label={comment ? "코멘트 있음" : "코멘트"}
          aria-expanded={commentOpen && !commentDisabled}
          className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] ${
            commentDisabled
              ? "cursor-not-allowed text-dim/60"
              : comment
                ? "bg-mint text-accent"
                : "text-accent hover:bg-mint"
          }`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-[21px] w-[21px] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8]"
          >
            <path d="M3 4h18v13H11l-6 4v-4H3z M8 10h.1M12 10h.1M16 10h.1" />
          </svg>
        </button>

        {saving ? (
          <span className="absolute right-3.5 top-1 text-xs text-dim">
            저장 중…
          </span>
        ) : (
          dirty && (
            <span
              className="absolute right-3.5 top-1 text-xs text-amber-800 dark:text-amber-300"
              title="아직 서버에 저장되지 않았습니다 — 저장 버튼을 누르거나 화면을 벗어나면 저장됩니다"
            >
              변경됨
            </span>
          )
        )}
      </div>

      {commentOpen && !commentDisabled && (
        <div className="mt-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => scheduleCommit(e.target.value)}
            onBlur={(e) => commitNow(e.target.value)}
            aria-label="당일 코멘트"
            placeholder="코멘트 (예: 병원 진료로 늦음)"
            className="min-h-11 w-full rounded-[14px] border border-line bg-paper px-3 py-2 text-base md:text-sm"
          />
        </div>
      )}
    </li>
  );
}
