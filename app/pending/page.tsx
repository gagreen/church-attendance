import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect, unstable_rethrow } from 'next/navigation';
import { getAccess, type Access } from '@/lib/auth';
import { SignOutButton } from '@/components/auth/SignOutButton';

export const metadata: Metadata = { title: '배정 대기 · 교회 출석 관리' };

// 로그인은 했지만 활성 부서 소속이 없는 사용자의 화면. 데이터·메뉴 없이 안내와 로그아웃만 보여준다.
// 관리자가 부서에 배정하면 다음 요청부터 앱에 들어갈 수 있다.
export default async function PendingPage() {
  let access: Access | undefined;
  try {
    access = await getAccess();
  } catch (e) {
    unstable_rethrow(e);
    console.error('대기 화면에서 접근 상태 확인 실패:', e);
  }
  if (access?.status === 'ok') redirect('/');
  if (access?.status === 'noDepartment') redirect('/settings');
  if (access?.status === 'unauthenticated') redirect('/login');
  if (access?.status === 'blocked') redirect('/login?error=blocked');
  if (access?.status === 'mustChangePassword') redirect('/account/password');

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-edge bg-paper p-6 text-center shadow-sm sm:p-8">
        <h1 className="text-xl font-semibold">부서 배정 대기 중</h1>
        {access ? (
          <>
            <p className="mt-3 text-sm text-dim">
              아직 부서에 배정되지 않았습니다. 담당 관리자에게 아래 이메일을 알려 주세요.
            </p>
            {access.email && (
              <p className="mt-4 break-all rounded-lg bg-mint px-3 py-2 text-sm font-medium">
                {access.email}
              </p>
            )}
          </>
        ) : (
          <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
            접근 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.
          </p>
        )}
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link href="/account/password" className="inline-flex min-h-11 items-center text-sm text-dim underline">
            비밀번호 변경
          </Link>
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
