import type { NextRequest } from 'next/server';
import { getAccess } from '@/lib/auth';
import { isValidMonth } from '@/lib/date';
import { getTeacherStatisticsResult } from '@/lib/db/teacherStatistics';
import { TERMS } from '@/lib/terms';
import { buildTeacherStatisticsWorkbook } from '@/lib/xlsx';

const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

// 현재 부서의 교사 통계 .xlsx 다운로드. 화면(getTeacherStatistics)과 같은 조회 함수를 써서 숫자가 어긋나지 않게 한다.
// 다운로드용 fetch가 받는 응답이라 requireTeacher()의 redirect 대신 401/403 JSON으로 답한다.
export async function GET(request: NextRequest) {
  const access = await getAccess();
  if (access.status === 'unauthenticated') return errorResponse('로그인이 필요합니다.', 401);
  if (access.status !== 'ok') return errorResponse('접근 권한이 없습니다.', 403);

  const month = request.nextUrl.searchParams.get('month');
  if (!month || !isValidMonth(month)) return errorResponse('잘못된 통계 조회 조건입니다.', 400);

  try {
    const { department } = access.teacher;
    const body = await buildTeacherStatisticsWorkbook(
      await getTeacherStatisticsResult(month, department.id),
      TERMS[department.termPreset]
    );

    return new Response(body, {
      headers: {
        'Content-Type': XLSX_CONTENT_TYPE,
        'Content-Disposition': `attachment; filename="teacher-statistics-${month}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    console.error('교사 통계 엑셀 생성 실패:', e);
    return errorResponse('엑셀 파일을 만들지 못했습니다.', 500);
  }
}
