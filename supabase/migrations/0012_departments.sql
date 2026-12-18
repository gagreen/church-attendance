-- 부서 단위 확대: 한 교회의 여러 부서가 한 앱을 함께 쓴다.
--   - departments 신설(부서별 설정 포함), app_settings 폐지
--   - teacher_departments 신설: 부서 소속·역할(teachers.role 대체) + 로그인 전 교사 사전 등록
--   - 초대(teacher_invites) 폐지, 교사 출석 대상을 소속 id(member_id) 하나로 통일
--   - students 생년월일·학년 보정(grade_offset) 추가. grade는 읽기 전용 폴백으로 남긴다
--   - RLS 헬퍼를 "활성 부서 소속" 기준으로 교체
-- 마이그레이션 전체가 한 트랜잭션이라 중간에 실패하면 아무것도 바뀌지 않는다.

-- 0) 사전 등록은 teacher 역할만 허용하므로, 그 외 역할의 초대가 남아 있으면 옮길 수 없다.
do $$
begin
  if exists (select 1 from teacher_invites where role <> 'teacher') then
    raise exception 'teacher_invites에 teacher가 아닌 초대가 남아 있습니다. 초대를 정리한 뒤 다시 적용하세요.';
  end if;
end;
$$;

-- 1) 부서
create table departments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  -- 학생 옆에 학년(초1·중2…) / 나이(5세…) / 개월 수 중 무엇을 보일지
  age_display text not null default 'grade' check (age_display in ('grade', 'age', 'months')),
  -- true: 그 부서 교사가 부서의 모든 반을 조회·수정 / false: teacher_classes 담당 반만
  teachers_can_view_all boolean not null default true,
  show_late_button boolean not null default true,
  updated_by uuid references teachers(id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index departments_name_key on departments (lower(btrim(name)));

insert into departments (name) values ('청소년부');
update departments d
set teachers_can_view_all = s.teachers_can_view_all,
    show_late_button = s.show_late_button,
    updated_by = s.updated_by,
    updated_at = s.updated_at
from app_settings s
where d.name = '청소년부';

-- 2) 반은 부서에 속한다. 반 이름은 부서 안에서만 유일하면 된다.
alter table classes add column department_id uuid references departments(id);
update classes set department_id = (select id from departments where name = '청소년부');
alter table classes alter column department_id set not null;
create index classes_department_idx on classes (department_id);
drop index classes_name_key;
create unique index classes_name_key on classes (department_id, lower(btrim(name)));

-- 3) 부서 소속. teacher_id가 null이면 아직 로그인하지 않은 사전 등록 교사다(권한은 없고 교사 출석 대상만 된다).
create table teacher_departments (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments(id),
  teacher_id uuid references teachers(id),
  name text not null, -- 사전 등록 때 입력한 이름. 연결된 뒤 화면 표시는 teachers.name 우선
  email text check (email = lower(btrim(email))), -- 첫 로그인 자동 연결용(선택)
  role text not null check (role in ('admin', 'teacher', 'pastor')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (teacher_id, department_id),
  -- 권한 역할은 로그인한 사람에게만 준다
  constraint teacher_departments_pending_role check (teacher_id is not null or role = 'teacher')
);
create unique index teacher_departments_pending_email_key
  on teacher_departments (department_id, email) where teacher_id is null and email is not null;
create index teacher_departments_teacher_idx on teacher_departments (teacher_id);

-- 3-1) 기존 교사 → 청소년부 소속. 소속 id를 교사 id와 같게 두어 출석 기록을 바로 옮길 수 있게 한다.
insert into teacher_departments (id, department_id, teacher_id, name, role, is_active)
select t.id, d.id, t.id, t.name, t.role, t.is_active
from teachers t, departments d
where d.name = '청소년부';

-- 3-2) 남은 초대 → 사전 등록 소속(소속 id = 초대 id). 초대의 담당 반은 사전 등록에 반 매핑이 없어 버린다.
insert into teacher_departments (id, department_id, teacher_id, name, email, role)
select i.id, d.id, null, i.name, lower(btrim(i.email)), 'teacher'
from teacher_invites i, departments d
where d.name = '청소년부';

-- 4) teachers는 "로그인한 사용자" 테이블이 된다. 역할은 소속으로 옮기고, 활성 관리자는 교회 관리자로 지정한다.
alter table teachers add column is_church_admin boolean not null default false;
update teachers set is_church_admin = true where role = 'admin' and is_active;
-- 기존 비활성화는 부서 소속 비활성화(3-1)로 옮겼다. teachers.is_active는 이제 계정 차단(교회 관리자 전용)이라,
-- 그대로 두면 부서 관리자가 소속을 다시 켜도 접근이 돌아오지 않는다.
update teachers set is_active = true where not is_active;

