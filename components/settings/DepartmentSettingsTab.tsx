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
import { Toggle, useDepartmentId } from '@/components/shared/ui';

type SettingKey = keyof DepartmentSettings;
type SaveState = 'saving' | 'saved' | 'failed';

const SAVE_LABELS: Record<SaveState, string> = { saving: '저장 중…', saved: '저장됨', failed: '저장 실패' };
const selectClass = 'min-h-11 shrink-0 rounded-[14px] border border-line bg-paper px-2 py-1.5 text-base md:text-sm';

// 각 항목은 바꾸는 즉시 저장하고 결과를 항목 아래에 보여준다. 낙관적으로 먼저 바꿔 보여주고, 실패하면 이전 값으로 되돌린다.
export function DepartmentSettingsTab({
  settings,
  showToast,
}: {
  settings: DepartmentSettings;
  showToast: (message: string) => void;
}) {
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const [values, setValues] = useState(settings);
  const [saveStates, setSaveStates] = useState<Partial<Record<SettingKey, SaveState>>>({});

  async function change<K extends SettingKey>(
    key: K,
    next: DepartmentSettings[K],
    save: (params: { departmentId: string; value: DepartmentSettings[K] }) => Promise<{ ok: true } | { ok: false; error: string }>
  ) {
    const previous = values[key];
    const mark = (state: SaveState) => setSaveStates((current) => ({ ...current, [key]: state }));
    const fail = (message: string) => {
      setValues((current) => ({ ...current, [key]: previous }));
      mark('failed');
      showToast(message);
    };

    setValues((current) => ({ ...current, [key]: next }));
    mark('saving');
    try {
      const result = await save({ departmentId, value: next });
      if (result.ok) mark('saved');
      else fail(result.error);
    } catch (e) {
      console.error('부서 설정 저장 실패:', e);
      fail('설정을 저장하지 못했습니다. 다시 시도해 주세요.');
    }
  }

  return (
    <div className="grid items-start gap-3.5 md:grid-cols-2">
      <Group title="조회 및 권한">
        <Setting
          title={`${terms.teacher} 전체보기 허용`}
          description={`끄면 이 부서 ${terms.teacher}는 담당 ${terms.class}과 새가족 ${terms.class}만 조회·수정할 수 있습니다.`}
          state={saveStates.teachersCanViewAll}
        >
          <Toggle
            label={`${terms.teacher} 전체보기 허용`}
            checked={values.teachersCanViewAll}
            disabled={saveStates.teachersCanViewAll === 'saving'}
            onChange={(next) => change('teachersCanViewAll', next, setTeachersCanViewAll)}
          />
        </Setting>
        <Setting
          title={`다른 ${terms.class} 전화번호 보기`}
          description={
            values.teachersCanViewAll
              ? `끄면 이 부서 ${terms.teacher}는 담당 ${terms.class}과 새가족 ${terms.class} ${terms.student}의 전화번호만 볼 수 있습니다.`
              : `${terms.teacher} 전체보기를 허용해야 적용됩니다.`
          }
          state={saveStates.teachersCanViewOtherPhones}
        >
          <Toggle
            label={`다른 ${terms.class} 전화번호 보기`}
            checked={values.teachersCanViewOtherPhones}
            disabled={!values.teachersCanViewAll || saveStates.teachersCanViewOtherPhones === 'saving'}
            onChange={(next) => change('teachersCanViewOtherPhones', next, setTeachersCanViewOtherPhones)}
          />
        </Setting>
      </Group>

      <Group title="출석">
        <Setting
          title="지각 버튼 표시"
          description={`끄면 출석 입력·${terms.student} 상세에서 지각 버튼이 사라집니다. 기존 기록은 유지됩니다.`}
          state={saveStates.showLateButton}
        >
          <Toggle
            label="지각 버튼 표시"
            checked={values.showLateButton}
            disabled={saveStates.showLateButton === 'saving'}
            onChange={(next) => change('showLateButton', next, setShowLateButton)}
          />
        </Setting>
        <Setting
          title={`${terms.teacher} 출석 탭 표시`}
          description={`끄면 출석 입력·통계에서 ${terms.teacher} 탭이 사라집니다. 기존 기록은 유지됩니다.`}
          state={saveStates.showTeacherAttendance}
        >
          <Toggle
            label={`${terms.teacher} 출석 탭 표시`}
            checked={values.showTeacherAttendance}
            disabled={saveStates.showTeacherAttendance === 'saving'}
            onChange={(next) => change('showTeacherAttendance', next, setShowTeacherAttendance)}
          />
        </Setting>
      </Group>

      <Group title="화면 표시">
        <Setting
          title="화면 용어"
          description="이 부서 화면에서 쓸 단어입니다. 기록에는 영향이 없습니다."
          state={saveStates.termPreset}
        >
          <select
            aria-label="화면 용어"
            value={values.termPreset}
            disabled={saveStates.termPreset === 'saving'}
            onChange={(e) => {
              if (isTermPreset(e.target.value)) change('termPreset', e.target.value, setTermPreset);
            }}
            className={selectClass}
          >
            {Object.entries(TERM_PRESET_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Setting>
        <Setting
          title={`${terms.student} 표시`}
          description={`출석·${terms.student} 상세·통계에서 ${terms.student} 옆에 보일 값입니다. 생년월일로 계산합니다.`}
          state={saveStates.ageDisplay}
        >
          <select
            aria-label={`${terms.student} 표시`}
            value={values.ageDisplay}
            disabled={saveStates.ageDisplay === 'saving'}
            onChange={(e) => {
              if (isAgeDisplay(e.target.value)) change('ageDisplay', e.target.value, setAgeDisplay);
            }}
            className={selectClass}
          >
            {Object.entries(AGE_DISPLAY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Setting>
      </Group>

      <Group title="알림">
        <Setting
          title="리마인드에 주간 총평 포함"
          description="끄면 주일 미입력 알림이 출석만 확인하고, 총평이 비어 있어도 보내지 않습니다."
          state={saveStates.reminderIncludeReview}
        >
          <Toggle
            label="리마인드에 주간 총평 포함"
            checked={values.reminderIncludeReview}
            disabled={saveStates.reminderIncludeReview === 'saving'}
            onChange={(next) => change('reminderIncludeReview', next, setReminderIncludeReview)}
          />
        </Setting>
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-card border border-edge bg-paper p-3.5 md:p-5">
      <h2 className="text-base font-semibold pc:text-lg">{title}</h2>
      <ul className="divide-y divide-edge">{children}</ul>
    </section>
  );
}

function Setting({
  title,
  description,
  state,
  children,
}: {
  title: string;
  description: string;
  state: SaveState | undefined;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center justify-between gap-3 py-3 last:pb-0">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-dim">{description}</p>
        <p role="status" className={`text-sm font-semibold ${state === 'failed' ? 'text-danger' : 'text-accent'}`}>
          {state && SAVE_LABELS[state]}
        </p>
      </div>
      {children}
    </li>
  );
}
