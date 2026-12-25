'use server';

import { revalidatePath } from 'next/cache';
import { DEPARTMENT_ADMIN_ERROR, requireDepartmentAdmin, requireTeacher } from '@/lib/auth';
import { toFailure } from '@/lib/actionResult';
import { todayInKST } from '@/lib/date';
import {
  addStudentNote as insertStudentNote,
  deleteStudentNote as removeStudentNote,
  findNoteStudentId,
  getStudentProfile,
  insertStudent,
  listStudentNotes,
  updateStudentRow,
} from '@/lib/db/students';
import {
  assertClassesAdministrable,
  assertClassesInCurrentDepartment,
  assertStudentInCurrentDepartment,
  assertStudentsWritable,
  resolveStudentDepartment,
} from '@/lib/auth/permissions';
import { isGradeOffset, isUuid, isValidEnrolledDate, normalizeName, parseBirthDate } from '@/lib/masterValidation';
import {
  listAttendanceHistoryForYear,
  listAttendanceYearsForStudent,
  type AttendanceStatus,
} from '@/lib/db/attendance';

export type { AttendanceStatus } from '@/lib/db/attendance';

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
  };
  availableYears: number[]; // 이 학생의 기록이 존재하는 연도 목록(드롭다운용)
  notes: StudentDetailNote[];
  attendanceHistory: AttendanceHistoryRow[];
  summary: AttendanceSummary;
  showLateButton: boolean; // 학생 부서의 show_late_button — 상태 버튼의 `지각` 표시 여부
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
    },
    availableYears,
    notes,
    attendanceHistory,
    summary,
    showLateButton: department.showLateButton,
  };
}

export type SaveResult = { ok: true } | { ok: false; error: string };

export type AddStudentNoteParams = { studentId: string; note: string };

export async function addStudentNote(params: AddStudentNoteParams): Promise<SaveResult> {
  const teacher = await requireTeacher();

  const trimmed = params.note.trim();
  if (trimmed === '') return { ok: false, error: '메모 내용을 입력해 주세요.' };

  try {
    await assertStudentsWritable(teacher, [params.studentId]);
    await insertStudentNote({ studentId: params.studentId, note: trimmed, teacherId: teacher.id });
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

// ---------------------------------------------------------------------------------------------
// 마스터 관리(관리자 전용) — docs/screens/master-management.md
// ---------------------------------------------------------------------------------------------

const BIRTH_DATE_ERROR = '생년월일이 올바르지 않습니다. (오늘 이전 날짜)';
const GRADE_OFFSET_ERROR = '학년 보정 값이 올바르지 않습니다.';

export type CreateStudentParams = {
  departmentId: string; // 화면을 렌더할 때의 부서(쿠키의 현재 부서와 다를 수 있다)
  name: string;
  classId: string;
  birthDate: string | null; // null = 미입력
  gradeOffset: number;
  enrolledDate?: string;
};

export async function createStudent(params: CreateStudentParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;

  const name = normalizeName(params.name);
  if (!name) return { ok: false, error: '학생 이름을 입력해 주세요. (50자 이내)' };
  if (!isUuid(params.classId)) return { ok: false, error: '반을 선택해 주세요.' };
  const birthDate = parseBirthDate(params.birthDate, todayInKST());
  if (!birthDate.ok) return { ok: false, error: BIRTH_DATE_ERROR };
  if (!isGradeOffset(params.gradeOffset)) return { ok: false, error: GRADE_OFFSET_ERROR };
  const enrolledDate = params.enrolledDate ?? todayInKST();
  if (!isValidEnrolledDate(enrolledDate)) return { ok: false, error: '등록일 형식이 올바르지 않습니다.' };

  try {
    await assertClassesInCurrentDepartment(admin, [params.classId]);
    await insertStudent({
      name,
      classId: params.classId,
      birthDate: birthDate.birthDate,
      gradeOffset: params.gradeOffset,
      enrolledDate,
    });
    revalidatePath('/settings');
    return { ok: true };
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
};

export async function updateStudent(params: UpdateStudentParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;

  if (!isUuid(params.studentId)) return { ok: false, error: '잘못된 요청입니다.' };
  if (params.classId !== undefined && !isUuid(params.classId)) return { ok: false, error: '반 값이 올바르지 않습니다.' };
  if (params.isActive !== undefined && typeof params.isActive !== 'boolean') {
    return { ok: false, error: '잘못된 요청입니다.' };
  }
  let name: string | undefined;
  if (params.name !== undefined) {
    const normalized = normalizeName(params.name);
    if (!normalized) return { ok: false, error: '학생 이름을 입력해 주세요. (50자 이내)' };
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
    });
    revalidatePath('/settings');
    return { ok: true };
  } catch (e) {
    return toFailure('학생 수정 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}
