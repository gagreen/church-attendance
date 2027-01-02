import { describe, expect, it } from 'vitest';
import { classToReopen, resolveClassId } from './attendanceStorage';

describe('resolveClassId', () => {
  it('볼 수 있는 반과 전체는 그대로 연다', () => {
    expect(resolveClassId('b', ['a', 'b'], 'a')).toBe('b');
    expect(resolveClassId('all', ['a', 'b'], 'a')).toBe('all');
  });

  it('볼 수 없는 반은 기본값으로, 반이 하나뿐이면 전체도 그 반으로 연다', () => {
    expect(resolveClassId('other', ['a', 'b'], 'all')).toBe('all');
    expect(resolveClassId('all', ['a'], 'a')).toBe('a');
  });

  it('볼 수 있는 반이 없으면 전체로 남는다', () => {
    expect(resolveClassId('all', [], 'all')).toBe('all');
  });
});

describe('classToReopen', () => {
  it('마지막에 고른 반 → 담당 반 → 첫 반 순으로 고른다', () => {
    expect(classToReopen('b', ['a', 'b', 'c'], 'c')).toBe('b');
    expect(classToReopen('other', ['a', 'b', 'c'], 'c')).toBe('c');
    expect(classToReopen(undefined, ['a', 'b', 'c'], 'all')).toBe('a');
  });
});
