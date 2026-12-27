-- 청년부(목장·리더·재편성) 권한과 DB 함수 검증 (pgTAP). 실행: `supabase test db` — 로컬 DB 전용.
-- 시드와 무관하게 필요한 부서·계정·청년을 이 파일에서 만들고, 끝에서 rollback한다.
--
-- 계정(auth uid ...): a1 임원(청년부 admin) · a2 리더1(1목장) · a3 리더2(2목장) · a4 다른 부서 admin
-- 청년: b1 리더1 본인(1목장) · b2 리더2 본인(2목장) · b3 1목장 · b4 2목장 · b5 새가족 · b6 비활성(1목장) · b9 다른 부서 학생

begin;
create extension if not exists pgtap with schema extensions;
select plan(69);

-- 새가족 반 지정 컬럼이 아직 없는 스키마에서도 재편성의 새가족 처리를 검증한다(rollback되므로 스키마는 남지 않는다).
alter table classes add column if not exists is_newcomer boolean not null default false;

insert into auth.users (id, email, email_confirmed_at) values
  ('a0000000-0000-0000-0000-0000000000a1', 'youth-admin@test.local', now()),
  ('a0000000-0000-0000-0000-0000000000a2', 'youth-leader1@test.local', now()),
  ('a0000000-0000-0000-0000-0000000000a3', 'youth-leader2@test.local', now()),
  ('a0000000-0000-0000-0000-0000000000a4', 'other-admin@test.local', now());
insert into teachers (id, email, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'youth-admin@test.local', '임원'),
  ('a0000000-0000-0000-0000-0000000000a2', 'youth-leader1@test.local', '리더1'),
  ('a0000000-0000-0000-0000-0000000000a3', 'youth-leader2@test.local', '리더2'),
  ('a0000000-0000-0000-0000-0000000000a4', 'other-admin@test.local', '다른임원');

insert into departments (id, name, sort_order, age_display, teachers_can_view_all, show_teacher_attendance, term_preset) values
  ('d0000000-0000-0000-0000-0000000000d1', '테스트청년부', 90, 'cohort', false, false, 'youth');
insert into departments (id, name, sort_order) values
  ('d0000000-0000-0000-0000-0000000000d2', '테스트다른부서', 91);

insert into classes (id, name, department_id) values
  ('c0000000-0000-0000-0000-0000000000c1', '1목장', 'd0000000-0000-0000-0000-0000000000d1'),
  ('c0000000-0000-0000-0000-0000000000c2', '2목장', 'd0000000-0000-0000-0000-0000000000d1'),
  ('c0000000-0000-0000-0000-0000000000c9', '다른반', 'd0000000-0000-0000-0000-0000000000d2');
insert into classes (name, department_id, is_newcomer)
select '새가족', 'd0000000-0000-0000-0000-0000000000d1', true
where not exists (select 1 from classes where department_id = 'd0000000-0000-0000-0000-0000000000d1' and is_newcomer);

insert into students (id, name, class_id, is_active) values
  ('b0000000-0000-0000-0000-0000000000b1', '리더1', 'c0000000-0000-0000-0000-0000000000c1', true),
  ('b0000000-0000-0000-0000-0000000000b2', '리더2', 'c0000000-0000-0000-0000-0000000000c2', true),
  ('b0000000-0000-0000-0000-0000000000b3', '청년3', 'c0000000-0000-0000-0000-0000000000c1', true),
  ('b0000000-0000-0000-0000-0000000000b4', '청년4', 'c0000000-0000-0000-0000-0000000000c2', true),
  ('b0000000-0000-0000-0000-0000000000b6', '비활성6', 'c0000000-0000-0000-0000-0000000000c1', false),
  ('b0000000-0000-0000-0000-0000000000b9', '다른9', 'c0000000-0000-0000-0000-0000000000c9', true);
insert into students (id, name, class_id)
select 'b0000000-0000-0000-0000-0000000000b5', '새가족5', id
from classes where department_id = 'd0000000-0000-0000-0000-0000000000d1' and is_newcomer;

insert into teacher_departments (id, department_id, teacher_id, name, role) values
  ('e0000000-0000-0000-0000-0000000000e1', 'd0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000a1', '임원', 'admin'),
  ('e0000000-0000-0000-0000-0000000000e2', 'd0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000a2', '리더1', 'teacher'),
  ('e0000000-0000-0000-0000-0000000000e3', 'd0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000a3', '리더2', 'teacher'),
  ('e0000000-0000-0000-0000-0000000000e4', 'd0000000-0000-0000-0000-0000000000d2', 'a0000000-0000-0000-0000-0000000000a4', '다른임원', 'admin');
