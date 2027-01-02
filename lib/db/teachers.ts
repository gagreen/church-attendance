import { createClient } from '@/lib/supabase/server';
import type { TablesUpdate } from '@/lib/database.types';
import { UserFacingError, assertAffected, isUniqueViolation, mentionsConstraint } from '@/lib/db/errors';
import type { AgeDisplay } from '@/lib/studentAge';
import type { TermPreset, Terms } from '@/lib/terms';

export type TeacherRole = 'admin' | 'teacher' | 'pastor';

export type Department = {
  id: string;
  name: string;
  ageDisplay: AgeDisplay;
  teachersCanViewAll: boolean;
  teachersCanViewOtherPhones: boolean;
  showLateButton: boolean;
  showTeacherAttendance: boolean; // false면 출석·통계 화면의 교사 탭을 숨긴다
  termPreset: TermPreset;
  reminderIncludeReview: boolean;
};

// 로그인한 사용자 본인의 계정 행(teachers). 행이 있다는 것만으로는 아무 권한도 없다 — 권한은 부서 소속이 준다.
export type Account = { id: string; email: string; name: string; isActive: boolean; isChurchAdmin: boolean; tutorialSeen: boolean };

export type Membership = { department: Department; role: TeacherRole };

const DEPARTMENT_COLUMNS =
  'id, name, sort_order, age_display, teachers_can_view_all, teachers_can_view_other_phones, show_late_button, show_teacher_attendance, term_preset, reminder_include_review';

type DepartmentRow = {
  id: string;
  name: string;
  sort_order: number;
  age_display: string;
  teachers_can_view_all: boolean;
  teachers_can_view_other_phones: boolean;
  show_late_button: boolean;
  show_teacher_attendance: boolean;
  term_preset: string;
  reminder_include_review: boolean;
};

function toDepartment(row: DepartmentRow): Department {
  return {
    id: row.id,
    name: row.name,
    ageDisplay: row.age_display as AgeDisplay,
    teachersCanViewAll: row.teachers_can_view_all,
    teachersCanViewOtherPhones: row.teachers_can_view_other_phones,
    showLateButton: row.show_late_button,
    showTeacherAttendance: row.show_teacher_attendance,
    termPreset: row.term_preset as TermPreset,
    reminderIncludeReview: row.reminder_include_review,
  };
}

// "행 없음"(null)과 "조회 실패"를 구분한다 — DB 장애를 "권한 없음"으로 오인하지 않도록 던진다.
export async function findAccountById(id: string): Promise<Account | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teachers')
    .select('id, email, name, is_active, is_church_admin, tutorial_seen_at')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`teachers 조회 실패: ${error.message}`);
  if (!data) return null;
  return {
    id: data.id,
    email: data.email,
    name: data.name,
    isActive: data.is_active,
    isChurchAdmin: data.is_church_admin,
    tutorialSeen: data.tutorial_seen_at !== null,
  };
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

// 본인이 첫 접속 튜토리얼을 봤다고 기록한다. 이미 기록이 있으면 바꾸지 않는다.
export async function markTutorialSeen(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_tutorial_seen');
  if (error) throw new Error(`mark_tutorial_seen 실패: ${error.message}`);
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
  studentId: string | null; // 연결한 학생 행(리더 본인의 출석 대상 행)
  attendanceCount: number; // 교사 출석 기록 수. 사전 등록은 0일 때만 삭제할 수 있다
  canResetPassword: boolean; // 화면 버튼 표시용. 재설정 액션이 DB 함수로 다시 판정한다
};

export type UnassignedUser = { id: string; name: string; email: string; createdAt: string };

// 부서 소속 전체(비활성 포함). 연결된 소속의 이름·이메일은 계정(teachers) 값을 우선한다. 이름 가나다순.
export async function listMembersForAdmin(departmentId: string): Promise<MemberAdminRow[]> {
  const supabase = await createClient();

  const { data: members, error } = await supabase
    .from('teacher_departments')
    .select('id, teacher_id, name, email, role, is_active, student_id, teachers(name, email)')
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
      studentId: m.student_id,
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

// DB 함수가 던지는 예외·제약조건 이름 → 사용자 메시지.
const memberErrors = (terms: Terms): Record<string, string> => ({
  already_member: '이미 이 부서에 등록된 사람입니다. 목록에서 활성화하거나 역할을 바꿔 주세요.',
  pending_role_must_be_teacher: `아직 로그인하지 않은 사람은 ${terms.teacher} 역할로만 등록할 수 있습니다.`,
  already_linked: `이미 계정이 연결된 ${terms.teacher}입니다.`,
  user_not_found: '연결할 사용자를 찾을 수 없습니다.',
  teacher_departments_pending_role: `로그인 전 ${terms.teacher}의 역할은 바꿀 수 없습니다.`,
  member_not_found: `${terms.teacher}를 찾을 수 없습니다.`,
  member_not_logged_in: `로그인 전 ${terms.teacher}에게는 담당 ${terms.class}을 지정할 수 없습니다.`,
  member_inactive: `비활성 ${terms.teacher}에게는 담당 ${terms.class}을 지정할 수 없습니다. 먼저 활성화해 주세요.`,
  teacher_not_in_class_department: `이 부서 ${terms.class}만 담당 ${terms.class}으로 지정할 수 있습니다.`,
  user_not_unassigned: '이미 다른 부서에 배정된 사용자입니다.',
});

function memberError(error: { code?: string; message: string; details?: string | null }, what: string, terms: Terms): Error {
  const known = Object.entries(memberErrors(terms)).find(([key]) => error.message.includes(key));
  if (known) return new UserFacingError(known[1]);
  if (isUniqueViolation(error)) return new UserFacingError(`같은 이메일로 사전 등록된 ${terms.teacher}가 이미 있습니다.`);
  return new Error(`${what} 실패: ${error.message}`);
}

// 이미 로그인한 이메일이면 바로 소속('linked'), 아니면 로그인 전 교사로 사전 등록('pending').
export async function addDepartmentMember(params: {
  departmentId: string;
  name: string;
  email: string | null;
  role: TeacherRole;
  terms: Terms;
}): Promise<'linked' | 'pending'> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('add_department_member', {
    p_department_id: params.departmentId,
    p_name: params.name,
    p_email: params.email ?? '',
    p_role: params.role,
  });
  if (error) throw memberError(error, 'add_department_member', params.terms);
  return data === 'linked' ? 'linked' : 'pending';
}

