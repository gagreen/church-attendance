-- 통계 대시보드 추세 집계 함수.
-- class_month_stats와 같은 원칙: security invoker라 호출자 RLS가 그대로 적용되고, 반 목록은
-- can_access_class/is_pastor로 직접 거른다. 출석률 정의도 class_month_stats와 같다(기록 0건이면 null).
--
-- p_unit: 'week'(버킷 = 그 주 일요일) | 'month'(버킷 = 그 달 1일). 그 외 값이면 빈 결과.
-- p_from~p_to 사이의 모든 버킷을 만들어 left join하므로 기록이 없는 주·달도 recorded_count=0 행으로 나온다.
-- 반별 행과 합계 행(class_id null)을 grouping sets로 함께 돌려준다. 합계 출석률은 반별 평균이 아니라 건수 합으로 계산한다.
-- active_students는 현재 활성 학생 수라 과거 버킷에도 현재 값이 쓰인다(class_month_stats의 expected_slots와 같은 한계).
create or replace function attendance_trend(p_from date, p_to date, p_unit text)
returns table (
  bucket date,
  class_id uuid,
  class_name text,
  active_students integer,
  recorded_count integer,
  present_count integer,
  late_count integer,
  absent_count integer,
  worship_count integer,
  present_people integer,
  present_rate integer
)
language sql stable security invoker set search_path = public as $$
  with buckets as (
    -- timestamp(시간대 없음)로 전개해야 세션 시간대와 무관하게 날짜가 고정된다.
    select d::date as bucket
    from generate_series(
      case when p_unit = 'week'
        then (p_from - extract(dow from p_from)::integer)::timestamp
        else date_trunc('month', p_from::timestamp)
      end,
      p_to::timestamp,
      case when p_unit = 'week' then interval '7 days' else interval '1 month' end
    ) as d
    where p_unit in ('week', 'month')
  ),
  cls as (
    select c.id, c.name
    from classes c
    where c.is_active and (can_access_class(c.id) or is_pastor())
  ),
  active as (
    select s.class_id, count(*)::integer as n
    from students s
    where s.is_active
    group by s.class_id
  ),
  agg as (
    select
      case when p_unit = 'week'
        then a.date - extract(dow from a.date)::integer
        else date_trunc('month', a.date::timestamp)::date
      end as bucket,
      a.class_id,
      count(*) as total,
      count(*) filter (where a.status = '출석') as present,
      count(*) filter (where a.status = '지각') as late,
      count(*) filter (where a.status = '결석') as absent,
      count(*) filter (where a.status = '공예배') as worship
    from attendance a
    where a.date >= (select min(b.bucket) from buckets b)
    group by 1, 2
  )
  select
    b.bucket,
    cls.id,
    case when grouping(cls.id) = 0 then max(cls.name) end,
    sum(coalesce(active.n, 0))::integer,
    sum(coalesce(agg.total, 0))::integer,
    sum(coalesce(agg.present, 0))::integer,
    sum(coalesce(agg.late, 0))::integer,
    sum(coalesce(agg.absent, 0))::integer,
    sum(coalesce(agg.worship, 0))::integer,
    sum(coalesce(agg.present + agg.late + agg.worship, 0))::integer,
    case
      when sum(coalesce(agg.total, 0)) = 0 then null
      else round(100.0 * sum(coalesce(agg.present + agg.late + agg.worship, 0)) / sum(agg.total))::integer
    end
  from buckets b
  cross join cls
  left join agg on agg.bucket = b.bucket and agg.class_id = cls.id
  left join active on active.class_id = cls.id
  group by grouping sets ((b.bucket), (b.bucket, cls.id))
  order by b.bucket, cls.id nulls first
$$;

revoke execute on function attendance_trend(date, date, text) from public, anon;
grant execute on function attendance_trend(date, date, text) to authenticated;
