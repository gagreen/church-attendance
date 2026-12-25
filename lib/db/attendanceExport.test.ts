import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listAttendanceForExport } from './attendanceExport';

type Row = {
  date: string;
  status: string;
  comment: string | null;
  last_modified_at: string;
  classes: { name: string };
  students: { name: string } | null;
};

let table: Row[] = [];
let serverMaxRows = 1000;

// 필터는 DB가 하므로 흉내 내지 않고, range와 서버 상한에 따른 잘림만 재현한다.
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const query = {
      from: () => query,
      select: () => query,
      eq: () => query,
      gte: () => query,
      lt: () => query,
      order: () => query,
      range: async (from: number, to: number) => ({
        data: table.slice(from, Math.min(to + 1, from + serverMaxRows)),
        error: null,
      }),
    };
    return query;
  },
}));

function row(date: string, className: string, studentName: string | null): Row {
  return {
    date,
    status: '출석',
    comment: null,
    last_modified_at: '2026-09-20T00:00:00+00:00',
    classes: { name: className },
    students: studentName === null ? null : { name: studentName },
  };
}

describe('listAttendanceForExport', () => {
  beforeEach(() => {
    serverMaxRows = 1000;
  });

  it('서버 상한을 넘는 기록도 끝까지 읽는다', async () => {
    table = Array.from({ length: 2300 }, (_, i) => row('2026-09-20', '1', String(i)));
    expect(new Set((await listAttendanceForExport('all', '2026-09', 'd')).map((r) => r.studentName)).size).toBe(2300);

    serverMaxRows = 700; // 요청한 페이지보다 서버 상한이 작은 경우
    expect(await listAttendanceForExport('all', '2026-09', 'd')).toHaveLength(2300);
  });

  it('날짜 → 반 → 학생 순으로 정렬하고 이름을 볼 수 없는 학생도 남긴다', async () => {
    table = [
      row('2026-09-20', '1', '가'),
      row('2026-09-13', '10', '가'),
      row('2026-09-13', '2', '나'),
      row('2026-09-13', '2', '가'),
      row('2026-09-20', '2', null),
    ];
    const rows = await listAttendanceForExport('all', '2026-09', 'd');
    expect(rows.map((r) => [r.date, r.className, r.studentName])).toEqual([
      ['2026-09-13', '2', '가'],
      ['2026-09-13', '2', '나'],
      ['2026-09-13', '10', '가'],
      ['2026-09-20', '1', '가'],
      ['2026-09-20', '2', null],
    ]);
  });
});
