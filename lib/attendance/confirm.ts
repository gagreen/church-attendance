import type { AttendanceStatus } from '@/lib/db/attendance';
import type { IdVersion, WriteOutcome } from '@/lib/db/versionedWrite';

// 출석 확정 화면의 표시 규칙과 대상 비교. 학생·교사 패널과 저장 액션이 함께 쓴다.

export type AttendanceSummary = {
  counts: Record<AttendanceStatus, number>; // 결석에는 미선택 인원이 포함된다
  total: number;
  missing: number;
};

// 수정할 수 있는 행만 넘긴다(읽기 전용 행은 확정 대상도 집계 대상도 아니다).
export function summarizeAttendance(rows: { status: AttendanceStatus | null }[]): AttendanceSummary {
  const counts: AttendanceSummary['counts'] = { 출석: 0, 지각: 0, 결석: 0, 공예배: 0 };
  for (const { status } of rows) counts[status ?? '결석'] += 1;
  return { counts, total: rows.length, missing: rows.filter((r) => r.status === null).length };
}

export type SaveStep = 'saving' | 'loading' | 'loadError' | 'empty' | 'readOnly' | 'retry' | 'confirm' | 'save' | 'done';

// 위에서부터 먼저 맞는 조건 하나로 저장 버튼의 상태를 정한다.
export function saveStep(s: {
  saving: boolean;
  loadState: 'loading' | 'ready' | 'error';
  rowCount: number; // 읽기 전용 행 포함
  summary: AttendanceSummary;
  failed: boolean;
  pendingCount: number; // 다른 날짜·반에 남은 변경분 포함
}): SaveStep {
  if (s.saving) return 'saving';
  if (s.loadState === 'loading') return 'loading';
  if (s.loadState === 'error') return 'loadError';
  if (s.rowCount === 0) return 'empty';
  if (s.summary.total === 0) return 'readOnly';
  if (s.failed) return 'retry';
  if (s.summary.missing > 0) return 'confirm';
  return s.pendingCount > 0 ? 'save' : 'done';
}

// 확인창에서 본 대상과 지금 대상이 같은지 비교하는 값.
export function confirmKey(scope: string, targetIds: string[], missingIds: string[]): string {
  return JSON.stringify([scope, [...targetIds].sort(), [...missingIds].sort()]);
}

// 확인창에서 본 대상(targetIds)이 지금 서버의 수정 가능 명단(currentIds)과 같고, 실제로 쓸 대상(writeIds)이 모두 그 안에
// 한 번씩만 있는지 본다. 요청 값은 믿을 수 없으므로 중복도 거부한다.
export function matchesTargets(currentIds: string[], targetIds: string[], writeIds: string[]): boolean {
  const targets = new Set(targetIds);
  return (
    targets.size === targetIds.length &&
    currentIds.length === targetIds.length &&
    currentIds.every((id) => targets.has(id)) &&
    new Set(writeIds).size === writeIds.length &&
    writeIds.every((id) => targets.has(id))
  );
}

// skippedIds: 다른 곳(이전 부서·볼 수 없는 반)의 기록이 있어 저장하지 않은 대상.
// alreadyRecordedIds: 그 사이 다른 사용자가 먼저 기록해 결석으로 채우지 않은 대상.
// stale: 화면이 보여 준 명단과 서버의 명단이 달라 아무것도 저장하지 않았다. 화면은 명단을 다시 불러온다.
// entriesSaved: 선택한 출석은 저장됐고 결석 채우기만 실패했다. 화면은 보낸 변경분을 비우고 결석 채우기만 다시 시도한다.
// conflictIds: 그 사이 기록이 바뀌어 저장하지 않은 변경분. 화면이 최신 입력을 새 버전(versions)으로 다시 보낸다.
export type ConfirmResult =
  | ({ ok: true; skippedIds: string[]; alreadyRecordedIds: string[] } & WriteOutcome)
  | { ok: false; error: string; stale?: true }
  | ({ ok: false; error: string; entriesSaved: true; skippedIds: string[] } & WriteOutcome);

export const DEPARTMENT_CHANGED: ConfirmResult = {
  ok: false,
  error: '다른 탭에서 부서가 바뀌어 저장하지 않았습니다. 새로고침한 뒤 다시 확인해 주세요.',
};

export const TARGETS_CHANGED: ConfirmResult = {
  ok: false,
  error: '명단이나 권한이 바뀌어 저장하지 않았습니다. 다시 불러온 명단을 확인해 주세요.',
  stale: true,
};

// 명시적 변경분을 저장한 뒤 선택하지 않은 대상을 결석으로 채운다. 변경분 저장 실패는 그대로 던진다(아무것도 저장되지 않음).
export async function writeConfirmed(params: {
  skippedIds: string[];
  missingIds: string[];
  saveEntries: () => Promise<WriteOutcome>;
  fillMissing: () => Promise<IdVersion[]>; // 실제로 채운 대상
}): Promise<ConfirmResult> {
  const { skippedIds, missingIds } = params;
  const { versions, conflictIds } = await params.saveEntries();
  try {
    const filled = await params.fillMissing();
    const filledIds = new Set(filled.map(([id]) => id));
    return {
      ok: true,
      skippedIds,
      alreadyRecordedIds: missingIds.filter((id) => !filledIds.has(id)),
      versions: [...versions, ...filled],
      conflictIds,
    };
  } catch (e) {
    console.error('결석 채우기 실패:', e);
    return {
      ok: false,
      error: '선택한 출석은 저장했지만 나머지를 결석으로 저장하지 못했습니다. 다시 시도해 주세요.',
      entriesSaved: true,
      skippedIds,
      versions,
      conflictIds,
    };
  }
}
