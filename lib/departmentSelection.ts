// 현재 부서 선택. 선택값은 쿠키에 두지만 신뢰하지 않는다 — 요청마다 이용 가능한 부서 목록과 대조한다.
export const DEPARTMENT_COOKIE = 'department_id';

// 쿠키의 부서가 목록에 있으면 그 부서, 없으면(잘못된 값·권한을 잃은 부서·비활성 부서) 목록의 첫 부서.
export function pickCurrentDepartment<T extends { department: { id: string } }>(
  options: T[],
  selectedId: string | undefined
): T | undefined {
  return options.find((o) => o.department.id === selectedId) ?? options[0];
}