-- 5) 교사 출석 대상: teacher_id/invite_id → member_id
alter table teacher_attendance add column member_id uuid references teacher_departments(id) on delete restrict;
update teacher_attendance set member_id = coalesce(teacher_id, invite_id);
alter table teacher_attendance alter column member_id set not null;

-- 6) 기존 정책·헬퍼·초대 제거. 컬럼을 참조하는 정책·트리거를 먼저 지워야 컬럼을 지울 수 있다.
drop policy classes_select on classes;
drop policy classes_write on classes;
drop policy students_select on students;
drop policy students_write on students;
drop policy attendance_select on attendance;
drop policy attendance_write on attendance;
drop policy student_notes_select on student_notes;
drop policy student_notes_write on student_notes;
drop policy teachers_select_self on teachers;
drop policy teachers_write on teachers;
drop policy teacher_classes_select on teacher_classes;
drop policy teacher_classes_write on teacher_classes;
drop policy teacher_attendance_select on teacher_attendance;
drop policy teacher_attendance_write on teacher_attendance;
drop policy class_weekly_reviews_select on class_weekly_reviews;
drop policy class_weekly_reviews_write on class_weekly_reviews;
drop policy class_review_replies_select on class_review_replies;
drop policy class_review_replies_insert on class_review_replies;

drop trigger teachers_guard_last_admin_trigger on teachers;
drop function teachers_guard_last_admin();

alter table teacher_attendance drop column teacher_id;
alter table teacher_attendance drop column invite_id;
alter table teacher_attendance add constraint teacher_attendance_date_member_key unique (date, member_id);
create index teacher_attendance_member_date_idx on teacher_attendance (member_id, date desc);

drop function claim_teacher_invite();
drop function is_attendance_invite(uuid);
drop function is_attendance_teacher(uuid);
drop function list_attendance_teachers();
drop function list_teacher_names(uuid[]);
drop function class_month_stats(date);
drop function student_month_stats(uuid, date);
drop function attendance_trend(date, date, text);
drop table teacher_invite_classes;
drop table teacher_invites;
drop table app_settings;

alter table teachers drop column role;

-- 7) 학생 생년월일 + 학년 보정. 학년·나이는 DB에 저장하지 않고 앱이 조회 기준일로 계산한다.
-- 미래 날짜 금지는 KST 기준(UTC current_date면 KST 오전에 오늘 생일을 거부한다).
alter table students
  add column birth_date date
    check (birth_date >= date '1900-01-01' and birth_date <= (now() at time zone 'Asia/Seoul')::date),
  add column grade_offset smallint not null default 0 check (grade_offset between -3 and 3);

-- 정책에서만 쓰는 조회 헬퍼는 API(PostgREST)에 노출되지 않는 private 스키마에 둔다. 정책은 호출자 권한으로
-- 평가되므로 authenticated에 스키마 usage와 실행 권한은 준다.
create schema private;
grant usage on schema private to authenticated;

-- 8) RLS 헬퍼. 모두 security definer: teachers/teacher_departments의 RLS가 이 헬퍼를 다시 부르면 재귀하므로.
create function is_church_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_active and is_church_admin from teachers where id = auth.uid()), false)
$$;

-- 그 부서에서의 활성 역할. 사전 등록(teacher_id null) 행은 권한을 주지 않는다. 차단된 계정은 항상 null.
-- 비활성 부서의 소속은 권한이 없다. 교회 관리자는 부서를 다시 켤 수 있어야 하므로 부서 활성 여부와 무관하게 admin.
create function dept_role(p_department_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when not coalesce((select is_active from teachers where id = auth.uid()), false) then null
    when (select is_church_admin from teachers where id = auth.uid()) then 'admin'
    else (
      select m.role from teacher_departments m join departments d on d.id = m.department_id
      where m.teacher_id = auth.uid() and m.department_id = p_department_id and m.is_active and d.is_active
    )
  end
$$;

-- 본인 계정이 차단되지 않았는지. 차단 안내에 필요한 teachers 본인 행 조회는 이 조건과 무관하다.
create function private.is_account_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_active from teachers where id = auth.uid()), false)
$$;

