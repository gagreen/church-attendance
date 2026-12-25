import { createClient } from '@/lib/supabase/server';
import { recentMonths, recentSundays, type DashboardData, type TrendPoint } from '@/lib/statistics/dashboard';
import { listClassStats } from '@/lib/db/statistics';

type TrendRow = {
  bucket: string;
  class_id: string | null;
  class_name: string | null;
  active_students: number;
  recorded_count: number;
  present_people: number;
  present_rate: number | null;
};

// 집계·출석률은 DB 함수 attendance_trend가 계산한다. 반별 행 + 합계 행(class_id null)이 함께 온다.
async function listTrend(from: string, to: string, unit: 'week' | 'month', departmentId: string): Promise<TrendRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('attendance_trend', {
    p_from: from,
    p_to: to,
    p_unit: unit,
    p_department_id: departmentId,
  });
  if (error) throw new Error(`attendance_trend 조회 실패: ${error.message}`);
  return (data ?? []) as TrendRow[];
}

function totals(rows: TrendRow[]): TrendPoint[] {
  return rows
    .filter((r) => r.class_id === null)
    .map((r) => ({
      bucket: r.bucket,
      presentPeople: r.present_people,
      activeStudents: r.active_students,
      recordedCount: r.recorded_count,
      presentRate: r.present_rate,
    }));
}

// today: YYYY-MM-DD, month: YYYY-MM (둘 다 KST 기준).
export async function getDashboardData(today: string, month: string, departmentId: string): Promise<DashboardData> {
  const sundays = recentSundays(today);
  const months = recentMonths(month);
  const asOf = sundays.at(-1)!;

  const [weekRows, monthRows, classes] = await Promise.all([
    listTrend(sundays[0], asOf, 'week', departmentId),
    listTrend(months[0], months.at(-1)!, 'month', departmentId),
    listClassStats(month, departmentId),
  ]);

  return {
    asOf,
    weekly: totals(weekRows),
    monthly: totals(monthRows),
    thisWeekByClass: weekRows
      .filter((r) => r.bucket === asOf && r.class_id !== null)
      .map((r) => ({
        classId: r.class_id!,
        className: r.class_name ?? '',
        recordedCount: r.recorded_count,
        activeStudents: r.active_students,
      }))
      .sort((a, b) => a.className.localeCompare(b.className, 'ko')),
    classes,
  };
}
