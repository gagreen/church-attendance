'use client';

import { useState } from 'react';
import { Sheet } from '@/components/shared/Sheet';
import { createClass, updateClass } from '@/app/actions/classes';
import type { ClassAdminRow, MemberAdminRow, StudentAdminRow } from '@/app/actions/settings';
import { useTerms } from '@/components/shared/terms';
import { ReorganizeSheet } from './ReorganizeSheet';
import {
  Field,
  SectionHeader,
  Toggle,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  useAction,
  useDepartmentId,
} from '@/components/shared/ui';

export function ClassesTab({
  classes,
  students,
  members,
  canReorganize,
  showToast,
}: {
  classes: ClassAdminRow[];
  students: StudentAdminRow[];
  members: MemberAdminRow[];
  canReorganize: boolean; // 목장 재편성 버튼 표시(청년형 부서)
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  // 'new' = 새 반 등록, ClassAdminRow = 이름 수정, null = 닫힘
  const [form, setForm] = useState<'new' | ClassAdminRow | null>(null);
  const [reorganizing, setReorganizing] = useState(false);

  return (
    <>
      <SectionHeader
        title={`${terms.class} (${classes.length})`}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            {canReorganize && (
              <button type="button" onClick={() => setReorganizing(true)} className={secondaryButtonClass}>
                {terms.class} 재편성
              </button>
            )}
            <button type="button" onClick={() => setForm('new')} className={secondaryButtonClass}>
              + 새 {terms.class} 등록
            </button>
          </div>
        }
      />
      {classes.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-400">등록된 {terms.class}이 없습니다.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {classes.map((c) => (
            <li
              key={c.id}
              className={`rounded-xl border p-3 ${
                c.isActive
                  ? 'border-zinc-200 dark:border-zinc-800'
                  : 'border-zinc-200 bg-zinc-50 opacity-70 dark:border-zinc-800 dark:bg-zinc-900/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-semibold">
                  {c.name}
                  <span className="ml-1.5 text-xs font-normal text-zinc-500">{terms.student} {c.studentCount}명</span>
                </p>
                {!c.isNewcomer && (
                  <Toggle
                    label={`${c.name} 활성`}
                    checked={c.isActive}
                    disabled={pending}
                    onChange={(isActive) => run(() => updateClass({ departmentId, classId: c.id, isActive }))}
                  />
                )}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-xs text-zinc-500">
                  담당 {terms.teacher}: {c.teachers.length > 0 ? c.teachers.map((t) => t.name).join(', ') : '없음'}
                </p>
                <button type="button" onClick={() => setForm(c)} className={secondaryButtonClass}>
                  이름 수정
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-zinc-400">
        비활성 {terms.class}은 {terms.class} 선택에서만 숨겨지고, 소속 {terms.student}과 출석 기록은 그대로 유지됩니다. 출석 입력 화면에서 추가한
        새가족이 들어가는 {terms.class}은 비활성화할 수 없습니다.
      </p>

      {reorganizing && (
        <ReorganizeSheet
          classes={classes}
          students={students}
          members={members}
          onClose={() => setReorganizing(false)}
          showToast={showToast}
        />
      )}
      {form && (
        <ClassFormSheet
          key={form === 'new' ? 'new' : form.id}
          target={form === 'new' ? null : form}
          onClose={() => setForm(null)}
          showToast={showToast}
        />
      )}
    </>
  );
}

function ClassFormSheet({
  target,
  onClose,
  showToast,
}: {
  target: ClassAdminRow | null;
  onClose: () => void;
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const [name, setName] = useState(target?.name ?? '');
  const canSubmit = name.trim() !== '' && name.trim() !== target?.name && !pending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    const ok = await run(() =>
      target ? updateClass({ departmentId, classId: target.id, name }) : createClass({ departmentId, name })
    );
    if (ok) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={target ? `${terms.class} 이름 수정` : `새 ${terms.class} 등록`}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label={`${terms.class} 이름`}>
          <input
            type="text"
            autoFocus
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </Field>
        <button type="submit" disabled={!canSubmit} className={primaryButtonClass}>
          {pending ? '저장 중…' : target ? '저장' : '등록'}
        </button>
      </form>
    </Sheet>
  );
}
