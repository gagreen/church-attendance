import { isSunday, isValidDate } from '@/lib/date';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidClassId(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export type ClassReviewParams = { classId: string; date: string };

// 출석 입력 화면 하단 총평용. date는 그 주 아무 날이나 올 수 있다(week_start는 호출부에서 sundayOfWeek로 계산).
export function parseClassReviewParams(classId: unknown, date: unknown): ClassReviewParams | null {
  if (!isValidClassId(classId)) return null;
  if (typeof date !== 'string' || !isValidDate(date)) return null;
  return { classId, date };
}

export type WeeklyOverviewParams = { classId: string | 'all'; weekStart: string };

// 주별 모아보기용. weekStart는 반드시 그 주의 일요일이어야 한다(용어 — "주"의 기준).
export function parseWeeklyOverviewParams(classId: unknown, weekStart: unknown): WeeklyOverviewParams | null {
  if (typeof classId !== 'string') return null;
  if (classId !== 'all' && !isValidClassId(classId)) return null;
  if (typeof weekStart !== 'string' || !isValidDate(weekStart) || !isSunday(weekStart)) return null;
  return { classId, weekStart };
}

export type WeeklyReportSelection = WeeklyOverviewParams & { invalid: boolean };

// 주간보고 주소의 선택값. 빠진 값은 기본값(이번 주, 전체)으로 채우고, 틀린 날짜나 볼 수 없는 반은 기본값으로 되돌리면서
// invalid로 알린다. 서버의 첫 조회와 화면의 필터가 같은 값을 쓰도록 양쪽에서 이 함수를 부른다.
export function resolveWeeklyReportSelection(
  query: { classId?: string | null; weekStart?: string | null },
  allowedClassIds: string[],
  defaultWeekStart: string
): WeeklyReportSelection {
  const classId = query.classId ?? 'all';
  const weekStart = query.weekStart ?? defaultWeekStart;
  const classOk = classId === 'all' || allowedClassIds.includes(classId);
  const weekOk = parseWeeklyOverviewParams('all', weekStart) !== null;

  return {
    classId: classOk ? classId : 'all',
    weekStart: weekOk ? weekStart : defaultWeekStart,
    invalid: !classOk || !weekOk,
  };
}

export function weeklyReportHref(selection: WeeklyOverviewParams): string {
  return `/weekly-report?weekStart=${selection.weekStart}&classId=${selection.classId}`;
}

// 목사님 답글 입력란의 id이자 주소의 앵커.
export function replyAnchor(classId: string): string {
  return `reply-${classId}`;
}
