import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAccess, type Access } from '@/lib/auth';
import { safeNextPath } from '@/lib/auth/redirect';
import { PasswordLoginForm, ResendConfirmationForm } from '@/components/auth/AuthForms';
import { DevLoginButtons } from '@/components/auth/DevLoginButtons';
import { LoginButton } from '@/components/auth/LoginButton';
import { SignOutButton } from '@/components/auth/SignOutButton';

export const metadata: Metadata = { title: '로그인 · 교회 출석 관리' };

const ERROR_MESSAGES: Record<string, string> = {
  blocked: '사용이 차단된 계정입니다. 교회 관리자에게 문의해 주세요.',
  auth_failed: '로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.',
  cancelled: '로그인이 취소되었습니다.',
  link_invalid: '확인 링크가 만료되었거나 이미 사용되었습니다. 이미 확인했다면 바로 로그인하고, 아니면 확인 메일을 다시 받아 주세요.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { error, next } = await searchParams;
  const nextPath = safeNextPath(next);

  // DB 오류 등으로 조회가 실패해도 로그인 화면이 죽지 않게 한다 — 세션이 남은 채 에러 화면에
  // 갇혀 로그아웃조차 못 하는 상태를 막기 위함이다.
  let access: Access | undefined;
  try {
    access = await getAccess();
  } catch (e) {
    console.error('로그인 화면에서 접근 상태 확인 실패:', e);
  }
  if (access?.status === 'ok') redirect(nextPath);
  if (access?.status === 'pending') redirect('/pending');
  if (access?.status === 'noDepartment') redirect('/settings');
  if (access?.status === 'mustChangePassword') redirect('/account/password');

  // 로그인은 되어 있지만 차단된 계정(예: 교회 관리자가 막은 계정의 남은 세션)
  const blocked = access?.status === 'blocked';
  const checkFailed = access === undefined;
  const errorKey = blocked
    ? 'blocked'
    : checkFailed
      ? 'auth_failed'
      : typeof error === 'string'
        ? error
        : undefined;
  const errorMessage = errorKey ? ERROR_MESSAGES[errorKey] : undefined;

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="text-center text-2xl font-semibold">교회 출석 관리</h1>
        <p className="mt-2 text-center text-sm text-zinc-500">
          이메일 또는 Google 계정으로 로그인해 주세요.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
          >
            {errorMessage}
            {access?.status === 'blocked' && access.email && (
              <span className="mt-1 block text-xs opacity-80">현재 계정: {access.email}</span>
            )}
          </div>
        )}

        {errorKey === 'link_invalid' && (
          <div className="mt-3">
            <ResendConfirmationForm />
          </div>
        )}

        <div className="mt-6 flex flex-col items-center gap-3">
          <PasswordLoginForm next={nextPath === '/' ? undefined : nextPath} />
          <Link href="/signup" className="text-sm text-zinc-600 underline dark:text-zinc-300">
            처음이면 이메일로 가입
          </Link>
          <div className="flex w-full items-center gap-3 text-xs text-zinc-400" aria-hidden="true">
            <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
            또는
            <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
          </div>
          <LoginButton next={nextPath === '/' ? undefined : nextPath} />
          {(blocked || checkFailed) && <SignOutButton />}
          {process.env.NODE_ENV === 'development' && (
            <DevLoginButtons next={nextPath === '/' ? undefined : nextPath} />
          )}
        </div>
      </div>
    </main>
  );
}
