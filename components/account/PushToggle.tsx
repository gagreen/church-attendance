'use client';

import { useEffect, useState } from 'react';
import { subscribePush, unsubscribePush } from '@/app/actions/push';
import { Toggle, useAction, useToast } from '@/components/shared/ui';
import type { SaveResult } from '@/lib/actionResult';
import { getDeviceSubscription } from '@/lib/notifications/device';

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

type Status = 'checking' | 'iosInstall' | 'unsupported' | 'denied' | 'off' | 'on';

const NOTICES: Partial<Record<Status, string>> = {
  unsupported: '이 브라우저는 알림을 지원하지 않습니다. 최신 Chrome·Edge·Safari·Firefox에서 열어 주세요.',
  denied: '이 사이트의 알림이 차단되어 있습니다. 브라우저(또는 휴대폰) 설정에서 알림을 허용한 뒤 새로고침해 주세요.',
};

// iPadOS Safari는 Mac으로 표시되므로 터치 지원으로 구분한다.
function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

// myEndpoints: 서버에 저장된 내 구독. 이 브라우저의 구독이 다른 계정 것이거나 서버에서 지워졌으면 꺼짐으로 본다.
async function readStatus(myEndpoints: string[]): Promise<Status> {
  if (isIOS() && !window.matchMedia('(display-mode: standalone)').matches) return 'iosInstall';
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';

  const subscription = await getDeviceSubscription();
  return subscription && myEndpoints.includes(subscription.endpoint) ? 'on' : 'off';
}

async function subscribeDevice(): Promise<PushSubscription> {
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  const registration = await navigator.serviceWorker.ready;

  // 남아 있던 구독은 이전 계정이나 예전 서버 키의 것일 수 있어 새로 만든다.
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: VAPID_PUBLIC_KEY });
}

export function PushToggle({ myEndpoints }: { myEndpoints: string[] }) {
  const [status, setStatus] = useState<Status>('checking');
  const toast = useToast();
  const { pending, run } = useAction(toast.show);

  useEffect(() => {
    let cancelled = false;
    readStatus(myEndpoints)
      .catch((e): Status => {
        console.error('알림 상태 확인 실패:', e);
        return 'unsupported';
      })
      .then((next) => {
        if (!cancelled) setStatus(next);
      });
    return () => {
      cancelled = true;
    };
  }, [myEndpoints]);

  async function enable(): Promise<SaveResult> {
    if (!VAPID_PUBLIC_KEY) return { ok: false, error: '알림 서버 설정이 아직 끝나지 않았습니다. 관리자에게 알려 주세요.' };

    // iOS는 버튼을 누른 직후에만 권한을 물을 수 있어 다른 비동기 작업보다 먼저 부른다.
    const permission = await Notification.requestPermission();
    if (permission === 'denied') setStatus('denied');
    if (permission !== 'granted') return { ok: false, error: '알림 권한을 허용해야 켤 수 있습니다.' };

    let subscription: PushSubscription;
    try {
      subscription = await subscribeDevice();
    } catch (e) {
      console.error('푸시 구독 실패:', e);
      return { ok: false, error: '이 기기에서 알림을 켜지 못했습니다. 다시 시도해 주세요.' };
    }
    return subscribePush(subscription.toJSON());
  }

  async function disable(): Promise<SaveResult> {
    const subscription = await getDeviceSubscription();
    if (!subscription) return { ok: true };

    const result = await unsubscribePush(subscription.endpoint);
    // 서버 행이 지워지면 발송되지 않으므로 브라우저 쪽 해제 실패는 결과에 영향을 주지 않는다.
    if (result.ok) await subscription.unsubscribe().catch((e) => console.error('브라우저 구독 해제 실패:', e));
    return result;
  }

  async function change(next: boolean) {
    if (await run(next ? enable : disable)) setStatus(next ? 'on' : 'off');
  }

  return (
    <section className="mt-6">
      {status === 'iosInstall' ? (
        <div className="rounded-xl border border-zinc-200 p-4 text-sm dark:border-zinc-800">
          <p className="font-medium">홈 화면에 추가하면 알림을 받을 수 있습니다.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-zinc-600 dark:text-zinc-300">
            <li>Safari에서 이 앱을 열고 공유 버튼을 누릅니다.</li>
            <li>‘홈 화면에 추가’를 고릅니다.</li>
            <li>홈 화면의 ‘출석 관리’를 열어 로그인한 뒤 이 화면에서 알림을 켭니다.</li>
          </ol>
          <p className="mt-2 text-xs text-zinc-500">iOS·iPadOS 16.4 이상이 필요합니다.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 py-1 pl-3 pr-1 dark:border-zinc-800">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">이 기기에서 알림 받기</p>
              <p className="text-xs text-zinc-500">기기마다 따로 켭니다. 로그아웃하면 꺼집니다.</p>
            </div>
            <Toggle
              label="이 기기에서 알림 받기"
              checked={status === 'on'}
              disabled={pending || (status !== 'on' && status !== 'off')}
              onChange={change}
            />
          </div>
          {NOTICES[status] && (
            <p role="alert" className="pb-2 pr-2 text-sm text-amber-700 dark:text-amber-300">
              {NOTICES[status]}
            </p>
          )}
        </div>
      )}
      {toast.node}
    </section>
  );
}
