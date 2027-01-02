import { createClient } from '@/lib/supabase/server';
import type { TablesInsert } from '@/lib/database.types';
import { recordRowId, writeVersioned, type IdVersion, type VersionedEntry, type WriteMode, type WriteOutcome } from '@/lib/db/versionedWrite';

export type AttendanceStatus = '출석' | '지각' | '결석' | '공예배';

export type AttendanceRecord = {
  studentId: string;
  status: AttendanceStatus;
  comment: string | null;
  version: string;
};

// 특정 날짜에 이미 저장된 출석 기록만 조회한다(학생 목록과는 별개 — attendance.ts 호출부에서 병합).
// class_id가 아니라 student_id로 필터링한다: 저장 당시의 class_id(그 시점 소속 반)와 학생의 현재
// class_id가 반 이동으로 달라져도, 학생 기준으로는 그 기록이 항상 붙어 있어야 하기 때문이다.
export async function listAttendanceForDate(
  date: string,
  studentIds: string[]
): Promise<AttendanceRecord[]> {
  if (studentIds.length === 0) return [];
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('attendance')
    .select('student_id, status, comment, last_modified_at')
    .eq('date', date)
    .in('student_id', studentIds);
  if (error) throw new Error(`attendance 조회 실패: ${error.message}`);

  return (data ?? []).map((r) => ({
    studentId: r.student_id,
    status: r.status as AttendanceStatus,
    comment: r.comment,
    version: r.last_modified_at,
  }));
}

// 같은 날짜에 이전 부서의 반이나 호출자가 볼 수 없는 반(재편성 전 반 등)으로 기록된 출석이 있는 학생 id. 호출자가 못 보는
// 기록이라 DB 함수(security definer)로 판정하고, 어느 반인지·상태·코멘트는 받지 않는다.
export async function listStudentsRecordedElsewhere(date: string, studentIds: string[]): Promise<Set<string>> {
  if (studentIds.length === 0) return new Set();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('students_recorded_elsewhere', {
    p_date: date,
    p_student_ids: studentIds,
  });
  if (error) throw new Error(`students_recorded_elsewhere 조회 실패: ${error.message}`);
  return new Set(data ?? []);
}

type UpsertAttendanceParams = {
  date: string;
  classId: string;
  studentId: string;
  teacherId: string;
  // undefined = 이 컬럼은 건드리지 않음(coalesce), null = 명시적으로 비움, 값 = 그 값으로 설정.
  status?: AttendanceStatus;
  comment?: string | null;
};

// upsert(onConflict: 'date,student_id')로만 쓴다. recorded_by/recorded_at 보존, last_modified_at 갱신은
// DB 트리거(attendance_set_audit_fields, 0004 마이그레이션)가 담당한다 — 여기서는 감사 필드를 신경 쓰지
// 않고 그대로 보낸다.
export async function upsertAttendance(params: UpsertAttendanceParams): Promise<void> {
  const supabase = await createClient();

  // status가 not null이라, upsert가 실제로는 update로 끝나는 경우(코멘트만 저장)에도 Postgres는
  // insert 쪽에 제안하는 튜플 전체에 대해 not null 제약을 먼저 검증한다(ON CONFLICT로 update가 될지는
  // 그 다음에 결정됨) — 그래서 status를 아예 안 보내면 이미 행이 있어도 오류가 난다. 기존 값을 읽어
  // 채워서 "값은 그대로, 다른 컬럼만 갱신"을 만든다. 이 조회에서 행이 없으면 상태를 먼저 선택해야
  // 하는데 안 된 상태(화면상 코멘트 버튼이 막혀 있어야 정상)이므로 명확한 에러로 알린다.
  let status = params.status;
  if (status === undefined) {
    const { data: existing, error: existingError } = await supabase
      .from('attendance')
      .select('status')
      .eq('date', params.date)
      .eq('student_id', params.studentId)
      .maybeSingle();
    if (existingError) throw new Error(`attendance 조회 실패: ${existingError.message}`);
    if (!existing) throw new Error('출석 상태를 먼저 선택해야 코멘트를 저장할 수 있습니다.');
    status = existing.status as AttendanceStatus;
  }

  const row: TablesInsert<'attendance'> = {
    date: params.date,
    class_id: params.classId,
    student_id: params.studentId,
    recorded_by: params.teacherId,
    last_modified_by: params.teacherId,
    status,
  };
  if (params.comment !== undefined) row.comment = params.comment;

  const { error } = await supabase.from('attendance').upsert(row, { onConflict: 'date,student_id' });
  if (error) throw new Error(`attendance 저장 실패: ${error.message}`);
}

export type AttendanceBatchEntry = VersionedEntry & {
  studentId: string;
  classId: string;
};

type WriteAttendanceBatchParams = {
  date: string;
  requestId: string;
  entries: AttendanceBatchEntry[];
  teacherId: string;
  mode: WriteMode;
};

