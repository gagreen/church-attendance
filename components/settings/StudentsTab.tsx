'use client';

import { useState } from 'react';
import { Sheet } from '@/components/shared/Sheet';
import { createStudent, updateStudent } from '@/app/actions/students';
import type { ClassAdminRow, OtherDepartmentClasses, StudentAdminRow } from '@/app/actions/settings';
import { todayInKST } from '@/lib/date';
import { AGE_DISPLAY_LABELS, ageOf, cohortOf, formatGrade, gradeNumberOf, type AgeDisplay } from '@/lib/studentAge';
import { EMPTY_PERSONAL_INFO, PERSONAL_BOOLEAN_FIELDS, PERSONAL_TEXT_FIELDS } from '@/lib/studentPersonalInfo';
import { useTerms } from '@/components/shared/terms';
import { StudentImportSheet } from './StudentImportSheet';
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

const GRADE_OFFSET_OPTIONS = [
  { value: 3, label: '+3' },
  { value: 2, label: '+2' },
  { value: 1, label: '+1 (한 학년 위 · 빠른 년생·조기 입학)' },
  { value: 0, label: '0 (기본)' },
  { value: -1, label: '-1 (한 학년 아래 · 유급·유예)' },
  { value: -2, label: '-2' },
  { value: -3, label: '-3' },
];

