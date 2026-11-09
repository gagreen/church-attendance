import { describe, expect, it } from 'vitest';
import { lastDelta, recentMonths, recentSundays, summarizeDashboard, type DashboardData, type TrendPoint } from './dashboard';

const point = (bucket: string, presentPeople: number, recordedCount: number, presentRate: number | null): TrendPoint => ({
  bucket,
  presentPeople,
  activeStudents: 20,
  recordedCount,
  presentRate,
});

describe('recentSundays', () => {
  it('주중 기준일이면 그 주 일요일로 끝나는 12주를 돌려준다', () => {
    const s = recentSundays('2026-11-11');
    expect(s).toHaveLength(12);
    expect(s.at(-1)).toBe('2026-11-08');
    expect(s[0]).toBe('2026-08-23');
  });
});

describe('recentMonths', () => {
  it('연도를 넘어 12개월을 돌려준다', () => {
    const m = recentMonths('2026-03');
    expect(m[0]).toBe('2025-04-01');
    expect(m.at(-1)).toBe('2026-03-01');
  });
});

describe('lastDelta', () => {
  it('마지막 두 값의 차이, 한쪽이 null이면 null', () => {
    expect(lastDelta([1, 4], (x) => x)).toBe(3);
    expect(lastDelta([null, 4], (x) => x)).toBeNull();
    expect(lastDelta([4], (x) => x)).toBeNull();
  });
});

describe('summarizeDashboard', () => {
  it('기록 없는 주는 출석인원 대비에서 빠지고, 미입력 반을 찾는다', () => {
    const data: DashboardData = {
      asOf: '2026-11-08',
      weekly: [point('2026-11-01', 0, 0, null), point('2026-11-08', 17, 20, 85)],
      monthly: [point('2026-10-01', 70, 80, 90), point('2026-11-01', 30, 40, 88)],
      thisWeekByClass: [
        { classId: 'a', className: '중1반', recordedCount: 4, activeStudents: 4 },
        { classId: 'b', className: '고2반', recordedCount: 0, activeStudents: 3 },
      ],
      classes: [],
    };
    const s = summarizeDashboard(data);
    expect(s.peopleDelta).toBeNull();
    expect(s.weekRateDelta).toBeNull();
    expect(s.monthRateDelta).toBe(-2);
    expect(s.classesRecorded).toBe(1);
    expect(s.missingClassNames).toEqual(['고2반']);
  });
});