// API 호출 절약용 일괄 저장: 탭/코멘트 입력마다 즉시 저장하지 않고 화면(usePendingAttendance)이 쌓아둔
// 변경분을 출석 확정·화면 이탈 시 한 번에 올린다. 각 엔트리가 그 학생의 "현재 전체 값"(status까지 포함)
// 이라 upsertAttendance처럼 기존 status를 따로 읽어올 필요가 없다 — 화면이 status가 정해진 행만 큐에
// 넣는다고 보장하기 때문이다(코멘트는 status가 있어야만 입력 가능). 기존 행의 반은 DB 트리거가 지킨다.
export async function writeAttendanceBatch({ date, requestId, entries, teacherId, mode }: WriteAttendanceBatchParams): Promise<WriteOutcome> {
  const supabase = await createClient();

  const toVersions = (rows: { student_id: string; last_modified_at: string }[]) =>
    rows.map((r): IdVersion => [r.student_id, r.last_modified_at]);
  const fail = (message: string) => new Error(`attendance 일괄 저장 실패: ${message}`);

  return writeVersioned<AttendanceBatchEntry>(
    {
      idColumn: 'student_id',
      insert: async (batch) => {
        const rows: TablesInsert<'attendance'>[] = batch.map((e) => ({
          id: recordRowId(requestId, date, e.studentId),
          date,
          class_id: e.classId,
          student_id: e.studentId,
          status: e.status,
          comment: e.comment,
          recorded_by: teacherId,
          last_modified_by: teacherId,
        }));
        const { data, error } = await supabase
          .from('attendance')
          .upsert(rows, { onConflict: 'date,student_id', ignoreDuplicates: true })
          .select('student_id, last_modified_at');
        if (error) throw fail(error.message);
        return toVersions(data);
      },
      update: async (values, filter) => {
        const { data, error } = await supabase
          .from('attendance')
          .update({ ...values, last_modified_by: teacherId })
          .eq('date', date)
          .or(filter)
          .select('student_id, last_modified_at');
        if (error) throw fail(error.message);
        return toVersions(data);
      },
      current: async (ids) => {
        const { data, error } = await supabase
          .from('attendance')
          .select('student_id, id, last_modified_at, recorded_at')
          .eq('date', date)
          .in('student_id', ids);
        if (error) throw fail(error.message);
        return data.map((r) => ({
          id: r.student_id,
          rowId: r.id,
          version: r.last_modified_at,
          recordedAt: r.recorded_at,
        }));
      },
    },
    { date, entries, idOf: (e) => e.studentId, mode, userId: teacherId }
  );
}

type InsertMissingAttendanceParams = {
  date: string;
  requestId: string;
  students: { studentId: string; classId: string }[];
  status: AttendanceStatus;
  teacherId: string;
};

// 출석 확정용: 해당 날짜에 아직 기록이 없는 학생만 status로 채운다. ON CONFLICT DO NOTHING
// (ignoreDuplicates)이라 그 사이 다른 교사가 먼저 입력한 기록은 절대 덮어쓰지 않는다. 실제로 채운 학생을 돌려준다.
export async function insertMissingAttendance(params: InsertMissingAttendanceParams): Promise<IdVersion[]> {
  if (params.students.length === 0) return [];
  const supabase = await createClient();

  const rows: TablesInsert<'attendance'>[] = params.students.map((s) => ({
    id: recordRowId(params.requestId, params.date, s.studentId),
    date: params.date,
    class_id: s.classId,
    student_id: s.studentId,
    status: params.status,
    recorded_by: params.teacherId,
    last_modified_by: params.teacherId,
  }));

  const { data, error } = await supabase
    .from('attendance')
    .upsert(rows, { onConflict: 'date,student_id', ignoreDuplicates: true })
    .select('student_id, last_modified_at');
  if (error) throw new Error(`attendance 일괄 저장 실패: ${error.message}`);
  return data.map((r) => [r.student_id, r.last_modified_at]);
}

// 이 학생의 기록이 존재하는 연도 목록(내림차순) — 학생 상세 화면의 연도 드롭다운/기본값 계산용.
export async function listAttendanceYearsForStudent(studentId: string): Promise<number[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('attendance')
    .select('date')
    .eq('student_id', studentId);
  if (error) throw new Error(`attendance 조회 실패: ${error.message}`);

  const years = new Set((data ?? []).map((r) => Number(r.date.slice(0, 4))));
  return [...years].sort((a, b) => b - a);
}

export type AttendanceHistoryRecord = {
  date: string;
  classId: string;
  status: AttendanceStatus;
  comment: string | null;
};

// 특정 연도(1/1 ~ 다음 해 1/1 미만) 범위의 출석 이력. 실제 저장된 레코드가 있는 날짜만 반환한다
// (미체크 행 없음) — 학생 상세 화면은 과거 전체를 훑어보는 용도라 미체크까지 나열하면 무한정 늘어난다.
// 날짜 내림차순(최신이 위).
export async function listAttendanceHistoryForYear(
  studentId: string,
  year: number
): Promise<AttendanceHistoryRecord[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('attendance')
    .select('date, class_id, status, comment')
    .eq('student_id', studentId)
    .gte('date', `${year}-01-01`)
    .lt('date', `${year + 1}-01-01`)
    .order('date', { ascending: false });
  if (error) throw new Error(`attendance 조회 실패: ${error.message}`);

  return (data ?? []).map((r) => ({
    date: r.date,
    classId: r.class_id,
    status: r.status as AttendanceStatus,
    comment: r.comment,
  }));
}