insert into teacher_classes (teacher_id, class_id) values
  ('a0000000-0000-0000-0000-0000000000a2', 'c0000000-0000-0000-0000-0000000000c1'),
  ('a0000000-0000-0000-0000-0000000000a3', 'c0000000-0000-0000-0000-0000000000c2');
insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
select date '2026-12-13', class_id, id, '출석', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a1' from students where id::text like 'b0000000-%';

-- ===== 임원(부서 관리자) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select is((select count(*)::int from students where id::text like 'b0000000-%'), 6, '임원: 청년부 청년 전체 조회(다른 부서 제외)');
select is((select count(*)::int from attendance where date = '2026-12-13' and student_id::text like 'b0000000-%'), 6, '임원: 전 목장 출석 조회(다른 부서 제외)');
select is((select count(*)::int from classes where department_id = 'd0000000-0000-0000-0000-0000000000d2'), 0, '임원: 다른 부서 반 0행');
select lives_ok($$insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by) values
  ('2026-12-20', 'c0000000-0000-0000-0000-0000000000c2', 'b0000000-0000-0000-0000-0000000000b4', '출석', auth.uid(), auth.uid())$$, '임원: 모든 목장 출석 입력');
select throws_ok($$insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by) values
  ('2026-12-20', 'c0000000-0000-0000-0000-0000000000c9', 'b0000000-0000-0000-0000-0000000000b9', '출석', auth.uid(), auth.uid())$$, '42501', null, '임원: 다른 부서 출석 입력 거부');
select results_eq($$with u as (update students set name = 'x' where id = 'b0000000-0000-0000-0000-0000000000b9' returning 1) select count(*)::int from u$$,
  array[0], '임원: 다른 부서 학생 수정 0행');
select results_eq($$with u as (update departments set show_teacher_attendance = true, term_preset = 'school', age_display = 'cohort'
  where id = 'd0000000-0000-0000-0000-0000000000d1' returning 1) select count(*)::int from u$$, array[1], '임원: 부서 설정(교사 출석 탭·용어·기수) 변경');
select results_eq($$with u as (update departments set term_preset = 'youth'
  where id = 'd0000000-0000-0000-0000-0000000000d2' returning 1) select count(*)::int from u$$, array[0], '임원: 다른 부서 설정 변경 0행');
select throws_ok($$update departments set term_preset = 'etc' where id = 'd0000000-0000-0000-0000-0000000000d1'$$, '23514', null, '용어: 정해진 두 값만');

-- 리더 연결
select lives_ok($$update teacher_departments set student_id = 'b0000000-0000-0000-0000-0000000000b1' where id = 'e0000000-0000-0000-0000-0000000000e2'$$, '임원: 리더1 연결');
select lives_ok($$update teacher_departments set student_id = 'b0000000-0000-0000-0000-0000000000b2' where id = 'e0000000-0000-0000-0000-0000000000e3'$$, '임원: 리더2 연결');
select throws_ok($$update teacher_departments set student_id = 'b0000000-0000-0000-0000-0000000000b1' where id = 'e0000000-0000-0000-0000-0000000000e3'$$,
  '23505', null, '연결: 한 청년을 두 소속에 연결할 수 없다');
select throws_ok($$update teacher_departments set student_id = 'b0000000-0000-0000-0000-0000000000b9' where id = 'e0000000-0000-0000-0000-0000000000e1'$$,
  'P0001', 'student_not_in_department', '연결: 다른 부서 학생은 연결할 수 없다');

-- ===== 소속 수정(update_department_member): 전부 저장되거나 아무것도 바뀌지 않는다 =====
-- 되돌리기용 savepoint: 뒤의 재편성 검증은 리더1·2가 연결된 상태에서 시작한다.
savepoint member_update;
select lives_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e2', '{"is_active":false,"student_id":null}')$$, '비활성화+연결 해제');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e2'$$,
  $$values ('teacher'::text, false, null::uuid, array['1목장']::text[])$$, '비활성화+연결 해제: 담당 목장은 그대로');
select lives_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e2', '{"student_id":"b0000000-0000-0000-0000-0000000000b4"}')$$, '비활성 리더에게 연결');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e2'$$,
  $$values ('teacher'::text, false, 'b0000000-0000-0000-0000-0000000000b4'::uuid, array['1목장']::text[])$$, '비활성 리더에게 연결: 연결만 저장되고 담당 목장은 그대로');