create function private.class_dept(p_class_id uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select department_id from classes where id = p_class_id
$$;

create function private.member_dept(p_member_id uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select department_id from teacher_departments where id = p_member_id
$$;

-- 반 접근(조회·수정 공통). 목사님은 여기서 제외하고 can_view_class에서 따로 허용한다.
create or replace function can_access_class(target_class_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case dept_role(private.class_dept(target_class_id))
    when 'admin' then true
    when 'teacher' then
      coalesce((select teachers_can_view_all from departments where id = private.class_dept(target_class_id)), false)
      or exists (
        select 1 from teacher_classes
        where teacher_id = auth.uid() and class_id = target_class_id
      )
    else false
  end
$$;

create function can_view_class(target_class_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_access_class(target_class_id)
    or coalesce(dept_role(private.class_dept(target_class_id)) = 'pastor', false)
$$;

-- 교사 출석 대상: 활성 role='teacher' 소속(사전 등록 포함). 연결된 계정이 차단됐으면 제외.
create function private.is_attendance_member(p_member_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from teacher_departments m
    left join teachers t on t.id = m.teacher_id
    where m.id = p_member_id and m.role = 'teacher' and m.is_active
      and (m.teacher_id is null or t.is_active)
  )
$$;

drop function is_admin();
drop function is_pastor();
drop function current_role_name();

-- 9) 정책
alter table departments enable row level security;
alter table teacher_departments enable row level security;

create policy departments_select on departments for select
  using (dept_role(id) is not null);
create policy departments_update on departments for update
  using (dept_role(id) = 'admin') with check (dept_role(id) = 'admin');

create policy teacher_departments_select on teacher_departments for select
  using ((teacher_id = auth.uid() and private.is_account_active()) or dept_role(department_id) = 'admin');
create policy teacher_departments_update on teacher_departments for update
  using (dept_role(department_id) = 'admin') with check (dept_role(department_id) = 'admin');
-- 연결된 소속은 지우지 않고 비활성화한다. 출석 기록이 있는 사전 등록은 FK(restrict)가 막는다.
create policy teacher_departments_delete on teacher_departments for delete
  using (teacher_id is null and dept_role(department_id) = 'admin');

create policy teachers_select on teachers for select
  using (
    id = auth.uid()
    or is_church_admin()
    or exists (
      select 1 from teacher_departments m
      where m.teacher_id = teachers.id and dept_role(m.department_id) = 'admin'
    )
  );
create policy teachers_update on teachers for update
  using (is_church_admin()) with check (is_church_admin());

create policy classes_select on classes for select
  using (dept_role(department_id) is not null);
create policy classes_write on classes for all
  using (dept_role(department_id) = 'admin') with check (dept_role(department_id) = 'admin');

create policy teacher_classes_select on teacher_classes for select
  using ((teacher_id = auth.uid() and private.is_account_active()) or dept_role(private.class_dept(class_id)) = 'admin');
create policy teacher_classes_write on teacher_classes for all
  using (dept_role(private.class_dept(class_id)) = 'admin') with check (dept_role(private.class_dept(class_id)) = 'admin');

-- 학생 마스터 쓰기는 부서 관리자만. 다른 부서 반으로 옮기려면 두 부서 모두의 관리자여야 한다(using·with check).
create policy students_select on students for select
  using (can_view_class(class_id));
create policy students_write on students for all
  using (dept_role(private.class_dept(class_id)) = 'admin') with check (dept_role(private.class_dept(class_id)) = 'admin');

-- 목사님은 소속 부서 학생의 출석·메모를 조회·수정한다.
create policy attendance_select on attendance for select
  using (can_view_class(class_id));
create policy attendance_write on attendance for all
  using (can_view_class(class_id)) with check (can_view_class(class_id));

create policy student_notes_select on student_notes for select
  using (exists (
    select 1 from students where students.id = student_notes.student_id and can_view_class(students.class_id)
  ));
create policy student_notes_write on student_notes for all
  using (exists (
    select 1 from students where students.id = student_notes.student_id and can_view_class(students.class_id)
  ));

-- 교사 출석: 그 부서 활성 소속 전원이 조회·입력한다. 대상은 with check에서 검증한다.
create policy teacher_attendance_select on teacher_attendance for select
  using (dept_role(private.member_dept(member_id)) is not null);
create policy teacher_attendance_write on teacher_attendance for all
  using (dept_role(private.member_dept(member_id)) is not null)
  with check (dept_role(private.member_dept(member_id)) is not null and private.is_attendance_member(member_id));

-- 총평 본문 쓰기는 지금처럼 목사님 제외(can_access_class). 답글은 그 반 부서의 목사님만.
create policy class_weekly_reviews_select on class_weekly_reviews for select
  using (can_view_class(class_id));
create policy class_weekly_reviews_write on class_weekly_reviews for all
  using (can_access_class(class_id)) with check (can_access_class(class_id));

create policy class_review_replies_select on class_review_replies for select
  using (exists (
    select 1 from class_weekly_reviews r
    where r.id = class_review_replies.review_id and can_view_class(r.class_id)
  ));
create policy class_review_replies_insert on class_review_replies for insert
  with check (
    created_by = auth.uid()
    and exists (
      select 1 from class_weekly_reviews r
      where r.id = class_review_replies.review_id and dept_role(private.class_dept(r.class_id)) = 'pastor'
    )
  );

-- GRANT: 0012가 만들거나 정책을 바꾼 모든 테이블의 권한을 회수한 뒤, 앱과 RLS가 실제로 쓰는 것만 다시 준다.
-- 클라우드(와 최신 로컬 CLI)는 새 테이블에 anon·authenticated 전체 권한을 기본으로 주므로 회수가 먼저다.
-- update는 컬럼 단위로 준다. upsert(on conflict do update)는 보내는 컬럼 전부에 update 권한이 필요하다.
-- 행 범위는 RLS가, 고정돼야 하는 값(출석의 학생·반, 감사 필드)은 트리거가 다시 강제한다.
revoke all on
  departments, teacher_departments, teachers, classes, teacher_classes, students, attendance, student_notes,
  teacher_attendance, class_weekly_reviews, class_review_replies
from anon, authenticated;

grant select on
  departments, teacher_departments, teachers, classes, teacher_classes, students, attendance, student_notes,
  teacher_attendance, class_weekly_reviews, class_review_replies
to authenticated;

-- 부서 추가와 순서(sort_order) 변경은 순서 잠금을 잡는 create_department·move_department로만 한다. 삭제는 없다(비활성화).
-- 이름·활성은 교회 관리자(트리거), 설정 컬럼은 그 부서 admin. updated_at은 트리거가 채운다.
grant update (name, is_active, age_display, teachers_can_view_all, show_late_button, updated_by) on departments to authenticated;
-- 소속 추가와 teacher_id·department_id 변경(연결)은 함수(add_department_member 등)로만 한다.
grant update (name, email, role, is_active) on teacher_departments to authenticated;
grant delete on teacher_departments to authenticated;
-- 계정 행 생성·이름·이메일은 register_self()만 쓴다. 교회 관리자는 지정·차단만 바꾼다.
grant update (is_active, is_church_admin) on teachers to authenticated;
grant insert, update (name, is_active) on classes to authenticated;
grant insert, delete on teacher_classes to authenticated;
grant insert, update (name, class_id, birth_date, grade_offset, is_active) on students to authenticated;
grant insert, update (date, class_id, student_id, status, comment, recorded_by, last_modified_by) on attendance to authenticated;
grant insert, delete on student_notes to authenticated;
grant insert, update (date, member_id, status, comment, recorded_by, last_modified_by) on teacher_attendance to authenticated;
grant insert, update (week_start, class_id, body, recorded_by, last_modified_by) on class_weekly_reviews to authenticated;
grant insert, delete on class_review_replies to authenticated;

-- 10) 트리거
-- 부서 이름·순서·활성 여부는 교회 관리자만 바꾼다(부서 관리자는 설정 컬럼만). auth.uid()가 없는 SQL 직접 실행은 허용.
create function departments_guard_church_admin_columns() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_church_admin()
     and (new.name, new.sort_order, new.is_active) is distinct from (old.name, old.sort_order, old.is_active) then
    raise exception 'church_admin_only' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger departments_guard_church_admin_columns_trigger
  before update on departments
  for each row execute function departments_guard_church_admin_columns();

-- 활성 교회 관리자는 최소 1명. 0명이 되면 부서를 만들거나 다른 관리자를 지정할 사람이 없다.
create function teachers_guard_last_church_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 본인 차단은 즉시 접근을 잃어 스스로 되돌릴 수 없으므로 막는다(다른 교회 관리자가 한다).
  if old.id = auth.uid() and old.is_active and not new.is_active then
    raise exception 'cannot_block_self' using errcode = 'P0001';
  end if;
  if old.is_church_admin and old.is_active and not (new.is_church_admin and new.is_active) then
    -- 서로 다른 관리자를 동시에 해제하면 각자 "다른 관리자가 있다"고 판단할 수 있어 같은 키로 직렬화한다.
    -- 잠금 뒤의 조회는 read committed에서 먼저 커밋된 변경을 본다(PostgREST 기본 격리 수준).
    perform pg_advisory_xact_lock(hashtext('teachers_guard_last_church_admin'));
    if not exists (select 1 from teachers where is_church_admin and is_active and id <> old.id) then
      raise exception 'last_active_church_admin' using errcode = 'P0001',
        hint = '활성 교회 관리자는 최소 1명이 있어야 합니다.';
    end if;
  end if;
  return new;
end;
$$;
create trigger teachers_guard_last_church_admin_trigger
  before update of is_church_admin, is_active on teachers
  for each row execute function teachers_guard_last_church_admin();

-- 담당 반은 그 반 부서의 활성 소속(로그인한 사람)에게만 매핑한다.
create function teacher_classes_check_department() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from teacher_departments m
    where m.teacher_id = new.teacher_id and m.is_active and m.department_id = private.class_dept(new.class_id)
  ) then
    raise exception 'teacher_not_in_class_department' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger teacher_classes_check_department_trigger
  before insert or update on teacher_classes
  for each row execute function teacher_classes_check_department();

-- 소속을 비활성화해도 담당 반 매핑은 지우지 않는다. 권한은 dept_role이 막고, 다시 켜면 담당 반이 그대로 돌아온다.


-- 출석의 반은 "그 날 학생이 속한 반"이다. 새 행은 학생의 현재 반이어야 하고, 기존 행은 학생·당시 반을
-- 바꾸지 않는다(upsert의 update도 여기서 이전 값으로 되돌린다). 반 이동 전 기록을 고쳐도 당시 반이 남는다.
create function attendance_keep_student_class() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.student_id := old.student_id;
    new.class_id := old.class_id;
  elsif new.class_id is distinct from (select class_id from students where id = new.student_id) then
    raise exception 'attendance_class_mismatch' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger attendance_keep_student_class_trigger
  before insert or update on attendance
  for each row execute function attendance_keep_student_class();

-- 11) 로그인·소속 관리 함수
-- 로그인할 때마다 호출한다. 본인 teachers 행이 없으면 만들고(is_church_admin/is_active는 기본값 고정),
-- 본인 이메일로 사전 등록된 소속을 본인에게 연결한다. 이미 그 부서에 연결된 소속이 있으면 건너뛴다.
create function register_self() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_name text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- 이메일 확인이 끝난 계정만 인정한다(구글 로그인은 확인된 이메일을 준다).
  select
    lower(email),
    coalesce(
      nullif(btrim(raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(raw_user_meta_data ->> 'name'), ''),
      split_part(email, '@', 1)
    )
  into v_email, v_name
  from auth.users
  where id = v_uid and email_confirmed_at is not null;
  if v_email is null then
    raise exception 'email_not_confirmed' using errcode = '42501';
  end if;

  insert into teachers (id, email, name) values (v_uid, v_email, left(v_name, 50))
  on conflict do nothing;

  -- 차단된 계정은 사전 등록에 자동 연결하지 않는다.
  if not private.is_account_active() then
    return;
  end if;

  update teacher_departments m
  set teacher_id = v_uid
  where m.teacher_id is null
    and m.email = v_email
    and not exists (
      select 1 from teacher_departments x where x.department_id = m.department_id and x.teacher_id = v_uid
    );
end;
$$;

-- 활성 부서의 활성 소속이 하나도 없는 사용자(배정 대기). 부서 관리자·교회 관리자만 호출할 수 있다.
create function list_unassigned_users()
returns table (id uuid, name text, email text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_church_admin() or exists (select 1 from departments d where dept_role(d.id) = 'admin')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- 이메일은 teachers.email(첫 로그인 값)이 아니라 지금의 확인된 Auth 이메일을 보여준다.
  return query
  select t.id, t.name, lower(u.email)::text, t.created_at
  from teachers t
  join auth.users u on u.id = t.id
  where t.is_active
    and not t.is_church_admin
    and not exists (
      select 1 from teacher_departments m join departments d on d.id = m.department_id
      where m.teacher_id = t.id and m.is_active and d.is_active
    )
  order by t.created_at desc;
end;
$$;

-- 부서에 사람을 추가한다. 그 이메일의 사용자가 있으면 연결된 소속('linked'), 없거나 이메일이 비면
-- 사전 등록('pending', teacher 역할만). 다른 부서 정보는 반환하지 않는다.
create function add_department_member(p_department_id uuid, p_name text, p_email text, p_role text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_uid uuid;
begin
  if dept_role(p_department_id) is distinct from 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('admin', 'teacher', 'pastor') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  if v_name = '' or char_length(v_name) > 50 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  if v_email is not null then
    -- teachers.email은 첫 로그인 때 값이라 바뀌었을 수 있다. 지금의 확인된 Auth 이메일과 활성 계정만 연결한다.
    select u.id into v_uid
    from auth.users u join teachers t on t.id = u.id
    where lower(u.email) = v_email and u.email_confirmed_at is not null and t.is_active;
  end if;

  if v_uid is not null then
    if exists (select 1 from teacher_departments where department_id = p_department_id and teacher_id = v_uid) then
      raise exception 'already_member' using errcode = 'P0001';
    end if;
    insert into teacher_departments (department_id, teacher_id, name, email, role)
    values (p_department_id, v_uid, v_name, v_email, p_role);
    return 'linked';
  end if;

  if p_role <> 'teacher' then
    raise exception 'pending_role_must_be_teacher' using errcode = 'P0001';
  end if;
  insert into teacher_departments (department_id, teacher_id, name, email, role)
  values (p_department_id, null, v_name, v_email, 'teacher');
  return 'pending';
end;
$$;

-- 사전 등록 소속을 배정 대기 사용자(활성 소속 없음)에게 수동으로 연결한다.
create function link_pending_member(p_member_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_member teacher_departments%rowtype;
begin
  select * into v_member from teacher_departments where id = p_member_id for update;
  if not found or dept_role(v_member.department_id) is distinct from 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_member.teacher_id is not null then
    raise exception 'already_linked' using errcode = 'P0001';
  end if;
  -- 사용자 행 잠금으로 같은 사용자에 대한 배정 대기 판정을 직렬화한다(동시 배정 방지).
  perform 1 from teachers where id = p_user_id and is_active for update;
  if not found then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from teacher_departments where teacher_id = p_user_id and department_id = v_member.department_id) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from teacher_departments m join departments d on d.id = m.department_id
    where m.teacher_id = p_user_id and m.is_active and d.is_active
  ) then
    raise exception 'user_not_unassigned' using errcode = 'P0001';
  end if;

  update teacher_departments set teacher_id = p_user_id where id = p_member_id;
end;
$$;

-- 배정 대기 목록에서 고른 사용자를 사용자 id로 부서에 추가한다(이메일로 다시 찾지 않아 Auth 이메일이 바뀌어도
-- 사전 등록이 생기지 않는다). 부서 관리자 권한과 배정 대기 자격(활성 계정, 활성 부서의 활성 소속 없음)을 다시 확인한다.
create function assign_unassigned_user(p_department_id uuid, p_user_id uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_email text;
begin
  if dept_role(p_department_id) is distinct from 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('admin', 'teacher', 'pastor') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;

  select t.name, lower(u.email) into v_name, v_email
  from teachers t join auth.users u on u.id = t.id
  where t.id = p_user_id and t.is_active
  for update of t;  -- 사용자 행 잠금으로 같은 사용자에 대한 배정 대기 판정을 직렬화한다(동시 배정 방지).
  if v_name is null then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from teacher_departments where teacher_id = p_user_id and department_id = p_department_id) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from teacher_departments m join departments d on d.id = m.department_id
    where m.teacher_id = p_user_id and m.is_active and d.is_active
  ) then
    raise exception 'user_not_unassigned' using errcode = 'P0001';
  end if;

  insert into teacher_departments (department_id, teacher_id, name, email, role)
  values (p_department_id, p_user_id, v_name, v_email, p_role);
end;
$$;

-- 12) 이름·명단 조회 함수
-- 총평 수정자·답글·메모 작성자 이름. teachers는 본인·관리자만 조회 가능해서 security definer로 id/이름만 내려준다.
-- 호출자가 볼 수 있는 총평·답글·메모의 작성자만 돌려준다(작성자가 그 뒤 비활성·차단돼도 이름은 보인다).
create function list_teacher_names(ids uuid[])
returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select t.id, t.name
  from teachers t
  where t.id = any(ids)
    and (
      exists (
        select 1 from class_weekly_reviews r
        where t.id in (r.recorded_by, r.last_modified_by) and can_view_class(r.class_id)
      )
      or exists (
        select 1 from class_review_replies p join class_weekly_reviews r on r.id = p.review_id
        where p.created_by = t.id and can_view_class(r.class_id)
      )
      or exists (
        select 1 from student_notes n join students s on s.id = n.student_id
        where n.created_by = t.id and can_view_class(s.class_id)
      )
    )
