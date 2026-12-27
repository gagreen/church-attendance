import { createClient } from '@/lib/supabase/server';
import type { TablesUpdate } from '@/lib/database.types';
import { UserFacingError, assertAffected, isUniqueViolation } from '@/lib/db/errors';
import type { AgeDisplay } from '@/lib/studentAge';

export type TeacherRole = 'admin' | 'teacher' | 'pastor';

export type Department = {
  id: string;
  name: string;
  ageDisplay: AgeDisplay;
  teachersCanViewAll: boolean;
  showLateButton: boolean;
  reminderIncludeReview: boolean;
};

// 로그인한 사용자 본인의 계정 행(teachers). 행이 있다는 것만으로는 아무 권한도 없다 — 권한은 부서 소속이 준다.
export type Account = { id: string; email: string; name: string; isActive: boolean; isChurchAdmin: boolean };

export type Membership = { department: Department; role: TeacherRole };

const DEPARTMENT_COLUMNS = 'id, name, sort_order, age_display, teachers_can_view_all, show_late_button, reminder_include_review';

type DepartmentRow = {
  id: string;
  name: string;
  sort_order: number;
  age_display: string;
  teachers_can_view_all: boolean;
  show_late_button: boolean;
  reminder_include_review: boolean;
};

function toDepartment(row: DepartmentRow): Department {
  return {
    id: row.id,
    name: row.name,
    ageDisplay: row.age_display as AgeDisplay,
    teachersCanViewAll: row.teachers_can_view_all,
    showLateButton: row.show_late_button,
    reminderIncludeReview: row.reminder_include_review,
  };
}

// "행 없음"(null)과 "조회 실패"를 구분한다 — DB 장애를 "권한 없음"으로 오인하지 않도록 던진다.
export async function findAccountById(id: string): Promise<Account | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teachers')
    .select('id, email, name, is_active, is_church_admin')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`teachers 조회 실패: ${error.message}`);
  if (!data) return null;
  return { id: data.id, email: data.email, name: data.name, isActive: data.is_active, isChurchAdmin: data.is_church_admin };
}

// 본인의 활성 소속. 부서 순서(sort_order → 이름)대로 정렬한다 — 첫 번째가 기본 현재 부서다.
export async function listMyMemberships(teacherId: string): Promise<Membership[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teacher_departments')
    .select(`role, departments(${DEPARTMENT_COLUMNS})`)
    .eq('teacher_id', teacherId)
    .eq('is_active', true)
    .eq('departments.is_active', true);
  if (error) throw new Error(`teacher_departments 조회 실패: ${error.message}`);

  return (data ?? [])
    .filter((m) => m.departments !== null)
    .sort(
      (a, b) =>
        a.departments!.sort_order - b.departments!.sort_order ||
        a.departments!.name.localeCompare(b.departments!.name, 'ko')
    )
    .map((m) => ({ department: toDepartment(m.departments!), role: m.role as TeacherRole }));
}

// 활성 부서 전체(교회 관리자의 부서 선택 목록), 부서 순서(sort_order → 이름)대로.
export async function listActiveDepartments(): Promise<Department[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('departments')
    .select(DEPARTMENT_COLUMNS)
    .eq('is_active', true)
    .order('sort_order')
    .order('name');
  if (error) throw new Error(`departments 조회 실패: ${error.message}`);
  return (data ?? []).map(toDepartment);
}

// 로그인할 때마다 호출: 본인 계정 행 생성(없을 때만) + 이메일로 사전 등록된 소속 연결.
export async function registerSelf(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('register_self');
  if (error) throw new Error(`register_self 실패: ${error.message}`);
}

// ---------------------------------------------------------------------------------------------
// 교사 탭(부서 관리자 전용) — docs/screens/master-management.md
// ---------------------------------------------------------------------------------------------

export type MemberAdminRow = {
  memberId: string;
  teacherId: string | null; // null = 로그인 전(사전 등록)
  name: string;
  email: string | null;
  role: TeacherRole;
  isActive: boolean;
  classIds: string[]; // 이 부서 반 중 담당 반. 역할과 무관하게 저장돼 있으며, 화면은 role === 'teacher'일 때만 보여준다.
  attendanceCount: number; // 교사 출석 기록 수. 사전 등록은 0일 때만 삭제할 수 있다
  canResetPassword: boolean; // 화면 버튼 표시용. 재설정 액션이 DB 함수로 다시 판정한다
};

