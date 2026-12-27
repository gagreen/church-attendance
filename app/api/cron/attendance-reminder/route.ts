import { NextResponse, type NextRequest } from 'next/server';
import { isValidDate, sundayOfWeek, todayInKST } from '@/lib/date';
import { isCronAuthorized } from '@/lib/notifications/cronAuth';
import { sendAttendanceReminders } from '@/lib/notifications/send';

// Vercel Cron이 일요일 낮에 부른다(vercel.json). 로그인 세션이 없으므로 비밀 값으로 호출자를 확인한다.
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  // 로컬에서 다른 주를 시험할 때만 날짜를 고를 수 있다.
  const requested = process.env.NODE_ENV === 'development' ? request.nextUrl.searchParams.get('date') : null;
  if (requested !== null && !isValidDate(requested)) return NextResponse.json({ ok: false }, { status: 400 });

  try {
    const summary = await sendAttendanceReminders(sundayOfWeek(requested ?? todayInKST()));
    console.info('출석 리마인드 발송:', summary);
    return NextResponse.json({ ok: true, ...summary });
  } catch (e) {
    console.error('출석 리마인드 실패:', e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
