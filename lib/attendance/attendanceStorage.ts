import { isSameSundayWeek } from '@/lib/date';

// 탭·반·날짜 마지막 선택값 기억(서버/DB에는 저장하지 않는 화면 편의).

const STORAGE_KEY = 'attendance-context';

export type AttendanceTab = 'student' | 'teacher';

export type StoredAttendanceContext = {
  classId: string; // 'all' 또는 class id
  lastClassId?: string; // `전체`로 바꾸기 전에 보던 반. `반별`로 돌아올 때 쓴다
  date: string;
  tab: AttendanceTab;
};

// 기억한 선택을 지금 볼 수 있는 반에 맞춘다. 다른 부서에서 고른 반이면 기본값을 쓰고, 반이 하나뿐이면 `전체`도 그 반으로 연다.
export function resolveClassId(classId: string, classIds: string[], defaultClassId: string): string {
  const known = classId === 'all' ? classIds.length !== 1 : classIds.includes(classId);
  return known ? classId : defaultClassId;
}

// `반별`로 돌아올 때 열 반: 마지막에 고른 반 → 담당 반(기본값) → 첫 반.
export function classToReopen(lastClassId: string | undefined, classIds: string[], defaultClassId: string): string {
  return [lastClassId, defaultClassId].find((id) => id !== undefined && classIds.includes(id)) ?? classIds[0];
}

// 새로고침 전까지만 남는 선택값. 학생 상세나 다른 메뉴에 다녀와도 보던 과거 날짜로 돌아오게 한다.
let visited: { context: StoredAttendanceContext; defaultDate: string } | null = null;

// defaultDate(이번 주 일요일)와 다른 주의 저장 날짜는 복원하지 않는다.
export function loadStoredContext(defaultDate: string): StoredAttendanceContext | null {
  if (visited?.defaultDate === defaultDate) return visited.context;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.classId !== 'string' || typeof parsed?.date !== 'string') return null;
    return {
      classId: parsed.classId,
      lastClassId: typeof parsed.lastClassId === 'string' ? parsed.lastClassId : undefined,
      date: isSameSundayWeek(parsed.date, defaultDate) ? parsed.date : defaultDate,
      // 교사 탭이 생기기 전에 저장된 값에는 tab이 없다 — 학생 탭으로 간주한다.
      tab: parsed.tab === 'teacher' ? 'teacher' : 'student',
    };
  } catch {
    // 프라이빗 모드 등으로 접근이 막혀도 화면은 서버 기본값으로 정상 동작해야 한다.
    return null;
  }
}

export function saveStoredContext(context: StoredAttendanceContext, defaultDate: string): void {
  visited = { context, defaultDate };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(context));
  } catch {
    // 저장 실패해도 화면 동작에는 영향 없음(다음 방문 시 서버 기본값으로 재계산).
  }
}
