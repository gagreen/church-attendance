import { expect, it } from 'vitest';
import { isCronAuthorized } from '@/lib/notifications/cronAuth';

it('비밀이 맞을 때만 통과한다', () => {
  expect(isCronAuthorized('Bearer secret', 'secret')).toBe(true);
  expect(isCronAuthorized('Bearer wrong', 'secret')).toBe(false);
  expect(isCronAuthorized(null, 'secret')).toBe(false);
});

it('서버에 비밀이 없으면 항상 거부한다', () => {
  expect(isCronAuthorized('Bearer undefined', undefined)).toBe(false);
  expect(isCronAuthorized('Bearer ', '')).toBe(false);
});
