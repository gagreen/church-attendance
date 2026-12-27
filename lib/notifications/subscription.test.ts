import { describe, expect, it } from 'vitest';
import { parsePushSubscription } from '@/lib/notifications/subscription';

const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };

describe('parsePushSubscription', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc:DEF-1_2',
    'https://web.push.apple.com/QGx',
    'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
    'https://wns2-pn1p.notify.windows.com/w/?token=BQYA%2f',
  ])('알려진 푸시 서비스는 통과: %s', (endpoint) => {
    expect(parsePushSubscription({ endpoint, expirationTime: null, keys })).toEqual({ endpoint, ...keys });
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/a',
    'https://127.0.0.1/a',
    'https://example.com/a',
    'https://fcm.googleapis.com.evil.com/a',
    'https://evilpush.apple.com/a',
    'https://fcm.googleapis.com@evil.com/a',
    'https://fcm.googleapis.com:8443/a',
    'https://evil.com/https://fcm.googleapis.com/a',
    'https://evil.com\n.push.apple.com/a',
    'https://fcm.googleapis.com/a b',
    `https://fcm.googleapis.com/${'a'.repeat(2048)}`,
  ])('그 밖의 주소는 거부: %s', (endpoint) => {
    expect(parsePushSubscription({ endpoint, keys })).toBeNull();
  });

  it('키가 없거나 길이가 틀리면 거부', () => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/a';
    expect(parsePushSubscription({ endpoint })).toBeNull();
    expect(parsePushSubscription({ endpoint, keys: { ...keys, p256dh: 'short' } })).toBeNull();
    expect(parsePushSubscription({ endpoint, keys: { ...keys, auth: 1 } })).toBeNull();
    expect(parsePushSubscription(null)).toBeNull();
  });
});
