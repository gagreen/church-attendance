'use client';

import { useState } from 'react';
import { addNewcomer } from '@/app/actions/students';
import { Sheet } from '@/components/shared/Sheet';
import { useTerms } from '@/components/shared/terms';
import { Field, inputClass, primaryButtonClass } from '@/components/shared/ui';
import { formatDateLabel, todayInKST } from '@/lib/date';

// 처음 온 학생을 이름만으로 추가한다. 반은 고르지 않고 부서의 새가족 반에 넣으며, 화면의 날짜를 출석으로 기록한다.
export function NewcomerSheet({
  departmentId,
  date,
  onClose,
  onAdded,
}: {
  departmentId: string;
  date: string;
  onClose: () => void;
  onAdded: (className: string) => void;
}) {
  const terms = useTerms();
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = name.trim() !== '' && !pending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setPending(true);
    setError(null);
    try {
      const params = { departmentId, name, birthDate: birthDate || null, date };
      let result = await addNewcomer({ ...params, allowDuplicate: false });
      if (result.status === 'duplicate') {
        if (!window.confirm(`이 부서에 이름이 "${name.trim()}"인 ${terms.student}이 이미 있습니다(비활성 ${terms.student} 포함). 그래도 추가할까요?`)) return;
        result = await addNewcomer({ ...params, allowDuplicate: true });
      }
      if (result.status === 'ok') onAdded(result.className);
      else if (result.status === 'error') setError(result.error);
    } catch (e) {
      console.error('새가족 추가 요청 실패:', e);
      setError('요청에 실패했습니다. 네트워크를 확인하고 다시 시도해 주세요.');
    } finally {
      setPending(false);
    }
  }

  return (
    // 저장 중에 닫으면 결과(실패·중복)를 볼 수 없으므로 닫기를 막는다.
    <Sheet open onClose={() => !pending && onClose()} title="새가족 추가">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="이름">
          <input
            type="text"
            autoFocus
            required
            maxLength={50}
            value={name}
            disabled={pending}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="생년월일 (선택)">
          <input
            type="date"
            max={todayInKST()}
            value={birthDate}
            disabled={pending}
            onChange={(e) => setBirthDate(e.target.value)}
            className={inputClass}
          />
        </Field>
        <p className="text-xs text-zinc-500">{formatDateLabel(date)} 출석으로 함께 기록됩니다.</p>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <button type="submit" disabled={!canSubmit} className={primaryButtonClass}>
          {pending ? '추가 중…' : '추가'}
        </button>
      </form>
    </Sheet>
  );
}
