'use server';

import ExcelJS from 'exceljs';
import { revalidatePath } from 'next/cache';
import { DEPARTMENT_ADMIN_ERROR, requireDepartmentAdmin, requireTeacher, type Teacher } from '@/lib/auth';
import { toFailure, type SaveResult } from '@/lib/actionResult';
import { todayInKST } from '@/lib/date';
import {
  addStudentNotes,
  deleteStudentNote as removeStudentNote,
  findNoteStudentId,
  getStudentProfile,
  insertNewcomer,
  insertStudents,
  listImportMatches,
  listStudentNotes,
  saveStudentContacts,
  updateStudentRow,
  type StudentContacts,
} from '@/lib/db/students';
import {
  assertClassesAdministrable,
  assertClassesInCurrentDepartment,
  assertStudentInCurrentDepartment,
  assertStudentsWritable,
  resolveStudentDepartment,
  roleInDepartment,
} from '@/lib/auth/permissions';
import { isGradeOffset, isUuid, isValidEnrolledDate, normalizeName, parseBirthDate } from '@/lib/masterValidation';
import {
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ROWS,
  candidateFromClient,
  listNewClasses,
  newClassKey,
  parseStudentSheet,
  planImport,
  validateImportRows,
  type ImportCandidate,
  type ImportDepartment,
  type ImportNewClass,
  type ImportRow,
  type ImportRowResult,
  type PlannedRow,
} from '@/lib/studentImport';
import { parsePersonalInfo, type StudentPersonalInfo } from '@/lib/studentPersonalInfo';
import { TERMS, type TermPreset } from '@/lib/terms';
import { getNewcomerClass, insertClass, listClassesForAdmin, updateClassRow } from '@/lib/db/classes';
import {
  listAttendanceHistoryForYear,
  listAttendanceYearsForStudent,
  type AttendanceStatus,
} from '@/lib/db/attendance';

export type { AttendanceStatus } from '@/lib/db/attendance';
export type { ImportNewClass, ImportRow, ImportRowResult } from '@/lib/studentImport';

export type StudentDetailNote = { id: string; note: string; authorName: string; createdAt: string };

export type AttendanceHistoryRow = {
  date: string;
  classId: string; // 인라인 수정 시 saveAttendanceStatus에 그대로 전달
  status: AttendanceStatus;
  comment: string | null;
};

export type AttendanceSummary = Record<AttendanceStatus, number>;

export type StudentDetailResult = {
  student: {
    name: string;
    gradeLabel: string | null; // 오늘 기준 학년/나이(부서 표시 설정). null = 미지정
    className: string;
    isActive: boolean;
    personalInfo: StudentPersonalInfo;
    canViewContacts: boolean; // false면 전화번호를 볼 권한이 없다(미입력과 구분)
  };
  availableYears: number[]; // 이 학생의 기록이 존재하는 연도 목록(드롭다운용)
  notes: StudentDetailNote[];
  attendanceHistory: AttendanceHistoryRow[];
  summary: AttendanceSummary;
  showLateButton: boolean; // 학생 부서의 show_late_button — 상태 버튼의 `지각` 표시 여부
  termPreset: TermPreset; // 학생 부서의 화면 용어
};

export type GetStudentDetailParams = { studentId: string; year?: number };

// year 생략 시 최신 기록 연도(기록이 하나도 없으면 올해)를 사용한다. 학생이 없거나 RLS로 접근이 막히면
// null을 반환한다(호출부에서 notFound() 처리).
export async function getStudentDetail(params: GetStudentDetailParams): Promise<StudentDetailResult | null> {
  const teacher = await requireTeacher();

  // 현재 부서와 다른 부서 학생이어도(겸임) 이용 가능한 부서면 그 부서 설정으로 보여준다.
  const department = await resolveStudentDepartment(teacher, params.studentId);
  if (!department) return null;
  const profile = await getStudentProfile(params.studentId, department, todayInKST());
  if (!profile) return null;

  const [notes, recordedYears] = await Promise.all([
    listStudentNotes(params.studentId),
    listAttendanceYearsForStudent(params.studentId),
  ]);
  // 드롭다운은 항상 선택 가능한 연도가 하나 이상 있어야 하므로, 기록이 없는 학생은 올해를 기본으로 둔다.
  const availableYears = recordedYears.length > 0 ? recordedYears : [Number(todayInKST().slice(0, 4))];
  const year = params.year ?? availableYears[0];

  const attendanceHistory = await listAttendanceHistoryForYear(params.studentId, year);

  const summary: AttendanceSummary = { 출석: 0, 지각: 0, 결석: 0, 공예배: 0 };
  for (const row of attendanceHistory) summary[row.status] += 1;

  return {
    student: {
      name: profile.name,
      gradeLabel: profile.gradeLabel,
      className: profile.className,
      isActive: profile.isActive,
      personalInfo: profile.personalInfo,
      canViewContacts: profile.canViewContacts,
    },
    availableYears,
    notes,
    attendanceHistory,
    summary,
    showLateButton: department.showLateButton,
    termPreset: department.termPreset,
  };
}

