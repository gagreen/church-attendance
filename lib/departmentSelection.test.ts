import { describe, expect, it } from 'vitest';
import { pickCurrentDepartment } from './departmentSelection';

const options = [{ department: { id: 'a' } }, { department: { id: 'b' } }];

describe('pickCurrentDepartment', () => {
  it('쿠키의 부서가 목록에 있으면 그 부서를 고른다', () => {
    expect(pickCurrentDepartment(options, 'b')).toBe(options[1]);
  });

  it('쿠키가 없거나 목록에 없는 부서면 첫 부서로 돌아간다', () => {
    expect(pickCurrentDepartment(options, undefined)).toBe(options[0]);
    expect(pickCurrentDepartment(options, 'gone')).toBe(options[0]);
  });

  it('이용 가능한 부서가 없으면 undefined', () => {
    expect(pickCurrentDepartment([], 'a')).toBeUndefined();
  });
});
