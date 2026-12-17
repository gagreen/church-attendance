import { createClient } from '@/lib/supabase/server';
import type { TablesInsert } from '@/lib/database.types';
import type { AttendanceStatus } from '@/lib/db/attendance';

// 교사 출석 대상은 부서 소속(teacher_departments) 하나로 식별한다. 사전 등록(로그인 전) 교사도 같은 소속 id라
// 첫 로그인으로 계정이 연결돼도 기록이 그대로 이어진다.

export type AttendanceTeacher = {
  memberId: string;
  name: string;
  classNames: string[]; // 활성 담당 반 이름(가나다순). 없으면 빈 배열
  isPending: boolean; // true면 아직 로그인하지 않은 사전 등록 교사
};

export type TeacherAttendanceRecord = {
  memberId: string;
  status: AttendanceStatus;
  comment: string | null;
};

// 부서의 출석 대상 명단(활성 role='teacher' 소속), 이름 가나다순. teachers/teacher_departments는 본인·관리자만
// 조회 가능해서 security definer 함수(list_attendance_teachers)로만 읽는다. 이메일 등은 내려오지 않는다.
export async function listAttendanceTeachers(departmentId: string): Promise<AttendanceTeacher[]> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc('list_attendance_teachers', { p_department_id: departmentId });
  if (error) throw new Error(`교사 명단 조회 실패: ${error.message}`);

  return (data ?? [])
    .map((t) => ({
      memberId: t.id,
      name: t.name,
      classNames: [...t.class_names].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })),
      isPending: t.is_pending,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

// 특정 날짜에 이미 저장된 교사 출석 기록을 조회한다. 명단과는 별개 — 호출부에서 병합.
export async function listTeacherAttendanceForDate(
  date: string,
  memberIds: string[]
): Promise<TeacherAttendanceRecord[]> {
  if (memberIds.length === 0) return [];
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('teacher_attendance')
    .select('member_id, status, comment')
    .eq('date', date)
    .in('member_id', memberIds);
  if (error) throw new Error(`teacher_attendance 조회 실패: ${error.message}`);

  return (data ?? []).map((r) => ({
    memberId: r.member_id,
    status: r.status as AttendanceStatus,
    comment: r.comment,
  }));
}

export type TeacherAttendanceBatchEntry = {
  memberId: string;
  status: AttendanceStatus;
  comment: string | null;
};

type UpsertTeacherAttendanceBatchParams = {
  date: string;
  entries: TeacherAttendanceBatchEntry[];
  recordedBy: string;
};

// 명시적 편집이므로 상대가 쓴 값이 있어도 그대로 덮어쓴다(학생 쪽 upsertAttendanceBatch와 같은 이유).
export async function upsertTeacherAttendanceBatch(params: UpsertTeacherAttendanceBatchParams): Promise<void> {
  if (params.entries.length === 0) return;
  const supabase = await createClient();

  const rows: TablesInsert<'teacher_attendance'>[] = params.entries.map((e) => ({
    date: params.date,
    member_id: e.memberId,
    status: e.status,
    comment: e.comment,
    recorded_by: params.recordedBy,
    last_modified_by: params.recordedBy,
  }));

  const { error } = await supabase.from('teacher_attendance').upsert(rows, { onConflict: 'date,member_id' });
  if (error) throw new Error(`teacher_attendance 일괄 저장 실패: ${error.message}`);
}

type InsertMissingTeacherAttendanceParams = {
  date: string;
  memberIds: string[];
  status: AttendanceStatus;
  recordedBy: string;
};

// "출석 종료" 일괄 처리용: 해당 날짜에 아직 기록이 없는 대상만 status로 채운다. ignoreDuplicates(ON CONFLICT
// DO NOTHING)라 그 사이 다른 사용자가 먼저 입력한 기록은 덮어쓰지 않는다.
export async function insertMissingTeacherAttendance(params: InsertMissingTeacherAttendanceParams): Promise<void> {
  if (params.memberIds.length === 0) return;
  const supabase = await createClient();

  const rows: TablesInsert<'teacher_attendance'>[] = params.memberIds.map((memberId) => ({
    date: params.date,
    member_id: memberId,
    status: params.status,
    recorded_by: params.recordedBy,
    last_modified_by: params.recordedBy,
  }));

  const { error } = await supabase
    .from('teacher_attendance')
    .upsert(rows, { onConflict: 'date,member_id', ignoreDuplicates: true });
  if (error) throw new Error(`teacher_attendance 일괄 저장 실패: ${error.message}`);
}

export type TeacherAttendanceRow = {
  memberId: string; // 화면 행 key와 저장 대기 버퍼 id
  teacherName: string;
  classNames: string[];
  isPending: boolean;
  status: AttendanceStatus | null;
  comment: string | null;
};

// 명단과 그날의 기록을 합쳐 화면 행으로 만든다(기록 없음 = 미체크 null). 순수 함수라 별도 테스트한다.
export function mergeTeacherAttendance(
  teachers: AttendanceTeacher[],
  records: TeacherAttendanceRecord[]
): TeacherAttendanceRow[] {
  const recordByMember = new Map(records.map((r) => [r.memberId, r]));
  return teachers.map((t) => {
    const record = recordByMember.get(t.memberId);
    return {
      memberId: t.memberId,
      teacherName: t.name,
      classNames: t.classNames,
      isPending: t.isPending,
      status: record?.status ?? null,
      comment: record?.comment ?? null,
    };
  });
}
