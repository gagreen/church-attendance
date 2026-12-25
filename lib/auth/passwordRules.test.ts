import { randomInt } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MIN_LENGTH,
  TEMPORARY_PASSWORD_ALPHABET,
  TEMPORARY_PASSWORD_LENGTH,
  checkNewPassword,
  generateTemporaryPassword,
  parseSignUp,
} from '@/lib/auth/passwordRules';

describe('checkNewPassword', () => {
  it('최소 길이·확인 일치를 검사한다', () => {
    expect(checkNewPassword('a'.repeat(PASSWORD_MIN_LENGTH), 'a'.repeat(PASSWORD_MIN_LENGTH))).toEqual({ ok: true });
    expect(checkNewPassword('a'.repeat(PASSWORD_MIN_LENGTH - 1), 'a'.repeat(PASSWORD_MIN_LENGTH - 1)).ok).toBe(false);
    expect(checkNewPassword('password1', 'password2').ok).toBe(false);
    expect(checkNewPassword(undefined, undefined).ok).toBe(false);
  });
  it('72바이트를 넘으면 거부한다(한글은 글자당 3바이트)', () => {
    expect(checkNewPassword('a'.repeat(72), 'a'.repeat(72)).ok).toBe(true);
    expect(checkNewPassword('a'.repeat(73), 'a'.repeat(73)).ok).toBe(false);
    expect(checkNewPassword('가'.repeat(25), '가'.repeat(25)).ok).toBe(false);
  });
});

describe('parseSignUp', () => {
  const valid = { name: ' 홍길동 ', email: ' Hong@Example.COM ', password: 'password1', passwordConfirm: 'password1' };
  it('이름·이메일을 정리해 돌려준다', () => {
    expect(parseSignUp(valid)).toEqual({ ok: true, name: '홍길동', email: 'hong@example.com', password: 'password1' });
  });
  it('이름·이메일·비밀번호 오류를 거른다', () => {
    expect(parseSignUp({ ...valid, name: ' ' }).ok).toBe(false);
    expect(parseSignUp({ ...valid, name: '가'.repeat(51) }).ok).toBe(false);
    expect(parseSignUp({ ...valid, email: 'hong@example' }).ok).toBe(false);
    expect(parseSignUp({ ...valid, email: null }).ok).toBe(false);
    expect(parseSignUp({ ...valid, passwordConfirm: 'password2' }).ok).toBe(false);
  });
});

describe('generateTemporaryPassword', () => {
  it('정해진 길이로, 헷갈리는 글자 없이 만든다', () => {
    for (let i = 0; i < 200; i++) {
      const password = generateTemporaryPassword(randomInt);
      expect(password).toHaveLength(TEMPORARY_PASSWORD_LENGTH);
      expect(password).not.toMatch(/[0O1lI]/);
      expect([...password].every((c) => TEMPORARY_PASSWORD_ALPHABET.includes(c))).toBe(true);
    }
  });
  it('난수 함수의 값을 그대로 글자로 쓴다', () => {
    expect(generateTemporaryPassword(() => 0)).toBe('A'.repeat(TEMPORARY_PASSWORD_LENGTH));
  });
  it('임시 비밀번호도 최소 길이를 만족한다', () => {
    expect(TEMPORARY_PASSWORD_LENGTH).toBeGreaterThanOrEqual(PASSWORD_MIN_LENGTH);
  });
});
