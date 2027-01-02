-- 학생 추가 개인정보(전부 선택 입력, null = 모름/미입력). 엑셀 일괄 등록과 설정 > 학생 탭에서 쓴다.
--   - 학교·보호자 이름/관계·세례: students 컬럼. 조회·쓰기 범위는 students 행과 같다.
--   - 전화번호: student_contacts로 분리. 교사가 담당 반이 아닌 학생의 번호를 볼 수 있는지는 부서 설정이 정한다.
--     RLS는 행 단위라 students 컬럼으로 두면 전화번호만 따로 막을 수 없다.
alter table students
  add column school text,
  add column guardian_name text,
  add column guardian_relation text,
  add column infant_baptism boolean,
  add column catechumen boolean,
  add column baptism boolean;

-- insert는 이미 테이블 단위로 부여돼 있다. enrolled_date는 일괄 등록이 기존 학생의 등록일을 갱신할 때 쓴다.
grant update (
  enrolled_date, school, guardian_name, guardian_relation, infant_baptism, catechumen, baptism
) on students to authenticated;

-- true: 전체보기가 켜진 부서의 교사가 담당 반이 아닌 학생의 전화번호도 조회 / false: 담당 반만
alter table departments add column teachers_can_view_other_phones boolean not null default true;
grant update (teachers_can_view_other_phones) on departments to authenticated;

-- 행이 없으면 전화번호 미입력이다.
create table student_contacts (
  student_id uuid primary key references students(id) on delete cascade,
  phone text,
  guardian_phone text
);

-- 전화번호 조회 범위. can_view_class보다 넓어지지 않는다.
create function can_view_contacts(target_class_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case dept_role(private.class_dept(target_class_id))
    when 'admin' then true
    when 'pastor' then true
    when 'teacher' then
      coalesce((
        select teachers_can_view_all and teachers_can_view_other_phones
        from departments where id = private.class_dept(target_class_id)
      ), false)
      or exists (
        select 1 from teacher_classes
        where teacher_id = auth.uid() and class_id = target_class_id
      )
    else false
  end
$$;

revoke execute on function can_view_contacts(uuid) from public, anon;
grant execute on function can_view_contacts(uuid) to authenticated;

alter table student_contacts enable row level security;

create policy student_contacts_select on student_contacts for select
  using (exists (
    select 1 from students s where s.id = student_contacts.student_id and can_view_contacts(s.class_id)
  ));
create policy student_contacts_insert on student_contacts for insert
  with check (exists (
    select 1 from students s
    where s.id = student_contacts.student_id and dept_role(private.class_dept(s.class_id)) = 'admin'
  ));
create policy student_contacts_update on student_contacts for update
  using (exists (
    select 1 from students s
    where s.id = student_contacts.student_id and dept_role(private.class_dept(s.class_id)) = 'admin'
  ))
  with check (exists (
    select 1 from students s
    where s.id = student_contacts.student_id and dept_role(private.class_dept(s.class_id)) = 'admin'
  ));

revoke all on student_contacts from anon, authenticated;
grant select, insert, update on student_contacts to authenticated;
