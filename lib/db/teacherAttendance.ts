import { createClient } from '@/lib/supabase/server';
import type { TablesInsert } from '@/lib/database.types';
import type { AttendanceStatus } from '@/lib/db/attendance';
import { recordRowId, writeVersioned, type IdVersion, type VersionedEntry, type WriteMode, type WriteOutcome } from '@/lib/db/versionedWrite';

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
  version: string;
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
    .select('member_id, status, comment, last_modified_at')
    .eq('date', date)
    .in('member_id', memberIds);
  if (error) throw new Error(`teacher_attendance 조회 실패: ${error.message}`);

  return (data ?? []).map((r) => ({
    memberId: r.member_id,
    status: r.status as AttendanceStatus,
    comment: r.comment,
    version: r.last_modified_at,
  }));
}

export type TeacherAttendanceBatchEntry = VersionedEntry & {
  memberId: string;
};

type WriteTeacherAttendanceBatchParams = {
  date: string;
  requestId: string;
  entries: TeacherAttendanceBatchEntry[];
  recordedBy: string;
  mode: WriteMode;
};

// 저장 규칙은 학생 쪽 writeAttendanceBatch와 같다.
export async function writeTeacherAttendanceBatch({
  date,
  requestId,
  entries,
  recordedBy,
  mode,
}: WriteTeacherAttendanceBatchParams): Promise<WriteOutcome> {
  const supabase = await createClient();

  const toVersions = (rows: { member_id: string; last_modified_at: string }[]) =>
    rows.map((r): IdVersion => [r.member_id, r.last_modified_at]);
  const fail = (message: string) => new Error(`teacher_attendance 일괄 저장 실패: ${message}`);

  return writeVersioned<TeacherAttendanceBatchEntry>(
    {
      idColumn: 'member_id',
      insert: async (batch) => {
        const rows: TablesInsert<'teacher_attendance'>[] = batch.map((e) => ({
          id: recordRowId(requestId, date, e.memberId),
          date,
          member_id: e.memberId,
          status: e.status,
          comment: e.comment,
          recorded_by: recordedBy,
          last_modified_by: recordedBy,
        }));
        const { data, error } = await supabase
          .from('teacher_attendance')
          .upsert(rows, { onConflict: 'date,member_id', ignoreDuplicates: true })
          .select('member_id, last_modified_at');
        if (error) throw fail(error.message);
        return toVersions(data);
      },
      update: async (values, filter) => {
        const { data, error } = await supabase
          .from('teacher_attendance')
          .update({ ...values, last_modified_by: recordedBy })
          .eq('date', date)
          .or(filter)
          .select('member_id, last_modified_at');
        if (error) throw fail(error.message);
        return toVersions(data);
      },
      current: async (ids) => {
        const { data, error } = await supabase
          .from('teacher_attendance')
          .select('member_id, id, last_modified_at, recorded_at')
          .eq('date', date)
          .in('member_id', ids);
        if (error) throw fail(error.message);
        return data.map((r) => ({
          id: r.member_id,
          rowId: r.id,
          version: r.last_modified_at,
          recordedAt: r.recorded_at,
        }));
      },
    },
    { date, entries, idOf: (e) => e.memberId, mode, userId: recordedBy }
  );
}

type InsertMissingTeacherAttendanceParams = {
  date: string;
  requestId: string;
  memberIds: string[];
  status: AttendanceStatus;
  recordedBy: string;
};

// 출석 확정용: 해당 날짜에 아직 기록이 없는 대상만 status로 채운다. ignoreDuplicates(ON CONFLICT
// DO NOTHING)라 그 사이 다른 사용자가 먼저 입력한 기록은 덮어쓰지 않는다. 실제로 채운 소속을 돌려준다.
export async function insertMissingTeacherAttendance(params: InsertMissingTeacherAttendanceParams): Promise<IdVersion[]> {
  if (params.memberIds.length === 0) return [];
  const supabase = await createClient();

  const rows: TablesInsert<'teacher_attendance'>[] = params.memberIds.map((memberId) => ({
    id: recordRowId(params.requestId, params.date, memberId),
    date: params.date,
    member_id: memberId,
    status: params.status,
    recorded_by: params.recordedBy,
    last_modified_by: params.recordedBy,
  }));

  const { data, error } = await supabase
    .from('teacher_attendance')
    .upsert(rows, { onConflict: 'date,member_id', ignoreDuplicates: true })
    .select('member_id, last_modified_at');
  if (error) throw new Error(`teacher_attendance 일괄 저장 실패: ${error.message}`);
  return data.map((r) => [r.member_id, r.last_modified_at]);
}

export type TeacherAttendanceRow = {
  memberId: string; // 화면 행 key와 저장 대기 버퍼 id
  teacherName: string;
  classNames: string[];
  isPending: boolean;
  status: AttendanceStatus | null;
  comment: string | null;
  version: string | null;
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
      version: record?.version ?? null,
    };
  });
}
