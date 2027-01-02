'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { getTeacherDetail, type TeacherDetailResult } from '@/app/actions/teacherStatistics';
import { STATUS_STYLE } from '@/components/shared/AttendanceStatusRow';
import { useTerms } from '@/components/shared/terms';
import { formatDateLabel } from '@/lib/date';

type LoadState = 'loading' | 'ready' | 'error';

// 교사 출석 이력(읽기 전용). 수정은 출석 입력 화면의 교사 탭에서 날짜를 골라서 한다.
export function TeacherDetailScreen({ memberId, initialDetail }: { memberId: string; initialDetail: TeacherDetailResult }) {
  const terms = useTerms();
  const [detail, setDetail] = useState(initialDetail);
  const [year, setYear] = useState(initialDetail.availableYears[0]);
  const [loadState, setLoadState] = useState<LoadState>('ready');
  const requestId = useRef(0);

  function changeYear(nextYear: number) {
    const myRequestId = ++requestId.current;
    setYear(nextYear);
    setLoadState('loading');
    getTeacherDetail({ memberId, year: nextYear })
      .then((result) => {
        if (myRequestId !== requestId.current) return;
        if (result) setDetail(result);
        setLoadState(result ? 'ready' : 'error');
      })
      .catch((e) => {
        if (myRequestId !== requestId.current) return;
        console.error('교사 출석 이력 조회 실패:', e);
        setLoadState('error');
      });
  }

  const { teacher, summary, history } = detail;

  return (
    <main className="flex flex-1 flex-col">
      <header className="border-b border-edge">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3">
          <Link
            href="/statistics?view=teacher"
            aria-label="뒤로가기"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-lg hover:bg-mint"
          >
            ←
          </Link>
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-base font-semibold">
              <span className="truncate">{teacher.name}</span>
              {teacher.isPending && (
                <span className="shrink-0 rounded-full bg-edge px-2 py-0.5 text-xs font-normal text-dim">
                  로그인 전
                </span>
              )}
            </p>
            <p className="text-xs text-dim">{teacher.classNames.join(', ') || `담당 ${terms.class} 없음`}</p>
          </div>
        </div>
      </header>

      <section className="mx-auto w-full max-w-3xl flex-1 px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <h1 className="text-sm font-semibold">출석 이력</h1>
          <select
            aria-label="연도"
            value={year}
            onChange={(e) => changeYear(Number(e.target.value))}
            className="min-h-11 rounded-lg border border-line bg-paper px-2 py-1 text-sm font-medium"
          >
            {detail.availableYears.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>
        </div>

        {loadState === 'error' ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-6 text-center text-sm text-red-700 dark:border-red-950/40 dark:bg-red-950/20 dark:text-red-300">
            <p>출석 이력을 불러오지 못했습니다.</p>
            <button
              type="button"
              onClick={() => changeYear(year)}
              className="min-h-11 rounded-lg border border-red-300 px-3 py-1.5 text-sm font-medium hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-950/40"
            >
              다시 시도
            </button>
          </div>
        ) : (
          <div className={loadState === 'loading' ? 'opacity-60' : ''}>
            <p className="mb-3 text-xs text-dim">
              출석 {summary.출석}
              {(detail.showLateButton || summary.지각 > 0) && <> · 지각 {summary.지각}</>} · 결석 {summary.결석} · 공예배{' '}
              {summary.공예배}
            </p>

            {history.length === 0 ? (
              <p className="py-8 text-center text-sm text-dim">{year}년 기록이 없습니다.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-edge rounded-xl border border-edge">
                {history.map((row) => (
                  <li key={row.date} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                    <span className="w-28 shrink-0 tabular-nums">{formatDateLabel(row.date)}</span>
                    <span className={`shrink-0 rounded-md border px-2 text-xs leading-5 ${STATUS_STYLE[row.status].fill}`}>
                      {row.status}
                    </span>
                    {row.comment && (
                      <span className="min-w-0 whitespace-pre-wrap break-words text-dim">{row.comment}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
