import { createClient } from '@/lib/supabase/server';
import type { TablesUpdate } from '@/lib/database.types';
import { UserFacingError, assertAffected, isUniqueViolation, mentionsConstraint } from '@/lib/db/errors';
import { TERMS, type Terms } from '@/lib/terms';

export type ClassOption = { id: string; name: string; studentCount: number };

// 부서의 활성 반 목록(이름 가나다순) + 활성 학생 수. RLS(classes_select)가 소속 부서 반만 내려준다
// (역할별 분기 없음). 학생 수는 RLS상 볼 수 있는 학생만 센다.
export async function listAccessibleClasses(departmentId: string): Promise<ClassOption[]> {
  const supabase = await createClient();

  const { data: classes, error } = await supabase
    .from('classes')
    .select('id, name')
    .eq('is_active', true)
    .eq('department_id', departmentId)
    .order('name', { ascending: true });
  if (error) throw new Error(`classes 조회 실패: ${error.message}`);
  if (!classes || classes.length === 0) return [];

  const { data: students, error: studentsError } = await supabase
    .from('students')
    .select('class_id')
    .eq('is_active', true)
    .in('class_id', classes.map((c) => c.id));
  if (studentsError) throw new Error(`students 조회 실패: ${studentsError.message}`);

  const counts = new Map<string, number>();
  for (const s of students ?? []) counts.set(s.class_id, (counts.get(s.class_id) ?? 0) + 1);

  return classes.map((c) => ({ id: c.id, name: c.name, studentCount: counts.get(c.id) ?? 0 }));
}

// 교사 본인이 담당하는 부서 반 id 목록(teacher_classes 매핑), 이름 가나다순. 최초 방문 시 기본 반 계산용.
export async function listAssignedClassIds(teacherId: string, departmentId: string): Promise<string[]> {
  const supabase = await createClient();

  const { data: mappings, error } = await supabase
    .from('teacher_classes')
    .select('class_id')
    .eq('teacher_id', teacherId);
  if (error) throw new Error(`teacher_classes 조회 실패: ${error.message}`);
  if (!mappings || mappings.length === 0) return [];

  const { data: classes, error: classesError } = await supabase
    .from('classes')
    .select('id, name')
    .in('id', mappings.map((m) => m.class_id))
    .eq('department_id', departmentId)
    .order('name', { ascending: true });
  if (classesError) throw new Error(`classes 조회 실패: ${classesError.message}`);

  return (classes ?? []).map((c) => c.id);
}

// 부서의 새가족 반. 부서마다 항상 하나 있다(이름은 관리자가 바꿀 수 있다).
export async function getNewcomerClass(departmentId: string): Promise<{ id: string; name: string }> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('classes')
    .select('id, name')
    .eq('department_id', departmentId)
    .eq('is_newcomer', true)
    .single();
  if (error) throw new Error(`새가족 반 조회 실패: ${error.message}`);
  return data;
}

// ---------------------------------------------------------------------------------------------
// 마스터 관리(관리자 전용) — docs/screens/master-management.md
// ---------------------------------------------------------------------------------------------

export type ClassAdminRow = {
  id: string;
  name: string;
  isActive: boolean;
  isNewcomer: boolean; // 부서의 새가족 반(비활성화 불가)
  studentCount: number; // 활성 학생 수
  teachers: { id: string; name: string }[]; // teacher_classes 조인. 이 부서 활성 소속 교사만.
};

