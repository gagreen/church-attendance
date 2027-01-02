'use server';

import { requireTeacher, type Teacher } from '@/lib/auth';
import { toFailure } from '@/lib/actionResult';
import { listViewableClasses, splitRecordedElsewhere, withCurrentClasses } from '@/lib/auth/permissions';
import {
  DEPARTMENT_CHANGED,
  TARGETS_CHANGED,
  matchesTargets,
  writeConfirmed,
  type ConfirmResult,
} from '@/lib/attendance/confirm';
import type { WriteOutcome } from '@/lib/db/versionedWrite';
import { thisWeekSundayInKST } from '@/lib/date';
import { listAssignedClassIds, type ClassOption } from '@/lib/db/classes';
import { listActiveStudents } from '@/lib/db/students';
import {
  insertMissingAttendance,
  listAttendanceForDate,
  listStudentsRecordedElsewhere,
  upsertAttendance,
  writeAttendanceBatch,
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
  version: string | null; // 저장할 때 그 사이 바뀌었는지 비교하는 값. null = 기록 없음
  // 같은 날짜 기록이 이전 부서나 볼 수 없는 반(재편성 전 반 등)에 있음. 상태·코멘트는 비우고 읽기 전용으로 둔다
  // ((date, student_id)가 유일해서 저장하면 그 기록을 덮어쓰거나, RLS에 막혀 일괄 저장 전체가 실패한다).
  recordedInOtherDepartment: boolean;
};

export type AttendanceInitialContext = {
  departmentId: string; // 이 화면이 보여 주는 부서(쿠키의 현재 부서와 다를 수 있다). 새가족 추가·출석 확정 대상
  departmentName: string;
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
  const classOptions = await listViewableClasses(teacher);

  // 볼 수 있는 반이 하나뿐이면 `전체`와 다를 것이 없으므로 총평까지 쓸 수 있는 그 반으로 연다.
  let defaultClassId = classOptions.length === 1 ? classOptions[0].id : 'all';
  if (teacher.role === 'teacher') {
    const assigned = await listAssignedClassIds(teacher.id, teacher.department.id);
    // 비활성 반은 담당으로 남아 있어도 고를 수 없으므로 건너뛴다.
    defaultClassId = assigned.find((id) => classOptions.some((c) => c.id === id)) ?? defaultClassId;
  }

  return {
    departmentId: teacher.department.id,
    departmentName: teacher.department.name,
    classOptions,
    defaultClassId,
    defaultDate: thisWeekSundayInKST(),
    showLateButton: teacher.department.showLateButton,
    showTeacherAttendance: teacher.department.showTeacherAttendance,
  };
}

export type GetAttendanceViewParams = { classId: string; date: string };

export async function getAttendanceView(params: GetAttendanceViewParams): Promise<AttendanceViewRow[]> {
  return loadAttendanceView(await requireTeacher(), params);
}

async function loadAttendanceView(teacher: Teacher, params: GetAttendanceViewParams): Promise<AttendanceViewRow[]> {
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
      version: record?.version ?? null,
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
// 닫거나 다른 곳으로 이동할 때는 Server Action 응답을 기다릴 수 없어 대신
// app/api/attendance/flush(Route Handler)로 보낸다.
export type SaveAttendanceBatchParams = { date: string; requestId: string; entries: AttendanceBatchEntry[] };

// skippedStudentIds: 같은 날짜에 이전 부서·볼 수 없는 반의 기록이 있어 저장하지 않은 학생(나머지는 저장됨). 화면은 그 학생의 입력을 되돌린다.
// conflictIds: 그 사이 기록이 바뀌어 저장하지 않은 학생. 화면이 최신 입력을 versions의 새 버전으로 다시 보낸다.
export type BatchSaveResult =
  | ({ ok: true; skippedStudentIds: string[] } & WriteOutcome)
  | { ok: false; error: string };

export async function saveAttendanceBatch(params: SaveAttendanceBatchParams): Promise<BatchSaveResult> {
  const teacher = await requireTeacher();
  try {
    const { kept, skippedIds } = await splitRecordedElsewhere(
      params.date,
      await withCurrentClasses(teacher, params.entries)
    );
    const outcome = await writeAttendanceBatch({
      date: params.date,
      requestId: params.requestId,
      entries: kept,
      teacherId: teacher.id,
      mode: 'strict',
    });
    return { ok: true, skippedStudentIds: [...skippedIds], ...outcome };
  } catch (e) {
    return toFailure('출석 일괄 저장 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type ConfirmAttendanceParams = {
  departmentId: string; // 화면이 보여 준 부서
  classId: string; // 'all' 또는 class id
  date: string;
  requestId: string;
  targetIds: string[]; // 확인창에 보인 수정 가능한 학생 전원
  missing: { studentId: string; classId: string }[]; // 선택하지 않아 결석으로 채울 학생
  entries: AttendanceBatchEntry[]; // 아직 서버에 못 보낸 명시적 변경분(같이 저장)
};

// 출석 확정: 확인창에서 본 명단이 지금도 같고 쓸 대상이 모두 그 안에 있는지 먼저 확인하고(아니면 아무것도 저장하지
// 않는다 — withCurrentClasses는 겸임 부서 학생도 허용하므로 범위 확인을 대신할 수 없다), 대기 중이던 변경분을
// 저장한 뒤 선택하지 않은 학생을 결석으로 채운다. 교사가 명시적으로 누른 동작이므로 recorded_by가 그 교사로 남고,
// 자동 채움은 이미 기록이 있는 학생을 건드리지 않는다 — 명시적 변경분(entries)은 그 사이 기록이 바뀌었으면
// conflictIds로 돌려주고 화면이 다시 보내 덮어쓴다(요청이 늦게 도착한 경우와 구분하기 위해서다).
export async function confirmAttendance(params: ConfirmAttendanceParams): Promise<ConfirmResult> {
  const teacher = await requireTeacher();
  try {
    if (teacher.department.id !== params.departmentId) return DEPARTMENT_CHANGED;
    const current = await loadAttendanceView(teacher, params);
    const currentIds = current.filter((r) => !r.recordedInOtherDepartment).map((r) => r.studentId);
    const writeIds = [...params.entries, ...params.missing].map((e) => e.studentId);
    if (!matchesTargets(currentIds, params.targetIds, writeIds)) return TARGETS_CHANGED;

    const [entries, missing] = await Promise.all([
      withCurrentClasses(teacher, params.entries),
      withCurrentClasses(teacher, params.missing),
    ]);
    const { kept, skippedIds } = await splitRecordedElsewhere(params.date, [...entries, ...missing]);
    const keptIds = new Set(kept.map((e) => e.studentId));
    const keptMissing = missing.filter((m) => keptIds.has(m.studentId));

    return await writeConfirmed({
      skippedIds: [...skippedIds],
      missingIds: keptMissing.map((m) => m.studentId),
      saveEntries: () =>
        writeAttendanceBatch({
          date: params.date,
          requestId: params.requestId,
          entries: entries.filter((e) => keptIds.has(e.studentId)),
          teacherId: teacher.id,
          mode: 'strict',
        }),
      fillMissing: () =>
        insertMissingAttendance({
          date: params.date,
          requestId: params.requestId,
          students: keptMissing,
          status: '결석',
          teacherId: teacher.id,
        }),
    });
  } catch (e) {
    return toFailure('출석 확정 실패', e, '출석을 저장하지 못했습니다. 다시 시도해 주세요.');
  }
}
