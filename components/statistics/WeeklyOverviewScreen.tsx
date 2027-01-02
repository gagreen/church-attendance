'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  addReviewReply,
  deleteReviewReply,
  getWeeklyOverview,
  type WeeklyOverview,
  type WeeklyOverviewInitialContext,
} from '@/app/actions/weeklyReview';
import type { TeacherRole } from '@/lib/db/teachers';
import { addDays, formatDateDotted, formatDateLabel, formatDateTimeLabel } from '@/lib/date';
import {
  replyAnchor,
  resolveWeeklyReportSelection,
  weeklyReportHref,
  type WeeklyOverviewParams,
} from '@/lib/statistics/weeklyReviewParams';
import { STATUS_ORDER } from '@/components/shared/AttendanceStatusRow';
import { ClassPicker } from '@/components/shared/ClassPicker';
import { StatusSummary } from '@/components/shared/StatusSummary';
import { useTerms } from '@/components/shared/terms';
import { useTutorial } from '@/components/shared/TutorialTour';
import { inputClass, primaryButtonClass, secondaryButtonClass, useToast } from '@/components/shared/ui';

const cardClass = 'rounded-card border border-edge bg-paper p-3.5 md:p-5';
const weekButtonClass =
  'grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-lg hover:bg-mint disabled:cursor-not-allowed disabled:opacity-30';

