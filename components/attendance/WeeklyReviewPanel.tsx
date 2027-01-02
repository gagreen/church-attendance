'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getClassReview, saveClassReview, type ClassReview } from '@/app/actions/weeklyReview';
import { useTerms } from '@/components/shared/terms';
import { inputClass, secondaryButtonClass } from '@/components/shared/ui';
import { formatDateLabel, formatDateTimeLabel, sundayOfWeek } from '@/lib/date';
import { replyAnchor, weeklyReportHref } from '@/lib/statistics/weeklyReviewParams';

const REVIEW_DEBOUNCE_MS = 800;
const BODY_MAX_LENGTH = 3000;
const COUNTER_THRESHOLD = 2700; // 한도(3000)에 가까워지면 글자 수 카운터를 보여준다.

type LoadState = 'loading' | 'ready' | 'error';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

// 저장을 기다리는 동안 더 입력한 내용까지 이어서 저장한다. 하나라도 실패하면 false.
async function saveUntilClean(readUnsaved: () => string | undefined, save: (body: string) => Promise<boolean>): Promise<boolean> {
  for (let body = readUnsaved(); body !== undefined; body = readUnsaved()) {
    if (!(await save(body))) return false;
  }
  return true;
}

// 출석 입력 화면(학생 탭, 반 하나 선택 시)의 반별 주간 총평.
// 입력하면 출석과 별개로 자동 저장한다. drafts에는 저장이 확인되지 않은 본문을 반·주별로 두어, 저장에 실패해도
// 반·주·탭을 바꿨다가 돌아오면 이어서 저장할 수 있게 한다.
export function WeeklyReviewPanel({
  classId,
  className,
  date,
  readOnly, // 교역자: 총평은 읽기만, 답글도 이 화면에서는 읽기 전용 목록만
  drafts,
  showToast,
}: {
  classId: string;
  className: string;
  date: string;
  readOnly: boolean;
  drafts: Map<string, string>;
  showToast: (message: string) => void;
}) {
  const terms = useTerms();
  const router = useRouter();
  const weekStart = sundayOfWeek(date);
  const reviewKey = `${classId}|${weekStart}`;
  const [review, setReview] = useState<ClassReview | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [draft, setDraft] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [repliesOpen, setRepliesOpen] = useState(false);
  const [openingReport, setOpeningReport] = useState(false);
  const requestId = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentKey = useRef<string | null>(null); // 지금 보이는 총평. 늦게 온 저장 응답이 다른 총평을 바꾸지 않게 비교한다

  const load = useCallback(() => {
    const myRequestId = ++requestId.current;
    setLoadState('loading');
    setRepliesOpen(false);
    getClassReview({ classId, date: weekStart })
      .then((data) => {
        if (myRequestId !== requestId.current) return;
        const unsaved = drafts.get(reviewKey);
        setReview(data);
        setDraft(unsaved ?? data.body);
        setSaveState(unsaved === undefined ? 'idle' : 'error');
        setLoadState('ready');
      })
      .catch((e) => {
        if (myRequestId !== requestId.current) return;
        console.error('총평 조회 실패:', e);
        setLoadState('error');
      });
  }, [classId, weekStart, reviewKey, drafts]);

  const save = useCallback(
    async (body: string): Promise<boolean> => {
      const result = await saveClassReview({ classId, date: weekStart, body }).catch((e) => {
        console.error('총평 저장 실패:', e);
        return { ok: false as const };
      });
      // 응답을 기다리는 동안 더 입력했으면 그 내용은 아직 저장되지 않은 것이므로 남긴다.
      const latest = drafts.get(reviewKey) === body;
      if (result.ok && latest) drafts.delete(reviewKey);

      if (currentKey.current !== reviewKey) {
        if (!result.ok) showToast(`${className} 총평을 저장하지 못했습니다. 그 총평을 다시 열면 이어서 저장할 수 있습니다.`);
        return result.ok;
      }
      if (result.ok) {
        const { lastModifiedByName, lastModifiedAt } = result;
        setReview((current) => current && { ...current, lastModifiedByName, lastModifiedAt });
      }
      if (latest) setSaveState(result.ok ? 'saved' : 'error');
      return result.ok;
    },
    [classId, weekStart, reviewKey, className, drafts, showToast]
  );

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  // 반/주가 바뀌거나 화면을 벗어날 때: 저장이 확인되지 않은 입력이 있으면 먼저 저장하고, 새 총평을 불러온다.
  useEffect(() => {
    currentKey.current = reviewKey;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    return () => {
      currentKey.current = null;
      clearTimer();
      const unsaved = drafts.get(reviewKey);
      if (unsaved !== undefined) void save(unsaved);
    };
  }, [reviewKey, load, save, clearTimer, drafts]);

  function commitNow(value: string) {
    clearTimer();
    setSaveState('saving');
    void save(value);
  }

  function scheduleCommit(value: string) {
    setDraft(value);
    drafts.set(reviewKey, value);
    setSaveState('saving');
    clearTimer();
    timerRef.current = setTimeout(() => commitNow(value), REVIEW_DEBOUNCE_MS);
  }

  const reportHref = weeklyReportHref({ classId, weekStart });

  // 저장이 확인되지 않은 총평이 있으면 저장된 뒤에 이동한다. 실패하면 입력을 둔 채 이 화면에 남는다.
  async function openReport(e: MouseEvent) {
    if (!drafts.has(reviewKey)) return;
    e.preventDefault();
    if (openingReport) return;
    setOpeningReport(true);

    clearTimer();
    setSaveState('saving');
    const saved = await saveUntilClean(() => (currentKey.current === reviewKey ? drafts.get(reviewKey) : undefined), save);
    setOpeningReport(false);
    if (currentKey.current !== reviewKey) return;
    if (saved) router.push(reportHref);
    else showToast('총평을 저장하지 못해 이동하지 않았습니다. 다시 시도해 주세요.');
  }

  return (
    <section data-tour="review" className="rounded-card border border-edge bg-paper p-3.5 md:p-5">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-base font-semibold pc:text-lg">
          이번 주 총평 · {className}
          <span className="ml-1.5 text-sm font-normal text-dim">{formatDateLabel(weekStart)} 주</span>
        </h2>
        <Link
          href={reportHref}
          onClick={openReport}
          aria-disabled={openingReport}
          className={`${secondaryButtonClass} inline-flex shrink-0 items-center`}
        >
          {openingReport ? '저장 중…' : '주간보고 보기'}
        </Link>
      </div>

      {loadState === 'loading' && <div className="mt-2 h-24 animate-pulse rounded-lg bg-mint" />}

      {loadState === 'error' && (
        <div className="mt-2 flex items-center justify-between gap-2 text-sm text-red-700 dark:text-red-300">
          <span>총평을 불러오지 못했습니다.</span>
          <button
            type="button"
            onClick={load}
            className="min-h-11 shrink-0 rounded-lg border border-red-300 px-2.5 py-1 text-xs font-medium hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-950/40"
          >
            다시 시도
          </button>
        </div>
      )}

      {loadState === 'ready' && review && (
        <>
          {readOnly ? (
            <>
              <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-mint/50 p-2.5 text-sm">
                {review.body || <span className="text-dim">총평이 아직 없습니다.</span>}
              </p>
              {/* 빈 총평에는 답글을 달 수 없다. */}
              {review.body && (
                <Link
                  href={`${reportHref}#${replyAnchor(classId)}`}
                  className={`${secondaryButtonClass} mt-2 inline-flex items-center`}
                >
                  답글 작성하기
                </Link>
              )}
            </>
          ) : (
            <>
              <textarea
                aria-label={`${className} 이번 주 총평`}
                value={draft}
                maxLength={BODY_MAX_LENGTH}
                onChange={(e) => scheduleCommit(e.target.value)}
                onBlur={(e) => timerRef.current && commitNow(e.target.value)}
                placeholder={`공과 / ${terms.class}모임 / 기도제목`}
                rows={5}
                className={`${inputClass} mt-2 resize-y`}
              />
              <div className="mt-1 flex items-center justify-between text-xs text-dim">
                <span role="status">
                  {saveState === 'idle' && '입력하면 자동 저장됩니다.'}
                  {saveState === 'saving' && '저장 중…'}
                  {saveState === 'saved' && review.lastModifiedByName && review.lastModifiedAt && (
                    <>
                      저장됨 · 마지막 수정 {review.lastModifiedByName} {formatDateTimeLabel(review.lastModifiedAt)}
                    </>
                  )}
                  {saveState === 'error' && (
                    <button type="button" onClick={() => commitNow(draft)} className="min-h-11 font-semibold text-danger underline">
                      총평 저장 실패 · 다시 시도
                    </button>
                  )}
                </span>
                {draft.length >= COUNTER_THRESHOLD && (
                  <span>
                    {draft.length}/{BODY_MAX_LENGTH}
                  </span>
                )}
              </div>
            </>
          )}

          {review.replies.length > 0 && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setRepliesOpen((v) => !v)}
                aria-expanded={repliesOpen}
                className="min-h-11 text-sm font-medium text-dim hover:text-ink"
              >
                {repliesOpen ? '▾' : '▸'} 교역자 답글 {review.replies.length}
              </button>
              {repliesOpen && (
                <ul className="mt-1.5 flex flex-col gap-1.5">
                  {review.replies.map((r) => (
                    <li key={r.id} className="rounded-lg bg-mint/50 p-2 text-sm">
                      <p className="whitespace-pre-wrap break-words">{r.body}</p>
                      <p className="mt-0.5 text-xs text-dim">
                        {r.authorName} · {formatDateTimeLabel(r.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