export type AddStudentNoteParams = { studentId: string; note: string };

export async function addStudentNote(params: AddStudentNoteParams): Promise<SaveResult> {
  const teacher = await requireTeacher();

  const trimmed = params.note.trim();
  if (trimmed === '') return { ok: false, error: '메모 내용을 입력해 주세요.' };

  try {
    await assertStudentsWritable(teacher, [params.studentId]);
    await addStudentNotes([{ studentId: params.studentId, note: trimmed }], teacher.id);
    return { ok: true };
  } catch (e) {
    return toFailure('학생 메모 저장 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type DeleteStudentNoteParams = { noteId: string };

export async function deleteStudentNote(params: DeleteStudentNoteParams): Promise<SaveResult> {
  const teacher = await requireTeacher();

  try {
    const studentId = await findNoteStudentId(params.noteId);
    if (!studentId) return { ok: false, error: '메모를 찾을 수 없습니다.' };
    await assertStudentsWritable(teacher, [studentId]);
    await removeStudentNote(params.noteId);
    return { ok: true };
  } catch (e) {
    return toFailure('학생 메모 삭제 실패', e, '삭제에 실패했습니다. 다시 시도해 주세요.');
  }
}

const BIRTH_DATE_ERROR = '생년월일이 올바르지 않습니다. (오늘 이전 날짜)';

export type AddNewcomerParams = {
  departmentId: string; // 화면을 렌더할 때의 부서(쿠키의 현재 부서와 다를 수 있다)
  name: string;
  birthDate: string | null; // null = 미입력
  date: string; // 화면에서 고른 날짜 = 등록일 = `출석`으로 기록할 날짜
  allowDuplicate: boolean; // 같은 이름의 학생이 있어도 추가(사용자 확인 후 재요청)
};

export type AddNewcomerResult =
  | { status: 'ok'; className: string } // className = 새가족 반의 실제 이름
  | { status: 'duplicate' } // 부서에 같은 이름의 학생이 있어 저장하지 않음
  | { status: 'error'; error: string };

// 출석 입력 화면의 새가족 추가. 부서에 역할이 있으면 누구나(관리자·교사·목사님) 할 수 있다.
export async function addNewcomer(params: AddNewcomerParams): Promise<AddNewcomerResult> {
  const teacher = await requireTeacher();
  if (!isUuid(params.departmentId) || !roleInDepartment(teacher, params.departmentId)) {
    return { status: 'error', error: '이 부서에 학생을 추가할 권한이 없습니다.' };
  }

  const membership = teacher.memberships.find((m) => m.department.id === params.departmentId);
  const terms = TERMS[membership?.department.termPreset ?? 'school'];
  const name = normalizeName(params.name);
  if (!name) return { status: 'error', error: `${terms.student} 이름을 입력해 주세요. (50자 이내)` };
  const birthDate = parseBirthDate(params.birthDate, todayInKST());
  if (!birthDate.ok) return { status: 'error', error: BIRTH_DATE_ERROR };
  if (!isValidEnrolledDate(params.date)) return { status: 'error', error: '날짜 형식이 올바르지 않습니다.' };

  try {
    // 저장한 뒤의 조회 실패가 저장 실패로 보이지 않게 반 이름을 먼저 읽는다.
    const newcomerClass = await getNewcomerClass(params.departmentId);
    const result = await insertNewcomer({
      departmentId: params.departmentId,
      name,
      birthDate: birthDate.birthDate,
      date: params.date,
      allowDuplicate: params.allowDuplicate === true,
    });
    if (result === 'duplicate') return { status: 'duplicate' };
    revalidatePath('/'); // 반 선택의 학생 수
    return { status: 'ok', className: newcomerClass.name };
  } catch (e) {
    return { status: 'error', error: toFailure('새가족 추가 실패', e, '추가에 실패했습니다. 다시 시도해 주세요.').error };
  }
}

// ---------------------------------------------------------------------------------------------
// 마스터 관리(관리자 전용) — docs/screens/master-management.md
// ---------------------------------------------------------------------------------------------

const GRADE_OFFSET_ERROR = '학년 보정 값이 올바르지 않습니다.';
const PERSONAL_INFO_ERROR = '추가 정보 값이 올바르지 않습니다.';

// 학생이 저장된 뒤의 전화번호 저장. 실패를 오류로 돌려주면 폼이 열린 채 남아 다시 등록할 때 학생이 중복되므로
// 성공 + 경고로 알린다.
async function saveContactsOrWarn(contacts: StudentContacts, studentTerm: string): Promise<SaveResult> {
  try {
    await saveStudentContacts([contacts], false);
    return { ok: true };
  } catch (e) {
    console.error('전화번호 저장 실패:', e);
    return {
      ok: true,
      warning: `${studentTerm}은 저장됐고 전화번호는 저장되지 않았습니다. 수정에서 다시 저장해 주세요.`,
    };
  }
}

export type CreateStudentParams = {
  departmentId: string; // 화면을 렌더할 때의 부서(쿠키의 현재 부서와 다를 수 있다)
  name: string;
  classId: string;
  birthDate: string | null; // null = 미입력
  gradeOffset: number;
  enrolledDate?: string;
  personalInfo: StudentPersonalInfo;
};

export async function createStudent(params: CreateStudentParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  const terms = TERMS[admin.department.termPreset];

  const name = normalizeName(params.name);
  if (!name) return { ok: false, error: `${terms.student} 이름을 입력해 주세요. (50자 이내)` };
  if (!isUuid(params.classId)) return { ok: false, error: `${terms.class}을 선택해 주세요.` };
  const birthDate = parseBirthDate(params.birthDate, todayInKST());
  if (!birthDate.ok) return { ok: false, error: BIRTH_DATE_ERROR };
  if (!isGradeOffset(params.gradeOffset)) return { ok: false, error: GRADE_OFFSET_ERROR };
  const enrolledDate = params.enrolledDate ?? todayInKST();
  if (!isValidEnrolledDate(enrolledDate)) return { ok: false, error: '등록일 형식이 올바르지 않습니다.' };
  const personalInfo = parsePersonalInfo(params.personalInfo);
  if (!personalInfo) return { ok: false, error: PERSONAL_INFO_ERROR };

  try {
    await assertClassesInCurrentDepartment(admin, [params.classId]);
    const [studentId] = await insertStudents([
      {
        name,
        classId: params.classId,
        birthDate: birthDate.birthDate,
        gradeOffset: params.gradeOffset,
        enrolledDate,
        personalInfo,
      },
    ]);
    const result = await saveContactsOrWarn({ studentId, ...personalInfo }, terms.student);
    revalidatePath('/settings');
    return result;
  } catch (e) {
    return toFailure('학생 등록 실패', e, '등록에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type UpdateStudentParams = {
  departmentId: string; // 화면을 렌더할 때의 부서(쿠키의 현재 부서와 다를 수 있다)
  studentId: string;
  name?: string;
  classId?: string;
  birthDate?: string | null; // null = 미입력으로 되돌림
  gradeOffset?: number;
  isActive?: boolean;
  personalInfo?: StudentPersonalInfo; // 보내면 전체 항목을 바꾼다(null = 비움)
};

export async function updateStudent(params: UpdateStudentParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  const terms = TERMS[admin.department.termPreset];

  if (!isUuid(params.studentId)) return { ok: false, error: '잘못된 요청입니다.' };
  if (params.classId !== undefined && !isUuid(params.classId)) {
    return { ok: false, error: `${terms.class} 값이 올바르지 않습니다.` };
  }
  if (params.isActive !== undefined && typeof params.isActive !== 'boolean') {
    return { ok: false, error: '잘못된 요청입니다.' };
  }
  let name: string | undefined;
  if (params.name !== undefined) {
    const normalized = normalizeName(params.name);
    if (!normalized) return { ok: false, error: `${terms.student} 이름을 입력해 주세요. (50자 이내)` };
    name = normalized;
  }
  // birthDate는 "키 없음"(변경 안 함)과 null(미입력으로 변경)을 구분해야 한다.
  let birthDate: string | null | undefined;
  if (params.birthDate !== undefined) {
    const parsed = parseBirthDate(params.birthDate, todayInKST());
    if (!parsed.ok) return { ok: false, error: BIRTH_DATE_ERROR };
    birthDate = parsed.birthDate;
  }
  if (params.gradeOffset !== undefined && !isGradeOffset(params.gradeOffset)) {
    return { ok: false, error: GRADE_OFFSET_ERROR };
  }
  let personalInfo: StudentPersonalInfo | undefined;
  if (params.personalInfo !== undefined) {
    const parsed = parsePersonalInfo(params.personalInfo);
    if (!parsed) return { ok: false, error: PERSONAL_INFO_ERROR };
    personalInfo = parsed;
  }

  try {
    await assertStudentInCurrentDepartment(admin, params.studentId);
    // 다른 부서 반으로 옮기려면 도착 부서의 관리자이기도 해야 한다.
    if (params.classId !== undefined) await assertClassesAdministrable(admin, [params.classId]);
    await updateStudentRow({
      studentId: params.studentId,
      name,
      classId: params.classId,
      birthDate,
      gradeOffset: params.gradeOffset,
      isActive: params.isActive,
      personalInfo,
    });
    const result: SaveResult = personalInfo
      ? await saveContactsOrWarn({ studentId: params.studentId, ...personalInfo }, terms.student)
      : { ok: true };
    revalidatePath('/settings');
    return result;
  } catch (e) {
    return toFailure('학생 수정 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

// ---------------------------------------------------------------------------------------------
// 엑셀 일괄 등록(관리자 전용) — docs/screens/student-import.md
// ---------------------------------------------------------------------------------------------

export type PreviewStudentImportResult =
  | { ok: true; rows: ImportRowResult[]; validRows: ImportRow[]; newClasses: ImportNewClass[] }
  | { ok: false; error: string }; // 파일 자체 오류(형식·시트·필수 열 없음·크기 초과)

export type CommitStudentImportResult =
  | { ok: true; created: number; updated: number; skipped: ImportRowResult[] }
  | { ok: false; error: string };

const IMPORT_FORBIDDEN = { ok: false, error: '학생을 등록할 수 있는 부서가 없습니다.' } as const;

// 부서는 행마다 적혀 있으므로 현재 부서 하나가 아니라 호출자가 관리자인 모든 활성 부서를 대상으로 한다.
async function listImportDepartments(teacher: Teacher): Promise<ImportDepartment[]> {
  const departments = teacher.memberships.filter((m) => m.role === 'admin').map((m) => m.department);
  const classes = await Promise.all(departments.map((d) => listClassesForAdmin(d.id)));
  return departments.map((d, i) => ({ id: d.id, name: d.name, ageDisplay: d.ageDisplay, classes: classes[i] }));
}

async function checkImport(
  candidates: ImportCandidate[],
  departments: ImportDepartment[],
  createClasses: boolean
): Promise<PlannedRow[]> {
  const today = todayInKST();
  const checked = validateImportRows(candidates, departments, today, createClasses);
  const existing = await listImportMatches(
    departments.map((d) => d.id),
    checked.flatMap((c) => (c.row ? [c.row.birthDate] : []))
  );
  return planImport(checked, existing, today);
}

// 파일을 읽고 검증만 한다(DB 쓰기 없음, 파일은 저장하지 않음).
export async function previewStudentImport(formData: FormData): Promise<PreviewStudentImportResult> {
  const teacher = await requireTeacher();
  if (!teacher.memberships.some((m) => m.role === 'admin')) return IMPORT_FORBIDDEN;

  const file = formData.get('file');
  if (!(file instanceof File)) return { ok: false, error: '파일을 선택해 주세요.' };
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    return { ok: false, error: '.xlsx 파일만 올릴 수 있습니다. 양식 파일에 작성해 주세요.' };
  }
  if (file.size > IMPORT_MAX_BYTES) return { ok: false, error: '파일이 너무 큽니다. (1MB 이하)' };

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch (e) {
    console.error('학생 명단 파일 읽기 실패:', e);
    return { ok: false, error: '엑셀 파일을 읽지 못했습니다. 양식 파일에 작성해 주세요.' };
  }

  try {
    const departments = await listImportDepartments(teacher);
    const parsed = parseStudentSheet(workbook, departments);
    if (!parsed.ok) return parsed;

    const plan = await checkImport(parsed.candidates, departments, formData.get('createClasses') === 'true');
    return {
      ok: true,
      rows: plan.map((p) => p.result),
      validRows: plan.flatMap((p) => (p.action === 'error' ? [] : [p.row])),
      newClasses: listNewClasses(plan, departments),
    };
  } catch (e) {
    return toFailure('학생 명단 검증 실패', e, '명단을 확인하지 못했습니다. 다시 시도해 주세요.');
  }
}

export type CommitStudentImportParams = {
  rows: ImportRow[];
  createClasses: boolean; // 꺼져 있으면 없는 반이 적힌 행은 저장하지 않고 제외한다
};

// 미리보기의 정규화 행을 다시 검증하고 신규/갱신을 다시 판단해, 없는 반을 먼저 준비한 뒤 학생을 저장한다.
export async function commitStudentImport(params: CommitStudentImportParams): Promise<CommitStudentImportResult> {
  const teacher = await requireTeacher();
  if (!teacher.memberships.some((m) => m.role === 'admin')) return IMPORT_FORBIDDEN;
  const rows: unknown = params?.rows;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > IMPORT_MAX_ROWS) {
    return { ok: false, error: '잘못된 요청입니다.' };
  }

  const newClassIds = new Map<string, string>();
  let created = 0;
  let updated = 0;
  let step = '명단 확인';
  try {
    const departments = await listImportDepartments(teacher);
    const plan = await checkImport(rows.map(candidateFromClient), departments, params.createClasses === true);
    const creates = plan.filter((p) => p.action === 'create');
    const updates = plan.filter((p) => p.action === 'update');
    const notes: { studentId: string; note: string }[] = [];
    const contacts: StudentContacts[] = [];

    for (const newClass of listNewClasses(plan, departments)) {
      const { departmentId, name, inactiveClassId } = newClass;
      step = `반 "${name}" ${inactiveClassId ? '다시 활성화' : '생성'}`;
      if (inactiveClassId) await updateClassRow({ classId: inactiveClassId, isActive: true });
      newClassIds.set(newClassKey(newClass), inactiveClassId ?? (await insertClass(name, departmentId)));
    }
    const classIdOf = (row: ImportRow) => (row.newClass ? newClassIds.get(newClassKey(row.newClass))! : row.classId);

    if (creates.length > 0) {
      step = '신규 학생 등록';
      const ids = await insertStudents(
        creates.map(({ row }) => ({
          name: row.name,
          classId: classIdOf(row),
          birthDate: row.birthDate,
          gradeOffset: row.gradeOffset ?? 0,
          enrolledDate: row.enrolledDate ?? todayInKST(),
          personalInfo: row,
        }))
      );
      created = ids.length;
      creates.forEach(({ row, note }, i) => {
        contacts.push({ studentId: ids[i], phone: row.phone, guardianPhone: row.guardianPhone });
        if (note) notes.push({ studentId: ids[i], note });
      });
    }

    for (const { row, studentId, note } of updates) {
      step = `${row.rowNumber}행 ${row.name} 갱신`;
      await updateStudentRow({
        studentId,
        classId: classIdOf(row),
        gradeOffset: row.gradeOffset ?? undefined,
        isActive: true,
        enrolledDate: row.enrolledDate ?? undefined,
        personalInfo: row,
        keepBlankPersonalInfo: true,
      });
      updated += 1;
      contacts.push({ studentId, phone: row.phone, guardianPhone: row.guardianPhone });
      if (note) notes.push({ studentId, note });
    }

    if (notes.length > 0) {
      step = '특이사항 저장';
      await addStudentNotes(notes, teacher.id);
    }

    // 특이사항보다 나중에 저장해서 전화번호가 실패해도 특이사항은 남게 한다.
    step = '전화번호 저장';
    await saveStudentContacts(contacts, true);

    revalidatePath('/settings');
    return { ok: true, created, updated, skipped: plan.flatMap((p) => (p.action === 'error' ? [p.result] : [])) };
  } catch (e) {
    if (newClassIds.size + created + updated > 0) revalidatePath('/settings');
    const { error } = toFailure(`학생 일괄 등록 실패(${step})`, e, `${step} 중 오류가 발생했습니다.`);
    const savedClasses = newClassIds.size > 0 ? `만들거나 다시 활성화한 반 ${newClassIds.size}개와 ` : '';
    return {
      ok: false,
      error: `${error} ${savedClasses}신규 ${created}명 · 갱신 ${updated}명은 저장됐지만 전화번호·특이사항은 빠졌을 수 있습니다. 다시 등록하면 이어서 저장됩니다.`,
    };
  }
}
