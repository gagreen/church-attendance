// 학생 학년·나이·개월 수·기수 계산. DB에는 생년월일과 학년 보정(grade_offset)만 있고, 표시값은 조회 기준일로
// 여기서 계산한다(작년 기록은 그 당시 학년으로 보여야 하므로 기준일을 오늘로 고정하지 않는다).
// 서버 의존이 없어 클라이언트 컴포넌트(입력 미리보기)에서도 import한다.

export type AgeDisplay = 'grade' | 'age' | 'months' | 'cohort';

// 부서 설정 선택지·표의 열 이름에 쓰는 표시 방식 이름.
export const AGE_DISPLAY_LABELS: Record<AgeDisplay, string> = {
  grade: '학년',
  age: '나이',
  months: '개월 수',
  cohort: '기수',
};

export function isAgeDisplay(value: unknown): value is AgeDisplay {
  return typeof value === 'string' && Object.hasOwn(AGE_DISPLAY_LABELS, value);
}

export type StudentAgeInput = {
  birthDate: string | null; // YYYY-MM-DD
  gradeOffset: number; // +1 = 또래보다 한 학년 위(빠른 년생), -1 = 한 학년 아래(유급·유예)
  legacyGrade: string | null; // 생년월일 입력 전 학생의 기존 학년(중1~고3) — 폴백 표시용
};

// label: 화면 표시 문자열(null = 미지정). rank: 정렬용(클수록 위, null = 맨 아래).
export type StudentAge = { label: string | null; rank: number | null };

const LEGACY_GRADE_NUMBER: Record<string, number> = { 중1: 7, 중2: 8, 중3: 9, 고1: 10, 고2: 11, 고3: 12 };

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y, m, d];
}

// 진급일: 그 해 1월의 첫 일요일(교회 기준 — 학교의 3월 진급과 다름).
export function promotionDate(year: number): string {
  const dow = new Date(Date.UTC(year, 0, 1)).getUTCDay();
  return `${year}-01-${String(1 + ((7 - dow) % 7)).padStart(2, '0')}`;
}

// 기준일이 그 해 진급일 이전(1/1~첫 주일 전날)이면 전년도 학년도다.
export function schoolYearOf(date: string): number {
  const year = parts(date)[0];
  return date >= promotionDate(year) ? year : year - 1;
}

// 한국 학제의 출생연도 기준 입학을 가정한다(학년도 - 출생연도 - 6).
export function gradeNumberOf(birthDate: string, gradeOffset: number, date: string): number {
  return schoolYearOf(date) - parts(birthDate)[0] - 6 + gradeOffset;
}

export function formatGrade(n: number): string {
  if (n <= 0) return '미취학';
  if (n <= 6) return `초${n}`;
  if (n <= 9) return `중${n - 6}`;
  if (n <= 12) return `고${n - 9}`;
  return '졸업';
}

// 학년도 동안 바뀌지 않는 나이(학년도 - 출생연도). 학년 보정은 적용하지 않는다.
export function ageOf(birthDate: string, date: string): number {
  return schoolYearOf(date) - parts(birthDate)[0];
}

// 실제 경과 개월 수. 생일 일자가 안 지났으면 1개월 덜 센다. 기준일이 그 달 말일이면 생일 일자가
// 더 커도(1/31생의 2/28) 지난 것으로 본다. 출생 전 날짜는 0.
export function monthsOld(birthDate: string, date: string): number {
  const [by, bm, bd] = parts(birthDate);
  const [y, m, d] = parts(date);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const months = (y - by) * 12 + (m - bm) - (d < bd && d !== lastDay ? 1 : 0);
  return Math.max(0, months);
}

// 청년부 기수. 1948년생이 1기다. 날짜와 무관하고, 학년 보정 +1(빠른 년생)은 한 기수 위(숫자는 1 작다)다.
export function cohortOf(birthDate: string, gradeOffset: number): number {
  return parts(birthDate)[0] - 1947 - gradeOffset;
}

export function studentAge(input: StudentAgeInput, mode: AgeDisplay, date: string): StudentAge {
  if (input.birthDate) {
    if (mode === 'age') {
      const age = ageOf(input.birthDate, date);
      return { label: `${age}세`, rank: age };
    }
    if (mode === 'months') {
      const months = monthsOld(input.birthDate, date);
      return { label: `${months}개월`, rank: months };
    }
    if (mode === 'cohort') {
      const cohort = cohortOf(input.birthDate, input.gradeOffset);
      return { label: `${cohort}기`, rank: -cohort }; // 숫자가 작은 선배가 위
    }
    const grade = gradeNumberOf(input.birthDate, input.gradeOffset, date);
    return { label: formatGrade(grade), rank: grade };
  }

  const legacy = input.legacyGrade ? LEGACY_GRADE_NUMBER[input.legacyGrade] : undefined;
  if (input.legacyGrade && legacy !== undefined) {
    // 폴백 학년은 학년 번호라 나이 모드에서는 나이 축으로 옮겨 정렬하고, 개월 수·기수 모드에서는 정렬하지 않는다.
    return { label: input.legacyGrade, rank: mode === 'grade' ? legacy : mode === 'age' ? legacy + 6 : null };
  }
  return { label: null, rank: null };
}
