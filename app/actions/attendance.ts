'use server';

import { requireTeacher } from '@/lib/auth';
import { toFailure } from '@/lib/actionResult';
import { splitRecordedElsewhere, withCurrentClasses } from '@/lib/auth/permissions';
import { thisWeekSundayInKST } from '@/lib/date';
import { listAccessibleClasses, listAssignedClassIds, type ClassOption } from '@/lib/db/classes';
import { listActiveStudents } from '@/lib/db/students';
import {
  insertMissingAttendance,
  listAttendanceForDate,
  listStudentsRecordedElsewhere,
  upsertAttendance,
  upsertAttendanceBatch,
  type AttendanceBatchEntry,
  type AttendanceStatus,
} from '@/lib/db/attendance';

export type { AttendanceBatchEntry, AttendanceStatus } from '@/lib/db/attendance';
export type { ClassOption } from '@/lib/db/classes';

export type AttendanceViewRow = {
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  gradeLabel: string | null; // 선택한 날짜 기준 학년/나이(부서 표시 설정). null = 미지정
  status: AttendanceStatus | null; // null = 미체크
  comment: string | null;
  // 같은 날짜 기록이 이전 부서나 볼 수 없는 반(재편성 전 반 등)에 있음. 상태·코멘트는 비우고 읽기 전용으로 둔다
  // ((date, student_id)가 유일해서 저장하면 그 기록을 덮어쓰거나, RLS에 막혀 일괄 저장 전체가 실패한다).
  recordedInOtherDepartment: boolean;
};

export type AttendanceInitialContext = {
  departmentId: string; // 이 화면이 보여 주는 부서(쿠키의 현재 부서와 다를 수 있다). 새가족 추가 대상
  classOptions: ClassOption[];
  defaultClassId: string; // 'all' 또는 class id
  defaultDate: string;
  showLateButton: boolean; // 현재 부서 show_late_button — 상태 버튼·요약 바의 `지각` 표시 여부
  showTeacherAttendance: boolean; // false면 교사 탭을 숨긴다
};

// 화면 최초 진입 시 컨텍스트 바 기본값. 로그인 직후 별도 화면 없이 이 화면으로 바로 들어오므로
// (docs/screens/attendance-input.md) 서버에서 반/날짜 기본값을 한 번에 계산해 내려준다.
// localStorage에 기억된 값이 있으면 클라이언트에서 이 기본값을 덮어쓴다.
export async function getAttendanceInitialContext(): Promise<AttendanceInitialContext> {
  const teacher = await requireTeacher();
  const classOptions = await listAccessibleClasses(teacher.department.id);

  let defaultClassId = 'all';
  if (teacher.role === 'teacher') {
    const assigned = await listAssignedClassIds(teacher.id, teacher.department.id);
    defaultClassId = assigned[0] ?? 'all';
  }

  return {
    departmentId: teacher.department.id,
    classOptions,
    defaultClassId,
    defaultDate: thisWeekSundayInKST(),
    showLateButton: teacher.department.showLateButton,
    showTeacherAttendance: teacher.department.showTeacherAttendance,
  };
}

export type GetAttendanceViewParams = { classId: string; date: string };

export async function getAttendanceView(params: GetAttendanceViewParams): Promise<AttendanceViewRow[]> {
  const teacher = await requireTeacher();

  const students = await listActiveStudents(params.classId, teacher.department, params.date);
  if (students.length === 0) return [];

  const studentIds = students.map((s) => s.id);
  const [records, elsewhere] = await Promise.all([
    listAttendanceForDate(params.date, studentIds),
    listStudentsRecordedElsewhere(params.date, studentIds),
  ]);
  const recordByStudent = new Map(records.map((r) => [r.studentId, r]));

  return students.map((s) => {
    const recordedInOtherDepartment = elsewhere.has(s.id);
    const record = recordedInOtherDepartment ? undefined : recordByStudent.get(s.id);
    return {
      studentId: s.id,
      studentName: s.name,
      classId: s.classId,
      className: s.className,
      gradeLabel: s.gradeLabel,
      status: record?.status ?? null,
      comment: record?.comment ?? null,
      recordedInOtherDepartment,
    };
  });
}

export type SaveResult = { ok: true } | { ok: false; error: string };

export type SaveAttendanceStatusParams = {
  studentId: string;
  classId: string;
  date: string;
  status: AttendanceStatus;
};

