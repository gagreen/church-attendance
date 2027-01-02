'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ClassStatisticsResult, StatisticsInitialContext } from '@/app/actions/statistics';
import type { TeacherStatisticsResult } from '@/app/actions/teacherStatistics';
import type { DashboardData } from '@/lib/statistics/dashboard';
import { TabBar } from '@/components/shared/TabBar';
import { useTerms } from '@/components/shared/terms';
import { DashboardScreen } from './DashboardScreen';
import { MonthlyStatisticsScreen } from './MonthlyStatisticsScreen';
import { TeacherStatisticsScreen } from './TeacherStatisticsScreen';

export type StatisticsView = 'dashboard' | 'month' | 'teacher';
type View = StatisticsView;

// 통계 화면 셸: 대시보드(기본) · 학생 통계 · 교사 통계 탭. 기본 탭이 아니면
// URL에 ?view=가 붙어 새로고침·공유해도 같은 탭이 유지된다(docs/screens/admin-dashboard.md).
export function StatisticsScreen({
  initialView,
  departmentName,
  monthlyInitialContext,
  monthlyInitialResult,
  teacherInitialResult,
  dashboardData,
}: {
  initialView: View;
  departmentName: string;
  monthlyInitialContext: StatisticsInitialContext;
  monthlyInitialResult: ClassStatisticsResult;
  teacherInitialResult: TeacherStatisticsResult | null; // null = 교사 탭을 쓰지 않는 부서
  dashboardData: DashboardData;
}) {
  const router = useRouter();
  const terms = useTerms();
  const [selectedView, setView] = useState<View>(initialView);
  const view = selectedView === 'teacher' && !teacherInitialResult ? 'dashboard' : selectedView;
  const tabs: { key: View; label: string }[] = [
    { key: 'dashboard', label: '대시보드' },
    { key: 'month', label: `${terms.student} 통계` },
    ...(teacherInitialResult ? [{ key: 'teacher' as const, label: `${terms.teacher} 통계` }] : []),
  ];

  function changeView(next: View) {
    setView(next);
    router.replace(next === 'dashboard' ? '/statistics' : `/statistics?view=${next}`, { scroll: false });
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-3xl px-3 pb-3.5 pt-4 md:px-4 md:pt-7 lg:max-w-6xl">
        <h1 className="mb-3.5 text-[28px] font-bold tracking-tight max-md:sr-only">통계</h1>
        <TabBar label="통계 보기" tabs={tabs} selected={view} onSelect={changeView} />
      </div>

      <div role="tabpanel" id={`panel-${view}`} aria-labelledby={`tab-${view}`} className="flex flex-1 flex-col">
        {view === 'dashboard' ? (
          <DashboardScreen data={dashboardData} onOpenMonthly={() => changeView('month')} />
        ) : view === 'teacher' && teacherInitialResult ? (
          <TeacherStatisticsScreen
            currentMonth={monthlyInitialContext.defaultMonth}
            departmentName={departmentName}
            initialResult={teacherInitialResult}
          />
        ) : (
          <MonthlyStatisticsScreen initialContext={monthlyInitialContext} initialResult={monthlyInitialResult} />
        )}
      </div>
    </div>
  );
}
