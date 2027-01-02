// 주요 메뉴의 단일 정의. PC 상단과 모바일 하단이 같은 목록을 쓴다.
const NAV_ITEMS = [
  { key: 'attendance', href: '/', label: '출석' },
  { key: 'weekly-report', href: '/weekly-report', label: '주간보고' },
  { key: 'statistics', href: '/statistics', label: '통계' },
  { key: 'settings', href: '/settings', label: '관리' },
] as const;

export type NavItem = (typeof NAV_ITEMS)[number];
export type AppNavKey = NavItem['key'];

// 관리는 현재 부서 관리자에게만 보인다(화면·액션도 requireAdmin으로 별도 차단). 활성 부서가 없는 교회 관리자는 관리만 쓸 수 있다.
export function visibleNavItems(role: 'admin' | 'teacher' | 'pastor', hasDepartment: boolean): NavItem[] {
  return NAV_ITEMS.filter((item) => (item.key === 'settings' ? role === 'admin' : hasDepartment));
}
