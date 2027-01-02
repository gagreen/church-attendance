'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sheet } from '@/components/shared/Sheet';
import {
  createDepartment,
  moveDepartment,
  updateAccount,
  updateDepartment,
  type AccountAdminRow,
  type ChurchAdminData,
  type DepartmentAdminRow,
} from '@/app/actions/churchAdmin';
import type { SaveResult } from '@/lib/actionResult';
import { PasswordResetButton } from './PasswordResetButton';
import { Field, ROLE_LABELS, SectionHeader, inputClass, primaryButtonClass, secondaryButtonClass, useAction } from '@/components/shared/ui';

// 교회 관리자 전용: 부서 추가·이름·순서·활성 + 계정의 교회 관리자 지정과 차단.
export function DepartmentsTab({ data, showToast }: { data: ChurchAdminData; showToast: (message: string) => void }) {
  const router = useRouter();
  const { pending, run: runAction } = useAction(showToast);
  // 'new' = 새 부서, DepartmentAdminRow = 이름 수정, null = 닫힘
  const [form, setForm] = useState<'new' | DepartmentAdminRow | null>(null);

  // 부서·계정 변경은 헤더 부서 목록과 현재 부서까지 바꾸므로 성공하면 화면 전체를 새로 받는다.
  async function run(task: () => Promise<SaveResult>): Promise<boolean> {
    const ok = await runAction(task);
    if (ok) router.refresh();
    return ok;
  }

  function toggleDepartment(d: DepartmentAdminRow) {
    if (
      d.isActive &&
      !window.confirm(
        `${d.name}을(를) 비활성화할까요?\n\n` +
          `- 활성 소속 ${d.activeMemberCount}명(로그인 전·교회 관리자 포함)이 이 부서를 쓸 수 없게 됩니다.\n` +
          `- 그중 다른 활성 부서 소속이 없는 계정 ${d.losingAccessCount}명은 앱에 들어올 수 없고 배정 대기 화면을 봅니다.\n` +
          `- 헤더 부서 선택·출석·통계에서 빠집니다.\n` +
          `- 반 ${d.activeClassCount}개와 학생·출석 기록은 그대로 남고, 다시 활성화하면 복구됩니다.`
      )
    ) {
      return;
    }
    void run(() => updateDepartment({ departmentId: d.id, isActive: !d.isActive }));
  }

  return (
    <div className="flex flex-col gap-3.5">
      <section className="rounded-card border border-edge bg-paper p-3.5 md:p-5">
        <SectionHeader
          title={`부서 관리 (${data.departments.length})`}
          action={
            <button type="button" onClick={() => setForm('new')} className={secondaryButtonClass}>
              + 새 부서
            </button>
          }
        />
        {data.departments.length === 0 ? (
          <p className="py-6 text-center text-sm text-dim">등록된 부서가 없습니다.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.departments.map((d, i) => (
              <li
                key={d.id}
                className={`rounded-card border p-3 ${
                  d.isActive
                    ? 'border-edge bg-paper'
                    : 'border-edge bg-mint/50 opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-semibold">
                    {d.name}
                    {!d.isActive && <span className="ml-1.5 text-xs font-normal text-dim">(비활성)</span>}
                    <span className="ml-1.5 text-xs font-normal text-dim">
                      소속 {d.activeMemberCount}명 · 반 {d.activeClassCount}개
                    </span>
                  </p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`${d.name} 위로`}
                    disabled={pending || i === 0}
                    onClick={() => run(() => moveDepartment({ departmentId: d.id, direction: 'up' }))}
                    className={secondaryButtonClass}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`${d.name} 아래로`}
                    disabled={pending || i === data.departments.length - 1}
                    onClick={() => run(() => moveDepartment({ departmentId: d.id, direction: 'down' }))}
                    className={secondaryButtonClass}
                  >
                    ↓
                  </button>
                  <button type="button" onClick={() => setForm(d)} className={secondaryButtonClass}>
                    이름 수정
                  </button>
                  <button type="button" disabled={pending} onClick={() => toggleDepartment(d)} className={secondaryButtonClass}>
                    {d.isActive ? '비활성화' : '다시 활성화'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-dim">
          순서는 헤더 부서 선택에 그대로 쓰입니다. 비활성 부서는 일상 업무에서만 빠지고 기록은 유지됩니다.
        </p>
      </section>

      <AccountsSection
        accounts={data.accounts}
        currentTeacherId={data.currentTeacherId}
        pending={pending}
        run={run}
        showToast={showToast}
      />

      {form && (
        <DepartmentFormSheet
          key={form === 'new' ? 'new' : form.id}
          target={form === 'new' ? null : form}
          onClose={() => setForm(null)}
          run={run}
        />
      )}
    </div>
  );
}

function AccountsSection({
  accounts,
  currentTeacherId,
  pending,
  run,
  showToast,
}: {
  accounts: AccountAdminRow[];
  currentTeacherId: string;
  pending: boolean;
  run: (task: () => Promise<SaveResult>) => Promise<boolean>;
  showToast: (message: string) => void;
}) {
  function describe(a: AccountAdminRow): string {
    const memberships = a.memberships.map((m) => `${m.departmentName} ${ROLE_LABELS[m.role]}`).join(', ');
    return `${a.name} (${a.email})\n소속: ${memberships || '없음'}`;
  }

  function toggleChurchAdmin(a: AccountAdminRow) {
    const message = a.isChurchAdmin
      ? `${describe(a)}\n\n교회 관리자에서 해제할까요? 위 소속의 역할 권한만 남고, 부서·계정 관리와 소속 없는 부서의 관리 권한이 사라집니다.` +
        (a.id === currentTeacherId ? '\n본인은 교회 관리 탭에 더 이상 접근할 수 없습니다.' : '')
      : `${describe(a)}\n\n교회 관리자로 지정할까요? 모든 부서(비활성 포함)의 관리자 권한과 부서·계정 관리 권한을 갖게 됩니다.`;
    if (!window.confirm(message)) return;
    void run(() => updateAccount({ teacherId: a.id, isChurchAdmin: !a.isChurchAdmin }));
  }

  function toggleBlocked(a: AccountAdminRow) {
    const message = a.isActive
      ? `${describe(a)}\n\n이 계정을 차단할까요? 로그인 중인 기존 세션도 즉시 모든 화면·데이터 접근이 막힙니다. 소속과 기록은 그대로 남고, 차단을 풀면 다시 사용할 수 있습니다.`
      : `${describe(a)}\n\n차단을 해제할까요? 활성 소속이 있으면 다시 앱에 들어올 수 있습니다.`;
    if (!window.confirm(message)) return;
    void run(() => updateAccount({ teacherId: a.id, isActive: !a.isActive }));
  }

  return (
    <section className="rounded-card border border-edge bg-paper p-3.5 md:p-5">
      <SectionHeader title={`계정 관리 (${accounts.length})`} />
      <ul className="flex flex-col gap-2">
        {accounts.map((a) => {
          const isSelf = a.id === currentTeacherId;
          return (
            <li
              key={a.id}
              className={`rounded-card border p-3 ${
                a.isActive
                  ? 'border-edge bg-paper'
                  : 'border-edge bg-mint/50 opacity-70'
              }`}
            >
              <p className="truncate text-sm font-semibold">
                {a.name}
                {isSelf && <span className="ml-1.5 text-xs font-normal text-dim">(본인)</span>}
                {a.isChurchAdmin && (
                  <span className="ml-1.5 rounded bg-mint px-1.5 py-0.5 text-xs font-medium text-accent">
                    교회 관리자
                  </span>
                )}
                {!a.isActive && (
                  <span className="ml-1.5 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
                    차단됨
                  </span>
                )}
              </p>
              <p className="truncate text-xs text-dim">{a.email}</p>
              <p className="truncate text-xs text-dim">
                {a.memberships.length > 0
                  ? a.memberships
                      .map((m) => `${m.departmentName}${m.departmentActive ? '' : '(비활성)'} ${ROLE_LABELS[m.role]}`)
                      .join(' · ')
                  : '소속 없음'}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="button" disabled={pending} onClick={() => toggleChurchAdmin(a)} className={secondaryButtonClass}>
                  {a.isChurchAdmin ? '교회 관리자 해제' : '교회 관리자 지정'}
                </button>
                {!isSelf && (
                  <button type="button" disabled={pending} onClick={() => toggleBlocked(a)} className={secondaryButtonClass}>
                    {a.isActive ? '계정 차단' : '차단 해제'}
                  </button>
                )}
                {a.canResetPassword && (
                  <PasswordResetButton
                    teacherId={a.id}
                    name={a.name}
                    email={a.email}
                    disabled={pending}
                    showToast={showToast}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-dim">
        부서 관리자는 각 부서의 교사(리더) 탭에서 역할로 정합니다. 활성 교회 관리자는 최소 1명이 있어야 합니다.
      </p>
    </section>
  );
}

function DepartmentFormSheet({
  target,
  onClose,
  run,
}: {
  target: DepartmentAdminRow | null;
  onClose: () => void;
  run: (task: () => Promise<SaveResult>) => Promise<boolean>;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState(target?.name ?? '');
  const canSubmit = name.trim() !== '' && name.trim() !== target?.name && !submitting;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    const ok = await run(() => (target ? updateDepartment({ departmentId: target.id, name }) : createDepartment({ name })));
    setSubmitting(false);
    if (ok) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={target ? '부서 이름 수정' : '새 부서'}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="부서 이름">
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
          {submitting ? '저장 중…' : target ? '저장' : '추가'}
        </button>
      </form>
    </Sheet>
  );
}
