import { getAccess, requireAdmin } from '@/lib/auth';
import { getChurchAdminData } from '@/app/actions/churchAdmin';
import { getMasterManagementData } from '@/app/actions/settings';
import { AppHeader } from '@/components/layout/AppHeader';
import { SettingsScreen } from '@/components/settings/SettingsScreen';
import { TermsProvider } from '@/components/shared/terms';

// 현재 부서 관리자 전용. requireAdmin이 관리자가 아니면 홈으로 돌려보낸다(메뉴에도 관리자에게만 보인다).
// 교회 관리자에게는 교회 관리 탭이 더해지고, 활성 부서가 하나도 없으면 교회 관리 탭만 보인다.
export default async function SettingsPage() {
  const access = await getAccess();
  if (access.status === 'noDepartment') {
    const churchAdmin = await getChurchAdminData();
    return (
      <main className="flex flex-1 flex-col">
        <AppHeader teacher={{ name: access.account.name, role: 'admin', memberships: [] }} current="settings" />
        <SettingsScreen data={null} churchAdmin={churchAdmin} />
      </main>
    );
  }

  const teacher = await requireAdmin();
  const [data, churchAdmin] = await Promise.all([
    getMasterManagementData(),
    teacher.isChurchAdmin ? getChurchAdminData() : null,
  ]);

  return (
    <main className="flex flex-1 flex-col">
      <AppHeader teacher={teacher} current="settings" />
      {/* 부서가 바뀌면(다른 탭의 부서 전환 뒤 재렌더) 설정 값·열린 편집 시트 같은 화면 상태를 새 부서 데이터로 다시 시작한다 */}
      <TermsProvider preset={data.settings.termPreset}>
        <SettingsScreen key={data.departmentId} data={data} churchAdmin={churchAdmin} />
      </TermsProvider>
    </main>
  );
}