export async function saveAttendanceStatus(params: SaveAttendanceStatusParams): Promise<SaveResult> {
  const teacher = await requireTeacher();
  try {
    const [target] = await withCurrentClasses(teacher, [params]);
    await upsertAttendance({
      studentId: target.studentId,
      classId: target.classId,
      date: params.date,
      status: params.status,
      teacherId: teacher.id,
    });
    return { ok: true };
  } catch (e) {
    return toFailure('출석 상태 저장 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type SaveAttendanceCommentParams = {
  studentId: string;
  classId: string;
  date: string;
  comment: string;
};

export async function saveAttendanceComment(params: SaveAttendanceCommentParams): Promise<SaveResult> {
  const teacher = await requireTeacher();
  try {
    const trimmed = params.comment.trim();
    const [target] = await withCurrentClasses(teacher, [params]);
    await upsertAttendance({
      studentId: target.studentId,
      classId: target.classId,
      date: params.date,
      comment: trimmed === '' ? null : trimmed,
      teacherId: teacher.id,
    });
    return { ok: true };
  } catch (e) {
    return toFailure('코멘트 저장 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

// API 호출 절약을 위해 상태 버튼/코멘트는 탭마다 즉시 저장하지 않고 화면(usePendingAttendance)이
// 들고 있다가 아래 두 경로로만 서버에 올린다: ① 반/날짜/탭 전환·화면 이탈 시 이 액션, ② 브라우저 탭을
// 닫거나 다른 곳으로 이동할 때는 Server Action 응답을 기다릴 수 없어 대신 sendBeacon →
// app/api/attendance/flush(Route Handler)로 보낸다. docs/screens/attendance-input.md 참고.
export type SaveAttendanceBatchParams = { date: string; entries: AttendanceBatchEntry[] };

// skippedStudentIds: 같은 날짜에 이전 부서·볼 수 없는 반의 기록이 있어 저장하지 않은 학생(나머지는 저장됨). 화면은 그 학생의 입력을 되돌린다.
export type BatchSaveResult = { ok: true; skippedStudentIds: string[] } | { ok: false; error: string };

export async function saveAttendanceBatch(params: SaveAttendanceBatchParams): Promise<BatchSaveResult> {
  const teacher = await requireTeacher();
  try {
    const { kept, skippedIds } = await splitRecordedElsewhere(
      params.date,
      await withCurrentClasses(teacher, params.entries)
    );
    await upsertAttendanceBatch({ date: params.date, entries: kept, teacherId: teacher.id });
    return { ok: true, skippedStudentIds: [...skippedIds] };
  } catch (e) {
    return toFailure('출석 일괄 저장 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type CloseAttendanceParams = {
  date: string;
  students: { studentId: string; classId: string }[]; // 미체크 → 결석 자동 채움 대상
  entries: AttendanceBatchEntry[]; // 아직 서버에 못 보낸 대기 중인 명시적 변경분(같이 흘려보냄)
};

// "출석 종료": 대기 중이던 변경분을 먼저 반영하고, 그래도 미체크로 남은 학생들을 결석으로 채운다.
// 교사가 명시적으로 누른 동작이므로 recorded_by가 그 교사로 남고, 자동 채움은 이미 기록이 있는 학생을
// 건드리지 않는다(ignoreDuplicates) — 명시적 변경분(entries)은 반대로 덮어쓴다(upsertAttendanceBatch).
export async function closeAttendanceAsAbsent(params: CloseAttendanceParams): Promise<BatchSaveResult> {
  const teacher = await requireTeacher();
  try {
    const [entries, students] = await Promise.all([
      withCurrentClasses(teacher, params.entries),
      withCurrentClasses(teacher, params.students),
    ]);
    const { kept, skippedIds } = await splitRecordedElsewhere(params.date, [...entries, ...students]);
    const keptIds = new Set(kept.map((e) => e.studentId));
    await upsertAttendanceBatch({
      date: params.date,
      entries: entries.filter((e) => keptIds.has(e.studentId)),
      teacherId: teacher.id,
    });
    await insertMissingAttendance({
      date: params.date,
      students: students.filter((s) => keptIds.has(s.studentId)),
      status: '결석',
      teacherId: teacher.id,
    });
    return { ok: true, skippedStudentIds: [...skippedIds] };
  } catch (e) {
    return toFailure('출석 종료 일괄 저장 실패', e, '출석 종료 처리에 실패했습니다. 다시 시도해 주세요.');
  }
}
