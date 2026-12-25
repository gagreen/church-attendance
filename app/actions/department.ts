'use server';

import { cookies } from 'next/headers';
import { requireTeacher } from '@/lib/auth';
import type { SaveResult } from '@/lib/actionResult';
import { DEPARTMENT_COOKIE } from '@/lib/auth/departmentSelection';

// 헤더 부서 선택. 이용 가능한 부서만 쿠키에 저장한다(다음 요청부터 getAccess가 다시 검증).
export async function selectDepartment(params: { departmentId: string }): Promise<SaveResult> {
  const teacher = await requireTeacher();
  if (!teacher.memberships.some((m) => m.department.id === params.departmentId)) {
    return { ok: false, error: '선택할 수 없는 부서입니다.' };
  }

  (await cookies()).set(DEPARTMENT_COOKIE, params.departmentId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 365,
  });
  return { ok: true };
}
