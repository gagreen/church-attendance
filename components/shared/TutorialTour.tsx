'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { markTutorialSeen } from '@/app/actions/account';
import { useTerms } from '@/components/shared/terms';
import { primaryButtonClass, secondaryButtonClass } from '@/components/shared/ui';
import type { TeacherRole } from '@/lib/db/teachers';
import { locateStep, nextTutorialHref, tutorialSteps, type TutorialScreen, type TutorialStep } from '@/lib/tutorial';

const RING = 6; // 요소와 강조 테두리 사이
const GAP = RING + 10; // 요소와 설명 사이
const MARGIN = 12; // 화면 가장자리와 설명 사이
const CARD_WIDTH = 360;
const CARD_MIN_HEIGHT = 165; // 375px 폭에서 가장 긴 문구가 들어가는 높이

// 첫 접속 튜토리얼. autoStart이거나 주소에 tour=1이 있으면 시작한다. 안내가 없는 역할·화면에서는 아무것도 하지 않는다.
export function useTutorial({
  role,
  screen,
  autoStart,
  showToast,
}: {
  role: TeacherRole;
  screen: TutorialScreen;
  autoStart: boolean;
  showToast: (message: string) => void;
}) {
  const terms = useTerms();
  const requested = useSearchParams().get('tour') === '1';
  const [finished, setFinished] = useState(false);
  const steps = useMemo(() => tutorialSteps(role, screen, terms), [role, screen, terms]);
  const active = steps.length > 0 && (requested || (autoStart && !finished));

  // 기록 저장을 기다리지 않고 바로 화면을 돌려준다.
  function finish() {
    setFinished(true);
    const url = new URL(window.location.href);
    url.searchParams.delete('tour');
    window.history.replaceState(null, '', url);

    markTutorialSeen()
      .then((result) => !result.ok && showToast(result.error))
      .catch((e) => {
        console.error('튜토리얼 기록 저장 실패:', e);
        showToast('튜토리얼 기록을 저장하지 못했습니다. 다음에 접속하면 다시 보입니다.');
      });
  }

  const node = active ? <TutorialTour steps={steps} nextHref={nextTutorialHref(role, screen)} onFinish={finish} /> : null;
  return { active, node };
}

function findTarget(target: string): HTMLElement | null {
  const element = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
  return element && element.getClientRects().length > 0 ? element : null;
}

type View = NonNullable<ReturnType<typeof locateStep>> & {
  box: { top: number; bottom: number; left: number; width: number; height: number };
  screen: { width: number; height: number };
};

// 실제 화면의 요소를 강조하는 오버레이. 뒤쪽 비활성화·초점 가두기·Esc는 모달 dialog가 처리한다.
// 닫는 방법(건너뛰기·완료·Esc)은 모두 dialog의 close 이벤트로 모인다.
function TutorialTour({ steps, nextHref, onFinish }: { steps: TutorialStep[]; nextHref: string | null; onFinish: () => void }) {
  const router = useRouter();
  const [moving, startMoving] = useTransition();
  const [index, setIndex] = useState(0);
  const [view, setView] = useState<View | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // 스크롤·창 크기·명단 로딩 등 위치가 바뀌는 이유가 많아 안내 중에만 프레임마다 위치를 확인하고, 바뀌었을 때만 다시 그린다.
  useEffect(() => {
    let frame = 0;
    let drawn = '';
    let centered: { element: HTMLElement; layout: string } | null = null;

    function track() {
      frame = requestAnimationFrame(track);
      const step = locateStep(steps, index, (target) => findTarget(target) !== null);
      const element = step && findTarget(step.target);
      if (!element) return;

      // 사용자가 스크롤한 것은 되돌리지 않고, 단계나 화면 배치가 바뀌었을 때만 가운데로 옮긴다.
      const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
      const layout = [scrollWidth, scrollHeight, clientWidth, clientHeight].join();
      if (centered?.element !== element || centered.layout !== layout) {
        element.scrollIntoView({ block: 'center' });
        centered = { element, layout };
      }

      const { top, bottom, left, width, height } = element.getBoundingClientRect();
      const next: View = {
        ...step,
        box: { top, bottom, left, width, height },
        screen: { width: clientWidth, height: window.innerHeight },
      };
      const key = JSON.stringify(next);
      if (key === drawn) return;
      drawn = key;
      setView(next);
    }

    frame = requestAnimationFrame(track);
    return () => cancelAnimationFrame(frame);
  }, [steps, index]);

  // 처음 열렸을 때와, 누른 버튼이 사라져 초점을 잃었을 때 `다음`으로 옮긴다.
  useEffect(() => {
    const active = document.activeElement;
    if (active === dialogRef.current || !dialogRef.current?.contains(active)) nextRef.current?.focus();
  }, [view]);

  function goNext() {
    if (view?.next != null) setIndex(view.next);
    else if (!nextHref) dialogRef.current?.close();
    // 안내 주소가 방문 기록에 남으면 뒤로 가기로 안내가 다시 열리므로 push하지 않는다.
    else if (!moving) startMoving(() => router.replace(nextHref));
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="앱 사용 안내"
      onClose={onFinish}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-clip bg-transparent p-0 text-ink backdrop:bg-transparent"
    >
      {view && (
        <>
          <div
            aria-hidden="true"
            className="absolute rounded-2xl border-[3px] border-[#da9332] shadow-[0_0_0_200vmax_#000000a6]"
            style={{
              top: view.box.top - RING,
              left: view.box.left - RING,
              width: view.box.width + RING * 2,
              height: view.box.height + RING * 2,
            }}
          />

          <div
            className="absolute flex flex-col gap-3 overflow-y-auto rounded-card border border-line bg-paper p-4 shadow-xl"
            style={cardPosition(view)}
          >
            <p aria-live="polite">{view.text}</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => dialogRef.current?.close()} className="mr-auto min-h-11 pr-3 text-sm text-dim underline">
                건너뛰기
              </button>
              {view.prev !== null && (
                <button type="button" onClick={() => setIndex(view.prev!)} className={secondaryButtonClass}>
                  이전
                </button>
              )}
              <button ref={nextRef} type="button" onClick={goNext} aria-disabled={moving} className={primaryButtonClass}>
                {moving ? '이동 중…' : view.next === null && !nextHref ? '완료' : '다음'}
              </button>
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}

// 요소가 화면 위쪽이면 설명을 아래에, 아래쪽이면 위에 둔다.
// shortcut: 위아래 어느 쪽에도 설명이 들어갈 자리가 없으면(가로로 눕힌 휴대폰 등) 요소를 일부 가린다. 그 화면을 지원해야 하면 좌우 배치를 더한다.
function cardPosition({ box, screen }: View): React.CSSProperties {
  const width = Math.min(CARD_WIDTH, screen.width - MARGIN * 2);
  const left = Math.max(MARGIN, Math.min(box.left + box.width / 2 - width / 2, screen.width - width - MARGIN));

  const below = box.top + box.bottom < screen.height;
  const wanted = (below ? box.bottom : screen.height - box.top) + GAP;
  const offset = Math.max(MARGIN, Math.min(wanted, screen.height - CARD_MIN_HEIGHT - MARGIN));
  return { [below ? 'top' : 'bottom']: offset, left, width, maxHeight: screen.height - offset - MARGIN };
}
