export type PushSubscriptionInput = { endpoint: string; p256dh: string; auth: string };

// 서버가 이 주소로 POST하므로 알려진 푸시 서비스의 https 주소만 받는다(내부망 요청 방지).
// DB의 push_subscriptions 제약조건과 같은 규칙이다.
const ENDPOINT_PATTERN =
  /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)+(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com))\/[!-~]+$/;
const P256DH_PATTERN = /^[A-Za-z0-9_-]{87}$/; // P-256 공개키 65바이트
const AUTH_PATTERN = /^[A-Za-z0-9_-]{22}$/; // 16바이트

// 브라우저 PushSubscription.toJSON() 결과를 검증한다. 형식이 틀리면 null.
export function parsePushSubscription(input: unknown): PushSubscriptionInput | null {
  const { endpoint, keys } = (input ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;

  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !ENDPOINT_PATTERN.test(endpoint)) return null;
  if (typeof p256dh !== 'string' || !P256DH_PATTERN.test(p256dh)) return null;
  if (typeof auth !== 'string' || !AUTH_PATTERN.test(auth)) return null;
  return { endpoint, p256dh, auth };
}
