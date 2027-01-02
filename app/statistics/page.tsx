import { redirect } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { getClassStatistics, getStatisticsInitialContext } from '@/app/actions/statistics';
import { getTeacherStatistics } from '@/app/actions/teacherStatistics';
import { AppHeader } from '@/components/layout/AppHeader';
import { TermsProvider } from '@/components/shared/terms';
import { StatisticsScreen, type StatisticsView } from '@/components/statistics/StatisticsScreen';
import { getDashboardData } from '@/app/actions/dashboard';

export default async function StatisticsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const teacher = await requireTeacher();
  const { view } = await searchParams;
  if (view === 'week') redirect('/weekly-report'); // 주간보고가 통계 탭이던 때의 주소

  const { showTeacherAttendance, termPreset } = teacher.department;
  const initialView: StatisticsView =
    view === 'month' || (view === 'teacher' && showTeacherAttendance) ? view : 'dashboard';

  const monthlyInitialContext = await getStatisticsInitialContext();
  const [monthlyInitialResult, teacherInitialResult, dashboardData] = await Promise.all([
    getClassStatistics({ classId: 'all', month: monthlyInitialContext.defaultMonth }),
    showTeacherAttendance ? getTeacherStatistics({ month: monthlyInitialContext.defaultMonth }) : null,
    getDashboardData(),
  ]);

  return (
    <main className="flex flex-1 flex-col">
      <AppHeader teacher={teacher} current="statistics" />
      <TermsProvider preset={termPreset}>
        <StatisticsScreen
          initialView={initialView}
          departmentName={teacher.department.name}
          monthlyInitialContext={monthlyInitialContext}
          monthlyInitialResult={monthlyInitialResult}
          teacherInitialResult={teacherInitialResult}
          dashboardData={dashboardData}
        />
      </TermsProvider>
    </main>
  );
}
