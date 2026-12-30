import type { Metadata } from 'next';
import { PushToggle } from '@/components/account/PushToggle';
import { AppHeader } from '@/components/layout/AppHeader';
import { requireTeacher } from '@/lib/auth';
import { listMyPushEndpoints } from '@/lib/db/push';
import { TERMS } from '@/lib/terms';

export const metadata: Metadata = { title: '알림 · 교회 출석 관리' };

export default async function NotificationsPage() {
  const teacher = await requireTeacher();
  const myEndpoints = await listMyPushEndpoints();
  const terms = TERMS[teacher.department.termPreset];

  return (
    <>
      <AppHeader teacher={teacher} />
      <main className="mx-auto w-full max-w-3xl px-4 py-6">
        <h1 className="text-lg font-semibold">알림</h1>
        <p className="mt-2 text-sm text-zinc-500">
          주일 낮 12시대에 담당 {terms.class}의 출석이나 주간 총평이 아직 남아 있으면 알려 드립니다. 담당 {terms.class}이 지정된 {terms.teacher}에게만
          보냅니다.
        </p>
        <PushToggle myEndpoints={myEndpoints} />
      </main>
    </>
  );
}
