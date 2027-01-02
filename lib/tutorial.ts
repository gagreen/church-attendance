import type { TeacherRole } from '@/lib/db/teachers';
import type { Terms } from '@/lib/terms';

export type TutorialScreen = 'attendance' | 'weekly-report';

// target은 강조할 요소의 data-tour 값이다.
type Spot = { target: string; text: string };
export type TutorialStep = Spot & { fallback?: Spot }; // target이 화면에 없을 때 대신 안내할 요소

export const TUTORIAL_HREF = '/?tour=1';

// 역할과 화면에 맞는 안내 단계. 안내가 없는 조합(관리자, 교사의 주간보고)은 빈 배열이다.
// 화면 구조나 저장 방식을 바꾸면 이 문구와 data-tour 위치도 함께 확인한다. 요소가 없으면 그 단계만 조용히 빠진다.
export function tutorialSteps(role: TeacherRole, screen: TutorialScreen, terms: Terms): TutorialStep[] {
  if (role === 'teacher' && screen === 'attendance') {
    return [
      { target: 'filters', text: `날짜와 ${terms.class}을 확인해 주세요. 처음에는 이번 주 일요일입니다.` },
      { target: 'status', text: `${terms.student}별로 출석을 체크해 주세요.` },
      {
        target: 'save',
        text: `체크를 마치면 ‘출석 확정’을 눌러 주세요. 누르지 않은 ${terms.student}은 결석 처리되며, 나중에 고치실 수 있습니다.`,
      },
      {
        target: 'review',
        text: `${terms.class} 모임 내용을 남겨 주세요. 자동으로 저장됩니다.`,
        fallback: { target: 'scope', text: `${terms.class}을 선택하시면 주간 총평을 쓰실 수 있습니다.` },
      },
    ];
  }

  if (role === 'pastor' && screen === 'attendance') {
    return [
      { target: 'filters', text: `날짜를 바꾸면 지난 출석도 보실 수 있습니다.` },
      { target: 'status', text: '출석은 여기서 바로 고치실 수 있습니다.' },
      { target: 'nav-weekly-report', text: `${terms.class}별 총평과 답글은 주간보고에서 보실 수 있습니다.` },
    ];
  }

  if (role === 'pastor' && screen === 'weekly-report') {
    return [
      { target: 'filters', text: `보실 주와 ${terms.class}을 선택해 주세요.` },
      {
        target: 'reply',
        text: '답글을 쓰신 뒤 ‘답글 등록’을 눌러 주세요.',
        fallback: { target: 'review', text: '아직 올라온 총평이 없습니다. 총평이 올라오면 답글을 쓰실 수 있습니다.' },
      },
    ];
  }

  return [];
}

// 이 화면의 안내가 끝나면 이어서 열 주소. 없으면 안내를 마친다.
export function nextTutorialHref(role: TeacherRole, screen: TutorialScreen): string | null {
  return role === 'pastor' && screen === 'attendance' ? '/weekly-report?tour=1' : null;
}

// index번째 단계에서 강조할 요소와 앞뒤 단계. 요소가 없는 단계는 건너뛰어 다음 단계(없으면 마지막 단계)를 고른다.
export function locateStep(steps: TutorialStep[], index: number, isVisible: (target: string) => boolean) {
  const spots = steps.map((step) => [step, step.fallback].find((spot) => spot && isVisible(spot.target)));
  const following = spots.findIndex((spot, i) => spot && i >= index);
  const at = following >= 0 ? following : spots.findLastIndex(Boolean);
  const spot = spots[at];
  if (!spot) return null;

  const prev = spots.findLastIndex((s, i) => s && i < at);
  const next = spots.findIndex((s, i) => s && i > at);
  return { target: spot.target, text: spot.text, prev: prev >= 0 ? prev : null, next: next >= 0 ? next : null };
}