export type UnassignedUser = { id: string; name: string; email: string; createdAt: string };

// 부서 소속 전체(비활성 포함). 연결된 소속의 이름·이메일은 계정(teachers) 값을 우선한다. 이름 가나다순.
export async function listMembersForAdmin(departmentId: string): Promise<MemberAdminRow[]> {
  const supabase = await createClient();

  const { data: members, error } = await supabase
    .from('teacher_departments')
    .select('id, teacher_id, name, email, role, is_active, teachers(name, email)')
    .eq('department_id', departmentId);
  if (error) throw new Error(`teacher_departments 조회 실패: ${error.message}`);

  const memberIds = (members ?? []).map((m) => m.id);
  const teacherIds = (members ?? []).flatMap((m) => (m.teacher_id ? [m.teacher_id] : []));
  const [{ data: mappings, error: mappingsError }, { data: records, error: recordsError }] = await Promise.all([
    supabase
      .from('teacher_classes')
      .select('teacher_id, class_id, classes!inner(department_id)')
      .eq('classes.department_id', departmentId)
      .in('teacher_id', teacherIds),
    supabase.from('teacher_attendance').select('member_id').in('member_id', memberIds),
  ]);
  if (mappingsError) throw new Error(`teacher_classes 조회 실패: ${mappingsError.message}`);
  if (recordsError) throw new Error(`teacher_attendance 조회 실패: ${recordsError.message}`);

  const classIdsByTeacher = new Map<string, string[]>();
  for (const m of mappings ?? []) {
    classIdsByTeacher.set(m.teacher_id, [...(classIdsByTeacher.get(m.teacher_id) ?? []), m.class_id]);
  }
  const recordCount = new Map<string, number>();
  for (const r of records ?? []) recordCount.set(r.member_id, (recordCount.get(r.member_id) ?? 0) + 1);
  const resettable = await listResettableAccounts(teacherIds);

  return (members ?? [])
    .map((m) => ({
      memberId: m.id,
      teacherId: m.teacher_id,
      name: m.teachers?.name ?? m.name,
      email: m.teachers?.email ?? m.email,
      role: m.role as TeacherRole,
      isActive: m.is_active,
      classIds: m.teacher_id ? (classIdsByTeacher.get(m.teacher_id) ?? []) : [],
      attendanceCount: recordCount.get(m.id) ?? 0,
      canResetPassword: m.teacher_id !== null && resettable.has(m.teacher_id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

export async function listUnassignedUsers(): Promise<UnassignedUser[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('list_unassigned_users');
  if (error) throw new Error(`배정 대기 목록 조회 실패: ${error.message}`);
  return (data ?? []).map((u) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.created_at }));
}

// DB 함수가 던지는 예외 이름 → 사용자 메시지.
const MEMBER_ERRORS: Record<string, string> = {
  already_member: '이미 이 부서에 등록된 사람입니다. 목록에서 활성화하거나 역할을 바꿔 주세요.',
  pending_role_must_be_teacher: '아직 로그인하지 않은 사람은 교사 역할로만 등록할 수 있습니다.',
  already_linked: '이미 계정이 연결된 교사입니다.',
  user_not_found: '연결할 사용자를 찾을 수 없습니다.',
  user_not_unassigned: '이미 다른 부서에 배정된 사용자입니다.',
};

function memberError(error: { code?: string; message: string; details?: string | null }, what: string): Error {
  const known = Object.keys(MEMBER_ERRORS).find((key) => error.message.includes(key));
  if (known) return new UserFacingError(MEMBER_ERRORS[known]);
  if (isUniqueViolation(error)) return new UserFacingError('같은 이메일로 사전 등록된 교사가 이미 있습니다.');
  return new Error(`${what} 실패: ${error.message}`);
}

// 이미 로그인한 이메일이면 바로 소속('linked'), 아니면 로그인 전 교사로 사전 등록('pending').
export async function addDepartmentMember(params: {
  departmentId: string;
  name: string;
  email: string | null;
  role: TeacherRole;
}): Promise<'linked' | 'pending'> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('add_department_member', {
    p_department_id: params.departmentId,
    p_name: params.name,
    p_email: params.email ?? '',
    p_role: params.role,
  });
  if (error) throw memberError(error, 'add_department_member');
  return data === 'linked' ? 'linked' : 'pending';
}

// 배정 대기 목록에서 고른 사용자를 사용자 id로 추가한다. 자격·권한은 DB 함수가 다시 확인한다.
export async function assignUnassignedUser(departmentId: string, userId: string, role: TeacherRole): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('assign_unassigned_user', {
    p_department_id: departmentId,
    p_user_id: userId,
    p_role: role,
  });
  if (error) throw memberError(error, 'assign_unassigned_user');
}

// 대상 소속은 현재 부서 것이어야 한다(findMember가 다른 부서 id면 거부).
export async function linkPendingMember(memberId: string, userId: string, departmentId: string): Promise<void> {
  await findMember(memberId, departmentId);
  const supabase = await createClient();
  const { error } = await supabase.rpc('link_pending_member', { p_member_id: memberId, p_user_id: userId });
  if (error) throw memberError(error, 'link_pending_member');
}

// 소속 한 건. 같은 부서 관리자만 조회된다(RLS). 다른 부서 소속 id면 null.
async function findMember(memberId: string, departmentId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teacher_departments')
    .select('id, teacher_id')
    .eq('id', memberId)
    .eq('department_id', departmentId)
    .maybeSingle();
  if (error) throw new Error(`teacher_departments 조회 실패: ${error.message}`);
  if (!data) throw new UserFacingError('교사를 찾을 수 없습니다.');
  return data;
}

export async function updateMemberRow(params: {
  departmentId: string;
  memberId: string;
  isActive?: boolean;
  role?: TeacherRole;
  name?: string;
  email?: string | null;
  classIds?: string[];
}): Promise<void> {
  const supabase = await createClient();
  const member = await findMember(params.memberId, params.departmentId);

  const update: TablesUpdate<'teacher_departments'> = {};
  if (params.isActive !== undefined) update.is_active = params.isActive;
  if (params.role !== undefined) update.role = params.role;
  if (params.name !== undefined) update.name = params.name;
  if (params.email !== undefined) update.email = params.email;
  if (Object.keys(update).length > 0) {
    const { data, error } = await supabase
      .from('teacher_departments')
      .update(update)
      .eq('id', params.memberId)
      .select('id');
    if (error) {
      if (error.message.includes('teacher_departments_pending_role')) {
        throw new UserFacingError('로그인 전 교사의 역할은 바꿀 수 없습니다.');
      }
      if (isUniqueViolation(error)) throw new UserFacingError('같은 이메일로 사전 등록된 교사가 이미 있습니다.');
      throw new Error(`teacher_departments 수정 실패: ${error.message}`);
    }
    assertAffected(data, 'teacher_departments 수정');
  }

  if (params.classIds !== undefined) {
    if (!member.teacher_id) throw new UserFacingError('로그인 전 교사에게는 담당 반을 지정할 수 없습니다.');
    await replaceTeacherClasses(member.teacher_id, params.departmentId, params.classIds);
  }
}

// 사전 등록만 지울 수 있다(RLS). 출석 기록이 있으면 FK(on delete restrict)가 막는다.
export async function deletePendingMember(memberId: string, departmentId: string): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teacher_departments')
    .delete()
    .eq('id', memberId)
    .eq('department_id', departmentId)
    .is('teacher_id', null)
    .select('id');
  if (error) {
    if (error.code === '23503') throw new UserFacingError('출석 기록이 있는 교사는 삭제할 수 없습니다. 비활성화해 주세요.');
    throw new Error(`teacher_departments 삭제 실패: ${error.message}`);
  }
  assertAffected(data, 'teacher_departments 삭제');
}

