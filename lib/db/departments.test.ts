import { describe, expect, it } from 'vitest';
import { countLosingAccess, type ActiveMembership } from './departments';

const m = (departmentId: string, teacherId: string | null, extra: Partial<ActiveMembership> = {}): ActiveMembership => ({
  departmentId,
  teacherId,
  accountActive: true,
  isChurchAdmin: false,
  ...extra,
});

describe('countLosingAccess', () => {
  it('사전 등록·차단 계정·교회 관리자·다른 활성 부서 소속은 세지 않는다', () => {
    const memberships = [
      m('A', 't1'), // 센다
      m('A', null), // 사전 등록
      m('A', 't2', { accountActive: false }), // 차단
      m('A', 't3', { isChurchAdmin: true }),
      m('A', 't4'),
      m('B', 't4'), // B가 활성이라 접근 유지
      m('A', 't5'),
      m('C', 't5'), // C가 비활성이라 접근을 잃음
    ];
    expect(countLosingAccess('A', memberships, new Set(['A', 'B']))).toBe(2);
  });
});
