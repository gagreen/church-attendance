import { createClient } from '@/lib/supabase/server';
import type { Tables, TablesInsert, TablesUpdate } from '@/lib/database.types';
import { assertAffected } from '@/lib/db/errors';
import type { Department } from '@/lib/db/teachers';
import { studentAge } from '@/lib/studentAge';
import type { ExistingStudent } from '@/lib/studentImport';
import type { StudentPersonalInfo } from '@/lib/studentPersonalInfo';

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

const PERSONAL_COLUMNS =
  'school, guardian_name, guardian_relation, infant_baptism, catechumen, baptism';
// 볼 수 없는 학생의 전화번호 행은 RLS가 빼므로 null로 온다(미입력과 같은 모양).
const CONTACT_COLUMNS = 'student_contacts(phone, guardian_phone)';

type PersonalColumns = Pick<
  Tables<'students'>,
  | 'school'
  | 'guardian_name'
  | 'guardian_relation'
  | 'infant_baptism'
  | 'catechumen'
  | 'baptism'
>;

type ContactColumns = Pick<Tables<'student_contacts'>, 'phone' | 'guardian_phone'>;

function fromPersonalColumns(
  row: PersonalColumns & { student_contacts: ContactColumns | null }
): StudentPersonalInfo {
  return {
    school: row.school,
    phone: row.student_contacts?.phone ?? null,
    guardianName: row.guardian_name,
    guardianRelation: row.guardian_relation,
    guardianPhone: row.student_contacts?.guardian_phone ?? null,
    infantBaptism: row.infant_baptism,
    catechumen: row.catechumen,
    baptism: row.baptism,
  };
}

function toPersonalColumns(info: StudentPersonalInfo): PersonalColumns {
  return {
    school: info.school,
    guardian_name: info.guardianName,
    guardian_relation: info.guardianRelation,
    infant_baptism: info.infantBaptism,
    catechumen: info.catechumen,
    baptism: info.baptism,
  };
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
  personalInfo: StudentPersonalInfo;
  canViewContacts: boolean; // false면 personalInfo의 전화번호는 미입력이 아니라 볼 수 없어서 null이다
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
    .select(`name, class_id, is_active, ${AGE_COLUMNS}, ${PERSONAL_COLUMNS}, ${CONTACT_COLUMNS}`)
    .eq('id', studentId)
    .maybeSingle();
  if (error) throw new Error(`students 조회 실패: ${error.message}`);
  if (!data) return null;

  const [{ data: klass, error: classError }, { data: canViewContacts, error: contactsError }] = await Promise.all([
    supabase.from('classes').select('name').eq('id', data.class_id).maybeSingle(),
    supabase.rpc('can_view_contacts', { target_class_id: data.class_id }),
  ]);
  if (classError) throw new Error(`classes 조회 실패: ${classError.message}`);
  if (contactsError) throw new Error(`전화번호 조회 권한 확인 실패: ${contactsError.message}`);

  return {
    name: data.name,
    gradeLabel: ageOf(data, department, date).gradeLabel,
    classId: data.class_id,
    className: klass?.name ?? '',
    isActive: data.is_active,
    personalInfo: fromPersonalColumns(data),
    canViewContacts,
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

export async function addStudentNotes(notes: { studentId: string; note: string }[], teacherId: string): Promise<void> {
  const supabase = await createClient();

  const { error } = await supabase.from('student_notes').insert(
    notes.map(
      (n) => ({ student_id: n.studentId, note: n.note, created_by: teacherId }) satisfies TablesInsert<'student_notes'>
    )
  );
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

export type NewcomerInput = {
  departmentId: string;
  name: string;
  birthDate: string | null;
  date: string; // 등록일이자 `출석`으로 기록할 날짜
  allowDuplicate: boolean;
};

// 새가족 반에 학생을 등록하고 그 날짜를 출석으로 기록한다(한 트랜잭션). 같은 부서에 같은 이름의 학생이 있고
// allowDuplicate가 false면 저장하지 않고 'duplicate'를 돌려준다.
export async function insertNewcomer(input: NewcomerInput): Promise<'added' | 'duplicate'> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc('add_newcomer', {
    p_department_id: input.departmentId,
    p_name: input.name,
    p_birth_date: input.birthDate as string, // 생성된 타입이 함수 인자의 null 허용을 표현하지 못한다
    p_date: input.date,
    p_allow_duplicate: input.allowDuplicate,
  });
  if (error) throw new Error(`새가족 추가 실패: ${error.message}`);
  return data === null ? 'duplicate' : 'added';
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
  personalInfo: StudentPersonalInfo;
};

// 현재 부서의 비활성 학생까지 포함한 전체 목록. 활성 학생이 먼저, 그 안에서 반(이름) → 학년 → 이름 순.
export async function listStudentsForAdmin(department: Department, today: string): Promise<StudentAdminRow[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('students')
    .select(`id, name, class_id, is_active, enrolled_date, ${AGE_COLUMNS}, ${PERSONAL_COLUMNS}, ${CONTACT_COLUMNS}, classes!inner(name, department_id)`)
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
    personalInfo: fromPersonalColumns(s),
    ...ageOf(s, department, today),
  }));
  // sort는 안정 정렬이라 학년 → 이름 순서가 반 안에서 유지된다.
  return sortStudents(rows).sort(
    (a, b) => Number(b.isActive) - Number(a.isActive) || a.className.localeCompare(b.className, 'ko', { numeric: true })
  );
}

