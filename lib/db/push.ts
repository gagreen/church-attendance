import { addDays } from '@/lib/date';
import type { ReminderData } from '@/lib/notifications/reminder';
import type { PushSubscriptionInput } from '@/lib/notifications/subscription';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

// ---------------------------------------------------------------------------------------------
// 본인 구독(사용자 세션)
// ---------------------------------------------------------------------------------------------

// 같은 기기를 다른 계정이 쓰던 경우 소유자를 바꿔야 해서 DB 함수로만 저장한다.
export async function savePushSubscription(subscription: PushSubscriptionInput): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: subscription.endpoint,
    p_p256dh: subscription.p256dh,
    p_auth: subscription.auth,
  });
  if (error) throw new Error(`save_push_subscription 실패: ${error.message}`);
}

// 본인 행만 지워진다(RLS). 이미 없는 구독이어도 결과는 같으므로 0건을 실패로 보지 않는다.
export async function deletePushSubscription(endpoint: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
  if (error) throw new Error(`push_subscriptions 삭제 실패: ${error.message}`);
}

export async function listMyPushEndpoints(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('push_subscriptions').select('endpoint');
  if (error) throw new Error(`push_subscriptions 조회 실패: ${error.message}`);
  return data.map((s) => s.endpoint);
}

// ---------------------------------------------------------------------------------------------
// 발송(service_role, RLS 우회). CRON_SECRET을 확인한 cron Route Handler에서만 부른다.
// ---------------------------------------------------------------------------------------------

const PAGE_SIZE = 1000;

// API의 max_rows를 넘으면 에러 없이 잘린다. 받은 만큼만 전진하며 빈 페이지가 나올 때까지 읽는다.
async function fetchAll<T>(
  what: string,
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  while (true) {
    const { data, error } = await page(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw new Error(`${what} 조회 실패: ${error.message}`);
    if (!data || data.length === 0) return rows;
    rows.push(...data);
  }
}

export async function getReminderData(weekStart: string): Promise<ReminderData> {
  const db = createAdminClient();

  const [departments, members, classes, teacherClasses, students, attendance, reviews] = await Promise.all([
    fetchAll('departments', (from, to) =>
      db.from('departments').select('id, is_active, reminder_include_review').order('id').range(from, to)
    ),
    fetchAll('teacher_departments', (from, to) =>
      db
        .from('teacher_departments')
        .select('department_id, teacher_id, role, is_active, teachers(is_active)')
        .order('id')
        .range(from, to)
    ),
    fetchAll('classes', (from, to) =>
      db.from('classes').select('id, name, department_id, is_active').order('id').range(from, to)
    ),
    fetchAll('teacher_classes', (from, to) =>
      db.from('teacher_classes').select('teacher_id, class_id').order('teacher_id').order('class_id').range(from, to)
    ),
    fetchAll('students', (from, to) =>
      db.from('students').select('id, class_id, enrolled_date, is_active').order('id').range(from, to)
    ),
    fetchAll('attendance', (from, to) =>
      db
        .from('attendance')
        .select('student_id')
        .gte('date', weekStart)
        .lte('date', addDays(weekStart, 6))
        .order('id')
        .range(from, to)
    ),
    fetchAll('class_weekly_reviews', (from, to) =>
      db.from('class_weekly_reviews').select('class_id, body').eq('week_start', weekStart).order('id').range(from, to)
    ),
  ]);

  return { departments, members, classes, teacherClasses, students, attendance, reviews };
}

export type StoredSubscription = PushSubscriptionInput & { teacher_id: string };

export async function listPushSubscriptions(teacherIds: string[]): Promise<StoredSubscription[]> {
  const db = createAdminClient();
  return fetchAll('push_subscriptions', (from, to) =>
    db
      .from('push_subscriptions')
      .select('endpoint, teacher_id, p256dh, auth')
      .in('teacher_id', teacherIds)
      .order('endpoint')
      .range(from, to)
  );
}

export async function deleteExpiredPushSubscription(endpoint: string): Promise<void> {
  const { error } = await createAdminClient().from('push_subscriptions').delete().eq('endpoint', endpoint);
  if (error) throw new Error(`만료된 push_subscriptions 삭제 실패: ${error.message}`);
}

// 발송 전에 기록을 먼저 남긴다. 이미 있으면 false — 동시에 두 번 호출돼도 한쪽만 true를 받는다.
export async function claimNotification(dedupeKey: string, teacherId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from('notification_log')
    .upsert({ dedupe_key: dedupeKey, teacher_id: teacherId }, { onConflict: 'dedupe_key,teacher_id', ignoreDuplicates: true })
    .select('teacher_id');
  if (error) throw new Error(`notification_log 기록 실패: ${error.message}`);
  return data.length > 0;
}

export async function releaseNotification(dedupeKey: string, teacherId: string): Promise<void> {
  const { error } = await createAdminClient()
    .from('notification_log')
    .delete()
    .eq('dedupe_key', dedupeKey)
    .eq('teacher_id', teacherId);
  if (error) throw new Error(`notification_log 삭제 실패: ${error.message}`);
}
