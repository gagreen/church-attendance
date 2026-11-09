// 통계 > 대시보드 탭의 데이터 모양과 순수 계산(docs/screens/admin-dashboard.md).
// 출석률 자체는 DB 함수(attendance_trend, 0011 예정)가 계산하고, 여기서는 기간 범위와 대비(차이)만 계산한다.
import { addDays, addMonths, sundayOfWeek } from '@/lib/date';
import type { ClassStatRow } from '@/lib/db/statistics';

export const TREND_LENGTH = 12;

export type TrendPoint = {
  bucket: string; // week: 그 주 일요일 YYYY-MM-DD, month: YYYY-MM-01
  presentPeople: number; // 출석 + 지각 + 공예배
  activeStudents: number;
  recordedCount: number;
  presentRate: number | null; // 기록 0건이면 null
};

export type DashboardData = {
  asOf: string; // 기준일(이번 주 일요일)
  weekly: TrendPoint[]; // 오래된 순 TREND_LENGTH개
  monthly: TrendPoint[]; // 오래된 순 TREND_LENGTH개
  thisWeekByClass: { classId: string; className: string; recordedCount: number; activeStudents: number }[];
  classes: ClassStatRow[]; // 이번 달 반별 비교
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

export type DashboardSummary = {
  week: TrendPoint | null;
  month: TrendPoint | null;
  peopleDelta: number | null;
  weekRateDelta: number | null;
  monthRateDelta: number | null;
  classesRecorded: number;
  classesTotal: number;
  missingClassNames: string[];
};

export function summarizeDashboard(data: DashboardData): DashboardSummary {
  // 기록 0건인 주는 출석인원 0이 아니라 "기록 없음"이므로 대비에서 제외한다.
  const people = (p: TrendPoint) => (p.recordedCount === 0 ? null : p.presentPeople);
  const rate = (p: TrendPoint) => p.presentRate;
  return {
    week: data.weekly.at(-1) ?? null,
    month: data.monthly.at(-1) ?? null,
    peopleDelta: lastDelta(data.weekly, people),
    weekRateDelta: lastDelta(data.weekly, rate),
    monthRateDelta: lastDelta(data.monthly, rate),
    classesRecorded: data.thisWeekByClass.filter((c) => c.recordedCount > 0).length,
    classesTotal: data.thisWeekByClass.length,
    missingClassNames: data.thisWeekByClass.filter((c) => c.recordedCount === 0).map((c) => c.className),
  };
}
