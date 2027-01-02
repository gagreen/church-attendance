// app/api/attendance/flush(Route Handler)가 받는 이탈 전송 본문의 파싱/검증. 브라우저가 페이지를
// 닫거나 숨길 때 보내는 신뢰할 수 없는 입력이라 Server Action과 달리 타입을 그대로 믿을 수 없다 —
// 여기서 모양이 맞는지 확인한 뒤에만 DB 저장 함수로 넘긴다.

import { randomUUID } from 'node:crypto';
import { isVersion, type VersionedEntry } from '@/lib/db/versionedWrite';

const ATTENDANCE_STATUSES = ['출석', '지각', '결석', '공예배'] as const;
type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

function isAttendanceStatus(value: unknown): value is AttendanceStatus {
  return typeof value === 'string' && (ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isCommentValue(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

// hidden: 화면이 숨겨졌을 뿐 문서는 남아 있음. final: 문서가 사라지는 중.
type FlushMode = 'hidden' | 'final';

export type StudentFlushBody = {
  kind: 'student';
  mode: FlushMode;
  requestId: string;
  date: string;
  entries: (VersionedEntry & { studentId: string; classId: string })[];
};

export type TeacherFlushBody = {
  kind: 'teacher';
  mode: FlushMode;
  requestId: string;
  date: string;
  entries: (VersionedEntry & { memberId: string })[];
};

export type AttendanceFlushBody = StudentFlushBody | TeacherFlushBody;

// 학생·교사 항목이 함께 쓰는 값. 모양이 틀리면 null.
function parseValues(r: Record<string, unknown>): VersionedEntry | null {
  // 배포 전에 열어 둔 화면은 version을 보내지 않는다. 기록이 없는 대상에만 저장된다.
  const { status, comment, version = null, predecessors = [] } = r;
  if (!isAttendanceStatus(status) || !isCommentValue(comment) || !isVersion(version)) return null;
  if (!Array.isArray(predecessors) || !predecessors.every(isNonEmptyString)) return null;
  return { status, comment, version, predecessors };
}

export function parseAttendanceFlushBody(body: unknown): AttendanceFlushBody | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (!isNonEmptyString(b.date) || !Array.isArray(b.entries)) return null;
  // 배포 전에 열어 둔 화면은 mode와 requestId를 보내지 않는다.
  const { mode = 'final', requestId = randomUUID() } = b;
  if (!isNonEmptyString(requestId)) return null;
  if (mode !== 'hidden' && mode !== 'final') return null;

  if (b.kind === 'student') {
    const entries: StudentFlushBody['entries'] = [];
    for (const e of b.entries) {
      if (typeof e !== 'object' || e === null) return null;
      const r = e as Record<string, unknown>;
      if (!isNonEmptyString(r.studentId) || !isNonEmptyString(r.classId)) return null;
      const values = parseValues(r);
      if (!values) return null;
      entries.push({ studentId: r.studentId, classId: r.classId, ...values });
    }
    return { kind: 'student', mode, requestId, date: b.date, entries };
  }

  if (b.kind === 'teacher') {
    const entries: TeacherFlushBody['entries'] = [];
    for (const e of b.entries) {
      if (typeof e !== 'object' || e === null) return null;
      const r = e as Record<string, unknown>;
      if (!isNonEmptyString(r.memberId)) return null;
      const values = parseValues(r);
      if (!values) return null;
      entries.push({ memberId: r.memberId, ...values });
    }
    return { kind: 'teacher', mode, requestId, date: b.date, entries };
  }

  return null;
}
