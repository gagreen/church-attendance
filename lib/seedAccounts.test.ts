import { describe, expect, it } from 'vitest';
import { isSeedAccountEmail } from './seedAccounts';

describe('isSeedAccountEmail', () => {
  it('시드 계정 이메일만 허용한다', () => {
    expect(isSeedAccountEmail('admin@example.com')).toBe(true);
    expect(isSeedAccountEmail('pastor@example.com')).toBe(true);
    expect(isSeedAccountEmail('pending@example.com')).toBe(true);
    expect(isSeedAccountEmail('someone@gmail.com')).toBe(false);
    expect(isSeedAccountEmail('ADMIN@example.com')).toBe(false);
    expect(isSeedAccountEmail(null)).toBe(false);
  });
});
