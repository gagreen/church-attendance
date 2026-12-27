'use server';

import { revalidatePath } from 'next/cache';
import { requireTeacher } from '@/lib/auth';
import { toFailure, type SaveResult } from '@/lib/actionResult';
import { deletePushSubscription, savePushSubscription } from '@/lib/db/push';
import { parsePushSubscription } from '@/lib/notifications/subscription';

const NOTIFICATIONS_PATH = '/account/notifications';

// subscription: 브라우저 PushSubscription.toJSON() 결과
export async function subscribePush(subscription: PushSubscriptionJSON): Promise<SaveResult> {
  await requireTeacher();
  const parsed = parsePushSubscription(subscription);
  if (!parsed) return { ok: false, error: '이 브라우저의 알림 서비스는 지원하지 않습니다.' };

  try {
    await savePushSubscription(parsed);
    revalidatePath(NOTIFICATIONS_PATH);
    return { ok: true };
  } catch (e) {
    return toFailure('알림 구독 저장 실패', e, '알림을 켜지 못했습니다. 다시 시도해 주세요.');
  }
}

export async function unsubscribePush(endpoint: string): Promise<SaveResult> {
  await requireTeacher();
  if (typeof endpoint !== 'string') return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await deletePushSubscription(endpoint);
    revalidatePath(NOTIFICATIONS_PATH);
    return { ok: true };
  } catch (e) {
    return toFailure('알림 구독 해제 실패', e, '알림을 끄지 못했습니다. 다시 시도해 주세요.');
  }
}