$$;

-- 부서의 교사 출석 대상 명단(id = 소속 id). 이메일 등 다른 컬럼은 내려주지 않는다.
create function list_attendance_teachers(p_department_id uuid)
returns table (id uuid, name text, class_names text[], is_pending boolean)
language sql stable security definer set search_path = public as $$
  select
    m.id,
    coalesce(t.name, m.name),
    coalesce(array_agg(c.name order by c.name) filter (where c.id is not null), '{}'),
    m.teacher_id is null
  from teacher_departments m
  left join teachers t on t.id = m.teacher_id
  left join teacher_classes tc on tc.teacher_id = m.teacher_id
  left join classes c on c.id = tc.class_id and c.is_active and c.department_id = m.department_id
  where dept_role(p_department_id) is not null
    and m.department_id = p_department_id
    and m.role = 'teacher'
    and m.is_active
    and (m.teacher_id is null or t.is_active)
  group by m.id, t.name, m.name, m.teacher_id
$$;

-- 같은 날짜에 학생의 현재 반과 다른 부서의 반으로 기록된 출석이 있는 학생 id(다른 부서에서 옮겨 온 학생의 이전 부서 기록).
-- (date, student_id)가 유일해서 현재 부서에서 저장하면 그 기록을 덮어쓰게 되므로 출석 입력이 이 학생들을 읽기 전용으로 둔다.
-- 이전 부서 기록은 호출자가 못 볼 수 있어 security definer로 판정하되, 대상은 호출자가 현재 반의 출석을 쓸 수 있는
-- 학생(can_view_class — 출석 쓰기 정책과 같은 기준)으로 한정하고 이전 부서·상태·코멘트는 돌려주지 않는다.
create function students_recorded_elsewhere(p_date date, p_student_ids uuid[])
returns setof uuid
language sql stable security definer set search_path = public as $$
  select s.id
  from students s
  join attendance a on a.student_id = s.id and a.date = p_date
  where s.id = any(p_student_ids)
    and can_view_class(s.class_id)
    and private.class_dept(a.class_id) is distinct from private.class_dept(s.class_id)
