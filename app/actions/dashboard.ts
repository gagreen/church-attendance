'use server';

import { requireAdmin } from '@/lib/auth';
import type { DashboardData } from '@/lib/dashboard';
import { getDashboardData as queryDashboardData } from '@/lib/db/dashboard';
import { currentMonthInKST, todayInKST } from '@/lib/date';

// 대시보드는 관리자 전용. 기준일은 항상 오늘(KST)이라 인자를 받지 않는다.
export async function getDashboardData(): Promise<DashboardData> {
  const admin = await requireAdmin();
  return queryDashboardData(todayInKST(), currentMonthInKST(), admin.department.id);
}
