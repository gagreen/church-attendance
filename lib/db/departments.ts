import { createClient } from '@/lib/supabase/server';
import type { TablesUpdate } from '@/lib/database.types';
import { UserFacingError, assertAffected, isUniqueViolation, mentionsConstraint } from '@/lib/db/errors';

// 부서 탭(교회 관리자 전용). 쓰기 권한은 RLS(departments_insert)와 트리거(이름·순서·활성은 교회 관리자만)가 다시 강제한다.
export type DepartmentAdminRow = {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  activeMemberCount: number; // 활성 소속 행(사전 등록·교회 관리자 포함)
  losingAccessCount: number; // 이 부서를 끄면 앱에 들어올 수 없게 되는 계정 수
  activeClassCount: number;
};

export type ActiveMembership = {
  departmentId: string;
  teacherId: string | null;
  accountActive: boolean;
  isChurchAdmin: boolean;
};

// 부서를 끄면 접근을 잃는 계정: 연결된 활성 계정이고, 교회 관리자가 아니며, 다른 활성 부서에 활성 소속이 없다.
export function countLosingAccess(
  departmentId: string,
  memberships: ActiveMembership[],
  activeDepartmentIds: Set<string>
): number {
  return memberships.filter(
    (m) =>
      m.departmentId === departmentId &&
      m.teacherId !== null &&
      m.accountActive &&
      !m.isChurchAdmin &&
      !memberships.some(
        (o) => o.teacherId === m.teacherId && o.departmentId !== departmentId && activeDepartmentIds.has(o.departmentId)
      )
  ).length;
}

// 활성·비활성 부서 전체, 부서 순서(sort_order → 이름)대로.
export async function listDepartmentsForChurchAdmin(): Promise<DepartmentAdminRow[]> {
  const supabase = await createClient();
  const [departmentsRes, membersRes] = await Promise.all([
    supabase
      .from('departments')
      .select('id, name, sort_order, is_active, classes(is_active)')
      .order('sort_order')
      .order('name'),
    supabase
      .from('teacher_departments')
      .select('department_id, teacher_id, teachers(is_active, is_church_admin)')
      .eq('is_active', true),
  ]);
  if (departmentsRes.error) throw new Error(`departments 조회 실패: ${departmentsRes.error.message}`);
  if (membersRes.error) throw new Error(`teacher_departments 조회 실패: ${membersRes.error.message}`);

  const departments = departmentsRes.data ?? [];
  const memberships: ActiveMembership[] = (membersRes.data ?? []).map((m) => ({
    departmentId: m.department_id,
    teacherId: m.teacher_id,
    accountActive: m.teachers?.is_active ?? false,
    isChurchAdmin: m.teachers?.is_church_admin ?? false,
  }));
  const activeDepartmentIds = new Set(departments.filter((d) => d.is_active).map((d) => d.id));

  return departments.map((d) => ({
    id: d.id,
    name: d.name,
    sortOrder: d.sort_order,
    isActive: d.is_active,
    activeMemberCount: memberships.filter((m) => m.departmentId === d.id).length,
    losingAccessCount: countLosingAccess(d.id, memberships, activeDepartmentIds),
    activeClassCount: d.classes.filter((c) => c.is_active).length,
  }));
}

function departmentWriteError(error: { code?: string; message: string; details?: string | null }, what: string): Error {
  if (isUniqueViolation(error) && mentionsConstraint(error, 'departments_name_key')) {
    return new UserFacingError('같은 이름의 부서가 이미 있습니다.');
  }
  return new Error(`${what} 실패: ${error.message}`);
}

// 새 부서는 목록 맨 뒤에 둔다. 순서 결정과 추가는 DB 함수가 순서 잠금 안에서 한 번에 한다.
export async function insertDepartment(name: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('create_department', { p_name: name });
  if (error) throw departmentWriteError(error, 'create_department');
}

// 한 칸 위/아래. 현재 순서 읽기와 자리 교환을 DB 함수가 한 트랜잭션으로 처리한다.
export async function moveDepartmentRow(departmentId: string, direction: 'up' | 'down'): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('move_department', {
    p_department_id: departmentId,
    p_direction: direction === 'up' ? -1 : 1,
  });
  if (error) {
    if (error.message.includes('cannot_move')) throw new UserFacingError('더 옮길 수 없습니다. 새로고침해 주세요.');
    if (error.message.includes('department_not_found')) throw new UserFacingError('부서를 찾을 수 없습니다. 새로고침해 주세요.');
    throw new Error(`move_department 실패: ${error.message}`);
  }
}

export async function updateDepartmentRow(
  departmentId: string,
  patch: { name?: string; isActive?: boolean },
  updatedBy: string
): Promise<void> {
  const supabase = await createClient();
  const update: TablesUpdate<'departments'> = { updated_by: updatedBy };
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.isActive !== undefined) update.is_active = patch.isActive;

  const { data, error } = await supabase.from('departments').update(update).eq('id', departmentId).select('id');
  if (error) throw departmentWriteError(error, 'departments 수정');
  assertAffected(data, 'departments 수정');
}