$$;

-- 13) 통계 함수(0006·0011과 같은 정의에 부서 인자 추가, 목사님 조건은 can_view_class로)
create function class_month_stats(p_month date, p_department_id uuid)
returns table (
  class_id uuid,
  class_name text,
  recorded_count integer,
  expected_slots integer,
  present_count integer,
  late_count integer,
  absent_count integer,
  worship_count integer,
  present_rate integer
)
language sql stable security invoker set search_path = public as $$
  with bounds as (
    select
      date_trunc('month', p_month)::date as first_day,
      (date_trunc('month', p_month) + interval '1 month')::date as next_first_day
  ),
  sundays as (
    -- timestamp(시간대 없음)로 전개해야 세션 시간대와 무관하게 요일이 고정된다.
    select count(*)::integer as n
    from bounds b,
      generate_series(b.first_day::timestamp, (b.next_first_day - 1)::timestamp, interval '1 day') as d
    where extract(dow from d) = 0
  ),
  active_students as (
    select s.class_id, count(*)::integer as n
    from students s
    where s.is_active
    group by s.class_id
  ),
  agg as (
    select
      a.class_id,
      count(*)::integer as total,
      (count(*) filter (where a.status = '출석'))::integer as present,
      (count(*) filter (where a.status = '지각'))::integer as late,
      (count(*) filter (where a.status = '결석'))::integer as absent,
      (count(*) filter (where a.status = '공예배'))::integer as worship
    from attendance a, bounds b
    where a.date >= b.first_day and a.date < b.next_first_day
    group by a.class_id
  )
  select
    c.id,
    c.name,
    coalesce(agg.total, 0),
    coalesce(active_students.n, 0) * sundays.n,
    coalesce(agg.present, 0),
    coalesce(agg.late, 0),
    coalesce(agg.absent, 0),
    coalesce(agg.worship, 0),
    case
      when coalesce(agg.total, 0) = 0 then null
      else round(100.0 * (agg.present + agg.late + agg.worship) / agg.total)::integer
    end
  from classes c
  cross join sundays
  left join agg on agg.class_id = c.id
  left join active_students on active_students.class_id = c.id
  where c.is_active and c.department_id = p_department_id and can_view_class(c.id)
  order by c.name
