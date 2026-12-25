import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAccess } from '@/lib/auth';
import { ChangePasswordForm } from '@/components/auth/AuthForms';
import { SignOutButton } from '@/components/auth/SignOutButton';

export const metadata: Metadata = { title: '비밀번호 변경 · 교회 출석 관리' };

// 본인 비밀번호 변경. 배정 대기·활성 부서 없음 상태에서도 열린다. 관리자가 임시 비밀번호로 재설정한 계정은
// 바꿀 때까지 이 화면만 쓸 수 있다(로그아웃은 허용).
export default async function ChangePasswordPage() {
  const access = await getAccess();
  if (access.status === 'unauthenticated') redirect('/login?next=/account/password');
  if (access.status === 'blocked') redirect('/login?error=blocked');
  const forced = access.status === 'mustChangePassword';
  const email = access.status === 'ok' ? access.teacher.email : access.status === 'noDepartment' ? access.account.email : access.email;

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="text-center text-xl font-semibold">비밀번호 변경</h1>
        {forced ? (
          <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            관리자가 임시 비밀번호로 재설정했습니다. 계속하려면 새 비밀번호로 바꿔 주세요.
          </p>
        ) : (
          <p className="mt-3 text-center text-sm text-zinc-500">
            새 비밀번호를 정하면 이 이메일과 비밀번호로도 로그인할 수 있습니다(Google 로그인은 그대로 됩니다).
          </p>
        )}
        {email && <p className="mt-3 break-all text-center text-sm font-medium">{email}</p>}
        <div className="mt-6">
          <ChangePasswordForm />
        </div>
        <div className="mt-4 flex items-center justify-center gap-3">
          {!forced && (
            <Link href="/" className="text-sm text-zinc-600 underline dark:text-zinc-300">
              돌아가기
            </Link>
          )}
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
