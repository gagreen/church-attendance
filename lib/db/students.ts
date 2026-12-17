import { createClient } from '@/lib/supabase/server';
import type { TablesInsert, TablesUpdate } from '@/lib/database.types';
import { assertAffected } from '@/lib/db/errors';
import type { Department } from '@/lib/db/teachers';
import { studentAge } from '@/lib/studentAge';

// 학년·나이 rank 내림차순(null = 미지정은 맨 아래) + name(가나다) asc로 정렬한다.
// 화면/Server Action에서 직접 정렬 로직을 짜지 않고 이 함수를 쓴다. rank는 lib/studentAge가 계산한다.
export function sortStudents<T extends { ageRank: number | null; name: string }>(students: T[]): T[] {
  return [...students].sort((a, b) => {
    if (a.ageRank !== b.ageRank) {
      if (a.ageRank === null) return 1;
      if (b.ageRank === null) return -1;
      return b.ageRank - a.ageRank;
    }
    return a.name.localeCompare(b.name, 'ko');
  });
}

const AGE_COLUMNS = 'grade, birth_date, grade_offset';

type AgeColumns = { grade: string | null; birth_date: string | null; grade_offset: number };

// 기준일(date) 기준 표시 라벨·정렬 rank. 생년월일이 없으면 기존 grade로 폴백한다.
function ageOf(row: AgeColumns, department: Department, date: string) {
  const age = studentAge(
    { birthDate: row.birth_date, gradeOffset: row.grade_offset, legacyGrade: row.grade },
    department.ageDisplay,
    date
  );
  return { gradeLabel: age.label, ageRank: age.rank };
}

export type ActiveStudent = {
  id: string;
  name: string;
  classId: string;
  className: string;
  gradeLabel: string | null; // null = 미지정
  ageRank: number | null;
};

// 현재 부서의 반(또는 부서 전체, classId === 'all') 활성 학생 목록. is_active=false는 완전히 제외한다.
// 학년은 date(출석 화면에서 고른 날짜) 기준으로 계산하고, 반환은 이미 sortStudents로 정렬된 상태.
export async function listActiveStudents(classId: string, department: Department, date: string): Promise<ActiveStudent[]> {
  const supabase = await createClient();

  let query = supabase
    .from('students')
    .select(`id, name, class_id, ${AGE_COLUMNS}, classes!inner(name, department_id)`)
    .eq('is_active', true)
    .eq('classes.department_id', department.id);
  if (classId !== 'all') query = query.eq('class_id', classId);

  const { data, error } = await query;
  if (error) throw new Error(`students 조회 실패: ${error.message}`);

  const students = (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    classId: row.class_id,
    className: row.classes.name,
    ...ageOf(row, department, date),
  }));
  return sortStudents(students);
}

export type StudentProfile = {
  name: string;
  gradeLabel: string | null;
  classId: string;
  className: string;
  isActive: boolean;
};

// 학생 상세 화면의 상단바용 기본 정보. 출석 입력 화면(listActiveStudents)과 달리 is_active=false인
// 학생도 조회 가능해야 한다(과거 기록 열람 목적) — 여기서는 is_active 필터를 걸지 않는다.
// 학년은 date(학생 상세는 오늘) 기준.
export async function getStudentProfile(
  studentId: string,
  department: Department,
  date: string
): Promise<StudentProfile | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('students')
    .select(`name, class_id, is_active, ${AGE_COLUMNS}`)
    .eq('id', studentId)
    .maybeSingle();
  if (error) throw new Error(`students 조회 실패: ${error.message}`);
  if (!data) return null;

  const { data: klass, error: classError } = await supabase
    .from('classes')
    .select('name')
    .eq('id', data.class_id)
    .maybeSingle();
  if (classError) throw new Error(`classes 조회 실패: ${classError.message}`);

  return {
    name: data.name,
    gradeLabel: ageOf(data, department, date).gradeLabel,
    classId: data.class_id,
    className: klass?.name ?? '',
    isActive: data.is_active,
  };
}

export type StudentNote = { id: string; note: string; authorName: string; createdAt: string };

// created_at 내림차순(최신이 위). 수정은 지원하지 않고, 잘못 쓴 메모는 삭제 후 다시 등록한다.
export async function listStudentNotes(studentId: string): Promise<StudentNote[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('student_notes')
    .select('id, note, created_at, created_by')
    .eq('student_id', studentId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`student_notes 조회 실패: ${error.message}`);
  if (!data || data.length === 0) return [];

  const teacherIds = [...new Set(data.map((n) => n.created_by))];
  const { data: teachers, error: teachersError } = await supabase
    .from('teachers')
    .select('id, name')
    .in('id', teacherIds);
  if (teachersError) throw new Error(`teachers 조회 실패: ${teachersError.message}`);

  const nameById = new Map((teachers ?? []).map((t) => [t.id, t.name]));

  return data.map((n) => ({
    id: n.id,
    note: n.note,
    authorName: nameById.get(n.created_by) ?? '알 수 없음',
    createdAt: n.created_at,
  }));
}

type AddStudentNoteParams = { studentId: string; note: string; teacherId: string };