$$;

-- 학년 표시·정렬은 앱이 생년월일로 계산한다. grade는 생년월일이 없는 학생의 폴백용으로 함께 돌려준다.
create function student_month_stats(p_class_id uuid, p_month date, p_department_id uuid)
returns table (
  student_id uuid,
  student_name text,
  grade text,
  birth_date date,
  grade_offset smallint,
  recorded_count integer,
  present_count integer,
  late_count integer,
  absent_count integer,
  worship_count integer,
  present_rate integer
)
language sql stable security invoker set search_path = public as $$
  with bounds as (
    select
      date_trunc('month', p_month)::date as first_day,
      (date_trunc('month', p_month) + interval '1 month')::date as next_first_day
  ),
  agg as (
    select
      a.student_id,
      count(*)::integer as total,
      (count(*) filter (where a.status = '출석'))::integer as present,
      (count(*) filter (where a.status = '지각'))::integer as late,
      (count(*) filter (where a.status = '결석'))::integer as absent,
      (count(*) filter (where a.status = '공예배'))::integer as worship
    from attendance a, bounds b
    where a.class_id = p_class_id
      and a.date >= b.first_day and a.date < b.next_first_day
    group by a.student_id
  )
  select
    s.id,
    s.name,
    s.grade,
    s.birth_date,
    s.grade_offset,
    coalesce(agg.total, 0),
    coalesce(agg.present, 0),
    coalesce(agg.late, 0),
    coalesce(agg.absent, 0),
    coalesce(agg.worship, 0),
    case
      when coalesce(agg.total, 0) = 0 then null
      else round(100.0 * (agg.present + agg.late + agg.worship) / agg.total)::integer
    end
  from students s
  left join agg on agg.student_id = s.id
  where s.class_id = p_class_id
    and s.is_active
    and private.class_dept(p_class_id) = p_department_id
    and can_view_class(p_class_id)
