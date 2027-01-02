'use client';

import { useState } from 'react';
import {
  setAgeDisplay,
  setReminderIncludeReview,
  setShowLateButton,
  setShowTeacherAttendance,
  setTeachersCanViewAll,
  setTeachersCanViewOtherPhones,
  setTermPreset,
} from '@/app/actions/teachers';
import type { DepartmentSettings } from '@/app/actions/settings';
import { AGE_DISPLAY_LABELS, isAgeDisplay } from '@/lib/studentAge';
import { TERM_PRESET_LABELS, isTermPreset } from '@/lib/terms';
import { useTerms } from '@/components/shared/terms';
import { SectionHeader, Toggle, useDepartmentId } from '@/components/shared/ui';

// 각 항목은 토글 즉시 저장한다. 낙관적으로 먼저 바꿔 보여주고, 실패하면 이전 값으로 되돌리며 토스트를 띄운다.
export function GlobalSettings({
  settings,
  showToast,
}: {
  settings: DepartmentSettings;
  showToast: (message: string) => void;
}) {
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const [values, setValues] = useState(settings);
  const [savingKey, setSavingKey] = useState<keyof DepartmentSettings | null>(null);

  async function change<K extends keyof DepartmentSettings>(
    key: K,
    next: DepartmentSettings[K],
    save: (value: DepartmentSettings[K]) => Promise<{ ok: true } | { ok: false; error: string }>
  ) {
    const previous = values[key];
    setValues((current) => ({ ...current, [key]: next }));
    setSavingKey(key);
    try {
      const result = await save(next);
      if (!result.ok) {
        setValues((current) => ({ ...current, [key]: previous }));
        showToast(result.error);
      }
    } catch (e) {
      console.error('부서 설정 저장 실패:', e);
      setValues((current) => ({ ...current, [key]: previous }));
      showToast('설정을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <section className="mt-6">
      <SectionHeader title="부서 설정" />
      <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        <li className="flex items-center justify-between gap-3 py-1 pl-3 pr-1">
          <div className="min-w-0">
            <p className="text-sm font-medium">{terms.teacher} 전체보기 허용</p>
            <p className="text-xs text-zinc-500">끄면 이 부서 {terms.teacher}는 담당 {terms.class}만 조회·수정할 수 있습니다.</p>
          </div>
          <Toggle
            label={`${terms.teacher} 전체보기 허용`}
            checked={values.teachersCanViewAll}
            disabled={savingKey === 'teachersCanViewAll'}
            onChange={(next) => change('teachersCanViewAll', next, (value) => setTeachersCanViewAll({ departmentId, value }))}
          />
        </li>
        <li className="flex items-center justify-between gap-3 py-1 pl-3 pr-1">
          <div className="min-w-0">
            <p className="text-sm font-medium">다른 {terms.class} 전화번호 보기</p>
            <p className="text-xs text-zinc-500">
              {values.teachersCanViewAll
                ? `끄면 이 부서 ${terms.teacher}는 담당 ${terms.class}과 새가족 ${terms.class} ${terms.student}의 전화번호만 볼 수 있습니다.`
                : `${terms.teacher} 전체보기를 허용해야 적용됩니다.`}
            </p>
          </div>
          <Toggle
            label={`다른 ${terms.class} 전화번호 보기`}
            checked={values.teachersCanViewOtherPhones}
            disabled={!values.teachersCanViewAll || savingKey === 'teachersCanViewOtherPhones'}
            onChange={(next) =>
              change('teachersCanViewOtherPhones', next, (value) => setTeachersCanViewOtherPhones({ departmentId, value }))
            }
          />
        </li>
        <li className="flex items-center justify-between gap-3 py-1 pl-3 pr-1">
          <div className="min-w-0">
            <p className="text-sm font-medium">지각 버튼 표시</p>
            <p className="text-xs text-zinc-500">끄면 출석 입력·{terms.student} 상세에서 지각 버튼이 사라집니다. 기존 기록은 유지됩니다.</p>
          </div>
          <Toggle
            label="지각 버튼 표시"
            checked={values.showLateButton}
            disabled={savingKey === 'showLateButton'}
            onChange={(next) => change('showLateButton', next, (value) => setShowLateButton({ departmentId, value }))}
          />
        </li>
        <li className="flex items-center justify-between gap-3 py-1 pl-3 pr-1">
          <div className="min-w-0">
            <p className="text-sm font-medium">{terms.teacher} 출석 탭 표시</p>
            <p className="text-xs text-zinc-500">
              끄면 출석 입력·통계에서 {terms.teacher} 탭이 사라집니다. 기존 기록은 유지됩니다.
            </p>
          </div>
          <Toggle
            label={`${terms.teacher} 출석 탭 표시`}
            checked={values.showTeacherAttendance}
            disabled={savingKey === 'showTeacherAttendance'}
            onChange={(next) =>
              change('showTeacherAttendance', next, (value) => setShowTeacherAttendance({ departmentId, value }))
            }
          />
        </li>
        <li className="flex items-center justify-between gap-3 py-2 pl-3 pr-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">리마인드에 주간 총평 포함</p>
            <p className="text-xs text-zinc-500">끄면 주일 미입력 알림이 출석만 확인하고, 총평이 비어 있어도 보내지 않습니다.</p>
          </div>
          <Toggle
            label="리마인드에 주간 총평 포함"
            checked={values.reminderIncludeReview}
            disabled={savingKey === 'reminderIncludeReview'}
            onChange={(next) =>
              change('reminderIncludeReview', next, (value) => setReminderIncludeReview({ departmentId, value }))
            }
          />
        </li>
        <li className="flex items-center justify-between gap-3 py-2 pl-3 pr-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">화면 용어</p>
            <p className="text-xs text-zinc-500">이 부서 화면에서 쓸 단어입니다. 기록에는 영향이 없습니다.</p>
          </div>
          <select
            aria-label="화면 용어"
            value={values.termPreset}
            disabled={savingKey === 'termPreset'}
            onChange={(e) => {
              if (isTermPreset(e.target.value)) change('termPreset', e.target.value, (value) => setTermPreset({ departmentId, value }));
            }}
            className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1.5 text-sm dark:border-zinc-700"
          >
            {Object.entries(TERM_PRESET_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </li>
        <li className="flex items-center justify-between gap-3 py-2 pl-3 pr-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">{terms.student} 표시</p>
            <p className="text-xs text-zinc-500">출석·{terms.student} 상세·통계에서 {terms.student} 옆에 보일 값입니다. 생년월일로 계산합니다.</p>
          </div>
          <select
            aria-label={`${terms.student} 표시`}
            value={values.ageDisplay}
            disabled={savingKey === 'ageDisplay'}
            onChange={(e) => {
              if (isAgeDisplay(e.target.value)) change('ageDisplay', e.target.value, (value) => setAgeDisplay({ departmentId, value }));
            }}
            className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1.5 text-sm dark:border-zinc-700"
          >
            {Object.entries(AGE_DISPLAY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </li>
      </ul>
    </section>
  );
}