// 담당 반(이 부서 반만)을 통째로 교체한다. 추가를 먼저 하고 제거를 나중에 해서, 중간에 실패해도 담당 반이
// "덜 남는" 상태가 아니라 "더 남는" 상태가 되게 한다(교사가 갑자기 접근 권한을 잃는 쪽이 더 나쁘다).
async function replaceTeacherClasses(teacherId: string, departmentId: string, classIds: string[]): Promise<void> {
  const supabase = await createClient();

  const { data: current, error } = await supabase
    .from('teacher_classes')
    .select('class_id, classes!inner(department_id)')
    .eq('teacher_id', teacherId)
    .eq('classes.department_id', departmentId);
  if (error) throw new Error(`teacher_classes 조회 실패: ${error.message}`);

  const currentIds = new Set((current ?? []).map((m) => m.class_id));
  const nextIds = new Set(classIds);
  const toAdd = [...nextIds].filter((id) => !currentIds.has(id));
  const toRemove = [...currentIds].filter((id) => !nextIds.has(id));

  if (toAdd.length > 0) {
    const { error: addError } = await supabase
      .from('teacher_classes')
      .insert(toAdd.map((classId) => ({ teacher_id: teacherId, class_id: classId })));
    if (addError) {
      if (addError.message.includes('teacher_not_in_class_department')) {
        throw new UserFacingError('이 부서 반만 담당 반으로 지정할 수 있습니다.');
      }
      throw new Error(`teacher_classes 추가 실패: ${addError.message}`);
    }
  }
  if (toRemove.length > 0) {
    const { error: removeError } = await supabase
      .from('teacher_classes')
      .delete()
      .eq('teacher_id', teacherId)
      .in('class_id', toRemove);
    if (removeError) throw new Error(`teacher_classes 삭제 실패: ${removeError.message}`);
  }
}

