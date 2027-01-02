'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { secondaryButtonClass } from '@/components/shared/ui';
import type { AttendancePanelRow, AttendancePanelState } from './useAttendancePanel';

const ASIDE_TOP = 14;

// 오른쪽 영역이 화면보다 길면 아래쪽(총평)을 볼 수 없으므로 그때는 고정하지 않는다.
function useFitsViewport() {
  const ref = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setFits(element.offsetHeight + ASIDE_TOP * 2 <= window.innerHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  return { ref, fits };
}

// 학생·교사 탭 공용 배치. pc(981px) 이상은 왼쪽 명단·오른쪽 요약과 총평, 그보다 좁으면 선택 → 요약 → 명단 → 총평 순의 한 열.
export function AttendancePanelLayout<R extends AttendancePanelRow>({
  panel,
  filters,
  savePanel,
  emptyMessage,
  renderRow,
  belowList,
  review,
}: {
  panel: AttendancePanelState<R>;
  filters: ReactNode;
  savePanel: ReactNode;
  emptyMessage: string;
  renderRow: (row: R) => ReactNode;
  belowList?: ReactNode;
  review?: ReactNode;
}) {
  const { rows, loadState, stale } = panel;
  const { ref: asideRef, fits } = useFitsViewport();

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 pc:grid-cols-[minmax(0,1.9fr)_minmax(310px,1fr)] pc:items-start pc:gap-6">
      <div className="contents pc:grid pc:grid-cols-[minmax(0,1fr)] pc:gap-3.5">
        <div data-tour="filters" className="order-1">{filters}</div>

        <div className="order-3 flex flex-col gap-3.5">
          {loadState === 'loading' && rows.length === 0 && (
            <ul aria-label="명단을 불러오는 중" className="flex flex-col gap-3">
              {Array.from({ length: 5 }).map((_, i) => (
                // 명단이 나오기 전에도 튜토리얼이 같은 자리를 강조하게 한다.
                <li key={i} data-tour="status" className="h-24 animate-pulse rounded-card bg-mint md:h-20" />
              ))}
            </ul>
          )}

          {loadState === 'error' && (
            <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-edge bg-missing p-6 text-center">
              <p>출석 명단을 불러오지 못했습니다.</p>
              <button type="button" onClick={panel.reload} className={secondaryButtonClass}>
                다시 시도
              </button>
            </div>
          )}

          {loadState === 'ready' && rows.length === 0 && (
            <p className="rounded-card border border-edge bg-paper p-6 text-center text-dim">{emptyMessage}</p>
          )}

          {loadState !== 'error' && rows.length > 0 && (
            <ul inert={stale} className={`flex flex-col gap-3 ${loadState === 'loading' ? 'opacity-60' : ''}`}>
              {rows.map(renderRow)}
            </ul>
          )}

          {belowList}
        </div>
      </div>

      <div
        ref={asideRef}
        style={{ top: ASIDE_TOP }}
        className={`contents pc:grid pc:grid-cols-[minmax(0,1fr)] pc:gap-3.5 ${fits ? 'pc:sticky' : ''}`}
      >
        <div className="order-2">{savePanel}</div>
        {review && <div className="order-4">{review}</div>}
      </div>
    </div>
  );
}
