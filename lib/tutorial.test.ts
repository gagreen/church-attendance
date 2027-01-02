import { describe, expect, it } from 'vitest';
import { TERMS } from '@/lib/terms';
import { locateStep, nextTutorialHref, tutorialSteps } from './tutorial';

const targets = (...args: Parameters<typeof tutorialSteps>) => tutorialSteps(...args).map((s) => s.target);

describe('tutorialSteps', () => {
  it('역할과 화면별 단계를 순서대로 준다', () => {
    expect(targets('teacher', 'attendance', TERMS.school)).toEqual(['filters', 'status', 'save', 'review']);
    expect(targets('pastor', 'attendance', TERMS.school)).toEqual(['filters', 'status', 'nav-weekly-report']);
    expect(targets('pastor', 'weekly-report', TERMS.school)).toEqual(['filters', 'reply']);
  });

  it('관리자와 교사의 주간보고에는 안내가 없다', () => {
    expect(targets('admin', 'attendance', TERMS.school)).toEqual([]);
    expect(targets('admin', 'weekly-report', TERMS.school)).toEqual([]);
    expect(targets('teacher', 'weekly-report', TERMS.school)).toEqual([]);
  });

  it('부서 용어를 쓴다', () => {
    const text = JSON.stringify([
      tutorialSteps('teacher', 'attendance', TERMS.youth),
      tutorialSteps('pastor', 'attendance', TERMS.youth),
      tutorialSteps('pastor', 'weekly-report', TERMS.youth),
    ]);
    expect(text).toContain('목장');
    expect(text).toContain('청년마다');
    expect(text).not.toMatch(/학생|반을|반별|반 /);
  });
});

it('교역자의 출석 화면만 주간보고로 이어진다', () => {
  expect(nextTutorialHref('pastor', 'attendance')).toBe('/weekly-report?tour=1');
  expect(nextTutorialHref('pastor', 'weekly-report')).toBeNull();
  expect(nextTutorialHref('teacher', 'attendance')).toBeNull();
});

describe('locateStep', () => {
  const steps = tutorialSteps('teacher', 'attendance', TERMS.school);
  const locate = (index: number, visible: string[]) => {
    const found = locateStep(steps, index, (target) => visible.includes(target));
    return found && [found.target, found.prev, found.next];
  };

  it('앞뒤 단계를 알려 준다', () => {
    const all = ['filters', 'status', 'save', 'review', 'scope'];
    expect(locate(0, all)).toEqual(['filters', null, 1]);
    expect(locate(3, all)).toEqual(['review', 2, null]);
  });

  it('요소가 없는 단계는 앞뒤 어느 쪽으로도 건너뛴다', () => {
    const visible = ['filters', 'save', 'review'];
    expect(locate(0, visible)).toEqual(['filters', null, 2]);
    expect(locate(1, visible)).toEqual(['save', 0, 3]);
  });

  it('대신 강조할 요소가 있으면 그 요소를, 없으면 마지막 단계를 고른다', () => {
    expect(locate(3, ['filters', 'save', 'scope'])).toEqual(['scope', 2, null]);
    expect(locate(3, ['filters', 'save'])).toEqual(['save', 0, null]);
    expect(locate(0, [])).toBeNull();
  });
});
