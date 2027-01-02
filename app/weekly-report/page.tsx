import type { Metadata } from 'next';
import { requireTeacher } from '@/lib/auth';
import { getWeeklyOverview, getWeeklyOverviewInitialContext } from '@/app/actions/weeklyReview';
import { AppHeader } from '@/components/layout/AppHeader';
import { TermsProvider } from '@/components/shared/terms';
import { WeeklyOverviewScreen } from '@/components/statistics/WeeklyOverviewScreen';
import { resolveWeeklyReportSelection } from '@/lib/statistics/weeklyReviewParams';

export const metadata: Metadata = { title: '주간보고 · 교회 출석 관리' };

export default async function WeeklyReportPage({ searchParams }: PageProps<'/weekly-report'>) {
  const teacher = await requireTeacher();
  const [query, initialContext] = await Promise.all([searchParams, getWeeklyOverviewInitialContext()]);

  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const { classId, weekStart } = resolveWeeklyReportSelection(
    { classId: first(query.classId), weekStart: first(query.weekStart) },
    initialContext.classOptions.map((c) => c.id),
    initialContext.defaultWeekStart
  );
  const initialResult = await getWeeklyOverview({ classId, weekStart });

  return (
    <main className="flex flex-1 flex-col">
      <AppHeader teacher={teacher} current="weekly-report" />
      <TermsProvider preset={teacher.department.termPreset}>
        {/* 부서가 바뀌면(다른 탭의 부서 전환 뒤 재렌더) 새 부서의 반과 기록으로 다시 시작한다 */}
        <WeeklyOverviewScreen
          key={teacher.department.id}
          initialContext={initialContext}
          initialSelection={{ classId, weekStart }}
          initialResult={initialResult}
          isPastor={teacher.role === 'pastor'}
          showLate={teacher.department.showLateButton}
        />
      </TermsProvider>
    </main>
  );
}
