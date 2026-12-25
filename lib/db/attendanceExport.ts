import { createClient } from '@/lib/supabase/server';
import { addMonths } from '@/lib/date';

export type AttendanceExportRow = {
  date: string;
  className: string; // 기록 당시의 반
  studentName: string | null; // null = 볼 수 없는 반·부서로 옮겨 이름을 읽을 수 없는 학생
  status: string;
  comment: string | null;
  lastModifiedAt: string; // timestamptz ISO
};

const PAGE_SIZE = 1000;

// 한 부서의 한 달치 출석 기록 원본(날짜 → 반 → 학생 순). 범위는 RLS에 부서 조건을 더한 것이고, 비활성 반·학생의
// 기록도 포함한다.
export async function listAttendanceForExport(
  classId: string | 'all',
  month: string,
  departmentId: string
): Promise<AttendanceExportRow[]> {
  const supabase = await createClient();
  const rows: AttendanceExportRow[] = [];

  // API의 max_rows를 넘으면 에러 없이 잘린다. 서버 상한이 PAGE_SIZE보다 작을 수도 있어, 받은 만큼만 전진하며
  // 빈 페이지가 나올 때까지 읽는다.
  while (true) {
    let query = supabase
      .from('attendance')
      .select('date, status, comment, last_modified_at, classes!inner(name), students(name)')
      .eq('classes.department_id', departmentId)
      .gte('date', `${month}-01`)
      .lt('date', `${addMonths(month, 1)}-01`);
    if (classId !== 'all') query = query.eq('class_id', classId);

    const { data, error } = await query
      .order('date')
      .order('id')
      .range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw new Error(`attendance 내보내기 조회 실패: ${error.message}`);
    if (data.length === 0) break;

    for (const r of data) {
      rows.push({
        date: r.date,
        className: r.classes.name,
        // 타입은 not null FK 기준이라 non-null이지만, RLS로 가려진 학생은 null로 온다.
        studentName: (r.students as { name: string } | null)?.name ?? null,
        status: r.status,
        comment: r.comment,
        lastModifiedAt: r.last_modified_at,
      });
    }
  }

  return rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.className.localeCompare(b.className, 'ko', { numeric: true }) ||
      (a.studentName ?? '').localeCompare(b.studentName ?? '', 'ko')
  );
}