export function StudentsTab({
  students,
  classes,
  otherDepartmentClasses,
  ageDisplay,
  showToast,
}: {
  students: StudentAdminRow[];
  classes: ClassAdminRow[];
  otherDepartmentClasses: OtherDepartmentClasses[];
  ageDisplay: AgeDisplay;
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  // 'new' = 새 학생 등록, StudentAdminRow = 수정, null = 닫힘
  const [form, setForm] = useState<'new' | StudentAdminRow | null>(null);
  const [importing, setImporting] = useState(false);
  const noActiveClass = !classes.some((c) => c.isActive);
  const missingBirthDate = students.filter((s) => s.isActive && !s.birthDate).length;

  return (
    <>
      <SectionHeader
        title={`${terms.student} (${students.filter((s) => s.isActive).length}명 활성)`}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            <a href="/settings/student-import-template" className={secondaryButtonClass}>
              양식 내려받기
            </a>
            <button type="button" onClick={() => setImporting(true)} className={secondaryButtonClass}>
              엑셀로 일괄 등록
            </button>
            <button
              type="button"
              onClick={() => (noActiveClass ? showToast(`먼저 ${terms.class} 탭에서 ${terms.class}을 등록해 주세요.`) : setForm('new'))}
              className={secondaryButtonClass}
            >
              + 새 {terms.student} 등록
            </button>
          </div>
        }
      />
      {missingBirthDate > 0 && (
        <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          생년월일 미입력 활성 {terms.student} {missingBirthDate}명 — 수정에서 생년월일을 입력해 주세요.
        </p>
      )}
      {students.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-400">등록된 {terms.student}이 없습니다.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {students.map((s) => (
            <li
              key={s.id}
              className={`rounded-xl border p-3 ${
                s.isActive
                  ? 'border-zinc-200 dark:border-zinc-800'
                  : 'border-zinc-200 bg-zinc-50 opacity-70 dark:border-zinc-800 dark:bg-zinc-900/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{s.name}</p>
                  <p className="truncate text-xs text-zinc-500">
                    {s.className} · {s.gradeLabel ?? `${AGE_DISPLAY_LABELS[ageDisplay]} 미지정`} · 등록 {s.enrolledDate}
                  </p>
                  {!s.birthDate && <p className="text-xs text-amber-600 dark:text-amber-400">생년월일 미입력</p>}
                </div>
                <div className="flex shrink-0 items-center">
                  <button type="button" onClick={() => setForm(s)} className={secondaryButtonClass}>
                    수정
                  </button>
                  <Toggle
                    label={`${s.name} 활성`}
                    checked={s.isActive}
                    disabled={pending}
                    onChange={(isActive) => run(() => updateStudent({ departmentId, studentId: s.id, isActive }))}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {importing && <StudentImportSheet onClose={() => setImporting(false)} />}
      {form && (
        <StudentFormSheet
          key={form === 'new' ? 'new' : form.id}
          target={form === 'new' ? null : form}
          classes={classes}
          otherDepartmentClasses={otherDepartmentClasses}
          ageDisplay={ageDisplay}
          onClose={() => setForm(null)}
          showToast={showToast}
        />
      )}
    </>
  );
}

function StudentFormSheet({
  target,
  classes,
  otherDepartmentClasses,
  ageDisplay,
  onClose,
  showToast,
}: {
  target: StudentAdminRow | null;
  classes: ClassAdminRow[];
  otherDepartmentClasses: OtherDepartmentClasses[];
  ageDisplay: AgeDisplay;
  onClose: () => void;
  showToast: (message: string) => void;
}) {
  const { pending, run } = useAction(showToast);
  const departmentId = useDepartmentId();
  const terms = useTerms();
  const activeClasses = classes.filter((c) => c.isActive);
  const [name, setName] = useState(target?.name ?? '');
  const [classId, setClassId] = useState(target?.classId ?? activeClasses[0]?.id ?? '');
  const [birthDate, setBirthDate] = useState(target?.birthDate ?? '');
  const [gradeOffset, setGradeOffset] = useState(target?.gradeOffset ?? 0);
  const [today] = useState(() => todayInKST());
  const [enrolledDate, setEnrolledDate] = useState(today);
  const [personalInfo, setPersonalInfo] = useState(target?.personalInfo ?? EMPTY_PERSONAL_INFO);

  // 수정 중인 학생의 현재 반이 비활성이어도 선택지에 남겨서, 반을 건드리지 않고 다른 항목만 저장할 수 있게 한다.
  const classOptions = classes.filter((c) => c.isActive || c.id === target?.classId);
  // 다른 부서 반으로의 이동은 기존 학생 수정에서만 고를 수 있다(새 학생은 현재 부서에 등록).
  const otherGroups = target ? otherDepartmentClasses : [];
  const movingDepartment = otherGroups.find((d) => d.classes.some((c) => c.id === classId));

  const dirty = target
    ? name.trim() !== target.name ||
      classId !== target.classId ||
      birthDate !== (target.birthDate ?? '') ||
      gradeOffset !== target.gradeOffset ||
      [...PERSONAL_TEXT_FIELDS, ...PERSONAL_BOOLEAN_FIELDS].some(
        ({ key }) => personalInfo[key] !== target.personalInfo[key]
      )
    : true;
  const canSubmit = name.trim() !== '' && classId !== '' && dirty && !pending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    const ok = await run(() =>
      target
        ? updateStudent({
            departmentId,
            studentId: target.id,
            name,
            classId,
            birthDate: birthDate === '' ? null : birthDate,
            gradeOffset,
            personalInfo,
          })
        : createStudent({
            departmentId,
            name,
            classId,
            birthDate: birthDate === '' ? null : birthDate,
            gradeOffset,
            enrolledDate,
            personalInfo,
          })
    );
    if (ok) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={target ? `${terms.student} 수정` : `새 ${terms.student} 등록`}>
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
        <Field label={terms.class}>
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className={inputClass}>
            {classOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {!c.isActive ? ' (비활성)' : ''}
              </option>
            ))}
            {otherGroups.map((d) => (
              <optgroup key={d.departmentName} label={`다른 부서: ${d.departmentName}`}>
                {d.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {d.departmentName} · {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        {target && classId !== target.classId && (
          <p className="-mt-1 text-xs text-zinc-500">
            {terms.class}을 옮겨도 과거 출석 기록은 그 당시 {terms.class} 기준으로 그대로 남습니다.
            {movingDepartment &&
              ` 다른 부서(${movingDepartment.departmentName})로 옮기면 이 부서 목록에서 빠지고, ${terms.student} 메모는 ${terms.student}과 함께 옮겨집니다.`}
          </p>
        )}
        <Field label="생년월일">
          <input
            type="date"
            max={today}
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="학년 보정">
          <select value={gradeOffset} onChange={(e) => setGradeOffset(Number(e.target.value))} className={inputClass}>
            {GRADE_OFFSET_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <p className="-mt-1 text-xs text-zinc-500">
          {birthDate
            ? ageDisplay === 'cohort'
              ? `${cohortOf(birthDate, gradeOffset)}기 (출생연도와 학년 보정으로 계산)`
              : `오늘 기준 ${formatGrade(gradeNumberOf(birthDate, gradeOffset, today))} · ${ageOf(birthDate, today)}세 (매년 1월 첫 주일 진급)`
            : target && !target.birthDate && target.gradeLabel
              ? `생년월일 미입력 — 기존 학년(${target.gradeLabel})으로 표시됩니다.`
              : `생년월일을 입력하면 ${ageDisplay === 'cohort' ? '기수가' : '학년·나이가'} 자동으로 계산됩니다.`}
        </p>
        {!target && (
          <Field label="등록일">
            <input
              type="date"
              value={enrolledDate}
              onChange={(e) => setEnrolledDate(e.target.value)}
              className={inputClass}
            />
          </Field>
        )}
        {PERSONAL_TEXT_FIELDS.map(({ key, label }) => (
          <Field key={key} label={label.replace('학생', terms.student)}>
            <input
              type={key === 'phone' || key === 'guardianPhone' ? 'tel' : 'text'}
              value={personalInfo[key] ?? ''}
              onChange={(e) => setPersonalInfo({ ...personalInfo, [key]: e.target.value || null })}
              className={inputClass}
            />
          </Field>
        ))}
        <div className="grid grid-cols-3 gap-2">
          {PERSONAL_BOOLEAN_FIELDS.map(({ key, label }) => (
            <Field key={key} label={label}>
              <select
                value={personalInfo[key] === null ? '' : personalInfo[key] ? 'O' : 'X'}
                onChange={(e) =>
                  setPersonalInfo({ ...personalInfo, [key]: e.target.value === '' ? null : e.target.value === 'O' })
                }
                className={inputClass}
              >
                <option value="">모름</option>
                <option value="O">O</option>
                <option value="X">X</option>
              </select>
            </Field>
          ))}
        </div>
        <button type="submit" disabled={!canSubmit || (!target && enrolledDate === '')} className={primaryButtonClass}>
          {pending ? '저장 중…' : target ? '저장' : '등록'}
        </button>
      </form>
    </Sheet>
  );
}
