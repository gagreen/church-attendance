'use server';

import { redirect } from 'next/navigation';
import {
  resendSignUpConfirmation,
  signInWithEmailPassword,
  signInWithSeedPassword,
  signOutCurrentUser,
  signUpWithEmailPassword,
  startGoogleSignIn,
  type SignUpFailure,
} from '@/lib/auth';
import { deletePushSubscription } from '@/lib/db/push';
import { isValidEmail, normalizeEmail } from '@/lib/masterValidation';
import { parseSignUp } from '@/lib/auth/passwordRules';
import { safeNextPath } from '@/lib/auth/redirect';
import { isSeedAccountEmail } from '@/lib/auth/seedAccounts';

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
        result.reason === 'blocked'
          ? '교회 관리자가 사용을 막은 계정입니다.'
          : '로그인에 실패했습니다. 로컬 Supabase가 켜져 있고 `supabase db reset`으로 시드를 적용했는지 확인해 주세요.',
    };
  }
  redirect(safeNextPath(formData.get('next')));
}

// unconfirmedEmail: 확인 메일 링크를 아직 안 누른 계정 — 화면이 다시 보내기 버튼을 보여준다.
export type PasswordSignInState = { error?: string; unconfirmedEmail?: string };

export async function signInWithPassword(
  _prev: PasswordSignInState,
  formData: FormData
): Promise<PasswordSignInState> {
  const email = normalizeEmail(String(formData.get('email') ?? ''));
  const password = formData.get('password');
  if (!isValidEmail(email) || typeof password !== 'string' || password === '') {
    return { error: '이메일과 비밀번호를 입력해 주세요.' };
  }

  let result: Awaited<ReturnType<typeof signInWithEmailPassword>>;
  try {
    result = await signInWithEmailPassword(email, password);
  } catch (e) {
    console.error('비밀번호 로그인 중 예외:', e);
    result = { ok: false, reason: 'auth_failed' };
  }
  if (!result.ok) {
    if (result.reason === 'email_not_confirmed') {
      return { error: '가입 확인 메일의 링크를 먼저 눌러 주세요.', unconfirmedEmail: email };
    }
    return {
      error:
        result.reason === 'invalid_credentials'
          ? '이메일 또는 비밀번호가 올바르지 않습니다.'
          : result.reason === 'blocked'
            ? '교회 관리자가 사용을 막은 계정입니다.'
            : '로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    };
  }
  redirect(safeNextPath(formData.get('next')));
}

const EMAIL_FAILURE_MESSAGES: Record<SignUpFailure, string> = {
  weak_password: '더 안전한 비밀번호를 입력해 주세요.',
  rate_limited: '메일 발송 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  failed: '요청에 실패했습니다. 잠시 후 다시 시도해 주세요.',
};

// sentTo: 확인 메일을 보낸 이메일. 이미 가입된 이메일이어도 같은 화면을 보여준다(계정 존재 여부 노출 방지).
export type SignUpState = { error?: string; sentTo?: string };

export async function signUp(_prev: SignUpState, formData: FormData): Promise<SignUpState> {
  const input = parseSignUp({
    name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
    passwordConfirm: formData.get('passwordConfirm'),
  });
  if (!input.ok) return { error: input.error };

  try {
    const result = await signUpWithEmailPassword(input);
    if (!result.ok) return { error: EMAIL_FAILURE_MESSAGES[result.reason] };
  } catch (e) {
    console.error('가입 중 예외:', e);
    return { error: EMAIL_FAILURE_MESSAGES.failed };
  }
  return { sentTo: input.email };
}

export type ResendState = { error?: string; sent?: boolean };

export async function resendConfirmation(_prev: ResendState, formData: FormData): Promise<ResendState> {
  const email = normalizeEmail(String(formData.get('email') ?? ''));
  if (!isValidEmail(email)) return { error: '이메일 형식이 올바르지 않습니다.' };

  try {
    const result = await resendSignUpConfirmation(email);
    if (!result.ok) return { error: EMAIL_FAILURE_MESSAGES[result.reason] };
  } catch (e) {
    console.error('확인 메일 재발송 중 예외:', e);
    return { error: EMAIL_FAILURE_MESSAGES.failed };
  }
  return { sent: true };
}

// pushEndpoint: 이 기기의 알림 구독. 공용 기기에 이전 사용자의 알림이 가지 않게 로그아웃 전에 지운다(세션이 있어야 지울 수 있다).
export async function signOut(pushEndpoint?: string): Promise<void> {
  if (typeof pushEndpoint === 'string') {
    try {
      await deletePushSubscription(pushEndpoint);
    } catch (e) {
      console.error('로그아웃 중 알림 구독 해제 실패:', e);
    }
  }

  await signOutCurrentUser();
  redirect('/login');
}
