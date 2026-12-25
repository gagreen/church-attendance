'use client';

import { useState } from 'react';
import { Sheet } from '@/components/shared/Sheet';
import { resetPassword } from '@/app/actions/account';
import { primaryButtonClass, secondaryButtonClass } from '@/components/shared/ui';

// 관리자 임시 비밀번호 재설정. 결과 비밀번호는 이 시트에서 한 번만 보여주고 다시 볼 수 없다.
export function PasswordResetButton({
  teacherId,
  name,
  email,
  disabled,
  showToast,
}: {
  teacherId: string;
  name: string;
  email: string | null;
  disabled?: boolean;
  showToast: (message: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState<string | null>(null);

  async function reset() {
    if (
      !window.confirm(
        `${name}${email ? ` (${email})` : ''}의 비밀번호를 임시 비밀번호로 재설정할까요?\n\n` +
          '지금 비밀번호는 더 이상 쓸 수 없고, 다음 로그인 때 새 비밀번호로 바꿔야 합니다. Google 로그인은 그대로 됩니다.'
      )
    ) {
      return;
    }
    setPending(true);
    try {
      const result = await resetPassword({ teacherId });
      if (result.ok) setPassword(result.password);
      else showToast(result.error);
    } catch (e) {
      console.error('비밀번호 재설정 요청 실패:', e);
      showToast('요청에 실패했습니다. 네트워크를 확인하고 다시 시도해 주세요.');
    } finally {
      setPending(false);
    }
  }

  async function copy() {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      showToast('복사했습니다.');
    } catch {
      showToast('복사하지 못했습니다. 비밀번호를 길게 눌러 직접 복사해 주세요.');
    }
  }

  return (
    <>
      <button type="button" disabled={disabled || pending} onClick={reset} className={secondaryButtonClass}>
        {pending ? '재설정 중…' : '비밀번호 재설정'}
      </button>
      {password && (
        <Sheet open onClose={() => setPassword(null)} title="임시 비밀번호">
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              <span className="font-semibold">{name}</span>
              {email && <span className="text-zinc-500"> ({email})</span>}의 임시 비밀번호입니다.
            </p>
            <p className="select-all rounded-lg bg-zinc-100 px-3 py-3 text-center font-mono text-xl tracking-widest dark:bg-zinc-900">
              {password}
            </p>
            <p className="text-xs text-zinc-500">
              이 창을 닫으면 다시 볼 수 없습니다. 본인에게 직접 전달해 주세요. 이 비밀번호로 로그인하면 새 비밀번호로 바꾸는 화면이
              나옵니다.
            </p>
            <button type="button" onClick={copy} className={secondaryButtonClass}>
              복사
            </button>
            <button type="button" onClick={() => setPassword(null)} className={primaryButtonClass}>
              닫기
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
