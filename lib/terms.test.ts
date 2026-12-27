import { describe, expect, it } from 'vitest';
import { TERMS, isTermPreset } from './terms';

const hasFinalConsonant = (word: string) => (word.charCodeAt(word.length - 1) - 0xac00) % 28 !== 0;

describe('용어', () => {
  it('부서 설정 값에 따라 단어가 정해진다', () => {
    expect(TERMS.school).toEqual({ class: '반', teacher: '교사', student: '학생' });
    expect(TERMS.youth).toEqual({ class: '목장', teacher: '리더', student: '청년' });
  });

  it('같은 자리의 단어는 받침 유무가 같다(문구의 조사를 공유한다)', () => {
    for (const key of ['class', 'teacher', 'student'] as const) {
      expect(hasFinalConsonant(TERMS.youth[key])).toBe(hasFinalConsonant(TERMS.school[key]));
    }
  });

  it('정해진 값만 허용한다', () => {
    expect(isTermPreset('youth')).toBe(true);
    expect(isTermPreset('toString')).toBe(false);
    expect(isTermPreset(null)).toBe(false);
  });
});