// 부서의 비활성 반까지 포함한 전체 반 + 활성 학생 수 + 담당 교사. 활성 반이 먼저, 그 안에서 이름순(숫자 인식).
export async function listClassesForAdmin(departmentId: string): Promise<ClassAdminRow[]> {
  const supabase = await createClient();

  const [classesRes, studentsRes, mappingsRes, membersRes] = await Promise.all([
    supabase.from('classes').select('id, name, is_active, is_newcomer').eq('department_id', departmentId),
    supabase
      .from('students')
      .select('class_id, classes!inner(department_id)')
      .eq('is_active', true)
      .eq('classes.department_id', departmentId),
    supabase
      .from('teacher_classes')
      .select('teacher_id, class_id, classes!inner(department_id)')
      .eq('classes.department_id', departmentId),
    supabase
      .from('teacher_departments')
      .select('teacher_id, teachers(name)')
      .eq('department_id', departmentId)
      .eq('is_active', true)
      .not('teacher_id', 'is', null),
  ]);
  if (classesRes.error) throw new Error(`classes 조회 실패: ${classesRes.error.message}`);
  if (studentsRes.error) throw new Error(`students 조회 실패: ${studentsRes.error.message}`);
  if (mappingsRes.error) throw new Error(`teacher_classes 조회 실패: ${mappingsRes.error.message}`);
  if (membersRes.error) throw new Error(`teacher_departments 조회 실패: ${membersRes.error.message}`);

  const counts = new Map<string, number>();
  for (const s of studentsRes.data ?? []) counts.set(s.class_id, (counts.get(s.class_id) ?? 0) + 1);

  const teacherById = new Map(
    (membersRes.data ?? []).flatMap((m) => (m.teacher_id && m.teachers ? [[m.teacher_id, m.teachers.name] as const] : []))
  );
  const teachersByClass = new Map<string, { id: string; name: string }[]>();
  for (const m of mappingsRes.data ?? []) {
    const name = teacherById.get(m.teacher_id);
    if (name === undefined) continue; // 비활성 소속은 담당 목록에서 제외
    teachersByClass.set(m.class_id, [...(teachersByClass.get(m.class_id) ?? []), { id: m.teacher_id, name }]);
  }

  return (classesRes.data ?? [])
    .map((c) => ({
      id: c.id,
      name: c.name,
      isActive: c.is_active,
      isNewcomer: c.is_newcomer,
      studentCount: counts.get(c.id) ?? 0,
      teachers: (teachersByClass.get(c.id) ?? []).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    }))
    .sort(
      (a, b) =>
        Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, 'ko', { numeric: true })
    );
}

function duplicateClassNameError(error: { code?: string; message: string; details?: string | null }, terms: Terms) {
  return isUniqueViolation(error) && mentionsConstraint(error, 'classes_name_key')
    ? new UserFacingError(`이 부서에 같은 이름의 ${terms.class}이 이미 있습니다.`)
    : null;
}

// 쓰기 전 대상 확인용: 반별 부서. RLS(classes_select)로 볼 수 없는 반은 빠진다.
export async function listClassDepartments(classIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(classIds)];
  if (ids.length === 0) return new Map();
  const supabase = await createClient();

  const { data, error } = await supabase.from('classes').select('id, department_id').in('id', ids);
  if (error) throw new Error(`classes 조회 실패: ${error.message}`);
  return new Map((data ?? []).map((c) => [c.id, c.department_id]));
}

// 반환: 만든 반의 id
export async function insertClass(name: string, departmentId: string, terms: Terms = TERMS.school): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('classes')
    .insert({ name, department_id: departmentId })
    .select('id')
    .single();
  if (error) throw duplicateClassNameError(error, terms) ?? new Error(`classes 저장 실패: ${error.message}`);
  return data.id;
}

export async function updateClassRow(
  params: { classId: string; name?: string; isActive?: boolean },
  terms: Terms = TERMS.school
): Promise<void> {
  const supabase = await createClient();

  const update: TablesUpdate<'classes'> = {};
  if (params.name !== undefined) update.name = params.name;
  if (params.isActive !== undefined) update.is_active = params.isActive;

  const { data, error } = await supabase.from('classes').update(update).eq('id', params.classId).select('id');
  if (error) throw duplicateClassNameError(error, terms) ?? new Error(`classes 수정 실패: ${error.message}`);
  assertAffected(data, 'classes 수정');
}

export type ReorganizeGroup = { name: string; studentIds: string[] };

// 새 반을 만들어 학생을 옮기고 옛 반을 비활성화한다. 리더 담당 반 교체까지 DB 함수가 한 트랜잭션으로 처리한다.
export async function reorganizeClassRows(departmentId: string, groups: ReorganizeGroup[], terms: Terms): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('reorganize_classes', {
    p_department_id: departmentId,
    p_groups: groups.map((g) => ({ name: g.name, student_ids: g.studentIds })),
  });
  if (!error) return;

  if (error.message.includes('missing_student')) {
    throw new UserFacingError(`새 ${terms.class}이 정해지지 않은 ${terms.student}이 있습니다. 목록에 없으면 새로고침한 뒤 다시 해 주세요.`);
  }
  if (error.message.includes('duplicate_student') || error.message.includes('invalid_student')) {
    throw new UserFacingError(`${terms.student} 명단이 바뀌었습니다. 새로고침한 뒤 다시 해 주세요.`);
  }
  throw duplicateClassNameError(error, terms) ?? new Error(`reorganize_classes 실패: ${error.message}`);
}
