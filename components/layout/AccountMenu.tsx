'use client';

import Link from 'next/link';
import { useState } from 'react';
import { SignOutButton } from '@/components/auth/SignOutButton';
import { Sheet } from '@/components/shared/Sheet';
import { TUTORIAL_HREF } from '@/lib/tutorial';
import { loadTheme, saveTheme, type Theme } from '@/lib/theme';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: '시스템' },
  { value: 'light', label: '밝게' },
  { value: 'dark', label: '어둡게' },
];

const itemClass = 'flex min-h-11 w-full items-center rounded-[14px] bg-mint px-4 text-[15px] font-semibold text-accent';

export function AccountMenu({
  name,
  roleLabel,
  canUseNotifications,
  hasTutorial,
}: {
  name: string;
  roleLabel: string;
  canUseNotifications: boolean;
  hasTutorial: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`계정 메뉴 · ${name}`}
        onClick={() => setOpen(true)}
        className="flex min-h-11 min-w-0 max-w-[40%] shrink-0 items-center gap-1 rounded-[14px] bg-mint px-3 text-sm font-semibold text-accent md:text-[15px]"
      >
        <span className="truncate">{name}</span>
        <span aria-hidden="true">▾</span>
      </button>

      <Sheet open={open} onClose={close} title={`${name} · ${roleLabel}`}>
        <div className="flex flex-col gap-2">
          {canUseNotifications && (
            <Link href="/account/notifications" onClick={close} className={itemClass}>
              알림 설정
            </Link>
          )}
          <Link href="/account/password" onClick={close} className={itemClass}>
            비밀번호 변경
          </Link>
          {hasTutorial && (
            <Link href={TUTORIAL_HREF} onClick={close} className={itemClass}>
              튜토리얼 다시 보기
            </Link>
          )}
          <ThemePicker />
          <SignOutButton className="min-h-11 w-full rounded-[14px] border border-line px-4 text-left text-[15px] font-semibold" />
        </div>
      </Sheet>
    </>
  );
}

// 시트가 열린 뒤 브라우저에서만 그려지므로 저장된 값을 첫 렌더에서 바로 읽는다.
function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(loadTheme);

  return (
    <div role="group" aria-label="화면 모드" className="flex gap-1 rounded-[18px] bg-mint p-1">
      {THEMES.map((t) => (
        <button
          key={t.value}
          type="button"
          aria-pressed={theme === t.value}
          onClick={() => {
            setTheme(t.value);
            saveTheme(t.value);
          }}
          className={`min-h-11 flex-1 rounded-[14px] text-sm font-semibold ${theme === t.value ? 'bg-accent text-on-accent' : 'text-ink'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
