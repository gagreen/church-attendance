import type { AttendanceStatus } from '@/app/actions/attendance';
import { STATUS_ORDER, STATUS_STYLE } from './AttendanceStatusRow';

// 상태별 인원. counts가 null이면 아직 집계를 모르므로 숫자 대신 –를 보인다. 지각 표시를 꺼도 지각 기록이 있으면 보여준다.
export function StatusSummary({ counts, showLate }: { counts: Record<AttendanceStatus, number> | null; showLate: boolean }) {
  return (
    <dl className="flex divide-x divide-edge rounded-2xl bg-mint py-2.5 text-center text-sm pc:py-3.5">
      {STATUS_ORDER.filter((s) => s !== '지각' || showLate || (counts && counts.지각 > 0)).map((s) => (
        <div key={s} className="flex-1 max-pc:flex max-pc:flex-wrap max-pc:items-baseline max-pc:justify-center max-pc:gap-x-1">
          <dt>{s}</dt>
          <dd className={`font-bold tabular-nums text-[17px] pc:text-2xl ${STATUS_STYLE[s].text}`}>{counts ? counts[s] : '–'}</dd>
        </div>
      ))}
    </dl>
  );
}
