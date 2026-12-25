import { notFound } from 'next/navigation';
import { getTeacherDetail } from '@/app/actions/teacherStatistics';
import { TeacherDetailScreen } from '@/components/teacher-detail/TeacherDetailScreen';

export default async function TeacherDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getTeacherDetail({ memberId: id });
  if (!detail) notFound();

  return <TeacherDetailScreen memberId={id} initialDetail={detail} />;
}
