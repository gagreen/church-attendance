import { createClient } from '@/lib/supabase/server';
import { sundaysInMonth } from '@/lib/date';
import type { AttendanceStatus } from '@/lib/db/attendance';
import type { StatusCounts } from '@/lib/db/statistics';
import { listAttendanceTeachers, type AttendanceTeacher } from '@/lib/db/teacherAttendance';

type TeacherMonthStatRecord = {
  member_id: string | null; // null = 부서 합계 행
  recorded_count: number;
  present_count: number;
  late_count: number;
  absent_count: number;
  worship_count: number;
  present_rate: number | null;
};

export type TeacherStat = {
  recordedCount: number;
  presentRate: number | null; // 0~100 정수. 기록이 0건이면 null(정의 불가)
  counts: StatusCounts;
};

export type TeacherStatRow = TeacherStat & {
  memberId: string;
  teacherName: string;
  classNames: string[];
  isPending: boolean;
};

export type TeacherStatisticsResult = {
  summary: TeacherStat & { expectedSlots: number }; // expectedSlots = 교사 수 x 그 달 일요일 수
  teachers: TeacherStatRow[]; // 이름순. 기록이 없는 교사도 포함
};

function toStat(record: TeacherMonthStatRecord | undefined): TeacherStat {
  return {
    recordedCount: record?.recorded_count ?? 0,
    presentRate: record?.present_rate ?? null,
    counts: {
      출석: record?.present_count ?? 0,
      지각: record?.late_count ?? 0,
      결석: record?.absent_count ?? 0,
      공예배: record?.worship_count ?? 0,
    },
  };
}

// 명단에 집계 행을 붙인다. 집계 함수는 기록이 있는 교사만 돌려주므로 기록 없는 교사는 0건으로 채운다.
export function mergeTeacherStats(
  teachers: AttendanceTeacher[],
  records: TeacherMonthStatRecord[],
  month: string
): TeacherStatisticsResult {
  const recordByMember = new Map(records.map((r) => [r.member_id, r]));
  return {
    summary: { ...toStat(recordByMember.get(null)), expectedSlots: teachers.length * sundaysInMonth(month) },
    teachers: teachers.map((t) => ({
      memberId: t.memberId,
      teacherName: t.name,
      classNames: t.classNames,
      isPending: t.isPending,
      ...toStat(recordByMember.get(t.memberId)),
    })),
  };
}

// 교사 통계 탭과 엑셀 내보내기가 공유하는 조회. month: 'YYYY-MM'.
export async function getTeacherStatisticsResult(month: string, departmentId: string): Promise<TeacherStatisticsResult> {
  const supabase = await createClient();

  const [teachers, { data, error }] = await Promise.all([
    listAttendanceTeachers(departmentId),
    supabase.rpc('teacher_month_stats', { p_month: `${month}-01`, p_department_id: departmentId }),
  ]);
  if (error) throw new Error(`teacher_month_stats 조회 실패: ${error.message}`);

  return mergeTeacherStats(teachers, data ?? [], month);
}

// 이 교사 소속의 기록이 있는 연도 목록(내림차순).
export async function listTeacherAttendanceYears(memberId: string): Promise<number[]> {
  const supabase = await createClient();

  const { data, error } = await supabase.from('teacher_attendance').select('date').eq('member_id', memberId);
  if (error) throw new Error(`teacher_attendance 조회 실패: ${error.message}`);

  const years = new Set((data ?? []).map((r) => Number(r.date.slice(0, 4))));
  return [...years].sort((a, b) => b - a);
}

export type TeacherHistoryRow = { date: string; status: AttendanceStatus; comment: string | null };

// 한 해의 출석 이력, 날짜 내림차순. 저장된 기록만 나온다(미체크 제외).
export async function listTeacherAttendanceHistory(memberId: string, year: number): Promise<TeacherHistoryRow[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('teacher_attendance')
    .select('date, status, comment')
    .eq('member_id', memberId)
    .gte('date', `${year}-01-01`)
    .lte('date', `${year}-12-31`)
    .order('date', { ascending: false });
  if (error) throw new Error(`teacher_attendance 조회 실패: ${error.message}`);

  return (data ?? []).map((r) => ({ date: r.date, status: r.status as AttendanceStatus, comment: r.comment }));
}
