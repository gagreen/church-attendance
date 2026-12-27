// 비밀이 설정되지 않은 환경에서는 누구도 발송 경로를 부를 수 없다.
export function isCronAuthorized(authorization: string | null, secret: string | undefined): boolean {
  return !!secret && authorization === `Bearer ${secret}`;
}
