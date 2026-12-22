-- 관리자 임시 비밀번호 재설정 권한 판정. 실제 재설정은 앱 서버가 Auth admin API(서비스 키, RLS 우회)로 하므로,
-- 누가 누구를 재설정할 수 있는지는 이 함수가 호출자 세션 기준으로 정하고 앱은 true일 때만 admin API를 부른다.
--
-- - 본인은 불가(본인은 비밀번호 변경 화면을 쓴다). 차단된 계정·계정 행이 없는 대상도 불가.
-- - 활성 교회 관리자: 모든 활성 계정(다른 교회 관리자 포함).
-- - 부서 관리자: 대상이 교회 관리자가 아니고, 활성 부서의 활성 관리자 소속이 없으며(관리자끼리 계정을 넘겨받지 못하게),
--   활성 부서의 활성 소속이 1개 이상이고 그 전부가 호출자가 관리하는 부서일 때만. 겸임 교사를 한쪽 부서 관리자가
--   재설정하면 다른 부서 권한까지 넘겨받을 수 있어서다. 배정 대기 계정은 교회 관리자만.
create function can_reset_password(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with target_memberships as (
    select m.department_id, m.role
    from teacher_departments m join departments d on d.id = m.department_id
    where m.teacher_id = target and m.is_active and d.is_active
  )
  select case
    when auth.uid() is null or target is null or target = auth.uid() then false
    when not exists (select 1 from teachers where id = target and is_active) then false
    when is_church_admin() then true
    when (select is_church_admin from teachers where id = target) then false
    else exists (select 1 from target_memberships)
      and not exists (select 1 from target_memberships where role = 'admin')
      and not exists (select 1 from target_memberships where dept_role(department_id) is distinct from 'admin')
  end
$$;

revoke execute on function can_reset_password(uuid) from public, anon;
grant execute on function can_reset_password(uuid) to authenticated;
