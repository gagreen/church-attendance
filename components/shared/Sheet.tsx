'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean; // PC에서 표가 들어갈 만큼 넓게
  children: React.ReactNode;
};

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';

// 모바일: 하단 바텀시트, PC(sm 이상): 중앙 팝업. 반/날짜 선택 공용 오버레이.
// document.body로 포털링한다 — 컨텍스트 바의 backdrop-blur(backdrop-filter)가 자손 fixed 요소의
// 기준 박스를 뷰포트가 아닌 그 바 자신으로 바꿔서, 포털 없이는 시트가 바 안에 갇혀 잘려 보인다.
export function Sheet({ open, ...props }: SheetProps) {
  return open ? createPortal(<SheetPanel {...props} />, document.body) : null;
}

function SheetPanel({ onClose, title, wide = false, children }: Omit<SheetProps, 'open'>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // autoFocus 입력란이 초점을 가져가기 전(첫 렌더)에 연 버튼을 기억한다.
  const [opener] = useState(() => document.activeElement);

  useEffect(() => {
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [opener]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // 시트 위에 시트가 열려 있으면 맨 위 시트만 반응한다.
      if ([...document.querySelectorAll('[role="dialog"]')].at(-1) !== rootRef.current) return;
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab' || !panelRef.current) return;

      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const edge = e.shiftKey ? items[0] : items.at(-1);
      const active = document.activeElement;
      if (active === edge || active === panelRef.current || !panelRef.current.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? items.at(-1) : items[0])?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button type="button" aria-label="닫기" tabIndex={-1} className="absolute inset-0 bg-[#102b25]/60" onClick={onClose} />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative z-10 max-h-[88dvh] w-full overflow-y-auto rounded-t-card bg-paper p-5 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-xl outline-none sm:rounded-card sm:pb-5 ${wide ? 'sm:max-w-3xl' : 'sm:max-w-md'}`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="min-w-0 text-lg font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-dim hover:bg-mint"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
