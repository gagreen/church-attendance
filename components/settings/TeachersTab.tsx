'use client';

import { useState } from 'react';
import { Sheet } from '@/components/shared/Sheet';
import {
  addMember,
  assignMember,
  linkMember,
  removePendingMember,
  updateMember,
  updatePendingMember,
  type UpdateMemberParams,
} from '@/app/actions/teachers';
import type { ClassAdminRow, MemberAdminRow, StudentAdminRow, TeacherRole, UnassignedUser } from '@/app/actions/settings';
import { useTerms } from '@/components/shared/terms';
import {
  ClassCheckboxes,
  Field,
  ROLE_LABELS,
  SectionHeader,
  Toggle,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  useAction,
  useDepartmentId,
} from '@/components/shared/ui';
import { PasswordResetButton } from './PasswordResetButton';

const ROLES: TeacherRole[] = ['teacher', 'admin', 'pastor'];

const badgeClass =
  'ml-1.5 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300';

function classNames(classIds: string[], classes: ClassAdminRow[]): string {
  const names = classIds.map((id) => classes.find((c) => c.id === id)?.name).filter(Boolean);
  return names.length > 0 ? names.join(', ') : '없음';
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
}

// 현재 부서의 소속 교사 + 배정 대기 사용자. 로그인 전(사전 등록) 교사는 이름·이메일 수정과 삭제만 된다.
export function TeachersTab({
  members,
  unassigned,
  classes,
  students,
  linkStudents,
  currentTeacherId,
  showToast,
}: {
  members: MemberAdminRow[];
  unassigned: UnassignedUser[];
  classes: ClassAdminRow[];
  students: StudentAdminRow[];
  linkStudents: boolean; // 수정 시트의 청년 명단 연결 표시(청년형 부서)
  currentTeacherId: string;
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const [registering, setRegistering] = useState(false);
  const [editing, setEditing] = useState<MemberAdminRow | null>(null);
  const [assigning, setAssigning] = useState<{ user: UnassignedUser; mode: 'add' | 'link' } | null>(null);
  const pendingMembers = members.filter((m) => m.teacherId === null && m.isActive);

  async function toggleActive(member: MemberAdminRow, isActive: boolean) {
    // 본인 소속을 끄면 이 부서에 곧바로 접근이 막힌다 — 실수 방지용 확인.
    if (member.teacherId === currentTeacherId && !isActive) {
      if (!window.confirm('본인 소속을 비활성화하면 이 부서에 더 이상 접근할 수 없습니다. 계속할까요?')) return;
    }
    await run(() => updateMember({ departmentId, memberId: member.memberId, isActive }));
  }

  return (
    <>
      <section>
        <SectionHeader
          title={`${terms.teacher} (${members.length})`}
          action={
            <button type="button" onClick={() => setRegistering(true)} className={secondaryButtonClass}>
              + {terms.teacher} 등록
            </button>
          }
        />
        {members.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-400">등록된 {terms.teacher}가 없습니다.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {members.map((m) => (
              <li
                key={m.memberId}
                className={`rounded-xl border p-3 ${m.teacherId === null ? 'border-dashed' : ''} ${
                  m.isActive
                    ? 'border-zinc-200 dark:border-zinc-800'
                    : 'border-zinc-200 bg-zinc-50 opacity-70 dark:border-zinc-800 dark:bg-zinc-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {m.name}
                      <span className={badgeClass}>{m.role === 'teacher' ? terms.teacher : ROLE_LABELS[m.role]}</span>
                      {m.teacherId === null && <span className={badgeClass}>로그인 전</span>}
                      {m.teacherId === currentTeacherId && <span className="ml-1.5 text-[11px] text-zinc-400">(나)</span>}
                    </p>
                    <p className="truncate text-xs text-zinc-500">{m.email ?? '이메일 없음'}</p>
                  </div>
                  <Toggle
                    label={`${m.name} 활성`}
                    checked={m.isActive}
                    disabled={pending}
                    onChange={(next) => toggleActive(m, next)}
                  />
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-xs text-zinc-500">
                    {m.teacherId === null
                      ? '첫 로그인 때 이 이메일로 자동 연결됩니다'
                      : m.role === 'teacher'
                        ? `담당 ${terms.class}: ${classNames(m.classIds, classes)}`
                        : ' '}
                  </p>
                  <div className="flex shrink-0 gap-1.5">
                    {m.canResetPassword && m.teacherId && (
                      <PasswordResetButton
                        teacherId={m.teacherId}
                        name={m.name}
                        email={m.email}
                        disabled={pending}
                        showToast={showToast}
                      />
                    )}
                    <button type="button" onClick={() => setEditing(m)} className={secondaryButtonClass}>
                      수정
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {unassigned.length > 0 && (
        <section className="mt-6">
          <SectionHeader title={`배정 대기 (${unassigned.length})`} />
          <p className="mb-2 text-xs text-zinc-500">로그인했지만 아직 어느 부서에도 배정되지 않은 사람입니다.</p>
          <ul className="flex flex-col gap-2">
            {unassigned.map((u) => (
              <li key={u.id} className="rounded-xl border border-dashed border-zinc-300 p-3 dark:border-zinc-700">
                <p className="truncate text-sm font-medium">{u.name}</p>
                <p className="truncate text-xs text-zinc-500">
                  {u.email} · 로그인 {formatDate(u.createdAt)}
                </p>
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  {pendingMembers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAssigning({ user: u, mode: 'link' })}
                      className={secondaryButtonClass}
                    >
                      로그인 전 {terms.teacher}와 연결
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAssigning({ user: u, mode: 'add' })}
                    className={secondaryButtonClass}
                  >
                    이 부서에 추가
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {registering && <RegisterSheet onClose={() => setRegistering(false)} showToast={showToast} />}
      {editing &&
        (editing.teacherId === null ? (
          <EditPendingSheet key={editing.memberId} member={editing} onClose={() => setEditing(null)} showToast={showToast} />
        ) : (
          <EditMemberSheet
            key={editing.memberId}
            member={editing}
            classes={classes}
            linkableStudents={
              linkStudents
                ? students.filter((s) => s.isActive && !members.some((m) => m !== editing && m.studentId === s.id))
                : null
            }
            isSelf={editing.teacherId === currentTeacherId}
            onClose={() => setEditing(null)}
            showToast={showToast}
          />
        ))}
      {assigning?.mode === 'add' && (
        <AddUnassignedSheet user={assigning.user} onClose={() => setAssigning(null)} showToast={showToast} />
      )}
      {assigning?.mode === 'link' && (
        <LinkPendingSheet
          user={assigning.user}
          pendingMembers={pendingMembers}
          onClose={() => setAssigning(null)}
          showToast={showToast}
        />
      )}
    </>
  );
}

function RoleSelect({ value, onChange }: { value: TeacherRole; onChange: (role: TeacherRole) => void }) {
  const terms = useTerms();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as TeacherRole)} className={inputClass}>
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {r === 'teacher' ? terms.teacher : ROLE_LABELS[r]}
        </option>
      ))}
    </select>
  );
}

function RegisterSheet({ onClose, showToast }: { onClose: () => void; showToast: (message: string) => void }) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeacherRole>('teacher');

  const canSubmit = name.trim() !== '' && !pending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    let linked = false;
    const ok = await run(async () => {
      const result = await addMember({ departmentId, name, email, role });
      if (result.ok) linked = result.linked;
      return result;
    });
    if (ok) {
      showToast(linked ? '이미 로그인한 사용자라 바로 이 부서에 소속되었습니다.' : `로그인 전 ${terms.teacher}로 등록했습니다. 바로 ${terms.teacher} 출석 대상이 됩니다.`);
      onClose();
    }
  }

  return (
    <Sheet open onClose={onClose} title={`${terms.teacher} 등록`}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="이름">
          <input
            type="text"
            autoFocus
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="구글 이메일 (선택)">
          <input
            type="email"
            inputMode="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="teacher@gmail.com"
            className={inputClass}
          />
        </Field>
        <Field label="역할">
          <RoleSelect value={role} onChange={setRole} />
        </Field>
        <p className="text-xs text-zinc-500">
          이미 로그인한 적 있는 이메일이면 바로 이 부서에 소속됩니다(다른 부서 교사의 겸임 추가도 이 방법으로 합니다). 아니면 &lsquo;로그인 전&rsquo; {terms.teacher}로 등록되어 바로 {terms.teacher}{' '}
          출석 대상이 되고, 그 이메일로 처음 로그인할 때 자동으로 연결됩니다. 로그인 전 {terms.teacher}는 {terms.teacher} 역할만 가능합니다.
        </p>
        <button type="submit" disabled={!canSubmit} className={primaryButtonClass}>
          {pending ? '등록 중…' : '등록'}
        </button>
      </form>
    </Sheet>
  );
}

function EditMemberSheet({
  member,
  classes,
  linkableStudents,
  isSelf,
  onClose,
  showToast,
}: {
  member: MemberAdminRow;
  classes: ClassAdminRow[];
  linkableStudents: StudentAdminRow[] | null; // 연결할 수 있는 활성 학생(현재 연결 포함). null = 연결을 쓰지 않는 부서
  isSelf: boolean;
  onClose: () => void;
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const [role, setRole] = useState<TeacherRole>(member.role);
  const [classIds, setClassIds] = useState<string[]>(member.classIds);
  const [studentId, setStudentId] = useState(member.studentId ?? '');
  // 연결하면 담당 반은 고르지 않고 연결한 학생의 반을 따른다.
  const linkedStudent = linkableStudents?.find((s) => s.id === studentId);
  const studentChanged = linkableStudents !== null && studentId !== (member.studentId ?? '');
  // 연결한 학생만 다른 반으로 옮겨졌으면 담당 반이 어긋나 있다. 다시 저장해 맞출 수 있게 한다.
  // 비활성 소속은 활성화할 때 맞춰진다.
  const linkOutOfSync =
    member.isActive &&
    linkedStudent !== undefined &&
    (member.classIds.length !== 1 || member.classIds[0] !== linkedStudent.classId);

  const roleChanged = role !== member.role;
  const classesChanged =
    classIds.length !== member.classIds.length || classIds.some((id) => !member.classIds.includes(id));
  const dirty =
    roleChanged || studentChanged || (role === 'teacher' && (linkedStudent ? linkOutOfSync : classesChanged));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!dirty || pending) return;
    if (isSelf && roleChanged && role !== 'admin') {
      if (!window.confirm('본인의 관리자 권한을 내려놓으면 이 화면에 더 이상 접근할 수 없습니다. 계속할까요?')) return;
    }

    const params: UpdateMemberParams = { departmentId, memberId: member.memberId };
    if (roleChanged) params.role = role;
    if (studentChanged || (linkedStudent && role === 'teacher')) params.studentId = studentId || null;
    if (role === 'teacher' && !linkedStudent && classesChanged) params.classIds = classIds;

    if (await run(() => updateMember(params))) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={`${terms.teacher} 수정`}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div>
          <p className="text-sm font-semibold">{member.name}</p>
          <p className="text-xs text-zinc-500">{member.email}</p>
        </div>
        <Field label="역할">
          <RoleSelect value={role} onChange={setRole} />
        </Field>
        {linkableStudents && (
          <Field label={`${terms.student} 명단 연결`}>
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className={inputClass}>
              <option value="">연결 안 함</option>
              {member.studentId && !linkableStudents.some((s) => s.id === member.studentId) && (
                <option value={member.studentId}>비활성이거나 다른 부서로 옮긴 {terms.student}</option>
              )}
              {linkableStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.gradeLabel ? `${s.gradeLabel} · ` : ''}
                  {s.className})
                </option>
              ))}
            </select>
          </Field>
        )}
        {role === 'teacher' && linkedStudent && (
          <p className="text-xs text-zinc-500">
            담당 {terms.class}: {linkedStudent.className} — {member.isActive ? '' : '활성화하면 '}연결한 {terms.student}의{' '}
            {terms.class}을 담당합니다. 재편성하면 함께 바뀝니다.
          </p>
        )}
        {role === 'teacher' && !linkedStudent && (
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-500">담당 {terms.class}</span>
            <ClassCheckboxes classes={classes} selected={classIds} onChange={setClassIds} />
          </div>
        )}
        <button type="submit" disabled={!dirty || pending} className={primaryButtonClass}>
          {pending ? '저장 중…' : '저장'}
        </button>
      </form>
    </Sheet>
  );
}

function EditPendingSheet({
  member,
  onClose,
  showToast,
}: {
  member: MemberAdminRow;
  onClose: () => void;
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const [name, setName] = useState(member.name);
  const [email, setEmail] = useState(member.email ?? '');

  const dirty = name.trim() !== member.name || email.trim().toLowerCase() !== (member.email ?? '');
  const canSubmit = name.trim() !== '' && dirty && !pending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    if (await run(() => updatePendingMember({ departmentId, memberId: member.memberId, name, email }))) onClose();
  }

  async function remove() {
    if (!window.confirm(`${member.name} ${terms.teacher}를 삭제할까요?`)) return;
    if (await run(() => removePendingMember({ departmentId, memberId: member.memberId }))) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={`로그인 전 ${terms.teacher} 수정`}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="이름">
          <input
            type="text"
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="구글 이메일 (선택)">
          <input
            type="email"
            inputMode="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </Field>
        <p className="text-xs text-zinc-500">로그인 전 {terms.teacher}는 {terms.teacher} 역할로 고정되고 담당 {terms.class}을 지정할 수 없습니다.</p>
        <button type="submit" disabled={!canSubmit} className={primaryButtonClass}>
          {pending ? '저장 중…' : '저장'}
        </button>
        {member.attendanceCount > 0 ? (
          <p className="text-xs text-zinc-500">
            출석 기록 {member.attendanceCount}건이 있어 삭제할 수 없습니다. 더 이상 출석 대상이 아니면 비활성화해 주세요.
          </p>
        ) : (
          <button type="button" disabled={pending} onClick={remove} className={secondaryButtonClass}>
            삭제
          </button>
        )}
      </form>
    </Sheet>
  );
}

function AddUnassignedSheet({
  user,
  onClose,
  showToast,
}: {
  user: UnassignedUser;
  onClose: () => void;
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const [role, setRole] = useState<TeacherRole>('teacher');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (await run(() => assignMember({ departmentId, userId: user.id, role }))) onClose();
  }

  return (
    <Sheet open onClose={onClose} title="이 부서에 추가">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div>
          <p className="text-sm font-semibold">{user.name}</p>
          <p className="text-xs text-zinc-500">{user.email}</p>
        </div>
        <Field label="역할">
          <RoleSelect value={role} onChange={setRole} />
        </Field>
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? '추가 중…' : '추가'}
        </button>
      </form>
    </Sheet>
  );
}

function LinkPendingSheet({
  user,
  pendingMembers,
  onClose,
  showToast,
}: {
  user: UnassignedUser;
  pendingMembers: MemberAdminRow[];
  onClose: () => void;
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const [memberId, setMemberId] = useState(pendingMembers[0]?.memberId ?? '');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending || memberId === '') return;
    if (await run(() => linkMember({ departmentId, memberId, userId: user.id }))) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={`로그인 전 ${terms.teacher}와 연결`}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div>
          <p className="text-sm font-semibold">{user.name}</p>
          <p className="text-xs text-zinc-500">{user.email}</p>
        </div>
        <Field label={`연결할 로그인 전 ${terms.teacher}`}>
          <select value={memberId} onChange={(e) => setMemberId(e.target.value)} className={inputClass}>
            {pendingMembers.map((m) => (
              <option key={m.memberId} value={m.memberId}>
                {m.name}
                {m.email ? ` (${m.email})` : ''}
              </option>
            ))}
          </select>
        </Field>
        <p className="text-xs text-zinc-500">연결하면 그동안의 {terms.teacher} 출석 기록이 이 계정으로 그대로 이어집니다.</p>
        <button type="submit" disabled={pending || memberId === ''} className={primaryButtonClass}>
          {pending ? '연결 중…' : '연결'}
        </button>
      </form>
    </Sheet>
  );
}