select throws_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e2', '{"student_id":null,"class_ids":["c0000000-0000-0000-0000-0000000000c2"]}')$$, 'P0001', 'member_inactive', '비활성 리더: 연결 해제+담당 목장 추가 거부');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e2'$$,
  $$values ('teacher'::text, false, 'b0000000-0000-0000-0000-0000000000b4'::uuid, array['1목장']::text[])$$, '거부되면 연결도 담당 목장도 그대로');
select lives_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e2', '{"is_active":true}')$$, '연결된 리더 활성화');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e2'$$,
  $$values ('teacher'::text, true, 'b0000000-0000-0000-0000-0000000000b4'::uuid, array['2목장']::text[])$$, '활성화: 담당 목장이 연결한 청년의 목장이 된다');
select lives_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e2', '{"is_active":false,"student_id":"b0000000-0000-0000-0000-0000000000b3"}')$$, '비활성화+연결');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e2'$$,
  $$values ('teacher'::text, false, 'b0000000-0000-0000-0000-0000000000b3'::uuid, array['2목장']::text[])$$, '비활성화+연결: 담당 목장은 그대로');
select lives_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e2', '{"is_active":true,"role":"teacher","student_id":"b0000000-0000-0000-0000-0000000000b1"}')$$, '활성화+역할+연결');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e2'$$,
  $$values ('teacher'::text, true, 'b0000000-0000-0000-0000-0000000000b1'::uuid, array['1목장']::text[])$$, '활성화+역할+연결: 담당 목장까지 한 번에');
select throws_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e2', '{"role":"admin","is_active":false,"student_id":"b0000000-0000-0000-0000-0000000000b2"}')$$, '23505', null, '이미 연결된 청년: 거부');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e2'$$,
  $$values ('teacher'::text, true, 'b0000000-0000-0000-0000-0000000000b1'::uuid, array['1목장']::text[])$$, '이미 연결된 청년: 역할·활성·담당 목장도 그대로');
select lives_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e2', '{"student_id":null,"class_ids":["c0000000-0000-0000-0000-0000000000c1","c0000000-0000-0000-0000-0000000000c2"]}')$$, '연결 해제+담당 목장 지정');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e2'$$,
  $$values ('teacher'::text, true, null::uuid, array['1목장','2목장']::text[])$$, '연결 해제+담당 목장 지정: 고른 목장이 저장된다');
select lives_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e2', '{"role":"pastor","student_id":"b0000000-0000-0000-0000-0000000000b1"}')$$, '역할 변경+연결');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e2'$$,
  $$values ('pastor'::text, true, 'b0000000-0000-0000-0000-0000000000b1'::uuid, array['1목장','2목장']::text[])$$, '리더가 아닌 역할: 담당 목장은 바뀌지 않는다');
select throws_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e4', '{"is_active":false}')$$, 'P0001', 'member_not_found', '다른 부서 소속: 거부');
select lives_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e1', '{"role":"teacher","student_id":"b0000000-0000-0000-0000-0000000000b4"}')$$, '본인 역할을 내리면서 연결');
select results_eq($$select m.role, m.is_active, m.student_id, (select array_agg(c.name order by c.name) from teacher_classes t join classes c on c.id = t.class_id where t.teacher_id = m.teacher_id) from teacher_departments m where m.id = 'e0000000-0000-0000-0000-0000000000e1'$$,
  $$values ('teacher'::text, true, 'b0000000-0000-0000-0000-0000000000b4'::uuid, array['2목장']::text[])$$, '본인 역할을 내려도 담당 목장까지 저장된다');
select throws_ok($$select update_department_member('e0000000-0000-0000-0000-0000000000e1', '{"role":"admin"}')$$, 'P0001', 'member_not_found', '리더: 본인 소속도 바꿀 수 없다');
rollback to savepoint member_update;

-- ===== 리더1: 담당 목장만 =====
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select results_eq($$select id from students where class_id in ('c0000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-0000000000c2') and is_active order by id$$,
  array['b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b3']::uuid[], '리더: 본인과 담당 목장 청년만 조회');
select is((select count(*)::int from attendance where class_id = 'c0000000-0000-0000-0000-0000000000c2'), 0, '리더: 다른 목장 출석 0행');
select lives_ok($$insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by) values
  ('2026-12-20', 'c0000000-0000-0000-0000-0000000000c1', 'b0000000-0000-0000-0000-0000000000b1', '출석', auth.uid(), auth.uid())$$, '리더: 본인 출석 입력');
