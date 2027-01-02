'use client';

import { useEffect, useRef } from 'react';

// 화면 안의 탭 줄. 좁은 화면에서는 탭만 가로로 밀리고, 고른 탭이 항상 보이게 맞춘다.
// 각 탭의 본문은 id가 `panel-<key>`인 tabpanel이다.
export function TabBar<K extends string>({
  label,
  tabs,
  selected,
  onSelect,
}: {
  label: string;
  tabs: { key: K; label: string }[];
  selected: K;
  onSelect: (key: K) => void;
}) {
  const selectedRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [selected]);

  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto rounded-[18px] bg-mint p-1 [scrollbar-width:none]">
      {tabs.map((t) => (
        <button
          key={t.key}
          ref={t.key === selected ? selectedRef : undefined}
          type="button"
          role="tab"
          id={`tab-${t.key}`}
          aria-selected={t.key === selected}
          aria-controls={`panel-${t.key}`}
          onClick={() => onSelect(t.key)}
          className={`min-h-11 min-w-11 flex-[1_0_auto] whitespace-nowrap rounded-[14px] px-3.5 font-semibold transition focus-visible:-outline-offset-3! ${
            t.key === selected ? 'bg-accent text-on-accent' : 'text-ink'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