$$;

create function attendance_trend(p_from date, p_to date, p_unit text, p_department_id uuid)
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
    where c.is_active and c.department_id = p_department_id and can_view_class(c.id)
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

-- 부서 추가·순서 변경(교회 관리자 전용). 순서를 읽고 쓰는 작업을 한 트랜잭션·같은 잠금 안에서 해
-- 동시 이동·추가가 서로의 순서를 덮어쓰거나 중간 실패로 같은 순서값이 남지 않게 한다.
create function create_department(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if not is_church_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_name = '' or length(v_name) > 50 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('departments_order'));
  insert into departments (name, sort_order, updated_by)
  values (v_name, coalesce((select max(sort_order) from departments), -1) + 1, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- p_direction: -1 = 위, 1 = 아래. 현재 순서(sort_order → 이름 → id)에서 인접 부서와 자리를 바꾸고 전체를 0..n-1로 다시 매긴다.
create function move_department(p_department_id uuid, p_direction integer) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ids uuid[];
  v_from integer;
  v_to integer;
begin
  if not is_church_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_direction is null or p_direction not in (-1, 1) then
    raise exception 'invalid_direction' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('departments_order'));
  select array_agg(id order by sort_order, name, id) into v_ids from departments;
  v_from := array_position(v_ids, p_department_id);
  if v_from is null then
    raise exception 'department_not_found' using errcode = 'P0002';
  end if;
  v_to := v_from + p_direction;
  if v_to < 1 or v_to > cardinality(v_ids) then
    raise exception 'cannot_move' using errcode = 'P0001';
  end if;

  v_ids[v_from] := v_ids[v_to];
  v_ids[v_to] := p_department_id;
  update departments d
  set sort_order = o.ord - 1, updated_by = auth.uid()
  from unnest(v_ids) with ordinality as o(id, ord)
  where d.id = o.id and d.sort_order <> o.ord - 1;