select throws_ok($$insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by) values
  ('2026-12-20', 'c0000000-0000-0000-0000-0000000000c2', 'b0000000-0000-0000-0000-0000000000b2', '출석', auth.uid(), auth.uid())$$, '42501', null, '리더: 다른 목장 출석 입력 거부');
select results_eq($$with u as (update teacher_departments set student_id = null where id = 'e0000000-0000-0000-0000-0000000000e2' returning 1) select count(*)::int from u$$,
  array[0], '리더: 연결 변경 0행');
select throws_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[{"name":"x","student_ids":[]}]')$$, '42501', 'forbidden', '리더: 재편성 거부');
select is((select count(*)::int from students_recorded_elsewhere('2026-12-13',
  array['b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b3']::uuid[])), 0, '재편성 전: 담당 목장 기록은 수정 가능');

-- ===== 재편성 거부 =====
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select throws_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[{"name":"x","student_ids":[]}]')$$, '42501', 'forbidden', '다른 부서 관리자: 재편성 거부');

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[]')$$, '22023', 'invalid_groups', '재편성: 새 목장이 없으면 거부');
select throws_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', null)$$, '22023', 'invalid_groups', '재편성: null 거부');
select throws_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[{"name":"새1","student_ids":[
  "b0000000-0000-0000-0000-0000000000b1","b0000000-0000-0000-0000-0000000000b2","b0000000-0000-0000-0000-0000000000b3"]}]')$$,
  'P0001', 'missing_student', '재편성: 배정하지 않은 청년이 있으면 거부');
select throws_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[
  {"name":"새1","student_ids":["b0000000-0000-0000-0000-0000000000b1","b0000000-0000-0000-0000-0000000000b2","b0000000-0000-0000-0000-0000000000b3","b0000000-0000-0000-0000-0000000000b4"]},
  {"name":"새2","student_ids":["b0000000-0000-0000-0000-0000000000b4"]}]')$$,
  'P0001', 'duplicate_student', '재편성: 두 목장에 배정하면 거부');
select throws_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[{"name":"새1","student_ids":[
  "b0000000-0000-0000-0000-0000000000b1","b0000000-0000-0000-0000-0000000000b2","b0000000-0000-0000-0000-0000000000b3","b0000000-0000-0000-0000-0000000000b4",
  "b0000000-0000-0000-0000-0000000000b9"]}]')$$, 'P0001', 'invalid_student', '재편성: 다른 부서 학생이 섞이면 거부');
select throws_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[{"name":"새1","student_ids":[
  "b0000000-0000-0000-0000-0000000000b1","b0000000-0000-0000-0000-0000000000b2","b0000000-0000-0000-0000-0000000000b3","b0000000-0000-0000-0000-0000000000b4",
  "b0000000-0000-0000-0000-0000000000b6"]}]')$$, 'P0001', 'invalid_student', '재편성: 비활성 청년은 배정할 수 없다');
select throws_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[
  {"name":"새1","student_ids":["b0000000-0000-0000-0000-0000000000b1","b0000000-0000-0000-0000-0000000000b2","b0000000-0000-0000-0000-0000000000b3","b0000000-0000-0000-0000-0000000000b4"]},
  {"name":" 1목장 ","student_ids":[]}]')$$, '23505', null, '재편성: 기존 목장과 이름이 같으면 거부');
select is((select count(*)::int from classes where department_id = 'd0000000-0000-0000-0000-0000000000d1' and name = '새1'), 0, '재편성 실패: 새 목장이 남지 않는다');
select results_eq($$select class_id from students where id in ('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b4') order by id$$,
  array['c0000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-0000000000c2']::uuid[], '재편성 실패: 청년 배정이 그대로다');

-- ===== 재편성 성공: 새A = 리더1·청년4, 새B = 리더2·청년3 (새가족5는 배정하지 않음) =====
select lives_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[
  {"name":"새A","student_ids":["b0000000-0000-0000-0000-0000000000b1","b0000000-0000-0000-0000-0000000000b4"]},
  {"name":"새B","student_ids":["b0000000-0000-0000-0000-0000000000b2","b0000000-0000-0000-0000-0000000000b3"]}]')$$, '재편성: 새가족을 배정하지 않아도 성공');
select results_eq($$select name from classes where department_id = 'd0000000-0000-0000-0000-0000000000d1' and is_active and not is_newcomer order by name$$,
  array['새A', '새B'], '재편성: 새 목장만 활성');
