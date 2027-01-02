'use client';

import { useEffect, useRef, useState } from 'react';
import type { AttendanceInitialContext, AttendanceViewRow } from '@/app/actions/attendance';
import type { TeacherAttendanceRow } from '@/app/actions/teacherAttendance';
import { ClassPicker } from '@/components/shared/ClassPicker';
import { TabBar } from '@/components/shared/TabBar';
import { useTerms } from '@/components/shared/terms';
import { useTutorial } from '@/components/shared/TutorialTour';
import { useToast } from '@/components/shared/ui';
import {
  classToReopen,
  loadStoredContext,
  resolveClassId,
  saveStoredContext,
  type StoredAttendanceContext,
} from '@/lib/attendance/attendanceStorage';
import { createPendingBuffer } from '@/lib/attendance/pendingBuffer';
import type { TeacherRole } from '@/lib/db/teachers';
import type { VersionedEntry, WriteOutcome } from '@/lib/db/versionedWrite';
import { DatePicker } from './DatePicker';
import { StudentAttendancePanel, toStudentEntry } from './StudentAttendancePanel';
import { TeacherAttendancePanel, toTeacherEntry } from './TeacherAttendancePanel';
import { registerLeaveFlush, usePendingAttendance, type PendingAttendance } from './usePendingAttendance';

const FLUSH_URL = '/api/attendance/flush';

// 저장이 확인되지 않은 입력. 저장에 실패한 채 다른 메뉴에 다녀와도 이어서 저장할 수 있게 새로고침 전까지 화면 밖에 둔다.
// 같은 브라우저에서 계정이나 부서를 바꿔도 섞이지 않도록 사용자·부서별로 나눈다.
function createUnsaved() {
  return {
    student: createPendingBuffer<AttendanceViewRow>(),
    teacher: createPendingBuffer<TeacherAttendanceRow>(),
    reviewDrafts: new Map<string, string>(),
  };
}
const unsavedByOwner = new Map<string, ReturnType<typeof createUnsaved>>();

function openUnsaved(owner: string) {
  const unsaved = unsavedByOwner.get(owner) ?? createUnsaved();
  if (typeof window !== 'undefined') unsavedByOwner.set(owner, unsaved); // 서버 메모리에는 남기지 않는다
  return unsaved;
}

const LEAVE_TIMEOUT_MS = 10_000;

async function postLeave(body: unknown): Promise<WriteOutcome | null> {
  try {
    const response = await fetch(FLUSH_URL, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(LEAVE_TIMEOUT_MS),
    });
    return response.ok ? await response.json() : null;
  } catch (e) {
    console.error('이탈 시 출석 전송 실패:', e);
    return null;
  }
}

// 화면을 벗어나는 순간의 전송. keepalive라 페이지가 사라져도 브라우저가 전송을 이어 간다.
// - hidden: 문서가 남아 있으므로 앞선 저장이 끝난 뒤 그때의 최신 입력을 보낸다. 앞선 저장이 없으면 바로 시작한다.
// - final: 문서가 사라지면 차례가 오지 않으므로 바로 보낸다. 앞선 저장이 이미 기록됐을 수 있으므로 결과를 모르는 요청(predecessors)을
//   함께 보내, 서버가 그 요청이 만든 기록은 이어서 고치고 그 밖에 바뀐 기록은 지키게 한다.
// 서버가 저장했다고 답한 값만 버퍼에서 비운다. 답을 받지 못했으면 남겨 두고 저장됐다고 표시하지 않는다.
function sendOnLeave<R>(
  kind: 'student' | 'teacher',
  mode: 'hidden' | 'final',
  pending: PendingAttendance<R>,
  toEntry: (row: R, version: string | null) => VersionedEntry,
  idOf: (row: R) => string
) {
  const post = () =>
    Promise.all(
      pending.takeLeaving().map(async ({ date, entries }) => {
        const body = {
          kind,
          mode,
          date,
          entries: entries.map((r) => ({
            ...toEntry(r, pending.versionOf(date, idOf(r))),
            predecessors: pending.unanswered(date, idOf(r)),
          })),
          requestId: pending.startRequest(date, entries.map(idOf)), // 선행 요청 목록에 자신이 들어가지 않게 마지막에 만든다
        };
        const outcome = await postLeave(body);
        pending.doneLeaving(entries);
        if (outcome) pending.accept(date, entries, outcome);
      })
    );

  if (mode === 'hidden') return void pending.enqueue(post);
  const sent = post();
  void pending.enqueue(() => sent);
}

