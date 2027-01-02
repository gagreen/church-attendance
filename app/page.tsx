import { requireTeacher } from '@/lib/auth';
import { getAttendanceInitialContext } from '@/app/actions/attendance';
import { AppHeader } from '@/components/layout/AppHeader';
import { AttendanceScreen } from '@/components/attendance/AttendanceScreen';
import { TermsProvider } from '@/components/shared/terms';

export default async function Home() {
  const teacher = await requireTeacher();
  const initialContext = await getAttendanceInitialContext();

  return (
    <main className="flex flex-1 flex-col">
      <AppHeader teacher={teacher} current="attendance" />
      <TermsProvider preset={teacher.department.termPreset}>
        {/* 부서가 바뀌면(다른 탭의 부서 전환 뒤 재렌더) 새 부서의 화면 상태로 다시 시작한다 */}
        <AttendanceScreen
          key={initialContext.departmentId}
          initialContext={initialContext}
          role={teacher.role}
          tutorialSeen={teacher.tutorialSeen}
          userId={teacher.id}
          reviewReadOnly={teacher.role === 'pastor'}
        />
      </TermsProvider>
    </main>
  );
}
