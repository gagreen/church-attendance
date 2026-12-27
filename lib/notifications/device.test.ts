import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { detachDeviceSubscription } from '@/lib/notifications/device';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const stubRegistration = (getRegistration: () => Promise<unknown>) =>
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration } });

it('브라우저 해제가 실패해도 서버에서 지울 endpoint를 돌려준다', async () => {
  const unsubscribe = vi.fn().mockRejectedValue(new Error('network'));
  stubRegistration(async () => ({ pushManager: { getSubscription: async () => ({ endpoint: 'e', unsubscribe }) } }));

  await expect(detachDeviceSubscription()).resolves.toBe('e');
  expect(unsubscribe).toHaveBeenCalledOnce();
});

it('서비스 워커 미지원·미등록·조회 실패여도 끝난다', async () => {
  vi.stubGlobal('navigator', {});
  await expect(detachDeviceSubscription()).resolves.toBeUndefined();

  stubRegistration(async () => undefined);
  await expect(detachDeviceSubscription()).resolves.toBeUndefined();

  stubRegistration(() => Promise.reject(new Error('denied')));
  await expect(detachDeviceSubscription()).resolves.toBeUndefined();
});

it('브라우저가 응답하지 않아도 제한 시간 뒤에 끝난다', async () => {
  stubRegistration(() => new Promise(() => {}));
  const result = detachDeviceSubscription();
  await vi.advanceTimersByTimeAsync(2000);
  await expect(result).resolves.toBeUndefined();
});
