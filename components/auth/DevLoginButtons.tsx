'use client';

import { useActionState } from 'react';
import { signInAsSeedUser, type SignInState } from '@/app/actions/auth';
import { SEED_ACCOUNTS } from '@/lib/auth/seedAccounts';

// 개발 모드 전용 테스트 계정 로그인(로컬 시드 계정). 로그인 화면이 NODE_ENV로 렌더 여부를 결정한다.
export function DevLoginButtons({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(signInAsSeedUser, {});

  return (
    <form action={formAction} className="w-full border-t border-dashed border-line pt-4">
      <p className="mb-2 text-center text-xs font-medium text-dim">테스트 계정으로 로그인 (개발 모드)</p>
      {next && <input type="hidden" name="next" value={next} />}
      <div className="grid grid-cols-1 gap-2">
        {SEED_ACCOUNTS.map((a) => (
          <button
            key={a.email}
            type="submit"
            name="email"
            value={a.email}
            disabled={pending}
            className="min-h-11 rounded-lg border border-line px-3 py-2 text-sm text-ink transition hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {a.label}
          </button>
        ))}
      </div>
      {state.error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
