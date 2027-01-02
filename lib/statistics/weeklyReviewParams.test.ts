import { describe, expect, it } from 'vitest';
import {
  parseClassReviewParams,
  parseWeeklyOverviewParams,
  resolveWeeklyReportSelection,
  weeklyReportHref,
} from './weeklyReviewParams';

const UUID = '22222222-2222-2222-2222-222222222201';

describe('parseClassReviewParams', () => {
  it('uuid 반 id와 YYYY-MM-DD 날짜를 통과시킨다(요일 무관)', () => {
    expect(parseClassReviewParams(UUID, '2026-09-30')).toEqual({ classId: UUID, date: '2026-09-30' });
  });

  it('형식이 어긋난 값은 null', () => {
    expect(parseClassReviewParams('all', '2026-09-30')).toBeNull(); // 총평은 반 하나 선택 시에만
    expect(parseClassReviewParams('abc', '2026-09-30')).toBeNull();
    expect(parseClassReviewParams(UUID, '2026-13-01')).toBeNull();
    expect(parseClassReviewParams(null, '2026-09-30')).toBeNull();
    expect(parseClassReviewParams(UUID, undefined)).toBeNull();
  });
});

describe('parseWeeklyOverviewParams', () => {
  it("'all' 또는 uuid와 일요일 날짜를 통과시킨다", () => {
    expect(parseWeeklyOverviewParams('all', '2026-09-27')).toEqual({ classId: 'all', weekStart: '2026-09-27' });
    expect(parseWeeklyOverviewParams(UUID, '2026-09-27')).toEqual({ classId: UUID, weekStart: '2026-09-27' });
  });

  it('일요일이 아니거나 형식이 어긋나면 null', () => {
    expect(parseWeeklyOverviewParams('all', '2026-09-28')).toBeNull(); // 월요일
    expect(parseWeeklyOverviewParams('abc', '2026-09-27')).toBeNull();
    expect(parseWeeklyOverviewParams('all', '2026-13-01')).toBeNull();
    expect(parseWeeklyOverviewParams(null, '2026-09-27')).toBeNull();
    expect(parseWeeklyOverviewParams('all', undefined)).toBeNull();
  });
});

describe('resolveWeeklyReportSelection', () => {
  const resolve = (query: { classId?: string | null; weekStart?: string | null }) =>
    resolveWeeklyReportSelection(query, [UUID], '2026-12-27');

  it('유효한 주와 볼 수 있는 반은 그대로 쓴다', () => {
    const selection = { classId: UUID, weekStart: '2026-09-27' };
    expect(resolve(selection)).toEqual({ ...selection, invalid: false });
    expect(weeklyReportHref(resolve(selection))).toBe(`/weekly-report?weekStart=2026-09-27&classId=${UUID}`);
  });

  it('빠진 값은 안내 없이 기본값으로 채운다', () => {
    expect(resolve({})).toEqual({ classId: 'all', weekStart: '2026-12-27', invalid: false });
    expect(resolve({ classId: UUID, weekStart: null })).toEqual({ classId: UUID, weekStart: '2026-12-27', invalid: false });
  });

  it('없는 날짜·일요일이 아닌 날짜·볼 수 없는 반은 그 값만 기본값으로 되돌리고 알린다', () => {
    expect(resolve({ classId: UUID, weekStart: '2026-02-30' })).toEqual({ classId: UUID, weekStart: '2026-12-27', invalid: true });
    expect(resolve({ classId: UUID, weekStart: '2026-09-28' })).toMatchObject({ weekStart: '2026-12-27', invalid: true });
    expect(resolve({ classId: '22222222-2222-2222-2222-222222222299', weekStart: '2026-09-27' })).toEqual({
      classId: 'all',
      weekStart: '2026-09-27',
      invalid: true,
    });
    expect(resolve({ classId: '', weekStart: '' })).toEqual({ classId: 'all', weekStart: '2026-12-27', invalid: true });
  });
});
