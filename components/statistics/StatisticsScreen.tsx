'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ClassStatisticsResult, StatisticsInitialContext } from '@/app/actions/statistics';
import type { WeeklyOverview, WeeklyOverviewInitialContext } from '@/app/actions/weeklyReview';
import type { DashboardData } from '@/lib/dashboard';
import { DashboardScreen } from './DashboardScreen';
import { MonthlyStatisticsScreen } from './MonthlyStatisticsScreen';
import { WeeklyOverviewScreen } from './WeeklyOverviewScreen';

export type StatisticsView = 'dashboard' | 'week' | 'month';
type View = StatisticsView;

const TABS: { value: View; label: string }[] = [
  { value: 'dashboard', label: '대시보드' },
  { value: 'week', label: '주별' },
  { value: 'month', label: '월별' },
];

// 통계 화면 셸: 대시보드(관리자 전용·관리자 기본) · 주별 모아보기(그 외 기본) · 월별 서브 탭. 기본 탭이 아니면
// URL에 ?view=가 붙어 새로고침·공유해도 같은 탭이 유지된다(docs/screens/weekly-review.md, admin-dashboard.md).
export function StatisticsScreen({
  initialView,
  monthlyInitialContext,
  monthlyInitialResult,
  weeklyInitialContext,
  weeklyInitialResult,
  isPastor,
  dashboardData,
}: {
  initialView: View;
  monthlyInitialContext: StatisticsInitialContext;
  monthlyInitialResult: ClassStatisticsResult;
  weeklyInitialContext: WeeklyOverviewInitialContext;
  weeklyInitialResult: WeeklyOverview;
  isPastor: boolean;
  dashboardData: DashboardData | null; // 관리자일 때만 채워진다
}) {
  const router = useRouter();
  const [view, setView] = useState<View>(initialView);

  function changeView(next: View) {
    setView(next);
    const defaultView: View = dashboardData ? 'dashboard' : 'week';
    router.replace(next === defaultView ? '/statistics' : `/statistics?view=${next}`, { scroll: false });
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-3xl gap-1 px-4 pt-2 lg:max-w-6xl" role="tablist" aria-label="통계 보기">
        {TABS.filter((t) => t.value !== 'dashboard' || dashboardData).map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={view === t.value}
            onClick={() => changeView(t.value)}
            className={`h-9 flex-1 rounded-lg text-sm font-medium transition sm:flex-none sm:px-6 ${
              view === t.value
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {view === 'dashboard' && dashboardData ? (
        <DashboardScreen data={dashboardData} onOpenMonthly={() => changeView('month')} />
      ) : view === 'week' ? (
        <WeeklyOverviewScreen initialContext={weeklyInitialContext} initialResult={weeklyInitialResult} isPastor={isPastor} />
      ) : (
        <MonthlyStatisticsScreen initialContext={monthlyInitialContext} initialResult={monthlyInitialResult} />
      )}
    </div>
  );
}
