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
        <AttendanceScreen initialContext={initialContext} reviewReadOnly={teacher.role === 'pastor'} />
      </TermsProvider>
    </main>
  );
}
