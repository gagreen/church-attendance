'use server';

import { requireTeacher } from '@/lib/auth';
import { toFailure } from '@/lib/actionResult';
import {
  DEPARTMENT_CHANGED,
  TARGETS_CHANGED,
  matchesTargets,
  writeConfirmed,
  type ConfirmResult,
} from '@/lib/attendance/confirm';
import { assertTeacherAttendanceTargets } from '@/lib/auth/permissions';
import {
  insertMissingTeacherAttendance,
  listAttendanceTeachers,
  listTeacherAttendanceForDate,
  mergeTeacherAttendance,
  writeTeacherAttendanceBatch,
  type TeacherAttendanceBatchEntry,
  type TeacherAttendanceRow,
} from '@/lib/db/teacherAttendance';
import type { WriteOutcome } from '@/lib/db/versionedWrite';

// 교사 출석은 현재 부서의 활성 소속 전원(교사·관리자·교역자)이 조회·입력한다 — 교역자도 여기서는 쓰기 가능.
// 대상이 그 부서 활성 role='teacher' 소속인지는 RLS(is_attendance_member)가 강제한다. 로그인 전(사전 등록)
// 교사는 명단에 `isPending`으로 표시된다.

export type { TeacherAttendanceBatchEntry, TeacherAttendanceRow } from '@/lib/db/teacherAttendance';

export async function getTeacherAttendanceView(params: { date: string }): Promise<TeacherAttendanceRow[]> {
  const teacher = await requireTeacher();

  const teachers = await listAttendanceTeachers(teacher.department.id);
  if (teachers.length === 0) return [];

  const records = await listTeacherAttendanceForDate(
    params.date,
    teachers.map((t) => t.memberId)
  );
  return mergeTeacherAttendance(teachers, records);
}

// API 호출 절약: 상태/코멘트는 탭마다 즉시 저장하지 않고 화면이 들고 있다가 날짜 전환·화면 이탈 시
// 이 액션으로, 탭/창을 숨기거나 닫을 때는 app/api/attendance/flush로 보낸다(학생 쪽과 동일).
export async function saveTeacherAttendanceBatch(params: {
  date: string;
  requestId: string;
  entries: TeacherAttendanceBatchEntry[];
}): Promise<({ ok: true } & WriteOutcome) | { ok: false; error: string }> {
  const user = await requireTeacher();
  try {
    await assertTeacherAttendanceTargets(user, params.entries.map((e) => e.memberId));
    const outcome = await writeTeacherAttendanceBatch({ ...params, recordedBy: user.id, mode: 'strict' });
    return { ok: true, ...outcome };
  } catch (e) {
    return toFailure('교사 출석 일괄 저장 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

// 출석 확정: 확인창에서 본 명단이 지금도 현재 부서의 명단과 같고 쓸 대상이 모두 그 안에 있는지 확인한 뒤 변경분을
// 저장하고, 선택하지 않은 대상(로그인 전 교사 포함)을 결석으로 채운다. 아니면 아무것도 저장하지 않는다.
export async function confirmTeacherAttendance(params: {
  departmentId: string;
  date: string;
  requestId: string;
  targetIds: string[];
  missingIds: string[];
  entries: TeacherAttendanceBatchEntry[];
}): Promise<ConfirmResult> {
  const user = await requireTeacher();
  try {
    if (user.department.id !== params.departmentId) return DEPARTMENT_CHANGED;
    const current = await listAttendanceTeachers(user.department.id);
    const currentIds = current.map((t) => t.memberId);
    const writeIds = [...params.entries.map((e) => e.memberId), ...params.missingIds];
    if (!matchesTargets(currentIds, params.targetIds, writeIds)) return TARGETS_CHANGED;

    return await writeConfirmed({
      skippedIds: [],
      missingIds: params.missingIds,
      saveEntries: () =>
        writeTeacherAttendanceBatch({
          date: params.date,
          requestId: params.requestId,
          entries: params.entries,
          recordedBy: user.id,
          mode: 'strict',
        }),
      fillMissing: () =>
        insertMissingTeacherAttendance({
          date: params.date,
          requestId: params.requestId,
          memberIds: params.missingIds,
          status: '결석',
          recordedBy: user.id,
        }),
    });
  } catch (e) {
    return toFailure('교사 출석 확정 실패', e, '출석을 저장하지 못했습니다. 다시 시도해 주세요.');
  }
}
