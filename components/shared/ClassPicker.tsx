'use client';

import { useState } from 'react';
import type { ClassOption } from '@/app/actions/attendance';
import { Sheet } from './Sheet';
import { useTerms } from './terms';

export function ClassPicker({
  classOptions,
  classId,
  onChange,
  includeAll = true,
}: {
  classOptions: ClassOption[];
  classId: string;
  onChange: (classId: string) => void;
  includeAll?: boolean; // false면 `전체` 없이 반만 고른다
}) {
  const terms = useTerms();
  const [open, setOpen] = useState(false);
  const selectedLabel =
    classId === 'all' ? '전체' : (classOptions.find((c) => c.id === classId)?.name ?? '전체');

  function select(id: string) {
    onChange(id);
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-[14px] border border-line bg-paper px-3 font-semibold hover:bg-mint"
      >
        <span className="truncate">{selectedLabel}</span>
        <span aria-hidden="true" className="text-xs text-dim">
          ▾
        </span>
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title={`${terms.class} 선택`}>
        <ul className="flex flex-col gap-1">
          {includeAll && (
            <li>
              <button
                type="button"
                onClick={() => select('all')}
                className={`w-full rounded-lg px-3 py-3 text-left text-sm ${
                  classId === 'all'
                    ? 'bg-mint font-semibold text-accent'
                    : 'hover:bg-mint'
                }`}
              >
                전체
              </button>
            </li>
          )}
          {classOptions.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => select(c.id)}
                className={`w-full rounded-lg px-3 py-3 text-left text-sm ${
                  classId === c.id
                    ? 'bg-mint font-semibold text-accent'
                    : 'hover:bg-mint'
                }`}
              >
                {c.name} <span className="text-dim">({c.studentCount})</span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
