'use client';

import { useState } from 'react';
import { reorganizeClasses } from '@/app/actions/classes';
import type { ClassAdminRow, MemberAdminRow, StudentAdminRow } from '@/app/actions/settings';
import { Sheet } from '@/components/shared/Sheet';
import { useTerms } from '@/components/shared/terms';
import { inputClass, primaryButtonClass, secondaryButtonClass, useAction, useDepartmentId } from '@/components/shared/ui';

// 반(목장) 일괄 재편성: 새 반 이름을 정하고 활성 학생을 모두 배정하면, 새 반을 만들고 옛 반을 비활성화한다.
// 새가족 반은 재편성 대상이 아니라 그대로 남고, 그 반 학생은 새 반으로 옮기거나 그대로 둘 수 있다.
export function ReorganizeSheet({
  classes,
  students,
  members,
  onClose,
  showToast,
}: {
  classes: ClassAdminRow[];
  students: StudentAdminRow[];
  members: MemberAdminRow[];
  onClose: () => void;
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const oldClasses = classes.filter((c) => c.isActive && !c.isNewcomer);
  // 새 반 입력 칸은 지금 활성 반 수만큼 열어 둔다. key는 배정 값이 가리키는 식별자다(이름은 입력 중에 바뀐다).
  const [groups, setGroups] = useState(() =>
    Array.from({ length: Math.max(1, oldClasses.length) }, (_, key) => ({ key, name: '' }))
  );
  const [assigned, setAssigned] = useState<Record<string, number>>({});

  const newcomerIds = new Set(classes.filter((c) => c.isNewcomer).map((c) => c.id));
  const activeStudents = students.filter((s) => s.isActive);
  const unassignedCount = activeStudents.filter((s) => assigned[s.id] === undefined && !newcomerIds.has(s.classId)).length;
  const leaders = members.filter((m) => m.role === 'teacher' && m.isActive && m.teacherId !== null);
  const leaderStudentIds = new Set(leaders.map((m) => m.studentId));
  const unlinkedLeaders = leaders.filter((m) => !activeStudents.some((s) => s.id === m.studentId));
  const dirty = Object.keys(assigned).length > 0 || groups.some((g) => g.name.trim() !== '');
  const missingName = groups.some((g) => g.name.trim() === '');

  function assign(studentId: string, value: string) {
    setAssigned((current) => {
      const next = { ...current };
      if (value === '') delete next[studentId];
      else next[studentId] = Number(value);
      return next;
    });
  }

  function removeGroup(key: number) {
    setGroups((current) => current.filter((g) => g.key !== key));
    setAssigned((current) => Object.fromEntries(Object.entries(current).filter(([, groupKey]) => groupKey !== key)));
  }

  function close() {
    if (pending) return;
    if (dirty && !window.confirm('입력한 내용을 버리고 닫을까요?')) return;
    onClose();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending || missingName || unassignedCount > 0) return;
    const confirmed = window.confirm(
      `${terms.class} ${groups.length}개를 새로 만들고, 지금 ${terms.class} ${oldClasses.length}개를 비활성화합니다.\n` +
        `과거 출석은 당시 ${terms.class}에 남고, 지난 ${terms.class}은 통계에서 보이지 않습니다.\n` +
        '되돌리기 기능이 없습니다. 계속할까요?'
    );
    if (!confirmed) return;

    const ok = await run(() =>
      reorganizeClasses({
        departmentId,
        groups: groups.map((g) => ({
          name: g.name,
          studentIds: activeStudents.filter((s) => assigned[s.id] === g.key).map((s) => s.id),
        })),
      })
    );
    if (ok) {
      showToast(`${terms.class}을 재편성했습니다.`);
      onClose();
    }
  }

  return (
    <Sheet open wide onClose={close} title={`${terms.class} 재편성`}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <fieldset disabled={pending} className="flex flex-col gap-2">
          <legend className="mb-2 text-xs font-medium text-zinc-500">새 {terms.class} 이름</legend>
          {groups.map((g, i) => (
            <div key={g.key} className="flex items-center gap-2">
              <input
                type="text"
                aria-label={`새 ${terms.class} ${i + 1} 이름`}
                placeholder={`예: 2027-1 ${i + 1}${terms.class}`}
                maxLength={50}
                value={g.name}
                onChange={(e) =>
                  setGroups((current) => current.map((x) => (x.key === g.key ? { ...x, name: e.target.value } : x)))
                }
                className={inputClass}
              />
              <span className="w-10 shrink-0 text-right text-xs text-zinc-500">
                {activeStudents.filter((s) => assigned[s.id] === g.key).length}명
              </span>
              <button
                type="button"
                aria-label={`새 ${terms.class} ${i + 1} 빼기`}
                disabled={groups.length === 1}
                onClick={() => removeGroup(g.key)}
                className={`${secondaryButtonClass} shrink-0`}
              >
                빼기
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setGroups((current) => [...current, { key: Math.max(...current.map((g) => g.key)) + 1, name: '' }])}
            className={`${secondaryButtonClass} self-start`}
          >
            + {terms.class} 추가
          </button>
        </fieldset>

        {unlinkedLeaders.length > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            {terms.student} 명단과 연결되지 않은 {terms.teacher}: {unlinkedLeaders.map((m) => m.name).join(', ')} — 재편성해도
            담당 {terms.class}이 바뀌지 않습니다. {terms.teacher} 탭의 수정에서 먼저 연결해 주세요.
          </p>
        )}

        <fieldset disabled={pending} className="flex flex-col">
          <legend className="mb-1 text-xs font-medium text-zinc-500">
            {terms.student}별 새 {terms.class}
          </legend>
          {activeStudents.length === 0 && <p className="py-3 text-sm text-zinc-400">활성 {terms.student}이 없습니다.</p>}
          {activeStudents.map((s) => (
            <label
              key={s.id}
              className="flex items-center justify-between gap-3 border-t border-zinc-100 py-2 dark:border-zinc-800"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  {s.name}
                  {leaderStudentIds.has(s.id) && <span className="ml-1.5 text-xs font-normal text-zinc-500">{terms.teacher}</span>}
                </span>
                <span className="block truncate text-xs text-zinc-500">
                  {s.gradeLabel ? `${s.gradeLabel} · ` : ''}
                  {s.className}
                </span>
              </span>
              <select
                value={assigned[s.id] ?? ''}
                onChange={(e) => assign(s.id, e.target.value)}
                className={`${inputClass} max-w-40 shrink-0 sm:max-w-60`}
              >
                <option value="">{newcomerIds.has(s.classId) ? '그대로 두기' : '선택해 주세요'}</option>
                {groups.map((g, i) => (
                  <option key={g.key} value={g.key}>
                    {g.name.trim() || `새 ${terms.class} ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>

        <p className="text-xs text-zinc-500" role="status">
          {missingName
            ? `새 ${terms.class} 이름을 모두 입력해 주세요.`
            : unassignedCount > 0
              ? `아직 배정하지 않은 ${terms.student}이 ${unassignedCount}명 있습니다.`
              : `모든 ${terms.student}을 배정했습니다.`}
        </p>
        <button type="submit" disabled={pending || missingName || unassignedCount > 0} className={primaryButtonClass}>
          {pending ? '저장 중…' : '재편성'}
        </button>
      </form>
    </Sheet>
  );
}
