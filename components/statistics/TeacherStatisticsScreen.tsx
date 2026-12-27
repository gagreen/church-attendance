'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { getTeacherStatistics, type TeacherStatisticsResult } from '@/app/actions/teacherStatistics';
import { useTerms } from '@/components/shared/terms';
import { addMonths, formatMonthLabel } from '@/lib/date';
import { CountsLine, formatRate } from './MonthlyStatisticsScreen';

type LoadState = 'loading' | 'ready' | 'error';

// 통계 > 교사 서브 탭. 현재 부서 교사의 월간 출석률이며, 이름을 누르면 출석 이력으로 간다.
export function TeacherStatisticsScreen({
  currentMonth,
  initialResult,
}: {
  currentMonth: string;
  initialResult: TeacherStatisticsResult;
}) {
  const terms = useTerms();
  const [month, setMonth] = useState(currentMonth);
  const [result, setResult] = useState(initialResult);
  const [loadState, setLoadState] = useState<LoadState>('ready');
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const requestId = useRef(0);

  function changeMonth(nextMonth: string) {
    const myRequestId = ++requestId.current;
    setMonth(nextMonth);
    setLoadState('loading');
    getTeacherStatistics({ month: nextMonth })
      .then((data) => {
        if (myRequestId !== requestId.current) return;
        setResult(data);
        setLoadState('ready');
      })
      .catch((e) => {
        if (myRequestId !== requestId.current) return;
        console.error('교사 통계 조회 실패:', e);
        setLoadState('error');
      });
  }

  async function handleExport() {
    setExporting(true);
    setExportFailed(false);
    try {
      const res = await fetch(`/statistics/export/teachers?month=${month}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `${terms.teacher}출석통계_${month}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('교사 통계 엑셀 내보내기 실패:', e);
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  }

  const { summary, teachers } = result;

  return (
    <div className="flex flex-1 flex-col">
      <div className="sticky top-0 z-10 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-end gap-0.5 px-4 py-2">
          <button
            type="button"
            onClick={() => changeMonth(addMonths(month, -1))}
            aria-label="이전 달"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            ‹
          </button>
          <span className="px-2 text-base font-semibold tabular-nums">{formatMonthLabel(month)}</span>
          <button
            type="button"
            onClick={() => changeMonth(addMonths(month, 1))}
            disabled={month >= currentMonth}
            aria-label="다음 달"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-lg hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-zinc-800"
          >
            ›
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-3">
        {loadState === 'error' ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-6 text-center text-sm text-red-700 dark:border-red-950/40 dark:bg-red-950/20 dark:text-red-300">
            <p>{terms.teacher} 통계를 불러오지 못했습니다.</p>
            <button
              type="button"
              onClick={() => changeMonth(month)}
              className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-medium hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-950/40"
            >
              다시 시도
            </button>
          </div>
        ) : (
          <div className={loadState === 'loading' ? 'opacity-60' : ''}>
            <p className="mb-3 text-sm font-semibold tabular-nums">
              부서 전체 출석률 {formatRate(summary.presentRate)}
              <span className="ml-1.5 text-xs font-normal text-zinc-500">
                (기록 {summary.recordedCount}/{summary.expectedSlots})
              </span>
            </p>

            {teachers.length === 0 ? (
              <p className="py-6 text-center text-sm text-zinc-400">{terms.teacher}가 없습니다.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-zinc-200 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {teachers.map((t) => (
                  <li key={t.memberId}>
                    <Link
                      href={`/teachers/${t.memberId}`}
                      className="flex flex-col gap-0.5 px-3 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 text-sm font-medium">
                          {t.teacherName}
                          <span className="ml-1.5 text-xs font-normal text-zinc-500">
                            {t.classNames.join(', ') || `담당 ${terms.class} 없음`}
                            {t.isPending && ' · 로그인 전'}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">{formatRate(t.presentRate)}</span>
                      </div>
                      <p className="text-xs text-zinc-500">
                        <CountsLine counts={t.counts} />
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || loadState !== 'ready'}
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {exporting ? '만드는 중…' : '엑셀로 내보내기'}
          </button>
          {exportFailed && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              엑셀 내보내기에 실패했습니다. 다시 시도해 주세요.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
