-- 교사 월간 출석 집계. class_month_stats와 같은 원칙: security invoker라 teacher_attendance RLS(그 부서 활성 소속 전원 조회)가
-- 그대로 적용되고, 출석률은 (출석+지각+공예배) / 기록 수, 기록 0건이면 null이다.
--
-- 기록이 있는 교사별 행과 부서 합계 행(member_id null)을 함께 돌려준다. 합계 행은 기록이 없거나 권한이 없어도 0건으로 항상 나온다.
-- 대상은 현재 활성 교사 소속뿐이라 비활성화·역할 변경된 사람의 기록은 합계에도 들어가지 않는다.
create function teacher_month_stats(p_month date, p_department_id uuid)
returns table (
  member_id uuid,
  recorded_count integer,
  present_count integer,
  late_count integer,
  absent_count integer,
  worship_count integer,
  present_rate integer
)
language sql stable security invoker set search_path = public as $$
  select
    a.member_id,
    count(*)::integer,
    (count(*) filter (where a.status = '출석'))::integer,
    (count(*) filter (where a.status = '지각'))::integer,
    (count(*) filter (where a.status = '결석'))::integer,
    (count(*) filter (where a.status = '공예배'))::integer,
    round(100.0 * count(*) filter (where a.status <> '결석') / nullif(count(*), 0))::integer
  from teacher_attendance a
  where a.date >= date_trunc('month', p_month)::date
    and a.date < (date_trunc('month', p_month) + interval '1 month')::date
    and private.member_dept(a.member_id) = p_department_id
    and private.is_attendance_member(a.member_id)
  group by grouping sets ((), (a.member_id))
$$;

revoke execute on function teacher_month_stats(date, uuid) from public, anon;
grant execute on function teacher_month_stats(date, uuid) to authenticated;