// 주간보고. 주와 반 선택은 주소에 두어 새로고침·뒤로 가기·링크 공유에도 그대로 열린다. 선택이 바뀌면 다시 조회하고,
// 조회한 결과가 지금 선택의 것일 때만 보여준다.
export function WeeklyOverviewScreen({
  initialContext,
  initialSelection,
  initialResult,
  role,
  showLate,
}: {
  initialContext: WeeklyOverviewInitialContext;
  initialSelection: WeeklyOverviewParams; // initialResult를 조회한 주와 반
  initialResult: WeeklyOverview;
  role: TeacherRole;
  showLate: boolean;
}) {
  const terms = useTerms();
  const toast = useToast();
  const tutorial = useTutorial({ role, screen: 'weekly-report', autoStart: false, showToast: toast.show });
  const searchParams = useSearchParams();
  const { classOptions, defaultWeekStart } = initialContext;
  const selection = resolveWeeklyReportSelection(
    { classId: searchParams.get('classId'), weekStart: searchParams.get('weekStart') },
    classOptions.map((c) => c.id),
    defaultWeekStart
  );
  const { classId, weekStart, invalid } = selection;
  const href = weeklyReportHref(selection);

  const [loaded, setLoaded] = useState({ href: weeklyReportHref(initialSelection), result: initialResult });
  const [failedHref, setFailedHref] = useState<string | null>(null);
  const [linkNotice, setLinkNotice] = useState(invalid);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [submittingReviewIds, setSubmittingReviewIds] = useState<Set<string>>(new Set());
  const [deletingReplyIds, setDeletingReplyIds] = useState<Set<string>>(new Set());
  const requestId = useRef(0);
  const loadedHref = useRef(loaded.href);
  const current = useRef<WeeklyOverviewParams>(selection); // 답글 처리 중에 주나 반을 옮겨도 지금 보는 선택을 다시 조회한다

  const load = useCallback((target: WeeklyOverviewParams) => {
    const myRequestId = ++requestId.current;
    const targetHref = weeklyReportHref(target);
    getWeeklyOverview({ classId: target.classId, weekStart: target.weekStart })
      .then((result) => {
        if (myRequestId !== requestId.current) return;
        loadedHref.current = targetHref;
        setLoaded({ href: targetHref, result });
        setFailedHref(null);
      })
      .catch((e) => {
        if (myRequestId !== requestId.current) return;
        console.error('주간보고 조회 실패:', e);
        setFailedHref(targetHref);
      });
  }, []);

  useEffect(() => {
    current.current = { classId, weekStart };
    if (loadedHref.current !== href) load({ classId, weekStart });
    else requestId.current++; // 되돌아온 선택의 결과가 이미 있으면 진행 중인 다른 조회는 버린다
  }, [href, classId, weekStart, load]);

  // 잘못된 링크는 기본 범위의 주소로 바꿔, 새로고침하거나 공유할 때 같은 안내가 되풀이되지 않게 한다.
  useEffect(() => {
    if (!invalid) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLinkNotice(true);
    window.history.replaceState(null, '', href);
  }, [invalid, href]);

  // 답글 링크로 들어오면 그 반의 입력란에서 바로 쓸 수 있게 한다. 링크가 잘못됐으면 다른 대상에 쓰지 않도록 초점을 주지 않는다.
  const initialFocus = useRef(invalid ? null : classId);
  useEffect(() => {
    const anchor = initialFocus.current && replyAnchor(initialFocus.current);
    if (!anchor || window.location.hash !== `#${anchor}`) return;
    const input = document.getElementById(anchor);
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: 'center' });
  }, []);

  function select(patch: Partial<WeeklyOverviewParams>) {
    const nextHref = weeklyReportHref({ classId, weekStart, ...patch });
    setLinkNotice(false);
    if (nextHref !== href) window.history.pushState(null, '', nextHref);
  }

  function handleReplySubmit(reviewId: string) {
    const body = (replyDrafts[reviewId] ?? '').trim();
    if (body === '' || submittingReviewIds.has(reviewId)) return;
    setSubmittingReviewIds((current) => new Set(current).add(reviewId));
    addReviewReply({ reviewId, body })
      .then((res) => {
        if (res.ok) {
          // 등록을 기다리는 동안 이어 쓴 내용은 남긴다.
          setReplyDrafts((current) => (current[reviewId]?.trim() === body ? { ...current, [reviewId]: '' } : current));
          load(current.current);
        } else {
          toast.show(res.error);
        }
      })
      .catch(() => toast.show('답글 등록에 실패했습니다. 다시 시도해 주세요.'))
      .finally(() =>
        setSubmittingReviewIds((current) => {
          const next = new Set(current);
          next.delete(reviewId);
          return next;
        })
      );
  }

  function handleReplyDelete(replyId: string) {
    if (!window.confirm('이 답글을 삭제할까요? 삭제한 답글은 되돌릴 수 없습니다.')) return;
    setDeletingReplyIds((current) => new Set(current).add(replyId));
    deleteReviewReply({ replyId })
      .then((res) => {
        if (res.ok) load(current.current);
        else toast.show(res.error);
      })
      .catch(() => toast.show('삭제에 실패했습니다. 다시 시도해 주세요.'))
      .finally(() =>
        setDeletingReplyIds((current) => {
          const next = new Set(current);
          next.delete(replyId);
          return next;
        })
      );
  }

  const failed = failedHref === href;
  const loading = !failed && loaded.href !== href;
  const cards = failed || loading ? [] : loaded.result.cards;
  const totals = Object.fromEntries(
    STATUS_ORDER.map((status) => [status, cards.reduce((sum, card) => sum + card.counts[status], 0)])
  ) as Record<(typeof STATUS_ORDER)[number], number>;

  return (
    <div className="mx-auto flex w-full max-w-page flex-1 flex-col gap-3.5 px-3 py-4 md:px-4 md:py-7 pc:px-6">
      <h1 className="text-[28px] font-bold tracking-tight max-md:sr-only">주간보고</h1>

      <div data-tour="filters" className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center rounded-[14px] border border-line bg-paper max-md:w-full max-md:justify-between">
          <button type="button" onClick={() => select({ weekStart: addDays(weekStart, -7) })} aria-label="이전 주" className={weekButtonClass}>
            ‹
          </button>
          <span aria-live="polite" className="px-1 font-semibold tabular-nums">
            {formatDateLabel(weekStart)} 주
          </span>
          <button
            type="button"
            onClick={() => select({ weekStart: addDays(weekStart, 7) })}
            disabled={weekStart >= defaultWeekStart}
            aria-label="다음 주"
            className={weekButtonClass}
          >
            ›
          </button>
        </div>
        <div className="flex min-w-0 flex-1 *:flex-1 md:max-w-72">
          <ClassPicker classOptions={classOptions} classId={classId} onChange={(next) => select({ classId: next })} />
        </div>
      </div>

      {linkNotice && (
        <p role="alert" className="rounded-2xl bg-missing p-3 text-sm">
          링크의 날짜가 올바르지 않거나 볼 수 없는 {terms.class}이어서 볼 수 있는 기본 범위로 열었습니다.
        </p>
      )}

      {failed && (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-edge bg-missing p-6 text-center">
          <p>주간보고를 불러오지 못했습니다.</p>
          <button
            type="button"
            onClick={() => {
              setFailedHref(null);
              load(selection);
            }}
            className={secondaryButtonClass}
          >
            다시 시도
          </button>
        </div>
      )}

      {loading && (
        <div role="status" aria-label="주간보고를 불러오는 중" className="grid gap-3.5 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-40 animate-pulse rounded-card bg-mint" />
          ))}
        </div>
      )}

      {!failed && !loading && cards.length === 0 && (
        <p className={`${cardClass} text-center text-dim`}>조회할 수 있는 {terms.class}이 없습니다.</p>
      )}

      {cards.length > 0 && (
        <>
          <section aria-labelledby="weekly-summary" className={`${cardClass} flex flex-col gap-3`}>
            <h2 id="weekly-summary" className="text-base font-semibold pc:text-lg">
              주간 현황
            </h2>
            <StatusSummary counts={totals} showLate={showLate} />
            <p className="text-sm text-dim">
              저장된 기록 기준 · 기록 {cards.reduce((sum, c) => sum + c.recordedStudents, 0)}/
              {cards.reduce((sum, c) => sum + c.activeStudents, 0)}명
            </p>
          </section>

          <ul className="grid items-start gap-3.5 md:grid-cols-2">
            {cards.map((card) => (
              <li key={card.classId} className={cardClass}>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold pc:text-lg">{card.className}</h2>
                  <span className="text-xs text-dim tabular-nums">
                    기록 {card.recordedStudents}/{card.activeStudents}명
                  </span>
                </div>
                <p className="mt-1 text-sm tabular-nums text-dim">
                  {STATUS_ORDER.filter((s) => s !== '지각' || showLate || card.counts.지각 > 0)
                    .map((s) => `${s} ${card.counts[s]}`)
                    .join(' · ')}
                </p>

                {card.absentNames.length > 0 && (
                  <p className="mt-1 text-sm text-[#b53f39] dark:text-danger">결석 {card.absentNames.join(', ')}</p>
                )}
                {card.lateNames.length > 0 && (
                  <p className="mt-1 text-sm text-[#9a5600] dark:text-ink">지각 {card.lateNames.join(', ')}</p>
                )}

                {card.comments.length > 0 && (
                  <div className="mt-3 text-sm">
                    <h3 className="font-semibold">코멘트</h3>
                    <ul className="mt-0.5 flex flex-col gap-0.5">
                      {card.comments.map((c, i) => (
                        <li key={i}>
                          · {c.date !== weekStart ? `${formatDateDotted(c.date)} ` : ''}
                          {c.studentName} ({c.status}) {c.comment}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div data-tour="review" className="mt-3 border-t border-edge pt-3">
                  <h3 className="text-sm font-semibold">
                    총평
                    {card.review.lastModifiedByName && (
                      <span className="font-normal text-dim"> · {card.review.lastModifiedByName} 수정</span>
                    )}
                  </h3>
                  {card.review.body ? (
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm">{card.review.body}</p>
                  ) : (
                    <p className="mt-1 text-sm text-dim">총평이 아직 없습니다.</p>
                  )}
                </div>

                {card.review.replies.length > 0 && (
                  <div className="mt-3 border-t border-edge pt-3">
                    <h3 className="text-sm font-semibold">교역자 답글</h3>
                    <ul className="mt-1 flex flex-col gap-1.5">
                      {card.review.replies.map((r) => (
                        <li key={r.id} className="text-sm">
                          <p className="whitespace-pre-wrap break-words">{r.body}</p>
                          <p className="mt-0.5 flex items-center gap-2 text-xs text-dim">
                            {r.authorName} · {formatDateTimeLabel(r.createdAt)}
                            {r.mine && (
                              <button
                                type="button"
                                onClick={() => handleReplyDelete(r.id)}
                                disabled={deletingReplyIds.has(r.id)}
                                className="min-h-11 min-w-11 text-dim hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:text-red-400"
                              >
                                {deletingReplyIds.has(r.id) ? '삭제 중…' : '삭제'}
                              </button>
                            )}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {role === 'pastor' && card.review.reviewId && card.review.body && (
                  <ReplyForm
                    id={replyAnchor(card.classId)}
                    label={`${card.className} 답글`}
                    value={replyDrafts[card.review.reviewId] ?? ''}
                    submitting={submittingReviewIds.has(card.review.reviewId)}
                    onChange={(body) => setReplyDrafts((current) => ({ ...current, [card.review.reviewId!]: body }))}
                    onSubmit={() => handleReplySubmit(card.review.reviewId!)}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {toast.node}
      {tutorial.node}
    </div>
  );
}

function ReplyForm({
  id,
  label,
  value,
  submitting,
  onChange,
  onSubmit,
}: {
  id: string;
  label: string;
  value: string;
  submitting: boolean;
  onChange: (body: string) => void;
  onSubmit: () => void;
}) {
  return (
    <div data-tour="reply" className="mt-3 flex flex-col gap-2 border-t border-edge pt-3">
      <textarea
        id={id}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="답글을 입력하세요"
        maxLength={2000}
        rows={3}
        className={`${inputClass} resize-y`}
      />
      <button type="button" onClick={onSubmit} disabled={submitting || value.trim() === ''} className={`${primaryButtonClass} self-end`}>
        {submitting ? '등록 중…' : '답글 등록'}
      </button>
    </div>
  );
}
