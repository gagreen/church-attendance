import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect, unstable_rethrow } from 'next/navigation';
import { getAccess, type Access } from '@/lib/auth';
import { SignUpForm } from '@/components/auth/AuthForms';

export const metadata: Metadata = { title: '가입 · 교회 출석 관리' };

// 이메일·비밀번호 가입. 가입만으로는 권한이 없고, 확인 메일 링크를 누른 뒤 부서 관리자가 배정하거나
// 사전 등록된 이메일이면 바로 들어간다(Google 로그인과 같은 규칙).
export default async function SignUpPage() {
  let access: Access | undefined;
  try {
    access = await getAccess();
  } catch (e) {
    unstable_rethrow(e);
    console.error('가입 화면에서 접근 상태 확인 실패:', e);
  }
  if (access && access.status !== 'unauthenticated') redirect('/login');

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="text-center text-2xl font-semibold">이메일로 가입</h1>
        <p className="mt-2 text-center text-sm text-zinc-500">
          가입 후 확인 메일의 링크를 누르면 로그인됩니다. 부서 관리자가 미리 등록한 이메일이면 바로 쓸 수 있습니다.
        </p>
        <div className="mt-6">
          <SignUpForm />
        </div>
        <p className="mt-4 text-center text-sm">
          <Link href="/login" className="text-zinc-600 underline dark:text-zinc-300">
            이미 계정이 있으면 로그인
          </Link>
        </p>
      </div>
    </main>
  );
}
