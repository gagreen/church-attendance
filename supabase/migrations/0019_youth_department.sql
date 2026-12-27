-- 청년부: 기수 표시, 부서별 용어, 교사 출석 탭 숨김, 리더(교사 소속)와 청년(학생) 연결, 목장(반) 재편성.
-- 새 컬럼의 기본값은 지금 동작과 같아 기존 부서는 달라지지 않는다. RLS 정책은 바꾸지 않는다.

-- 1) 부서 설정
alter table departments drop constraint departments_age_display_check;
alter table departments
  add constraint departments_age_display_check check (age_display in ('grade', 'age', 'months', 'cohort')),
  -- false: 출석 입력·통계 화면에서 교사 출석 탭을 숨긴다(기록과 권한은 그대로)
  add column show_teacher_attendance boolean not null default true,
  -- 화면 용어. school = 반·교사·학생, youth = 목장·리더·청년
  add column term_preset text not null default 'school' check (term_preset in ('school', 'youth'));

grant update (show_teacher_attendance, term_preset) on departments to authenticated;

-- 2) 리더도 출석 대상인 청년이다. 소속과 그 사람의 학생 행을 연결해 재편성할 때 담당 목장이 본인 목장을 따라가게 한다.
alter table teacher_departments add column student_id uuid unique references students(id);

grant update (student_id) on teacher_departments to authenticated;

create function teacher_departments_check_student() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from students where id = new.student_id and private.class_dept(class_id) = new.department_id
  ) then
    raise exception 'student_not_in_department' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger teacher_departments_check_student_trigger
  before insert or update of student_id on teacher_departments
  for each row when (new.student_id is not null)
  execute function teacher_departments_check_student();

-- 3) 같은 날짜에 호출자가 이 화면에서 고칠 수 없는 기록이 있는 학생 id:
--   - 다른 부서의 반으로 기록됨(저장하면 이전 부서 기록을 덮어쓴다)
--   - 호출자가 볼 수 없는 반으로 기록됨(재편성 전 목장. 저장하면 upsert의 update가 RLS에 막혀 일괄 저장 전체가 실패한다)
create or replace function students_recorded_elsewhere(p_date date, p_student_ids uuid[])
returns setof uuid
language sql stable security definer set search_path = public as $$
  select s.id
  from students s
  join attendance a on a.student_id = s.id and a.date = p_date
  where s.id = any(p_student_ids)
    and can_view_class(s.class_id)
    and (
      private.class_dept(a.class_id) is distinct from private.class_dept(s.class_id)
      or not can_view_class(a.class_id)
    )
$$;

-- 4) 재편성: 새 반을 만들어 학생을 옮기고, 옛 반을 비활성화하고, 연결된 리더의 담당 반을 본인 반으로 바꾼다.
-- 한 트랜잭션이라 하나라도 실패하면 전체가 취소된다. attendance는 건드리지 않아 과거 기록은 당시 반에 남는다.
-- p_groups: [{"name": "2027-1 1목장", "student_ids": ["…"]}, …]
-- security invoker: 쓰기는 기존 RLS(부서 관리자만)가 그대로 막는다.
create function reorganize_classes(p_department_id uuid, p_groups jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_newcomer_ids uuid[];
  v_old_ids uuid[];
  v_student_ids uuid[];
  v_group jsonb;
  v_name text;
  v_class_id uuid;
begin
  if dept_role(p_department_id) is distinct from 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_groups), '') <> 'array' or p_groups = '[]'::jsonb then
    raise exception 'invalid_groups' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('reorganize_classes:' || p_department_id));

  -- 새가족 반은 재편성 대상이 아니다(항상 활성이어야 한다). is_newcomer 컬럼이 없는 스키마에서도 이 함수가
  -- 동작하도록 컬럼을 직접 참조하지 않고 jsonb로 읽는다. 컬럼이 없으면 null이라 새가족 반이 없는 것으로 본다.
  select
    coalesce(array_agg(c.id) filter (where to_jsonb(c) ->> 'is_newcomer' = 'true'), '{}'),
    coalesce(array_agg(c.id) filter (where c.is_active and to_jsonb(c) ->> 'is_newcomer' is distinct from 'true'), '{}')
  into v_newcomer_ids, v_old_ids
  from classes c
  where c.department_id = p_department_id;

  select coalesce(array_agg(s.value::uuid), '{}') into v_student_ids
  from jsonb_array_elements(p_groups) g, jsonb_array_elements_text(g.value -> 'student_ids') s;

  if cardinality(v_student_ids) <> (select count(distinct id) from unnest(v_student_ids) id) then
    raise exception 'duplicate_student' using errcode = 'P0001';
  end if;
  if cardinality(v_student_ids) <> (
    select count(*) from students s
    where s.id = any(v_student_ids) and s.is_active and private.class_dept(s.class_id) = p_department_id
  ) then
    raise exception 'invalid_student' using errcode = 'P0001';
  end if;
  -- 새가족 반 학생의 배정은 선택이다. 이미 비활성인 반에 남아 있는 활성 학생은 배정해야 한다.
  if exists (
    select 1 from students s
    where s.is_active and private.class_dept(s.class_id) = p_department_id
      and s.class_id <> all(v_newcomer_ids) and s.id <> all(v_student_ids)
  ) then
    raise exception 'missing_student' using errcode = 'P0001';
  end if;

  for v_group in select value from jsonb_array_elements(p_groups) loop
    v_name := btrim(coalesce(v_group ->> 'name', ''));
    if v_name = '' or char_length(v_name) > 50 then
      raise exception 'invalid_name' using errcode = '22023';
    end if;

    insert into classes (name, department_id) values (v_name, p_department_id) returning id into v_class_id;
    update students set class_id = v_class_id
    where id in (select value::uuid from jsonb_array_elements_text(v_group -> 'student_ids'));
  end loop;

  update classes set is_active = false where id = any(v_old_ids);

  -- 비활성 소속은 옛 담당 반만 지운다(담당 반은 활성 소속에게만 줄 수 있다).
  delete from teacher_classes tc
  using teacher_departments m, students s
  where m.department_id = p_department_id and m.role = 'teacher' and m.teacher_id = tc.teacher_id
    and s.id = m.student_id and s.is_active and private.class_dept(s.class_id) = p_department_id
    and private.class_dept(tc.class_id) = p_department_id and tc.class_id <> s.class_id;

  insert into teacher_classes (teacher_id, class_id)
  select m.teacher_id, s.class_id
  from teacher_departments m join students s on s.id = m.student_id
  where m.department_id = p_department_id and m.role = 'teacher' and m.is_active and m.teacher_id is not null
    and s.is_active and private.class_dept(s.class_id) = p_department_id
  on conflict do nothing;