// 출석 입력 화면 셸: 탭(학생 | 교사, 반별 | 전체)·날짜·반 선택과 저장하지 못한 입력을 갖고 탭별 패널을 그린다. 날짜는 두 탭이 공유하고,
// 반 선택은 학생 탭에서만 쓴다(교사 탭에서는 숨기고 학생 탭으로 돌아오면 그대로 복원된다).
export function AttendanceScreen({
  initialContext,
  role,
  tutorialSeen,
  userId,
  reviewReadOnly,
}: {
  initialContext: AttendanceInitialContext;
  role: TeacherRole;
  tutorialSeen: boolean;
  userId: string;
  reviewReadOnly: boolean; // 교역자는 출석은 입력하지만 반별 총평 본문은 읽기만 한다.
}) {
  const terms = useTerms();
  const toast = useToast();
  const tutorial = useTutorial({ role, screen: 'attendance', autoStart: !tutorialSeen, showToast: toast.show });
  const { classOptions, defaultClassId, defaultDate, showTeacherAttendance } = initialContext;
  const [context, setContext] = useState<StoredAttendanceContext>({
    tab: 'student',
    classId: defaultClassId,
    date: defaultDate,
  });
  const { date } = context;
  const classIds = classOptions.map((c) => c.id);
  const classId = resolveClassId(context.classId, classIds, defaultClassId);
  const scope = classId === 'all' ? 'all' : 'class';
  const showScopeTabs = classOptions.length > 1;
  // 교사 탭을 쓰지 않는 부서에서는 다른 부서에서 고른(localStorage에 남은) 교사 탭을 무시한다.
  // 튜토리얼은 학생 탭을 안내하므로 그동안만 학생 탭을 보여주고, 기억된 선택은 바꾸지 않는다.
  const tab = showTeacherAttendance && !tutorial.active ? context.tab : 'student';
  const defaultDateRef = useRef(defaultDate); // 마운트 시점의 서버 기본값만 쓴다(효과 재실행 방지)

  const [unsaved] = useState(() => openUnsaved(`${userId}|${initialContext.departmentId}`));
  const studentPending = usePendingAttendance(unsaved.student);
  const teacherPending = usePendingAttendance(unsaved.teacher);

  // SSR 시점엔 localStorage가 없어 서버 렌더와 동일한 기본값으로 먼저 그린 뒤, 마운트 후에만 기억된 마지막 선택으로
  // 교체해야 하이드레이션이 깨지지 않는다 — effect가 아니면 할 수 없는 동기화다.
  useEffect(() => {
    const stored = loadStoredContext(defaultDateRef.current);
    if (stored) setContext(stored);
  }, []);

  // 탭 숨김·페이지 닫기 시 두 탭의 입력을 보낸다(Server Action은 이 시점에 응답을 기다릴 수 없음). 다른 메뉴로 옮긴 직후에는
  // 아직 차례를 기다리는 저장이 있을 수 있으므로 그 저장이 끝날 때까지는 계속 듣는다.
  const pendingRef = useRef({ student: studentPending, teacher: teacherPending });
  useEffect(() => {
    const { student, teacher } = pendingRef.current;
    const unregister = registerLeaveFlush((mode) => {
      sendOnLeave('student', mode, student, toStudentEntry, (r) => r.studentId);
      sendOnLeave('teacher', mode, teacher, toTeacherEntry, (r) => r.memberId);
    });
    return () => {
      // 패널이 정리되며 맡기는 저장까지 큐에 들어간 뒤에 기다린다.
      setTimeout(() => void Promise.all([student.settled(), teacher.settled()]).then(unregister));
    };
  }, []);

  function change(patch: Partial<StoredAttendanceContext>) {
    const next = { ...context, classId, ...patch };
    setContext(next);
    saveStoredContext(next, defaultDate);
  }

  function changeScope(next: 'class' | 'all') {
    if (next === scope) return;
    if (next === 'all') change({ classId: 'all', lastClassId: classId });
    else change({ classId: classToReopen(context.lastClassId, classIds, defaultClassId) });
  }

  const datePicker = (
    <div className="w-full md:w-auto">
      <DatePicker date={date} onChange={(next) => change({ date: next })} />
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-page flex-1 flex-col gap-3.5 px-3 py-4 md:px-4 md:py-7 pc:gap-5 pc:px-6">
      <h1 className="text-[28px] font-bold tracking-tight max-md:sr-only">출석</h1>

      {showTeacherAttendance && (
        <div role="tablist" aria-label="출석 대상" className="flex gap-1 rounded-[18px] bg-mint p-1">
          {(['student', 'teacher'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => change({ tab: value })}
              className={`min-h-11 flex-1 rounded-[14px] font-semibold transition ${
                tab === value ? 'bg-accent text-on-accent' : 'text-ink'
              }`}
            >
              {terms[value]}
            </button>
          ))}
        </div>
      )}

      {tab === 'student' && showScopeTabs && (
        <div data-tour="scope" className="md:w-72">
          <TabBar
            label="명단 범위"
            tabs={[
              { key: 'class', label: `${terms.class}별` },
              { key: 'all', label: '전체' },
            ]}
            selected={scope}
            onSelect={changeScope}
          />
        </div>
      )}

      {tab === 'student' ? (
        <div {...(showScopeTabs && { role: 'tabpanel', id: `panel-${scope}`, 'aria-labelledby': `tab-${scope}` })}>
          <StudentAttendancePanel
            initialContext={initialContext}
            reviewReadOnly={reviewReadOnly}
            classId={classId}
            date={date}
            picker={
              <>
                {datePicker}
                {scope === 'class' && showScopeTabs && (
                  <div className="flex min-w-0 flex-1 *:flex-1">
                    <ClassPicker
                      classOptions={classOptions}
                      classId={classId}
                      onChange={(next) => change({ classId: next })}
                      includeAll={false}
                    />
                  </div>
                )}
              </>
            }
            pending={studentPending}
            reviewDrafts={unsaved.reviewDrafts}
            showToast={toast.show}
          />
        </div>
      ) : (
        <TeacherAttendancePanel
          initialContext={initialContext}
          date={date}
          picker={datePicker}
          pending={teacherPending}
          showToast={toast.show}
        />
      )}

      {toast.node}
      {tutorial.node}
    </div>
  );
}
