import { requireTeacher } from '@/lib/auth';
import { getClassStatistics, getStatisticsInitialContext } from '@/app/actions/statistics';
import { getTeacherStatistics } from '@/app/actions/teacherStatistics';
import { getWeeklyOverview, getWeeklyOverviewInitialContext } from '@/app/actions/weeklyReview';
import { AppHeader } from '@/components/layout/AppHeader';
import { StatisticsScreen, type StatisticsView } from '@/components/statistics/StatisticsScreen';
import { getDashboardData } from '@/app/actions/dashboard';

export default async function StatisticsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const teacher = await requireTeacher();
  const { view } = await searchParams;
  const initialView: StatisticsView =
    view === 'month' || view === 'week' || view === 'teacher' ? view : 'dashboard';

  const [monthlyInitialContext, weeklyInitialContext] = await Promise.all([
    getStatisticsInitialContext(),
    getWeeklyOverviewInitialContext(),
  ]);
  const [monthlyInitialResult, weeklyInitialResult, teacherInitialResult, dashboardData] = await Promise.all([
    getClassStatistics({ classId: 'all', month: monthlyInitialContext.defaultMonth }),
    getWeeklyOverview({ classId: 'all', weekStart: weeklyInitialContext.defaultWeekStart }),
    getTeacherStatistics({ month: monthlyInitialContext.defaultMonth }),
    getDashboardData(),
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
        teacherInitialResult={teacherInitialResult}
        isPastor={teacher.role === 'pastor'}
        dashboardData={dashboardData}
      />
    </main>
  );
}
