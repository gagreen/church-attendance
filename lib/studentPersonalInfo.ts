// 학생 추가 개인정보. 전부 선택 입력이며 null = 모름/미입력. 클라이언트 컴포넌트에서도 import한다.
export type StudentPersonalInfo = {
  school: string | null;
  phone: string | null;
  guardianName: string | null;
  guardianRelation: string | null;
  guardianPhone: string | null;
  infantBaptism: boolean | null;
  catechumen: boolean | null;
  baptism: boolean | null;
};

// 화면 항목 이름이자 일괄 등록 양식의 열 제목이다. 바꾸면 양식 파일도 함께 바꿔야 한다.
export const PERSONAL_TEXT_FIELDS = [
  { key: 'school', label: '학교' },
  { key: 'phone', label: '학생 전화번호' },
  { key: 'guardianName', label: '보호자 이름' },
  { key: 'guardianRelation', label: '보호자 관계' },
  { key: 'guardianPhone', label: '보호자 전화번호' },
] as const;
export const PERSONAL_BOOLEAN_FIELDS = [
  { key: 'infantBaptism', label: '유아세례' },
  { key: 'catechumen', label: '학습' },
  { key: 'baptism', label: '세례/입교' },
] as const;

export const EMPTY_PERSONAL_INFO: StudentPersonalInfo = {
  school: null,
  phone: null,
  guardianName: null,
  guardianRelation: null,
  guardianPhone: null,
  infantBaptism: null,
  catechumen: null,
  baptism: null,
};

// 클라이언트에서 온 값을 검증·정리한다. 문자열은 앞뒤 공백을 제거하고 비면 null. 타입이 다른 값이 있으면 null을 돌려준다.
export function parsePersonalInfo(value: unknown): StudentPersonalInfo | null {
  if (typeof value !== 'object' || value === null) return null;
  const input = value as Record<string, unknown>;
  const info = { ...EMPTY_PERSONAL_INFO };

  for (const { key } of PERSONAL_TEXT_FIELDS) {
    const text = input[key];
    if (text !== null && typeof text !== 'string') return null;
    info[key] = text?.trim() || null;
  }
  for (const { key } of PERSONAL_BOOLEAN_FIELDS) {
    const flag = input[key];
    if (flag !== null && typeof flag !== 'boolean') return null;
    info[key] = flag;
  }
  return info;
}
