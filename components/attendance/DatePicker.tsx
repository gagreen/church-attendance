'use client';

import { useMemo, useState } from 'react';
import { adjacentSunday, calendarMonthGrid, formatDateLabel, isSunday } from '@/lib/date';
import { Sheet } from '@/components/shared/Sheet';

const WEEKDAY_HEADERS = ['일', '월', '화', '수', '목', '금', '토'];

export function DatePicker({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => Number(date.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(date.slice(5, 7)));

  const grid = useMemo(() => calendarMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  function openSheet() {
    setViewYear(Number(date.slice(0, 4)));
    setViewMonth(Number(date.slice(5, 7)));
    setOpen(true);
  }

  function changeMonth(delta: number) {
    let y = viewYear;
    let m = viewMonth + delta;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setViewYear(y);
    setViewMonth(m);
  }

  function selectDay(day: string) {
    onChange(day);
    setOpen(false);
  }

  return (
    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={() => onChange(adjacentSunday(date, -1))}
        aria-label="이전 일요일"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-mint text-lg font-semibold text-accent"
      >
        ‹
      </button>
      <button
        type="button"
        onClick={openSheet}
        className="min-h-11 flex-1 rounded-[14px] border border-line bg-paper px-3 font-semibold whitespace-nowrap tabular-nums hover:bg-mint"
      >
        {formatDateLabel(date)}
      </button>
      <button
        type="button"
        onClick={() => onChange(adjacentSunday(date, 1))}
        aria-label="다음 일요일"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-mint text-lg font-semibold text-accent"
      >
        ›
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title="날짜 선택">
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="이전 달"
            className="grid h-11 w-11 place-items-center rounded-lg text-lg hover:bg-mint"
          >
            ‹
          </button>
          <span className="text-sm font-medium">
            {viewYear}.{String(viewMonth).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            aria-label="다음 달"
            className="grid h-11 w-11 place-items-center rounded-lg text-lg hover:bg-mint"
          >
            ›
          </button>
        </div>

        {/* 320px 화면에서도 날짜 한 칸이 44px가 되도록 시트의 좌우 여백까지 쓴다. */}
        <div className="-mx-3.5 grid grid-cols-7 text-center text-xs text-dim sm:mx-0">
          {WEEKDAY_HEADERS.map((w) => (
            <div key={w} className={w === '일' ? 'text-red-400' : ''}>
              {w}
            </div>
          ))}
        </div>
        <div className="-mx-3.5 mt-1 grid grid-cols-7 sm:mx-0">
          {grid.map((cell) => {
            const selected = cell.date === date;
            const sunday = isSunday(cell.date);
            return (
              <button
                key={cell.date}
                type="button"
                onClick={() => selectDay(cell.date)}
                className={[
                  'aspect-square min-h-11 rounded-lg text-sm',
                  cell.inMonth ? '' : 'text-dim/60',
                  sunday && cell.inMonth && !selected ? 'bg-red-50 dark:bg-red-950/30' : '',
                  selected
                    ? 'bg-accent font-semibold text-on-accent'
                    : 'hover:bg-mint',
                ].join(' ')}
              >
                {Number(cell.date.slice(8, 10))}
              </button>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}
