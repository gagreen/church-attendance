import { describe, expect, it } from 'vitest';
import { formatGrade, monthsOld, promotionDate, schoolYearOf, studentAge } from './studentAge';

const input = (birthDate: string | null, gradeOffset = 0, legacyGrade: string | null = null) => ({
  birthDate,
  gradeOffset,
  legacyGrade,
});

describe('promotionDate / schoolYearOf', () => {
  it('1월 첫 일요일이 진급일이다', () => {
    expect(promotionDate(2027)).toBe('2027-01-03');
    expect(promotionDate(2023)).toBe('2023-01-01'); // 1/1이 일요일인 해
  });

  it('진급일 전날까지는 전년도, 진급일부터 그 해 학년도', () => {
    expect(schoolYearOf('2027-01-02')).toBe(2026);
    expect(schoolYearOf('2027-01-03')).toBe(2027);
    expect(schoolYearOf('2023-01-01')).toBe(2023);
    expect(schoolYearOf('2022-12-31')).toBe(2022);
  });
});

describe('studentAge — 학년', () => {
  it('2019년생은 2026학년도 초1, 진급 주일부터 초2', () => {
    expect(studentAge(input('2019-03-05'), 'grade', '2026-12-27').label).toBe('초1');
    expect(studentAge(input('2019-03-05'), 'grade', '2027-01-02').label).toBe('초1');
    expect(studentAge(input('2019-03-05'), 'grade', '2027-01-03').label).toBe('초2');
  });

  it('같은 해 1월생과 12월생은 같은 학년', () => {
    expect(studentAge(input('2013-01-01'), 'grade', '2026-12-13').label).toBe('중1');
    expect(studentAge(input('2013-12-31'), 'grade', '2026-12-13').label).toBe('중1');
  });

  it('offset ±1은 학년만 바꾸고 나이는 그대로', () => {
    expect(studentAge(input('2019-03-05', 1), 'grade', '2026-12-13').label).toBe('초2');
    expect(studentAge(input('2019-03-05', -1), 'grade', '2026-12-13').label).toBe('미취학');
    expect(studentAge(input('2019-03-05', 1), 'age', '2026-12-13').label).toBe('7세');
    expect(studentAge(input('2019-03-05', -1), 'age', '2026-12-13').label).toBe('7세');
  });

  it('미취학·졸업 경계', () => {
    expect(formatGrade(0)).toBe('미취학');
    expect(formatGrade(1)).toBe('초1');
    expect(formatGrade(6)).toBe('초6');
    expect(formatGrade(7)).toBe('중1');
    expect(formatGrade(12)).toBe('고3');
    expect(formatGrade(13)).toBe('졸업');
  });

  it('과거 날짜 기준이면 그 당시 학년', () => {
    expect(studentAge(input('2013-05-01'), 'grade', '2026-06-07').label).toBe('중1');
    expect(studentAge(input('2013-05-01'), 'grade', '2025-06-01').label).toBe('초6');
  });

  it('정렬 rank는 학년 번호', () => {
    expect(studentAge(input('2013-05-01'), 'grade', '2026-12-13').rank).toBe(7);
  });
});

describe('studentAge — 생년월일 없음', () => {
  it('기존 grade가 있으면 그대로 표시하고 학년 번호로 정렬한다', () => {
    expect(studentAge(input(null, 0, '고3'), 'grade', '2026-12-13')).toEqual({ label: '고3', rank: 12 });
    expect(studentAge(input(null, 0, '중1'), 'age', '2026-12-13')).toEqual({ label: '중1', rank: 13 });
    expect(studentAge(input(null, 0, '중1'), 'months', '2026-12-13')).toEqual({ label: '중1', rank: null });
  });

  it('둘 다 없으면 미지정(null)', () => {
    expect(studentAge(input(null), 'grade', '2026-12-13')).toEqual({ label: null, rank: null });
  });
});

describe('studentAge — 기수', () => {
  const label = (birthDate: string, offset = 0, date = '2026-12-13') => studentAge(input(birthDate, offset), 'cohort', date).label;

  it('출생연도 - 1947 - 학년 보정', () => {
    expect(label('2002-06-01')).toBe('55기');
    expect(label('2003-06-01')).toBe('56기');
    expect(label('2003-02-01', 1)).toBe('55기'); // 빠른 2003년생
    expect(label('2003-06-01', -1)).toBe('57기');
  });

  it('조회 날짜와 무관하다', () => {
    expect(label('2002-06-01', 0, '2020-01-01')).toBe('55기');
    expect(label('2002-06-01', 0, '2030-12-31')).toBe('55기');
  });

  it('선배(작은 기수)가 위로 정렬된다', () => {
    const rank = (birthDate: string) => studentAge(input(birthDate), 'cohort', '2026-12-13').rank!;
    expect(rank('2002-06-01')).toBeGreaterThan(rank('2003-06-01'));
  });

  it('생년월일이 없으면 기존 학년을 보이고 맨 아래로 정렬한다', () => {
    expect(studentAge(input(null, 0, '고3'), 'cohort', '2026-12-13')).toEqual({ label: '고3', rank: null });
    expect(studentAge(input(null), 'cohort', '2026-12-13')).toEqual({ label: null, rank: null });
  });
});

describe('monthsOld', () => {
  it('생일 전날은 1개월 덜, 당일부터 채운다', () => {
    expect(monthsOld('2025-03-15', '2026-03-14')).toBe(11);
    expect(monthsOld('2025-03-15', '2026-03-15')).toBe(12);
  });

  it('월말 생일: 1/31생은 2월 말일에 1개월', () => {
    expect(monthsOld('2026-01-31', '2026-02-27')).toBe(0);
    expect(monthsOld('2026-01-31', '2026-02-28')).toBe(1);
    expect(monthsOld('2026-01-31', '2026-03-30')).toBe(1);
    expect(monthsOld('2026-01-31', '2026-03-31')).toBe(2);
  });

  it('0개월 · 출생 전은 0', () => {
    expect(monthsOld('2026-12-01', '2026-12-13')).toBe(0);
    expect(monthsOld('2026-12-20', '2026-12-13')).toBe(0);
  });

  it('개월 수 모드 라벨', () => {
    expect(studentAge(input('2025-03-15'), 'months', '2026-03-15')).toEqual({ label: '12개월', rank: 12 });
  });
});