// 배정 대기 목록에서 고른 사용자를 사용자 id로 추가한다. 자격·권한은 DB 함수가 다시 확인한다.
export async function assignUnassignedUser(departmentId: string, userId: string, role: TeacherRole, terms: Terms): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('assign_unassigned_user', {
    p_department_id: departmentId,
    p_user_id: userId,
    p_role: role,
  });
  if (error) throw memberError(error, 'assign_unassigned_user', terms);
}

// 대상 소속은 현재 부서 것이어야 한다(findMember가 다른 부서 id면 거부).
export async function linkPendingMember(memberId: string, userId: string, departmentId: string, terms: Terms): Promise<void> {
  await findMember(memberId, departmentId, terms);
  const supabase = await createClient();
  const { error } = await supabase.rpc('link_pending_member', { p_member_id: memberId, p_user_id: userId });
  if (error) throw memberError(error, 'link_pending_member', terms);
}

// 이 부서의 소속인지 확인한다. 같은 부서 관리자만 조회된다(RLS). 없거나 다른 부서 소속 id면 던진다.
async function findMember(memberId: string, departmentId: string, terms: Terms): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teacher_departments')
    .select('id')
    .eq('id', memberId)
    .eq('department_id', departmentId)
    .maybeSingle();
  if (error) throw new Error(`teacher_departments 조회 실패: ${error.message}`);
  if (!data) throw new UserFacingError(`${terms.teacher}를 찾을 수 없습니다.`);
}

// 활성·역할·학생 연결·담당 반을 DB 함수가 한 트랜잭션에서 바꾼다. 활성 교사가 학생과 연결돼 있으면 담당 반은
// 그 학생의 현재 반 하나가 된다(classIds보다 우선).
export async function updateMemberRow(params: {
  departmentId: string;
  memberId: string;
  terms: Terms;
  isActive?: boolean;
  role?: TeacherRole;
  classIds?: string[];
  studentId?: string | null;
}): Promise<void> {
  await findMember(params.memberId, params.departmentId, params.terms);
  const supabase = await createClient();
  const { error } = await supabase.rpc('update_department_member', {
    p_member_id: params.memberId,
    // undefined인 항목은 JSON에서 빠져 바뀌지 않는다.
    p_patch: {
      is_active: params.isActive,
      role: params.role,
      student_id: params.studentId,
      class_ids: params.classIds,
    },
  });
  if (error) {
    if (isUniqueViolation(error) && mentionsConstraint(error, 'teacher_departments_student_id_key')) {
      throw new UserFacingError(`이미 다른 사람에게 연결된 ${params.terms.student}입니다.`);
    }
    throw memberError(error, 'update_department_member', params.terms);
  }
}

export async function updatePendingMemberRow(params: {
  departmentId: string;
  memberId: string;
  terms: Terms;
  name: string;
  email: string | null;
}): Promise<void> {
  await findMember(params.memberId, params.departmentId, params.terms);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teacher_departments')
    .update({ name: params.name, email: params.email })
    .eq('id', params.memberId)
    .select('id');
  if (error) throw memberError(error, 'teacher_departments 수정', params.terms);
  assertAffected(data, 'teacher_departments 수정');
}

// 사전 등록만 지울 수 있다(RLS). 출석 기록이 있으면 FK(on delete restrict)가 막는다.
export async function deletePendingMember(memberId: string, departmentId: string, terms: Terms): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teacher_departments')
    .delete()
    .eq('id', memberId)
    .eq('department_id', departmentId)
    .is('teacher_id', null)
    .select('id');
  if (error) {
    if (error.code === '23503') throw new UserFacingError(`출석 기록이 있는 ${terms.teacher}는 삭제할 수 없습니다. 비활성화해 주세요.`);
    throw new Error(`teacher_departments 삭제 실패: ${error.message}`);
  }
  assertAffected(data, 'teacher_departments 삭제');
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
