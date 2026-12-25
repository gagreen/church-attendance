import { NextResponse, type NextRequest } from 'next/server';
import { completeEmailConfirmation } from '@/lib/auth';
import { safeNextPath } from '@/lib/auth/redirect';

// 가입 확인 메일의 링크(?token_hash=...&type=email&next=...). 메일 템플릿이 이 경로를 가리킨다.
// 링크를 연 기기에서 바로 로그인되고, 이후는 Google 로그인과 같은 절차(계정 등록·사전 등록 연결·차단 확인)다.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const toLogin = (error: string) => NextResponse.redirect(new URL(`/login?error=${error}`, request.url));

  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  if (!tokenHash || (type !== 'email' && type !== 'signup')) return toLogin('link_invalid');

  let result: Awaited<ReturnType<typeof completeEmailConfirmation>>;
  try {
    result = await completeEmailConfirmation(tokenHash, type);
  } catch (e) {
    console.error('확인 링크 처리 중 예외:', e);
    return toLogin('auth_failed');
  }
  if (!result.ok) return toLogin(result.reason);

  return NextResponse.redirect(new URL(safeNextPath(searchParams.get('next')), request.url));
}