select is((select is_active from classes where department_id = 'd0000000-0000-0000-0000-0000000000d1' and is_newcomer), true, '재편성: 새가족 반은 비활성화하지 않는다');
select is((select c.is_newcomer from students s join classes c on c.id = s.class_id where s.id = 'b0000000-0000-0000-0000-0000000000b5'), true, '재편성: 배정하지 않은 새가족은 그대로다');
select results_eq($$select student_id, class_id from attendance where date = '2026-12-13' and student_id in
  ('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b4') order by student_id$$,
  $$values ('b0000000-0000-0000-0000-0000000000b1'::uuid, 'c0000000-0000-0000-0000-0000000000c1'::uuid),
           ('b0000000-0000-0000-0000-0000000000b4'::uuid, 'c0000000-0000-0000-0000-0000000000c2'::uuid)$$, '재편성: 과거 출석은 당시 목장에 남는다');
select results_eq($$select t.teacher_id, c.name from teacher_classes t join classes c on c.id = t.class_id
  where t.teacher_id in ('a0000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-0000000000a3') order by 1$$,
  $$values ('a0000000-0000-0000-0000-0000000000a2'::uuid, '새A'), ('a0000000-0000-0000-0000-0000000000a3'::uuid, '새B')$$, '재편성: 리더의 담당 목장이 본인 목장으로 바뀐다');
select is((select count(*)::int from students_recorded_elsewhere('2026-12-13',
  array['b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b4']::uuid[])), 0, '재편성 뒤 임원: 옛 목장 기록도 수정 가능');
select results_eq($$with u as (update attendance set status = '지각' where date = '2026-12-13'
  and student_id = 'b0000000-0000-0000-0000-0000000000b4' returning 1) select count(*)::int from u$$, array[1], '재편성 뒤 임원: 옛 목장 기록 수정');

-- ===== 재편성 뒤 리더1 =====
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select results_eq($$select id from students where class_id in (select id from classes where name = '새A') order by id$$,
  array['b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b4']::uuid[], '재편성 뒤 리더: 새 목장 청년 조회');
select is((select count(*)::int from students where id = 'b0000000-0000-0000-0000-0000000000b3'), 0, '재편성 뒤 리더: 옛 목장 청년은 0행');
select is((select count(*)::int from attendance where date = '2026-12-13' and student_id in
  ('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b2', 'b0000000-0000-0000-0000-0000000000b3', 'b0000000-0000-0000-0000-0000000000b4')), 0, '재편성 뒤 리더: 옛 기록 0행');
select results_eq($$select id from students_recorded_elsewhere('2026-12-13',
  array['b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b4', 'b0000000-0000-0000-0000-0000000000b3']::uuid[]) id order by 1$$,
  array['b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b4']::uuid[], '재편성 뒤 리더: 옛 기록이 있는 청년은 읽기 전용 대상(볼 수 없는 청년은 제외)');
select throws_ok($$insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
  select '2026-12-13', class_id, id, '결석', auth.uid(), auth.uid() from students where id = 'b0000000-0000-0000-0000-0000000000b4'
  on conflict (date, student_id) do update set status = excluded.status$$, '42501', null, '재편성 뒤 리더: 옛 기록을 덮어쓰는 upsert는 RLS가 거부');
select lives_ok($$insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
  select '2026-12-27', class_id, id, '출석', auth.uid(), auth.uid() from students where id = 'b0000000-0000-0000-0000-0000000000b4'$$, '재편성 뒤 리더: 새 목장 출석 입력');

-- ===== 두 번째 재편성: 새가족을 새 목장으로 옮긴다 =====
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$select reorganize_classes('d0000000-0000-0000-0000-0000000000d1', '[{"name":"새C","student_ids":[
  "b0000000-0000-0000-0000-0000000000b1","b0000000-0000-0000-0000-0000000000b2","b0000000-0000-0000-0000-0000000000b3",
  "b0000000-0000-0000-0000-0000000000b4","b0000000-0000-0000-0000-0000000000b5"]}]')$$, '재편성: 새가족을 새 목장으로 옮긴다');
select is((select c.name from students s join classes c on c.id = s.class_id where s.id = 'b0000000-0000-0000-0000-0000000000b5'), '새C', '재편성: 새가족이 새 목장에 속한다');
reset role;

-- 기존 부서의 기본값은 이 기능이 없을 때와 같다.
select results_eq($$select show_teacher_attendance, term_preset, age_display from departments where id = 'd0000000-0000-0000-0000-0000000000d2'$$,
  $$values (true, 'school', 'grade')$$, '새 설정의 기본값: 교사 출석 탭 표시·학교형 용어·학년');

select * from finish();
rollback;