// 일괄 등록의 신규/갱신 판단용: 해당 부서들에서 생년월일이 목록에 있거나 아직 없는 학생(비활성 포함)과 메모.
// shortcut: API max_rows(1,000행)를 넘으면 잘린다. 부서 학생이 수백 명을 넘으면 range로 나눠 읽는다.
export async function listImportMatches(departmentIds: string[], birthDates: string[]): Promise<ExistingStudent[]> {
  if (birthDates.length === 0) return [];
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('students')
    .select('id, name, birth_date, grade_offset, class_id, is_active, classes!inner(department_id), student_notes(note)')
    .in('classes.department_id', departmentIds)
    .or(`birth_date.is.null,birth_date.in.(${[...new Set(birthDates)].join(',')})`);
  if (error) throw new Error(`students 조회 실패: ${error.message}`);

  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    birthDate: s.birth_date,
    gradeOffset: s.grade_offset,
    classId: s.class_id,
    departmentId: s.classes.department_id,
    isActive: s.is_active,
    notes: s.student_notes.map((n) => n.note),
  }));
}

export type NewStudent = {
  name: string;
  classId: string;
  birthDate: string | null;
  gradeOffset: number;
  enrolledDate: string;
  personalInfo: StudentPersonalInfo;
};

// 한 문장으로 저장하므로 전부 저장되거나 전부 실패한다. 전화번호는 saveStudentContacts로 따로 저장한다. 반환: 넘긴 순서대로의 학생 id.
export async function insertStudents(students: NewStudent[]): Promise<string[]> {
  const supabase = await createClient();
  const rows = students.map(
    (s) =>
      ({
        id: crypto.randomUUID(),
        name: s.name,
        class_id: s.classId,
        birth_date: s.birthDate,
        grade_offset: s.gradeOffset,
        enrolled_date: s.enrolledDate,
        ...toPersonalColumns(s.personalInfo),
      }) satisfies TablesInsert<'students'>
  );

  const { error } = await supabase.from('students').insert(rows);
  if (error) throw new Error(`students 저장 실패: ${error.message}`);
  return rows.map((r) => r.id);
}

export type StudentContacts = { studentId: string } & Pick<StudentPersonalInfo, 'phone' | 'guardianPhone'>;

// upsert 한 번에는 같은 컬럼만 담아야 한다(빠진 컬럼은 null로 덮인다). keepBlank면 값이 있는 컬럼만 컬럼별로 나눠
// 보내 기존 값을 유지하고, 아니면 null까지 그대로 보낸다.
export function contactBatches(contacts: StudentContacts[], keepBlank: boolean): TablesInsert<'student_contacts'>[][] {
  const batches = keepBlank
    ? [
        contacts.filter((c) => c.phone !== null).map((c) => ({ student_id: c.studentId, phone: c.phone })),
        contacts
          .filter((c) => c.guardianPhone !== null)
          .map((c) => ({ student_id: c.studentId, guardian_phone: c.guardianPhone })),
      ]
    : [contacts.map((c) => ({ student_id: c.studentId, phone: c.phone, guardian_phone: c.guardianPhone }))];
  return batches.filter((batch) => batch.length > 0);
}

// 학생을 저장한 뒤 별도 요청으로 저장한다. 실패해도 학생은 이미 저장된 상태다.
export async function saveStudentContacts(contacts: StudentContacts[], keepBlank: boolean): Promise<void> {
  const supabase = await createClient();

  for (const batch of contactBatches(contacts, keepBlank)) {
    const { error } = await supabase.from('student_contacts').upsert(batch);
    if (error) throw new Error(`student_contacts 저장 실패: ${error.message}`);
  }
}

// 전화번호는 saveStudentContacts로 따로 저장한다.
// 반 이동(class_id 변경)은 과거 attendance.class_id를 건드리지 않는다 — 과거 기록은 "그 당시 반" 기준으로
// 남아야 하므로 students 행만 바꾸면 된다(data-model-guide.md 반 이동 처리).
export async function updateStudentRow(params: {
  studentId: string;
  name?: string;
  classId?: string;
  birthDate?: string | null;
  gradeOffset?: number;
  isActive?: boolean;
  enrolledDate?: string;
  personalInfo?: StudentPersonalInfo;
  keepBlankPersonalInfo?: boolean; // true면 personalInfo의 null 항목은 기존 값을 유지한다
}): Promise<void> {
  const supabase = await createClient();

  const update: TablesUpdate<'students'> = {};
  if (params.name !== undefined) update.name = params.name;
  if (params.classId !== undefined) update.class_id = params.classId;
  if (params.birthDate !== undefined) update.birth_date = params.birthDate;
  if (params.gradeOffset !== undefined) update.grade_offset = params.gradeOffset;
  if (params.isActive !== undefined) update.is_active = params.isActive;
  if (params.enrolledDate !== undefined) update.enrolled_date = params.enrolledDate;
  if (params.personalInfo !== undefined) {
    const entries = Object.entries(toPersonalColumns(params.personalInfo));
    Object.assign(
      update,
      Object.fromEntries(params.keepBlankPersonalInfo ? entries.filter(([, value]) => value !== null) : entries)
    );
  }

  const { data, error } = await supabase.from('students').update(update).eq('id', params.studentId).select('id');
  if (error) throw new Error(`students 수정 실패: ${error.message}`);
  assertAffected(data, 'students 수정');
}
