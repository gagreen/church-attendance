import { describe, expect, it } from 'vitest';
import type { AttendanceTeacher } from './teacherAttendance';
import { mergeTeacherStats } from './teacherStatistics';

const teachers: AttendanceTeacher[] = [
  { memberId: 'm1', name: '김선생', classNames: ['1반'], isPending: false },
  { memberId: 'm2', name: '박선생', classNames: [], isPending: true },
];

const stat = { recorded_count: 4, present_count: 2, late_count: 1, absent_count: 1, worship_count: 0, present_rate: 75 };

describe('mergeTeacherStats', () => {
  it('명단 순서대로 집계를 붙이고 기록 없는 교사는 0건·출석률 null로 둔다', () => {
    const { teachers: rows } = mergeTeacherStats(teachers, [{ member_id: 'm1', ...stat }], '2026-09');
    expect(rows[0]).toEqual({
      memberId: 'm1',
      teacherName: '김선생',
      classNames: ['1반'],
      isPending: false,
      recordedCount: 4,
      presentRate: 75,
      counts: { 출석: 2, 지각: 1, 결석: 1, 공예배: 0 },
    });
    expect(rows[1]).toMatchObject({ memberId: 'm2', isPending: true, recordedCount: 0, presentRate: null });
  });

  it('member_id가 null인 행은 부서 합계가 되고, 예상 슬롯은 교사 수 x 일요일 수다', () => {
    const { summary, teachers: rows } = mergeTeacherStats(teachers, [{ member_id: null, ...stat }], '2026-08');
    expect(summary).toMatchObject({ recordedCount: 4, presentRate: 75, expectedSlots: 10 });
    expect(rows).toHaveLength(2);
  });

  it('전원 결석(0%)과 기록 없음(null)을 구분한다', () => {
    const absent = { ...stat, present_count: 0, late_count: 0, absent_count: 4, present_rate: 0 };
    expect(mergeTeacherStats(teachers, [{ member_id: null, ...absent }], '2026-09').summary.presentRate).toBe(0);
    expect(mergeTeacherStats(teachers, [], '2026-09').summary.presentRate).toBeNull();
  });
});
