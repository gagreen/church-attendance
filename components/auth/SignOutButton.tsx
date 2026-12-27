'use client';

import { signOut } from '@/app/actions/auth';
import { detachDeviceSubscription } from '@/lib/notifications/device';

export function SignOutButton({ className }: { className?: string }) {
  return (
    <form action={async () => signOut(await detachDeviceSubscription())}>
      <button
        type="submit"
        className={
          className ??
          'rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800'
        }
      >
        로그아웃
      </button>
    </form>
  );
}