// ---------------------------------------------------------------------------------------------
// 계정 관리(교회 관리자 전용): 교회 관리자 지정·해제, 계정 차단·해제
// ---------------------------------------------------------------------------------------------

export type AccountAdminRow = {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  isChurchAdmin: boolean;
  // 활성 소속의 부서 이름과 역할(비활성 부서 포함, 부서 이름순). 확인 창에 영향 범위로 보여준다.
  memberships: { departmentName: string; departmentActive: boolean; role: TeacherRole }[];
  canResetPassword: boolean;
};

// 모든 계정(교회 관리자는 teachers 전체를 조회할 수 있다). 이름 가나다순.
export async function listAccountsForChurchAdmin(): Promise<AccountAdminRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teachers')
    .select('id, name, email, is_active, is_church_admin, teacher_departments(role, is_active, departments(name, is_active))');
  if (error) throw new Error(`teachers 조회 실패: ${error.message}`);
  const resettable = await listResettableAccounts((data ?? []).map((t) => t.id));

  return (data ?? [])
    .map((t) => ({
      id: t.id,
      name: t.name,
      email: t.email,
      isActive: t.is_active,
      isChurchAdmin: t.is_church_admin,
      memberships: t.teacher_departments
        .filter((m) => m.is_active && m.departments)
        .map((m) => ({
          departmentName: m.departments!.name,
          departmentActive: m.departments!.is_active,
          role: m.role as TeacherRole,
        }))
        .sort((a, b) => a.departmentName.localeCompare(b.departmentName, 'ko')),
      canResetPassword: resettable.has(t.id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

export async function updateAccountRow(
  teacherId: string,
  patch: { isChurchAdmin?: boolean; isActive?: boolean }
): Promise<void> {
  const supabase = await createClient();
  const update: TablesUpdate<'teachers'> = {};
  if (patch.isChurchAdmin !== undefined) update.is_church_admin = patch.isChurchAdmin;
  if (patch.isActive !== undefined) update.is_active = patch.isActive;

  const { data, error } = await supabase.from('teachers').update(update).eq('id', teacherId).select('id');
  if (error) {
    if (error.message.includes('last_active_church_admin')) {
      throw new UserFacingError('활성 교회 관리자는 최소 1명이 있어야 합니다. 다른 교회 관리자를 먼저 지정해 주세요.');
    }
    if (error.message.includes('cannot_block_self')) throw new UserFacingError('본인 계정은 차단할 수 없습니다.');
    throw new Error(`teachers 수정 실패: ${error.message}`);
  }
  assertAffected(data, 'teachers 수정');
}

// ---------------------------------------------------------------------------------------------
// 관리자 임시 비밀번호 재설정 판정(can_reset_password, 호출자 세션 기준)
// ---------------------------------------------------------------------------------------------

export async function canResetPassword(teacherId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('can_reset_password', { target: teacherId });
  if (error) throw new Error(`can_reset_password 실패: ${error.message}`);
  return data === true;
}

// shortcut: 계정마다 RPC 1회(계정 수십 명 규모라 충분). 수백 명이 되면 배열을 받는 DB 함수로 바꾼다.
async function listResettableAccounts(teacherIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(teacherIds)];
  const results = await Promise.all(ids.map(canResetPassword));
  return new Set(ids.filter((_, i) => results[i]));
}
