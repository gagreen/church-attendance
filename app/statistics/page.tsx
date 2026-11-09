import { requireTeacher } from '@/lib/auth';
import { getClassStatistics, getStatisticsInitialContext } from '@/app/actions/statistics';
import { getWeeklyOverview, getWeeklyOverviewInitialContext } from '@/app/actions/weeklyReview';
import { AppHeader } from '@/components/AppHeader';
import { StatisticsScreen, type StatisticsView } from '@/components/statistics/StatisticsScreen';
import { todayInKST } from '@/lib/date';
import { buildMockDashboardData } from '@/lib/dashboardMock';

export default async function StatisticsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const teacher = await requireTeacher();
  const { view } = await searchParams;
  const isAdmin = teacher.role === 'admin';
  // 대시보드는 관리자 전용 — 관리자가 아니면 ?view=dashboard로 들어와도 주별을 연다.
  const initialView: StatisticsView =
    view === 'month' || view === 'week' ? view : isAdmin ? 'dashboard' : 'week';

  const [monthlyInitialContext, weeklyInitialContext] = await Promise.all([
    getStatisticsInitialContext(),
    getWeeklyOverviewInitialContext(),
  ]);
  const [monthlyInitialResult, weeklyInitialResult] = await Promise.all([
    getClassStatistics({ classId: 'all', month: monthlyInitialContext.defaultMonth }),
    getWeeklyOverview({ classId: 'all', weekStart: weeklyInitialContext.defaultWeekStart }),
  ]);

  return (
    <main className="flex flex-1 flex-col">
      <AppHeader teacher={teacher} current="statistics" wide />
      <StatisticsScreen
        initialView={initialView}
        monthlyInitialContext={monthlyInitialContext}
        monthlyInitialResult={monthlyInitialResult}
        weeklyInitialContext={weeklyInitialContext}
        weeklyInitialResult={weeklyInitialResult}
        isPastor={teacher.role === 'pastor'}
        dashboardData={
          isAdmin
            ? buildMockDashboardData(todayInKST(), monthlyInitialContext.defaultMonth, monthlyInitialResult.classes)
            : null
        }
      />
    </main>
  );
}
