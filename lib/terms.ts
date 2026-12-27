// 부서별 화면 용어. 식별자·DB 이름은 그대로 두고 화면에 보이는 단어만 바꾼다.
// 두 벌의 단어는 받침 유무가 서로 같아(반↔목장, 교사↔리더, 학생↔청년) 뒤에 붙는 조사를 그대로 쓸 수 있다.
export type TermPreset = 'school' | 'youth';

export type Terms = { class: string; teacher: string; student: string };

export const TERMS: Record<TermPreset, Terms> = {
  school: { class: '반', teacher: '교사', student: '학생' },
  youth: { class: '목장', teacher: '리더', student: '청년' },
};

// 부서 설정 선택지 이름.
export const TERM_PRESET_LABELS: Record<TermPreset, string> = {
  school: '반 · 교사 · 학생',
  youth: '목장 · 리더 · 청년',
};

export function isTermPreset(value: unknown): value is TermPreset {
  return typeof value === 'string' && Object.hasOwn(TERMS, value);
}
