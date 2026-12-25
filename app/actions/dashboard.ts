'use server';

import { requireTeacher } from '@/lib/auth';
import type { DashboardData } from '@/lib/statistics/dashboard';
import { getDashboardData as queryDashboardData } from '@/lib/db/dashboard';
import { currentMonthInKST, todayInKST } from '@/lib/date';

// 모든 역할이 본다. 집계 함수가 security invoker라 반 범위는 RLS(can_view_class)를 따른다.
// 기준일은 항상 오늘(KST)이라 인자를 받지 않는다.
export async function getDashboardData(): Promise<DashboardData> {
  const teacher = await requireTeacher();
  return queryDashboardData(todayInKST(), currentMonthInKST(), teacher.department.id);
}
