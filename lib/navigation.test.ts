import { describe, expect, it } from 'vitest';
import { visibleNavItems } from './navigation';

const labels = (...args: Parameters<typeof visibleNavItems>) => visibleNavItems(...args).map((i) => i.label);

describe('visibleNavItems', () => {
  it('관리자는 4개, 교사·목사님은 관리를 뺀 3개를 같은 순서로 본다', () => {
    expect(labels('admin', true)).toEqual(['출석', '주간보고', '통계', '관리']);
    expect(labels('teacher', true)).toEqual(['출석', '주간보고', '통계']);
    expect(labels('pastor', true)).toEqual(['출석', '주간보고', '통계']);
  });

  it('활성 부서가 없는 교회 관리자는 관리만 본다', () => {
    expect(labels('admin', false)).toEqual(['관리']);
  });
});