end;
$$;

revoke execute on function reorganize_classes(uuid, jsonb) from public, anon;
grant execute on function reorganize_classes(uuid, jsonb) to authenticated;

-- 5) 로그인한 소속의 활성·역할·학생 연결·담당 반을 한 트랜잭션에서 바꾼다. 하나라도 실패하면 아무것도 바뀌지 않는다.
-- p_patch: {"is_active", "role", "student_id"(null = 연결 해제), "class_ids"(이 부서 담당 반 전체)} 중 바꿀 것만.
-- 결과가 활성 teacher이고 이 부서의 활성 학생과 연결돼 있으면 담당 반은 class_ids 대신 그 학생의 반 하나가 된다.
-- 결과가 비활성이면 연결만 저장하고 담당 반은 그대로 둔다(다시 활성화할 때 학생의 반으로 맞춘다).
create function update_department_member(p_member_id uuid, p_patch jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_member teacher_departments%rowtype;
  v_active boolean;
  v_role text;
  v_student_id uuid;
  v_class_ids uuid[];
  v_linked_class_id uuid;
begin
  -- for update에는 update 정책이 적용되어 그 부서 관리자가 아니면 행이 없다.
  select * into v_member from teacher_departments where id = p_member_id for update;
  if not found then
    raise exception 'member_not_found' using errcode = 'P0001';
  end if;

  v_active := coalesce((p_patch ->> 'is_active')::boolean, v_member.is_active);
  v_role := coalesce(p_patch ->> 'role', v_member.role);
  v_student_id := case when p_patch ? 'student_id' then (p_patch ->> 'student_id')::uuid else v_member.student_id end;
  if p_patch ? 'class_ids' then
    select coalesce(array_agg(value::uuid), '{}') into v_class_ids from jsonb_array_elements_text(p_patch -> 'class_ids');
  end if;

  if v_member.teacher_id is null and (v_class_ids is not null or v_student_id is not null) then
    raise exception 'member_not_logged_in' using errcode = 'P0001';
  end if;

  if v_role = 'teacher' then
    select class_id into v_linked_class_id from students
    where id = v_student_id and is_active and private.class_dept(class_id) = v_member.department_id;
    if v_linked_class_id is not null then
      v_class_ids := case when v_active then array[v_linked_class_id] end;
    end if;
  end if;

  -- 담당 반은 활성 소속에게만 줄 수 있어 활성화를 먼저 한다. 본인 역할을 내리면 담당 반을 바꿀 권한도 잃으므로
  -- 역할 변경과 비활성화는 마지막에 한다.
  if v_active and not v_member.is_active then
    update teacher_departments set is_active = true where id = p_member_id;
  end if;

  if v_class_ids is not null then
    delete from teacher_classes
    where teacher_id = v_member.teacher_id and private.class_dept(class_id) = v_member.department_id
      and class_id <> all(v_class_ids);

    if not v_active and exists (
      select 1 from unnest(v_class_ids) id
      where not exists (select 1 from teacher_classes where teacher_id = v_member.teacher_id and class_id = id)
    ) then
      raise exception 'member_inactive' using errcode = 'P0001';
    end if;
    insert into teacher_classes (teacher_id, class_id)
    select distinct v_member.teacher_id, id from unnest(v_class_ids) id
    where not exists (select 1 from teacher_classes where teacher_id = v_member.teacher_id and class_id = id);
  end if;

  -- 바뀔 때만 쓴다. 연결한 학생이 다른 부서로 옮겨진 소속도 활성·역할은 바꿀 수 있어야 한다(연결 검사 트리거).
  if v_student_id is distinct from v_member.student_id then
    update teacher_departments set student_id = v_student_id where id = p_member_id;
  end if;
  update teacher_departments set role = v_role, is_active = v_active where id = p_member_id;
end;
$$;

revoke execute on function update_department_member(uuid, jsonb) from public, anon;
grant execute on function update_department_member(uuid, jsonb) to authenticated;
