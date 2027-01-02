-- 새가족 반: 부서마다 하나. 출석 입력 화면에서 처음 온 학생을 바로 추가하면 이 반에 들어간다.
--   - classes.is_newcomer로 식별(이름은 바꿀 수 있다), 기존 부서 백필 + 새 부서는 트리거로 생성, 비활성화 차단
--   - 담당 반만 보는 교사도 새가족 반은 조회·입력(can_access_class), 전화번호 조회(can_view_contacts)
--   - 교사·목사님의 학생 추가는 add_newcomer 함수로만 열고 students 쓰기 정책은 관리자 전용 그대로 둔다

-- 1) 컬럼. authenticated의 classes update는 컬럼 단위(name, is_active)라 앱에서 지정을 바꿀 수 없다.
alter table classes add column is_newcomer boolean not null default false;
create unique index classes_newcomer_key on classes (department_id) where is_newcomer;

-- 2) 기존 부서: 같은 용도로 쓰던 반이 있으면 그 반을 지정하고(이름은 유지), 없으면 만든다. 둘 다 있으면 '새가족'이 우선.
update classes c
set is_newcomer = true, is_active = true
where btrim(c.name) = '새가족'
   or (btrim(c.name) = '새친구' and not exists (
     select 1 from classes o where o.department_id = c.department_id and btrim(o.name) = '새가족'
   ));

insert into classes (name, department_id, is_newcomer)
select '새가족', d.id, true
from departments d
where not exists (select 1 from classes c where c.department_id = d.id and c.is_newcomer);

-- 3) 새 부서
create function departments_create_newcomer_class() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into classes (name, department_id, is_newcomer) values ('새가족', new.id, true);
  return new;
end;
$$;
create trigger departments_create_newcomer_class_trigger
  after insert on departments
  for each row execute function departments_create_newcomer_class();

-- 4) 새가족 반이 꺼지면 추가한 학생이 반 선택에 보이지 않는다.
create function classes_keep_newcomer_active() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'newcomer_class_must_be_active' using errcode = 'P0001';
end;
$$;
create trigger classes_keep_newcomer_active_trigger
  before update on classes
  for each row when (new.is_newcomer and not new.is_active)
  execute function classes_keep_newcomer_active();

-- 5) 반 접근: 새가족 반은 담당 교사가 따로 없으므로 전체 보기를 끈 부서에서도 그 부서 교사 모두가 접근한다.
create or replace function can_access_class(target_class_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case dept_role(private.class_dept(target_class_id))
    when 'admin' then true
    when 'teacher' then
      coalesce((select teachers_can_view_all from departments where id = private.class_dept(target_class_id)), false)
      or exists (select 1 from classes where id = target_class_id and is_newcomer)
      or exists (
        select 1 from teacher_classes
        where teacher_id = auth.uid() and class_id = target_class_id
      )
    else false
  end
$$;

-- 전화번호도 같은 이유로 새가족 반은 담당 반처럼 취급한다.
create or replace function can_view_contacts(target_class_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case dept_role(private.class_dept(target_class_id))
    when 'admin' then true
    when 'pastor' then true
    when 'teacher' then
      coalesce((
        select teachers_can_view_all and teachers_can_view_other_phones
        from departments where id = private.class_dept(target_class_id)
      ), false)
      or exists (select 1 from classes where id = target_class_id and is_newcomer)
      or exists (
        select 1 from teacher_classes
        where teacher_id = auth.uid() and class_id = target_class_id
      )
    else false
  end
$$;

-- 6) 새가족 추가: 학생 등록과 그 날짜의 출석을 함께 저장한다. 반환: 학생 id.
-- 같은 부서에 같은 이름의 학생(비활성 포함)이 있고 p_allow_duplicate가 아니면 저장하지 않고 null을 돌려준다.
-- 담당 반만 보는 교사는 다른 반 학생을 볼 수 없어 동명이인 확인을 여기서 한다.
create function add_newcomer(
  p_department_id uuid,
  p_name text,
  p_birth_date date,
  p_date date,
  p_allow_duplicate boolean
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_class_id uuid;
  v_student_id uuid;
begin
  if coalesce(dept_role(p_department_id), '') not in ('admin', 'teacher', 'pastor') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_name = '' or char_length(v_name) > 50 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  -- 같은 이름을 동시에 추가하면 둘 다 중복 확인을 통과할 수 있어 부서 단위로 직렬화한다.
  perform pg_advisory_xact_lock(hashtext('add_newcomer:' || p_department_id));
  if p_allow_duplicate is not true and exists (
    select 1 from students s join classes c on c.id = s.class_id
    where c.department_id = p_department_id and lower(btrim(s.name)) = lower(v_name)
  ) then
    return null;
  end if;

  select id into v_class_id from classes where department_id = p_department_id and is_newcomer;

  insert into students (name, class_id, birth_date, enrolled_date)
  values (v_name, v_class_id, p_birth_date, p_date)
  returning id into v_student_id;

  insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
  values (p_date, v_class_id, v_student_id, '출석', auth.uid(), auth.uid());

  return v_student_id;
end;
$$;

revoke execute on function add_newcomer(uuid, text, date, date, boolean) from public, anon;
grant execute on function add_newcomer(uuid, text, date, date, boolean) to authenticated;