export async function addStudentNote(params: AddStudentNoteParams): Promise<void> {
  const supabase = await createClient();

  const { error } = await supabase.from('student_notes').insert({
    student_id: params.studentId,
    note: params.note,
    created_by: params.teacherId,
  } satisfies TablesInsert<'student_notes'>);
  if (error) throw new Error(`student_notes 저장 실패: ${error.message}`);
}

// 쓰기 전 대상 확인용: 학생별 현재 반과 그 부서. RLS(students_select = can_view_class)로 볼 수 없는 학생은 빠진다.
export async function listStudentDepartments(
  studentIds: string[]
): Promise<Map<string, { classId: string; departmentId: string }>> {
  const ids = [...new Set(studentIds)];
  if (ids.length === 0) return new Map();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('students')
    .select('id, class_id, classes!inner(department_id)')
    .in('id', ids);
  if (error) throw new Error(`students 조회 실패: ${error.message}`);

  return new Map((data ?? []).map((s) => [s.id, { classId: s.class_id, departmentId: s.classes.department_id }]));
}

// 메모의 학생. RLS로 볼 수 없는 메모면 null.
export async function findNoteStudentId(noteId: string): Promise<string | null> {
  const supabase = await createClient();

  const { data, error } = await supabase.from('student_notes').select('student_id').eq('id', noteId).maybeSingle();
  if (error) throw new Error(`student_notes 조회 실패: ${error.message}`);
  return data?.student_id ?? null;
}

// RLS로 삭제 권한이 없는 행은 에러 없이 0건 삭제로 끝나므로, 실제 삭제된 행이 없으면 실패로 취급한다.
export async function deleteStudentNote(noteId: string): Promise<void> {
  const supabase = await createClient();

  const { data, error } = await supabase.from('student_notes').delete().eq('id', noteId).select('id');
  if (error) throw new Error(`student_notes 삭제 실패: ${error.message}`);
  if (!data || data.length === 0) throw new Error('student_notes 삭제 실패: 삭제된 행이 없습니다(권한 없음 또는 이미 삭제됨)');
}

// ---------------------------------------------------------------------------------------------
// 마스터 관리(관리자 전용) — docs/screens/master-management.md
// ---------------------------------------------------------------------------------------------

export type StudentAdminRow = {
  id: string;
  name: string;
  classId: string;
  className: string;
  birthDate: string | null; // null = 생년월일 미입력
  gradeOffset: number;
  gradeLabel: string | null; // 오늘 기준 표시값(생년월일이 없으면 기존 학년 폴백)
  isActive: boolean;
  enrolledDate: string;
};

// 현재 부서의 비활성 학생까지 포함한 전체 목록. 활성 학생이 먼저, 그 안에서 반(이름) → 학년 → 이름 순.
export async function listStudentsForAdmin(department: Department, today: string): Promise<StudentAdminRow[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('students')
    .select(`id, name, class_id, is_active, enrolled_date, ${AGE_COLUMNS}, classes!inner(name, department_id)`)
    .eq('classes.department_id', department.id);
  if (error) throw new Error(`students 조회 실패: ${error.message}`);

  const rows = (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    classId: s.class_id,
    className: s.classes.name,
    birthDate: s.birth_date,
    gradeOffset: s.grade_offset,
    isActive: s.is_active,
    enrolledDate: s.enrolled_date,
    ...ageOf(s, department, today),
  }));
  // sort는 안정 정렬이라 학년 → 이름 순서가 반 안에서 유지된다.
  return sortStudents(rows).sort(
    (a, b) => Number(b.isActive) - Number(a.isActive) || a.className.localeCompare(b.className, 'ko', { numeric: true })
  );
}

export async function insertStudent(params: {
  name: string;
  classId: string;
  birthDate: string | null;
  gradeOffset: number;
  enrolledDate: string;
}): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from('students').insert({
    name: params.name,
    class_id: params.classId,
    birth_date: params.birthDate,
    grade_offset: params.gradeOffset,
    enrolled_date: params.enrolledDate,
  } satisfies TablesInsert<'students'>);
  if (error) throw new Error(`students 저장 실패: ${error.message}`);
}

// 반 이동(class_id 변경)은 과거 attendance.class_id를 건드리지 않는다 — 과거 기록은 "그 당시 반" 기준으로
// 남아야 하므로 students 행만 바꾸면 된다(data-model-guide.md 반 이동 처리).
export async function updateStudentRow(params: {
  studentId: string;
  name?: string;
  classId?: string;
  birthDate?: string | null;
  gradeOffset?: number;
  isActive?: boolean;
}): Promise<void> {
  const supabase = await createClient();

  const update: TablesUpdate<'students'> = {};
  if (params.name !== undefined) update.name = params.name;
  if (params.classId !== undefined) update.class_id = params.classId;
  if (params.birthDate !== undefined) update.birth_date = params.birthDate;
  if (params.gradeOffset !== undefined) update.grade_offset = params.gradeOffset;
  if (params.isActive !== undefined) update.is_active = params.isActive;

  const { data, error } = await supabase.from('students').update(update).eq('id', params.studentId).select('id');
  if (error) throw new Error(`students 수정 실패: ${error.message}`);
  assertAffected(data, 'students 수정');
}
