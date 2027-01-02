'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { SaveResult } from '@/lib/actionResult';
import { useTerms } from './terms';

export const ROLE_LABELS = { admin: '관리자', teacher: '교사', pastor: '목사님' } as const;

export const inputClass =
  // 모바일은 16px: iOS Safari가 작은 입력란에 포커스할 때 화면을 확대하지 않게 한다.
  'min-h-11 w-full rounded-[14px] border border-line bg-paper px-3 py-2 text-base disabled:opacity-60 md:text-sm';
export const primaryButtonClass =
  'min-h-11 rounded-[14px] bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-40';
export const secondaryButtonClass =
  'min-h-11 min-w-11 rounded-[14px] border border-line bg-paper px-3 py-1.5 text-sm font-medium text-ink transition hover:bg-mint disabled:cursor-not-allowed disabled:opacity-40';

// 이 화면이 렌더한 부서. 쓰기 액션은 쿠키의 현재 부서 대신 이 값을 보낸다(다른 탭에서 부서를 바꿔도 이 화면의 부서에 반영).
export const DepartmentIdContext = createContext('');
export function useDepartmentId(): string {
  return useContext(DepartmentIdContext);
}

// 토스트: 기존 화면들(AttendanceScreen 등)과 같은 모양·3초 표시.
export function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const show = useCallback((next: string) => {
    setMessage(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 3000);
  }, []);

  const node = message ? (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex justify-center px-4">
      <div
        role="status"
        className="pointer-events-auto rounded-[18px] bg-accent px-4 py-3 text-sm text-on-accent shadow-lg"
      >
        {message}
      </div>
    </div>
  ) : null;

  return { show, node };
}

// Server Action 호출 공통 처리: 진행 중 표시, 실패(ok:false)·예외(네트워크 오류 등) 모두 토스트로 알린다.
// 성공하면 true를 돌려주므로 호출부는 시트 닫기 같은 후속 동작만 하면 된다. 실패 시 폼 값은 그대로 남는다.
export function useAction(showToast: (message: string) => void) {
  const [pending, setPending] = useState(false);

  const run = useCallback(
    async (task: () => Promise<SaveResult>): Promise<boolean> => {
      setPending(true);
      try {
        const result = await task();
        if (!result.ok) {
          showToast(result.error);
          return false;
        }
        if (result.warning) showToast(result.warning);
        return true;
      } catch (e) {
        console.error('마스터 관리 요청 실패:', e);
        showToast('요청에 실패했습니다. 네트워크를 확인하고 다시 시도해 주세요.');
        return false;
      } finally {
        setPending(false);
      }
    },
    [showToast]
  );

  return { pending, run };
}

export function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      // 터치 영역은 44px 이상 확보하고, 보이는 스위치는 안쪽에 작게 그린다.
      className="grid h-11 w-14 shrink-0 place-items-center disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        className={`flex h-6 w-11 items-center rounded-full p-0.5 transition ${
          checked ? 'bg-accent' : 'bg-line'
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full shadow transition-transform ${
            checked ? 'translate-x-5 bg-on-accent' : 'translate-x-0 bg-white'
          }`}
        />
      </span>
    </button>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-dim">{label}</span>
      {children}
    </label>
  );
}

// 담당 반 다중 선택. 활성 반 + (이미 선택돼 있는) 비활성 반만 보여준다 — 비활성 반은 새로 고를 수 없지만
// 기존 담당은 눈에 보여야 해제할 수 있다.
export function ClassCheckboxes({
  classes,
  selected,
  onChange,
  disabled,
}: {
  classes: { id: string; name: string; isActive: boolean }[];
  selected: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const terms = useTerms();
  const visible = classes.filter((c) => c.isActive || selected.includes(c.id));
  if (visible.length === 0) return <p className="text-xs text-dim">등록된 {terms.class}이 없습니다.</p>;

  return (
    <ul className="grid grid-cols-2 gap-1.5">
      {visible.map((c) => {
        const checked = selected.includes(c.id);
        return (
          <li key={c.id}>
            <label
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${
                checked
                  ? 'border-accent bg-mint'
                  : 'border-edge'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(checked ? selected.filter((id) => id !== c.id) : [...selected, c.id])}
              />
              <span className="truncate">
                {c.name}
                {!c.isActive && <span className="text-dim"> (비활성)</span>}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h2 className="text-base font-semibold pc:text-lg">{title}</h2>
      {action}
    </div>
  );
}
