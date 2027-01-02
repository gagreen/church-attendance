import { NextResponse } from 'next/server';
import { getAccess } from '@/lib/auth';
import { parseAttendanceFlushBody } from '@/lib/attendance/attendanceFlushBody';
import { writeAttendanceBatch } from '@/lib/db/attendance';
import { writeTeacherAttendanceBatch } from '@/lib/db/teacherAttendance';
import { assertTeacherAttendanceTargets, splitRecordedElsewhere, withCurrentClasses } from '@/lib/auth/permissions';

// 화면을 숨기거나 닫는 순간의 전송 전용 엔드포인트. 이때는 Server Action 응답을 기다릴 수 없어, 페이지가 사라져도
// 전송이 이어지는 keepalive fetch로 받는다. 문서가 남아 있으면 화면이 응답을 읽어 저장된 입력만 비운다.
// requireTeacher()는 미인증 시 redirect()를 던져 페이지 전용이라 여기서는 getAccess()로 직접 판단한다.
export async function POST(request: Request) {
  const access = await getAccess();
  if (access.status !== 'ok') return NextResponse.json({ ok: false }, { status: 401 });

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const body = parseAttendanceFlushBody(json);
  if (!body) return NextResponse.json({ ok: false }, { status: 400 });

  const mode = body.mode === 'hidden' ? 'hidden' : 'strict';
  try {
    if (body.kind === 'student') {
      // 이전 부서·볼 수 없는 반의 기록이 있는 학생은 빼고 나머지만 저장한다.
      const { kept, skippedIds } = await splitRecordedElsewhere(
        body.date,
        await withCurrentClasses(access.teacher, body.entries)
      );
      const { versions, conflictIds } = await writeAttendanceBatch({
        date: body.date,
        requestId: body.requestId,
        entries: kept,
        teacherId: access.teacher.id,
        mode,
      });
      return NextResponse.json({ ok: true, versions, conflictIds: [...conflictIds, ...skippedIds] });
    }

    await assertTeacherAttendanceTargets(access.teacher, body.entries.map((e) => e.memberId));
    const outcome = await writeTeacherAttendanceBatch({
      date: body.date,
      requestId: body.requestId,
      entries: body.entries,
      recordedBy: access.teacher.id,
      mode,
    });
    return NextResponse.json({ ok: true, ...outcome });
  } catch (e) {
    console.error('이탈 전송 출석 저장 실패:', e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