end;
$$;

-- 14) 함수 실행 권한: anon은 호출할 이유가 없으므로 회수한다.
-- 정책이 직접 부르는 헬퍼(class_dept·member_dept·is_attendance_member 등)는 정책 평가에 authenticated의 실행 권한이
-- 필요해 남긴다. 반환값은 호출자 본인의 권한 판정이나 uuid → 부서 uuid·boolean뿐이라 이름·이메일은 드러나지 않는다.
do $$
declare
  f text;
begin
  foreach f in array array[
    'is_church_admin()', 'private.is_account_active()', 'dept_role(uuid)', 'private.class_dept(uuid)', 'private.member_dept(uuid)',
    'can_access_class(uuid)', 'can_view_class(uuid)', 'private.is_attendance_member(uuid)',
    'register_self()', 'list_unassigned_users()', 'add_department_member(uuid, text, text, text)',
    'link_pending_member(uuid, uuid)', 'assign_unassigned_user(uuid, uuid, text)', 'list_teacher_names(uuid[])', 'list_attendance_teachers(uuid)',
    'students_recorded_elsewhere(date, uuid[])', 'create_department(text)', 'move_department(uuid, integer)',
    'class_month_stats(date, uuid)', 'student_month_stats(uuid, date, uuid)',
    'attendance_trend(date, date, text, uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
