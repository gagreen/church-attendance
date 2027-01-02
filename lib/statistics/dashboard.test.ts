import { describe, expect, it } from 'vitest';
import {
  compareClasses,
  lastDelta,
  recentMonths,
  recentSundays,
  summarizeDashboard,
  type ClassWeek,
  type DashboardData,
  type TrendPoint,
} from './dashboard';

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
    expect(s.recentRate).toBe(85);
    expect(s.recentRateDelta).toBeNull();
    expect(s.classesRecorded).toBe(1);
    expect(s.missingClassNames).toEqual(['고2반']);
  });
});

describe('summarizeDashboard 최근 4주', () => {
  const summarize = (weekly: TrendPoint[]) =>
    summarizeDashboard({ asOf: '2027-01-03', weekly, monthly: [], thisWeekByClass: [], classes: [] });
  const sundays = recentSundays('2027-01-03', 9);

  it('주별 비율의 평균이 아니라 건수 합으로 계산하고, 직전 4주와만 비교한다', () => {
    const s = summarize([
      point(sundays[0], 0, 100, 0), // 9주 전은 비교에 들어가지 않는다
      point(sundays[1], 10, 20, 50),
      point(sundays[2], 0, 0, null),
      point(sundays[3], 0, 0, null),
      point(sundays[4], 10, 20, 50),
      point(sundays[5], 18, 20, 90),
      point(sundays[6], 0, 0, null),
      point(sundays[7], 0, 2, 0),
      point(sundays[8], 0, 0, null), // 이번 주 기록이 아직 없어도 값이 나온다
    ]);
    expect(s.recentRate).toBe(82); // 18/22, 주별 평균이면 45
    expect(s.recentRateDelta).toBe(32);
  });

  it('최근 4주에 기록이 없으면 출석률도 대비도 null', () => {
    const s = summarize(sundays.slice(1).map((d, i) => (i < 4 ? point(d, 10, 20, 50) : point(d, 0, 0, null))));
    expect(s.recentRate).toBeNull();
    expect(s.recentRateDelta).toBeNull();
  });
});

describe('compareClasses', () => {
  const week = (bucket: string, classId: string, className: string, 출석: number, 지각: number, 결석: number, 공예배: number): ClassWeek => ({
    bucket,
    classId,
    className,
    recordedCount: 출석 + 지각 + 결석 + 공예배,
    counts: { 출석, 지각, 결석, 공예배 },
  });

  it('asOf를 포함한 4주만 반별로 합산하고 반 이름순으로 돌려준다', () => {
    const rows = [
      week('2026-12-06', 'b', '중2반', 9, 9, 9, 9), // 5주 전은 제외
      week('2026-12-13', 'b', '중2반', 1, 1, 1, 0),
      week('2026-12-13', 'a', '중1반', 0, 0, 0, 0),
      week('2027-01-03', 'b', '중2반', 2, 0, 0, 1),
      week('2027-01-03', 'a', '중1반', 0, 0, 0, 0),
    ];
    expect(compareClasses(rows, '2027-01-03')).toEqual([
      { classId: 'a', className: '중1반', recordedCount: 0, presentRate: null, counts: { 출석: 0, 지각: 0, 결석: 0, 공예배: 0 } },
      { classId: 'b', className: '중2반', recordedCount: 6, presentRate: 83, counts: { 출석: 3, 지각: 1, 결석: 1, 공예배: 1 } },
    ]);
  });
});
