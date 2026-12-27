import type { NextRequest } from 'next/server';
import { getAccess } from '@/lib/auth';
import { isValidDate } from '@/lib/date';
import { listAttendanceForExport } from '@/lib/db/attendanceExport';
import { resolveClassDepartment } from '@/lib/auth/permissions';
import { parseStatisticsParams } from '@/lib/statistics/statisticsParams';
import { TERMS } from '@/lib/terms';
import { buildAttendanceWorkbook } from '@/lib/xlsx';

const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

// 출석 기록 원본 .xlsx 다운로드. 화면에서 고른 날짜가 속한 달 전체를 담는다.
// 다운로드용 fetch가 받는 응답이라 requireTeacher()의 redirect 대신 401/403 JSON으로 답한다.
export async function GET(request: NextRequest) {
  const access = await getAccess();
  if (access.status === 'unauthenticated') return errorResponse('로그인이 필요합니다.', 401);
  if (access.status !== 'ok') return errorResponse('접근 권한이 없습니다.', 403);

  const date = request.nextUrl.searchParams.get('date') ?? '';
  const params = isValidDate(date)
    ? parseStatisticsParams(request.nextUrl.searchParams.get('classId'), date.slice(0, 7))
    : null;
  if (!params) return errorResponse('잘못된 출석 기록 조회 조건입니다.', 400);

  let department;
  try {
    department = await resolveClassDepartment(access.teacher, params.classId);
  } catch {
    return errorResponse('접근 권한이 없는 반입니다.', 403);
  }

  try {
    const body = await buildAttendanceWorkbook(
      await listAttendanceForExport(params.classId, params.month, department.id),
      TERMS[department.termPreset]
    );

    return new Response(body, {
      headers: {
        'Content-Type': XLSX_CONTENT_TYPE,
        'Content-Disposition': `attachment; filename="attendance-${params.month}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    console.error('출석 기록 엑셀 생성 실패:', e);
    return errorResponse('엑셀 파일을 만들지 못했습니다.', 500);
  }
}
