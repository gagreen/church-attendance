import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { getStudentDetail } from '@/app/actions/students';
import { TermsProvider } from '@/components/shared/terms';
import { StudentDetailScreen } from '@/components/student-detail/StudentDetailScreen';

export default async function StudentDetailPage({ params, searchParams }: PageProps<'/students/[id]'>) {
  const { id } = await params;
  const { from } = await searchParams;
  await requireTeacher();
  const detail = await getStudentDetail({ studentId: id });
  if (!detail) notFound();

  return (
    <TermsProvider preset={detail.termPreset}>
      <StudentDetailScreen studentId={id} initialDetail={detail} backHref={from === 'statistics' ? '/statistics?view=month' : '/'} />
    </TermsProvider>
  );
}
