import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendNotification, WebPushError } from 'web-push';
import * as db from '@/lib/db/push';
import { sendAttendanceReminders } from '@/lib/notifications/send';

vi.mock('@/lib/db/push');
vi.mock('web-push', async (importOriginal) => ({
  ...(await importOriginal<typeof import('web-push')>()),
  sendNotification: vi.fn(),
}));

const WEEK = '2026-12-20';
const device = (endpoint: string) => ({ endpoint, teacher_id: 't', p256dh: 'p', auth: 'a' });
const pushError = (status: number) => new WebPushError('fail', status, {}, '', 'e');

beforeEach(() => {
  vi.stubEnv('VAPID_SUBJECT', 'https://example.com');
  vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'public');
  vi.stubEnv('VAPID_PRIVATE_KEY', 'private');
  vi.spyOn(console, 'error').mockImplementation(() => {});

  // 교사 t가 담당하는 1반의 학생 한 명이 비어 있다.
  vi.mocked(db.getReminderData).mockResolvedValue({
    departments: [{ id: 'd', is_active: true, reminder_include_review: false }],
    members: [{ department_id: 'd', teacher_id: 't', role: 'teacher', is_active: true, teachers: { is_active: true } }],
    classes: [{ id: 'c', name: '1반', department_id: 'd', is_active: true }],
    teacherClasses: [{ teacher_id: 't', class_id: 'c' }],
    students: [{ id: 's', class_id: 'c', enrolled_date: '2026-01-01', is_active: true }],
    attendance: [],
    reviews: [],
  });
  vi.mocked(db.listPushSubscriptions).mockResolvedValue([device('one'), device('two')]);
  vi.mocked(db.claimNotification).mockResolvedValue(true);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe('sendAttendanceReminders', () => {
  it('모든 기기에 보내고 사람 수로 센다', async () => {
    await expect(sendAttendanceReminders(WEEK)).resolves.toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(sendNotification).toHaveBeenCalledTimes(2);
    expect(JSON.parse(vi.mocked(sendNotification).mock.calls[0][1] as string)).toEqual({
      title: '출석 입력이 남았어요',
      body: '1반 출석',
    });
    expect(db.releaseNotification).not.toHaveBeenCalled();
  });

  it('이미 기록이 있으면 보내지 않는다', async () => {
    vi.mocked(db.claimNotification).mockResolvedValue(false);
    await expect(sendAttendanceReminders(WEEK)).resolves.toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it('구독이 없으면 기록을 남기지 않는다', async () => {
    vi.mocked(db.listPushSubscriptions).mockResolvedValue([]);
    await expect(sendAttendanceReminders(WEEK)).resolves.toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(db.claimNotification).not.toHaveBeenCalled();
  });

  it('없어진 구독(410)은 지우고, 한 기기라도 성공하면 기록을 유지한다', async () => {
    vi.mocked(sendNotification).mockRejectedValueOnce(pushError(410));
    await expect(sendAttendanceReminders(WEEK)).resolves.toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(vi.mocked(db.deleteExpiredPushSubscription).mock.calls).toEqual([['one']]);
    expect(db.releaseNotification).not.toHaveBeenCalled();
  });

  it('모든 기기가 실패하면 기록을 지우고, 일시적 오류의 구독은 남긴다', async () => {
    vi.mocked(sendNotification).mockRejectedValue(pushError(500));
    await expect(sendAttendanceReminders(WEEK)).resolves.toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(db.releaseNotification).toHaveBeenCalledWith(`d:${WEEK}`, 't');
    expect(db.deleteExpiredPushSubscription).not.toHaveBeenCalled();
  });

  it('VAPID 설정이 없으면 기록을 남기기 전에 멈춘다', async () => {
    vi.stubEnv('VAPID_PRIVATE_KEY', '');
    await expect(sendAttendanceReminders(WEEK)).rejects.toThrow('VAPID');
    expect(db.claimNotification).not.toHaveBeenCalled();
  });
});
