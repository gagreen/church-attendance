'use client';

import { Sheet } from '@/components/shared/Sheet';
import { StatusSummary } from '@/components/shared/StatusSummary';
import { primaryButtonClass, secondaryButtonClass } from '@/components/shared/ui';
import type { SaveStep } from '@/lib/attendance/confirm';
import type { AttendancePanelRow, AttendancePanelState } from './useAttendancePanel';

const BUTTON_LABELS: Record<SaveStep, string> = {
  saving: '저장 중…',
  loading: '출석 확정',
  loadError: '출석 확정',
  empty: '출석 확정',
  readOnly: '출석 확정',
  retry: '다시 시도',
  confirm: '출석 확정',
  save: '변경사항 저장',
  done: '✓ 저장 완료',
};

const BLOCKED_REASONS: Partial<Record<SaveStep, string>> = {
  loading: '명단을 불러오는 중입니다.',
  loadError: '명단을 불러오지 못해 확정할 수 없습니다. 명단에서 다시 시도해 주세요.',
  empty: '등록된 인원이 없어 확정할 수 없습니다.',
  readOnly: '이 날짜에 수정할 수 있는 인원이 없습니다.',
};

// 현재 날짜·범위의 요약과 저장 버튼. 버튼은 모바일에서 하단 메뉴 바로 위에 고정된다.
export function AttendanceSavePanel<R extends AttendancePanelRow>({
  panel,
  dateLabel,
  scopeLabel,
  subject,
  showLate,
}: {
  panel: AttendancePanelState<R>;
  dateLabel: string; // 예: 1월 3일
  scopeLabel: string; // 예: 사랑반, 전체 반
  subject: string; // 학생·교사(부서 용어)
  showLate: boolean;
}) {
  const { step, summary, summaryKnown, failure, dialog, otherPendingCount } = panel;
  const blockedReason = BLOCKED_REASONS[step];
  const idle = step === 'saving' || step === 'done';

  return (
    <section aria-label="출석 요약과 저장" className="flex flex-col gap-3 rounded-card border border-edge bg-paper p-3.5 md:p-5">
      <h2 className="text-base font-semibold pc:text-lg">
        {scopeLabel}
        {summaryKnown && ` · ${subject} ${summary.total}명`}
      </h2>
      <StatusSummary counts={summaryKnown ? summary.counts : null} showLate={showLate} />
      {blockedReason && step !== 'loading' && <p className="text-sm text-dim">{blockedReason}</p>}
      {otherPendingCount > 0 && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-2xl bg-missing p-3 text-sm">
          <span>다른 날짜나 목록의 변경 {otherPendingCount}건이 아직 저장되지 않았습니다.</span>
          <button type="button" onClick={panel.retryOthers} className={`${secondaryButtonClass} shrink-0`}>
            다시 시도
          </button>
        </div>
      )}

      <div className="save-dock flex flex-col gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(var(--nav-height)+env(safe-area-inset-bottom))] max-md:z-20 max-md:border-t max-md:border-edge max-md:bg-paper max-md:px-3.5 max-md:py-2.5">
        {failure && (
          <p role="alert" className="text-sm text-danger">
            {failure}
          </p>
        )}
        {/* 저장 중·완료에는 초점을 잃지 않도록 disabled 대신 aria-disabled를 쓴다. */}
        <button
          type="button"
          data-tour="save"
          onClick={idle ? undefined : panel.requestSave}
          disabled={blockedReason !== undefined}
          aria-disabled={idle}
          className={`min-h-[50px] w-full rounded-[14px] px-4 text-[17px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${
            idle ? 'cursor-default bg-mint text-accent' : 'bg-accent text-on-accent hover:bg-accent/90'
          }`}
        >
          {BUTTON_LABELS[step]}
        </button>
        <p role="status" className="sr-only">
          {idle ? BUTTON_LABELS[step] : ''}
        </p>
      </div>

      <Sheet open={dialog !== null} onClose={panel.closeDialog} title="출석을 확정할까요?">
        <div className="flex flex-col gap-3">
          {dialog?.changed && (
            <p role="alert" className="text-sm font-semibold text-danger">
              확인하는 동안 대상이 바뀌었습니다. 아래 내용을 다시 확인해 주세요.
            </p>
          )}
          <p>
            {dateLabel} · {scopeLabel} · {subject} {summary.total}명
          </p>
          <StatusSummary counts={summaryKnown ? summary.counts : null} showLate={showLate} />
          <p>
            결석 {summary.counts.결석}명 중 선택하지 않은 {summary.missing}명은 결석으로 저장됩니다.
          </p>
          <p className="text-sm text-dim">확정 후에도 수정할 수 있습니다.</p>
          <div className="flex gap-2">
            <button type="button" onClick={panel.closeDialog} className={`${secondaryButtonClass} flex-1`}>
              취소
            </button>
            <button type="button" onClick={panel.approve} className={`${primaryButtonClass} flex-1`}>
              출석 확정
            </button>
          </div>
        </div>
      </Sheet>
    </section>
  );
}
