// 통계 > 대시보드 탭의 데이터 모양과 순수 계산.
// 주별·월별 출석률은 DB 함수 attendance_trend가 계산하고, 여기서는 기간 범위와 대비(차이), 최근 4주 합산을 계산한다.
import { addDays, addMonths, sundayOfWeek } from '@/lib/date';
import type { ClassStatRow, StatusCounts } from '@/lib/db/statistics';

export const TREND_LENGTH = 12;
const RECENT_WEEKS = 4;

export type TrendPoint = {
  bucket: string; // week: 그 주 일요일 YYYY-MM-DD, month: YYYY-MM-01
  presentPeople: number; // 출석 + 지각 + 공예배
  activeStudents: number;
  recordedCount: number;
  presentRate: number | null; // 기록 0건이면 null
};

// 한 반의 한 주 기록.
export type ClassWeek = { bucket: string; classId: string; className: string; recordedCount: number; counts: StatusCounts };

export type ClassCompareRow = Omit<ClassStatRow, 'expectedSlots'>;

export type DashboardData = {
  asOf: string; // 기준일(이번 주 일요일)
  weekly: TrendPoint[]; // 오래된 순 TREND_LENGTH개
  monthly: TrendPoint[]; // 오래된 순 TREND_LENGTH개
  thisWeekByClass: { classId: string; className: string; recordedCount: number; activeStudents: number }[];
  classes: ClassCompareRow[]; // 최근 4주 반별 비교
};

// 기준일이 속한 주를 마지막으로 하는 최근 n주의 일요일들(오래된 순).
export function recentSundays(today: string, n = TREND_LENGTH): string[] {
  const last = sundayOfWeek(today);
  return Array.from({ length: n }, (_, i) => addDays(last, -7 * (n - 1 - i)));
}

// 기준 월(YYYY-MM)을 마지막으로 하는 최근 n개월의 1일(오래된 순).
export function recentMonths(month: string, n = TREND_LENGTH): string[] {
  return Array.from({ length: n }, (_, i) => `${addMonths(month, -(n - 1 - i))}-01`);
}

// 마지막 점과 그 직전 점의 차이. 둘 중 하나라도 값이 없으면 null(대비 표시 안 함).
export function lastDelta<T>(points: T[], pick: (p: T) => number | null): number | null {
  if (points.length < 2) return null;
  const cur = pick(points[points.length - 1]);
  const prev = pick(points[points.length - 2]);
  return cur === null || prev === null ? null : cur - prev;
}

// 주별 비율의 평균이 아니라 건수 합으로 계산한다(기록이 적은 주가 과대 반영되지 않게). 기록 0건이면 null.
function rateOf(presentPeople: number, recordedCount: number): number | null {
  return recordedCount === 0 ? null : Math.round((100 * presentPeople) / recordedCount);
}

function totalRate(points: TrendPoint[]): number | null {
  return rateOf(
    points.reduce((n, p) => n + p.presentPeople, 0),
    points.reduce((n, p) => n + p.recordedCount, 0)
  );
}

// 기준 주(asOf)를 포함한 최근 4주의 반별 합계(반 이름순).
export function compareClasses(rows: ClassWeek[], asOf: string): ClassCompareRow[] {
  const from = addDays(asOf, -7 * (RECENT_WEEKS - 1));
  const byClass = new Map<string, ClassCompareRow>();

  for (const r of rows) {
    if (r.bucket < from || r.bucket > asOf) continue;
    const sum = byClass.get(r.classId) ?? {
      classId: r.classId,
      className: r.className,
      recordedCount: 0,
      presentRate: null,
      counts: { 출석: 0, 지각: 0, 결석: 0, 공예배: 0 },
    };
    sum.recordedCount += r.recordedCount;
    sum.counts.출석 += r.counts.출석;
    sum.counts.지각 += r.counts.지각;
    sum.counts.결석 += r.counts.결석;
    sum.counts.공예배 += r.counts.공예배;
    byClass.set(r.classId, sum);
  }

  return [...byClass.values()]
    .map((c) => ({ ...c, presentRate: rateOf(c.counts.출석 + c.counts.지각 + c.counts.공예배, c.recordedCount) }))
    .sort((a, b) => a.className.localeCompare(b.className, 'ko'));
}

export type DashboardSummary = {
  week: TrendPoint | null;
  recentRate: number | null; // 최근 4주
  peopleDelta: number | null;
  weekRateDelta: number | null;
  recentRateDelta: number | null; // 그 직전 4주 대비
  classesRecorded: number;
  classesTotal: number;
  missingClassNames: string[];
};

export function summarizeDashboard(data: DashboardData): DashboardSummary {
  // 기록 0건인 주는 출석인원 0이 아니라 "기록 없음"이므로 대비에서 제외한다.
  const people = (p: TrendPoint) => (p.recordedCount === 0 ? null : p.presentPeople);
  const rate = (p: TrendPoint) => p.presentRate;
  const recentRates = [
    totalRate(data.weekly.slice(-2 * RECENT_WEEKS, -RECENT_WEEKS)),
    totalRate(data.weekly.slice(-RECENT_WEEKS)),
  ];

  return {
    week: data.weekly.at(-1) ?? null,
    recentRate: recentRates[1],
    peopleDelta: lastDelta(data.weekly, people),
    weekRateDelta: lastDelta(data.weekly, rate),
    recentRateDelta: lastDelta(recentRates, (r) => r),
    classesRecorded: data.thisWeekByClass.filter((c) => c.recordedCount > 0).length,
    classesTotal: data.thisWeekByClass.length,
    missingClassNames: data.thisWeekByClass.filter((c) => c.recordedCount === 0).map((c) => c.className),
  };
}
