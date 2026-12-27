import { sendNotification, WebPushError } from 'web-push';
import {
  claimNotification,
  deleteExpiredPushSubscription,
  getReminderData,
  listPushSubscriptions,
  releaseNotification,
  type StoredSubscription,
} from '@/lib/db/push';
import { buildReminders, type Reminder } from '@/lib/notifications/reminder';

const REMINDER_TITLE = '출석 입력이 남았어요';

// 꺼져 있던 기기에 며칠 뒤 늦게 뜨지 않도록 하루까지만 보관하게 한다.
const TTL_SECONDS = 24 * 60 * 60;
const TIMEOUT_MS = 10_000;

export type SendSummary = { sent: number; skipped: number; failed: number };

// 그 주 미입력 교사에게 한 번씩 보낸다. skipped는 이미 보낸 사람(중복 호출)이고, 구독이 없는 사람은 세지 않는다.
export async function sendAttendanceReminders(weekStart: string): Promise<SendSummary> {
  const vapidDetails = readVapidDetails();
  const reminders = buildReminders(await getReminderData(weekStart), weekStart);
  const subscriptions = await listPushSubscriptions([...new Set(reminders.map((r) => r.teacherId))]);

  const results = await Promise.all(
    reminders.map(async (reminder) => {
      const devices = subscriptions.filter((s) => s.teacher_id === reminder.teacherId);
      if (devices.length === 0) return null;
      try {
        return await sendOnce(reminder, devices, vapidDetails);
      } catch (e) {
        console.error('리마인드 발송 실패:', e);
        return 'failed';
      }
    })
  );

  const count = (result: string) => results.filter((r) => r === result).length;
  return { sent: count('sent'), skipped: count('skipped'), failed: count('failed') };
}

type VapidDetails = { subject: string; publicKey: string; privateKey: string };

function readVapidDetails(): VapidDetails {
  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!subject || !publicKey || !privateKey) throw new Error('VAPID 환경변수가 설정되지 않았습니다.');
  return { subject, publicKey, privateKey };
}

// 모든 기기에 실패하면 기록을 지워, 다시 호출했을 때 보낼 수 있게 한다.
async function sendOnce(
  reminder: Reminder,
  devices: StoredSubscription[],
  vapidDetails: VapidDetails
): Promise<'sent' | 'skipped' | 'failed'> {
  if (!(await claimNotification(reminder.dedupeKey, reminder.teacherId))) return 'skipped';

  const payload = JSON.stringify({ title: REMINDER_TITLE, body: reminder.body });
  const delivered = await Promise.all(devices.map((device) => sendToDevice(device, payload, vapidDetails)));
  if (delivered.includes(true)) return 'sent';

  await releaseNotification(reminder.dedupeKey, reminder.teacherId);
  return 'failed';
}

async function sendToDevice(device: StoredSubscription, payload: string, vapidDetails: VapidDetails): Promise<boolean> {
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      payload,
      { vapidDetails, TTL: TTL_SECONDS, timeout: TIMEOUT_MS }
    );
    return true;
  } catch (e) {
    // endpoint는 그 기기로 알림을 보낼 수 있는 주소라 로그에 남기지 않는다(WebPushError 객체에 들어 있다).
    const status = e instanceof WebPushError ? e.statusCode : undefined;
    console.error('푸시 전송 실패:', status ?? (e as Error).message);
    if (status === 404 || status === 410) await removeExpired(device.endpoint);
    return false;
  }
}

// 푸시 서비스가 없어졌다고 답한 구독. 정리에 실패해도 다음 발송 때 다시 시도되므로 발송 결과에는 영향을 주지 않는다.
async function removeExpired(endpoint: string): Promise<void> {
  try {
    await deleteExpiredPushSubscription(endpoint);
  } catch (e) {
    console.error((e as Error).message);
  }
}
