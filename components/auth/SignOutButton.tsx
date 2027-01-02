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
          'min-h-11 rounded-lg border border-line px-3 py-2 text-sm text-ink transition hover:bg-mint'
        }
      >
        로그아웃
      </button>
    </form>
  );
}
