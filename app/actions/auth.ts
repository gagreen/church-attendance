'use server';

import { redirect } from 'next/navigation';
import { signInWithSeedPassword, signOutCurrentUser, startGoogleSignIn } from '@/lib/auth';
import { safeNextPath } from '@/lib/redirect';
import { isSeedAccountEmail } from '@/lib/seedAccounts';

export type SignInState = { error?: string };

export async function signInWithGoogle(
  _prev: SignInState,
  formData: FormData
): Promise<SignInState> {
  let result: Awaited<ReturnType<typeof startGoogleSignIn>>;
  try {
    result = await startGoogleSignIn(safeNextPath(formData.get('next')));
  } catch (e) {
    console.error('Google 로그인 시작 중 예외:', e);
    result = { ok: false };
  }
  if (!result.ok) {
    return { error: '로그인을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
  // redirect()는 예외로 동작하므로 try/catch 밖에서 호출한다.
  redirect(result.url);
}

// 개발 모드 전용: 시드 테스트 계정으로 바로 로그인한다. 프로덕션 빌드에서는 항상 거부한다.
export async function signInAsSeedUser(
  _prev: SignInState,
  formData: FormData
): Promise<SignInState> {
  if (process.env.NODE_ENV !== 'development') {
    return { error: '테스트 계정 로그인은 개발 모드에서만 사용할 수 있습니다.' };
  }
  const email = formData.get('email');
  if (!isSeedAccountEmail(email)) return { error: '테스트 계정이 아닙니다.' };

  let result: Awaited<ReturnType<typeof signInWithSeedPassword>>;
  try {
    result = await signInWithSeedPassword(email);
  } catch (e) {
    console.error('테스트 계정 로그인 중 예외:', e);
    result = { ok: false, reason: 'auth_failed' };
  }
  if (!result.ok) {
    return {
      error:
        result.reason === 'not_allowed'
          ? '화이트리스트(teachers)에 없거나 비활성화된 계정입니다.'
          : '로그인에 실패했습니다. 로컬 Supabase가 켜져 있고 `supabase db reset`으로 시드를 적용했는지 확인해 주세요.',
    };
  }
  redirect(safeNextPath(formData.get('next')));
}

export async function signOut(): Promise<void> {
  await signOutCurrentUser();
  redirect('/login');
}
