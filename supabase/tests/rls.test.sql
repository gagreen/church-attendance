-- 역할별 RLS 기대값 검증 (pgTAP). 실행: `supabase test db` — 로컬 DB 전용, 시드(supabase/seed.sql) 적용 상태를 전제한다.
-- 전체를 한 트랜잭션으로 돌리고 rollback하므로 시드 데이터는 바뀌지 않는다.
--
-- 시드 계정 auth uid / 소속 id
--   관리자   ...101  교회 관리자, 청소년부 admin(소속 ...401)
--   김교사   ...102  청소년부 teacher 1·2반(...402) + 초등부 teacher 사랑반(...412)
--   이교사   ...103  청소년부 teacher 3·4반(...403)
--   박교사   ...104  청소년부 teacher 5·6반(...404)
--   최목사   ...105  청소년부 pastor(...405)
--   정부장   ...106  초등부 admin(...416)
--   신규     ...107  배정 대기(소속 없음)
--   한교사   ...108  teachers 행 없음. 청소년부 사전 등록(...408, pending@example.com)
--   강교사   (계정 없음) 초등부 사전 등록(...419, 이메일 없음)
-- 학생: 청소년부 20명(1·2반 4명씩, 3~6반 3명씩), 초등부 5명(사랑반 3명, 믿음반 2명)
-- 사용자 전환: set local role authenticated + request.jwt.claims(sub). 되돌릴 때는 reset role(postgres).

begin;
create extension if not exists pgtap with schema extensions;
select plan(270);

-- 픽스처(postgres 권한): 학생 25명 전원의 출석 1건씩, 청소년부 1반·초등부 사랑반 주간 총평 1건씩
insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
select date '2026-12-13', class_id, id, '출석', '11111111-1111-1111-1111-111111111101', '11111111-1111-1111-1111-111111111101'
from students;

insert into class_weekly_reviews (id, week_start, class_id, body, recorded_by, last_modified_by) values
  ('33333333-3333-3333-3333-333333333301', date '2026-12-13', '22222222-2222-2222-2222-222222222201', '총평',
   '11111111-1111-1111-1111-111111111102', '11111111-1111-1111-1111-111111111102'),
  ('33333333-3333-3333-3333-333333333307', date '2026-12-13', '22222222-2222-2222-2222-222222222207', '총평',
   '11111111-1111-1111-1111-111111111102', '11111111-1111-1111-1111-111111111102');

select set_config('test.youth_dept', (select id::text from departments where name = '청소년부'), true);

-- ===== 관리자 비밀번호 재설정 판정(can_reset_password) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is(can_reset_password('11111111-1111-1111-1111-111111111103'), true, '재설정: 교회 관리자 → 교사 가능');
select is(can_reset_password('11111111-1111-1111-1111-111111111101'), false, '재설정: 본인은 불가');
select is(can_reset_password('11111111-1111-1111-1111-111111111107'), true, '재설정: 교회 관리자 → 배정 대기 계정 가능');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select is(can_reset_password('11111111-1111-1111-1111-111111111107'), false, '재설정: 부서 관리자 → 배정 대기 계정 불가');
select is(can_reset_password('11111111-1111-1111-1111-111111111102'), false, '재설정: 부서 관리자 → 한쪽 부서만 관리하는 겸임 교사 불가');
select is(can_reset_password('11111111-1111-1111-1111-111111111101'), false, '재설정: 부서 관리자 → 교회 관리자 불가');
select is(can_reset_password('11111111-1111-1111-1111-111111111103'), false, '재설정: 부서 관리자 → 다른 부서 교사 불가');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select is(can_reset_password('11111111-1111-1111-1111-111111111103'), false, '재설정: 교사는 불가');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
select is(can_reset_password('11111111-1111-1111-1111-111111111103'), false, '재설정: 목사님은 불가');
reset role;

-- 픽스처: 정부장(...106)을 교회 관리자로, 신규(...107)를 초등부 교사로. 블록 끝에서 되돌린다.
select set_config('request.jwt.claims', '', true);
update teachers set is_church_admin = true where id = '11111111-1111-1111-1111-111111111106';
insert into teacher_departments (id, department_id, teacher_id, name, role) values
  ('44444444-4444-4444-4444-444444444497', '66666666-6666-6666-6666-666666666602', '11111111-1111-1111-1111-111111111107', '신규', 'teacher');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is(can_reset_password('11111111-1111-1111-1111-111111111106'), true, '재설정: 교회 관리자 → 다른 교회 관리자 가능');
reset role;
select set_config('request.jwt.claims', '', true);
update teachers set is_church_admin = false where id = '11111111-1111-1111-1111-111111111106';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select is(can_reset_password('11111111-1111-1111-1111-111111111107'), true, '재설정: 부서 관리자 → 자기 부서에만 소속된 교사 가능');
reset role;
update teacher_departments set role = 'admin' where id = '44444444-4444-4444-4444-444444444497';
set local role authenticated;
select is(can_reset_password('11111111-1111-1111-1111-111111111107'), false, '재설정: 부서 관리자 → 관리자 소속이 있는 계정 불가');
reset role;
update teacher_departments set role = 'teacher' where id = '44444444-4444-4444-4444-444444444497';
update teachers set is_active = false where id = '11111111-1111-1111-1111-111111111107';
set local role authenticated;
select is(can_reset_password('11111111-1111-1111-1111-111111111107'), false, '재설정: 부서 관리자 → 차단 계정 불가');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is(can_reset_password('11111111-1111-1111-1111-111111111107'), false, '재설정: 교회 관리자 → 차단 계정 불가');
reset role;
select set_config('request.jwt.claims', '', true);
update teachers set is_active = true where id = '11111111-1111-1111-1111-111111111107';
delete from teacher_departments where id = '44444444-4444-4444-4444-444444444497';

-- ===== 관리자(교회 관리자) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);

select is((select count(*) from students), 25::bigint, '교회 관리자: 모든 부서 학생 조회');
select is((select count(*) from attendance), 25::bigint, '교회 관리자: 모든 부서 출석 조회');
select is((select count(*) from teachers), 7::bigint, '교회 관리자: 모든 사용자 조회');
select lives_ok(
  $$ insert into teacher_attendance (date, member_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '44444444-4444-4444-4444-444444444404', '출석', auth.uid(), auth.uid()) $$,
  '교회 관리자: 교사 출석 입력 가능');
select throws_ok(
  $$ insert into class_review_replies (review_id, body, created_by)
     values ('33333333-3333-3333-3333-333333333301', '답글', auth.uid()) $$,
  '42501', null, '교회 관리자: 총평 답글 작성 불가(목사님 전용)');
update departments set show_late_button = false where name = '청소년부';
reset role;
select is((select show_late_button from departments where name = '청소년부'), false, '관리자: 부서 설정 수정 가능');
update departments set show_late_button = true where name = '청소년부';

-- ===== 목사님(청소년부) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);

select is((select count(*) from students), 20::bigint, '목사님: 소속 부서 학생만 조회');
select is((select count(*) from attendance), 20::bigint, '목사님: 소속 부서 출석만 조회');
select is((select count(*) from teachers), 1::bigint, '목사님: teachers는 본인 행만 조회');
select lives_ok(
  $$ insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
     select '2026-12-27', class_id, id, '출석', auth.uid(), auth.uid() from students limit 1 $$,
  '목사님: 소속 부서 학생 출석 쓰기 가능');
select lives_ok(
  $$ insert into student_notes (student_id, note, created_by) select id, '메모', auth.uid() from students limit 1 $$,
  '목사님: 소속 부서 학생 메모 쓰기 가능');
select lives_ok(
  $$ insert into teacher_attendance (date, member_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '44444444-4444-4444-4444-444444444402', '출석', auth.uid(), auth.uid()) $$,
  '목사님: 교사 출석 입력 가능');
select lives_ok(
  $$ insert into class_review_replies (review_id, body, created_by)
     values ('33333333-3333-3333-3333-333333333301', '답글', auth.uid()) $$,
  '목사님: 본인 명의 총평 답글 작성 가능');
select throws_ok(
  $$ insert into class_review_replies (review_id, body, created_by)
     values ('33333333-3333-3333-3333-333333333301', '답글', '11111111-1111-1111-1111-111111111101') $$,
  '42501', null, '목사님: 다른 사람 명의 답글 작성 불가');
select throws_ok(
  $$ insert into class_review_replies (review_id, body, created_by)
     values ('33333333-3333-3333-3333-333333333307', '답글', auth.uid()) $$,
  '42501', null, '목사님: 다른 부서 총평에 답글 불가');
update students set name = name || '!';
update departments set show_late_button = false;
reset role;
select is((select count(*) from students where name like '%!'), 0::bigint, '목사님: 학생 마스터 수정 불가');
select is((select show_late_button from departments where name = '청소년부'), true, '목사님: 부서 설정 수정 불가');

-- ===== 교사(김교사, 청소년부+초등부 겸임), 전체 보기 on =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);

select is((select count(*) from students), 25::bigint, '겸임 교사(전체 보기 on): 두 부서 학생 조회');
select is((select count(*) from teachers), 1::bigint, '교사: teachers는 본인 행만 조회');
select is((select count(*) from teacher_departments), 2::bigint, '교사: 소속은 본인 행만 조회');
select lives_ok(
  $$ insert into teacher_attendance (date, member_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '44444444-4444-4444-4444-444444444403', '출석', auth.uid(), auth.uid()) $$,
  '교사: 다른 교사 출석 대리 입력 가능');
select throws_ok(
  $$ insert into teacher_attendance (date, member_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '44444444-4444-4444-4444-444444444401', '출석', auth.uid(), auth.uid()) $$,
  '42501', null, '교사: 관리자 소속은 교사 출석 대상이 아님');
select lives_ok(
  $$ insert into teacher_attendance (date, member_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '44444444-4444-4444-4444-444444444408', '출석', auth.uid(), auth.uid()) $$,
  '교사: 로그인 전(사전 등록) 교사 출석 입력 가능');
select lives_ok(
  $$ insert into teacher_attendance (date, member_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '44444444-4444-4444-4444-444444444419', '출석', auth.uid(), auth.uid()) $$,
  '겸임 교사: 다른 소속 부서(초등부) 교사 출석 입력 가능');
select throws_ok(
  $$ insert into class_review_replies (review_id, body, created_by)
     values ('33333333-3333-3333-3333-333333333301', '답글', auth.uid()) $$,
  '42501', null, '교사: 총평 답글 작성 불가');
update departments set show_late_button = false;
reset role;
select is((select count(*) from departments where not show_late_button), 0::bigint, '교사: 부서 설정 수정 불가');

-- ===== 청소년부만 전체 보기 off → 청소년부는 담당 반만, 초등부는 그대로 =====
update departments set teachers_can_view_all = false where name = '청소년부';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);

select is((select count(*) from students), 13::bigint, '겸임 교사: 청소년부 담당 반(8) + 초등부 전체(5)');
select lives_ok(
  $$ insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
     select '2026-12-20', class_id, id, '출석', auth.uid(), auth.uid() from students
     where class_id = '22222222-2222-2222-2222-222222222201' limit 1 $$,
  '교사(전체 보기 off): 담당 반 출석 입력 가능');
reset role;

-- 담당 외 반 학생은 교사 세션에서 보이지 않으므로 학생 id를 postgres로 먼저 구해 둔다.
select set_config('test.class3_student', (select id::text from students where class_id = '22222222-2222-2222-2222-222222222203' limit 1), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select throws_ok(
  $$ insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
     values ('2026-12-20', '22222222-2222-2222-2222-222222222203', current_setting('test.class3_student')::uuid,
             '출석', auth.uid(), auth.uid()) $$,
  '42501', null, '교사(전체 보기 off): 담당 외 반 출석 입력 불가');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}', true);
select is((select count(*) from students), 6::bigint, '교사(전체 보기 off): 이교사는 3·4반만');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is((select count(*) from students), 25::bigint, '교회 관리자(전체 보기 off): 전체 조회');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
-- 22 = 픽스처 20건 + 목사님 1건 + 김교사 1건(청소년부)
select is((select count(*) from attendance), 22::bigint, '목사님(전체 보기 off): 소속 부서 출석 전체 조회');
reset role;
update departments set teachers_can_view_all = true where name = '청소년부';

-- ===== 배정 대기 사용자(신규) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111107","role":"authenticated"}', true);

select is((select count(*) from students), 0::bigint, '배정 대기: 학생 0행');
select is((select count(*) from attendance), 0::bigint, '배정 대기: 출석 0행');
select is((select count(*) from classes), 0::bigint, '배정 대기: 반 0행');
select is((select count(*) from departments), 0::bigint, '배정 대기: 부서 0행');
select is((select count(*) from teacher_attendance), 0::bigint, '배정 대기: 교사 출석 0행');
select is((select count(*) from teachers), 1::bigint, '배정 대기: 본인 행만');
select throws_ok($$ select * from list_unassigned_users() $$, '42501', null, '배정 대기: 배정 대기 목록 조회 불가');
select lives_ok($$ select register_self() $$, '배정 대기: register_self 재호출 가능');
reset role;
select is(
  (select is_church_admin from teachers where id = '11111111-1111-1111-1111-111111111107'), false,
  'register_self: 교회 관리자 지정 불가(기본값 고정)');

-- ===== 사전 등록 교사(한교사)의 첫 로그인 =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111108","role":"authenticated"}', true);
select is((select count(*) from students), 0::bigint, '첫 로그인 전: 사전 등록만으로는 권한 없음');
select lives_ok($$ select register_self() $$, '첫 로그인: register_self 호출');
select is((select count(*) from teachers where id = auth.uid()), 1::bigint, '첫 로그인: 계정 행 생성(teachers 컬럼 권한과 무관)');
select is((select count(*) from students), 20::bigint, '첫 로그인: 사전 등록 소속이 연결되어 바로 조회 가능');
select is(
  (select count(*) from teacher_attendance where member_id = '44444444-4444-4444-4444-444444444408'), 1::bigint,
  '첫 로그인: 로그인 전 출석 기록이 그대로 보임');
reset role;
select is(
  (select teacher_id from teacher_departments where id = '44444444-4444-4444-4444-444444444408'),
  '11111111-1111-1111-1111-111111111108'::uuid, '첫 로그인: 소속 teacher_id 연결');

-- ===== 초등부 관리자(정부장) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);

select is((select count(*) from students), 5::bigint, '부서 관리자: 자기 부서 학생만');
select is((select count(*) from list_teacher_names(array['11111111-1111-1111-1111-111111111105'::uuid])), 0::bigint,
  '이름 조회: 볼 수 있는 총평·답글·메모의 작성자가 아니면 제외');
select is((select count(*) from list_teacher_names(array['11111111-1111-1111-1111-111111111102'::uuid])), 1::bigint,
  '이름 조회: 볼 수 있는 총평의 작성자');
select is((select count(*) from teachers), 2::bigint, '부서 관리자: 본인 + 자기 부서 소속 사용자만');
select is((select count(*) from teacher_departments), 3::bigint, '부서 관리자: 자기 부서 소속만');
select throws_ok(
  format($$ insert into classes (name, department_id) values ('침입반', %L) $$, current_setting('test.youth_dept')),
  '42501', null, '부서 관리자: 다른 부서에 반 추가 불가');
select lives_ok(
  $$ insert into classes (name, department_id) values ('소망반', '66666666-6666-6666-6666-666666666602') $$,
  '부서 관리자: 자기 부서에 반 추가 가능');
select is(
  (select add_department_member('66666666-6666-6666-6666-666666666602', '이교사', 'teacher2@example.com', 'teacher')),
  'linked', '이메일 추가: 이미 로그인한 사용자는 바로 연결');
select throws_like(
  $$ select add_department_member('66666666-6666-6666-6666-666666666602', '이교사', 'TEACHER2@example.com', 'teacher') $$,
  '%already_member%', '이메일 추가: 이미 이 부서 소속이면 already_member로 안내');
select is(
  (select add_department_member('66666666-6666-6666-6666-666666666602', '새교사', ' New@Example.com ', 'teacher')),
  'pending', '이메일 추가: 로그인한 적 없는 이메일은 사전 등록(소문자로 저장)');
select throws_ok(
  $$ select add_department_member('66666666-6666-6666-6666-666666666602', '관리후보', '', 'admin') $$,
  'P0001', null, '사전 등록: admin 역할 거부');
select throws_ok(
  format($$ select add_department_member(%L, '침입', '', 'teacher') $$, current_setting('test.youth_dept')),
  '42501', null, '부서 관리자: 다른 부서에 사람 추가 불가');
select is((select count(*) from list_unassigned_users()), 1::bigint, '부서 관리자: 배정 대기 목록 조회(신규 1명)');
select throws_ok(
  $$ delete from teacher_departments where id = '44444444-4444-4444-4444-444444444419' $$,
  '23503', null, '출석 기록이 있는 사전 등록은 삭제 불가');
select throws_ok(
  $$ update teacher_departments set teacher_id = '11111111-1111-1111-1111-111111111107'
     where id = '44444444-4444-4444-4444-444444444419' $$,
  '42501', null, '부서 관리자: teacher_id 직접 수정 불가(연결 함수로만)');
select lives_ok(
  $$ select link_pending_member('44444444-4444-4444-4444-444444444419', '11111111-1111-1111-1111-111111111107') $$,
  '수동 연결: 배정 대기 사용자를 사전 등록 소속에 연결');
select throws_ok(
  $$ select link_pending_member(
       (select id from teacher_departments where email = 'new@example.com'), '11111111-1111-1111-1111-111111111107') $$,
  'P0001', null, '수동 연결: 이미 그 부서에 연결된 사용자는 거부');
select lives_ok(
  $$ delete from teacher_departments where email = 'new@example.com' $$,
  '출석 기록 없는 사전 등록은 삭제 가능');
update departments set show_late_button = false where name = '청소년부';
reset role;
select is((select show_late_button from departments where name = '청소년부'), true, '부서 관리자: 다른 부서 설정 수정 불가');
select is((select count(*) from teacher_departments where email = 'new@example.com'), 0::bigint, '사전 등록 삭제 반영');

-- 수동 연결 후 신규는 초등부 교사로 들어온다
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111107","role":"authenticated"}', true);
select is((select count(*) from students), 5::bigint, '수동 연결 후: 초등부 학생 조회');
reset role;

-- ===== 소속 비활성화·계정 차단 =====
-- 김교사의 초등부 소속을 끄면 초등부 권한만 사라지고 담당 반 매핑은 남는다. 다시 켜면 그대로 돌아온다.
update teacher_departments set is_active = false where id = '44444444-4444-4444-4444-444444444412';
select is(
  (select count(*) from teacher_classes where teacher_id = '11111111-1111-1111-1111-111111111102'), 3::bigint,
  '소속 비활성화: 담당 반 매핑 보존');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select is((select count(*) from students), 20::bigint, '겸임 교사: 초등부 비활성화 후 청소년부만');
reset role;
update teacher_departments set is_active = true where id = '44444444-4444-4444-4444-444444444412';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select is((select count(*) from students), 25::bigint, '소속 재활성화: 초등부 권한 복구');
reset role;

update teachers set is_active = false where id = '11111111-1111-1111-1111-111111111104';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}', true);
select is((select count(*) from students), 0::bigint, '차단된 계정: 소속이 있어도 0행');
select is((select count(*) from teacher_departments), 0::bigint, '차단된 계정: 본인 소속도 0행');
select is((select count(*) from teacher_classes), 0::bigint, '차단된 계정: 본인 담당 반도 0행');
select is((select count(*) from teachers), 1::bigint, '차단된 계정: teachers 본인 행은 조회(차단 안내용)');
reset role;
insert into student_notes (student_id, note, created_by)
select id, '차단 전 메모', '11111111-1111-1111-1111-111111111104' from students where class_id = '22222222-2222-2222-2222-222222222205' limit 1;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is((select count(*) from list_teacher_names(array['11111111-1111-1111-1111-111111111104'::uuid])), 1::bigint,
  '이름 조회: 차단된 작성자도 볼 수 있는 기록이면 이름 표시');
reset role;

-- ===== 이메일 소유권 =====
-- 연결은 지금의 확인된 Auth 이메일과 활성 계정 기준. teachers.email(첫 로그인 값)은 쓰지 않는다.
select set_config('request.jwt.claims', '', true);
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111109', 'authenticated', 'authenticated',
   'unconfirmed@example.com', null, '{"name":"미확인"}'),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111110', 'authenticated', 'authenticated',
   'blocked@example.com', now(), '{"name":"차단"}'),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated',
   'changed-old@example.com', now(), '{"name":"변경"}');
insert into teachers (id, email, name, is_active) values
  ('11111111-1111-1111-1111-111111111110', 'blocked@example.com', '차단', false),
  ('11111111-1111-1111-1111-111111111111', 'changed-old@example.com', '변경', true);
update auth.users set email = 'changed-new@example.com' where id = '11111111-1111-1111-1111-111111111111';
insert into teacher_departments (department_id, name, email, role) values
  (current_setting('test.youth_dept')::uuid, '미확인', 'unconfirmed@example.com', 'teacher'),
  (current_setting('test.youth_dept')::uuid, '차단', 'blocked@example.com', 'teacher');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111109","role":"authenticated"}', true);
select throws_ok($$ select register_self() $$, '42501', null, '이메일 미확인 계정: register_self 거부');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111110","role":"authenticated"}', true);
select lives_ok($$ select register_self() $$, '차단된 계정: register_self 호출은 통과');
reset role;
select is(
  (select teacher_id from teacher_departments where email = 'blocked@example.com'), null::uuid,
  '차단된 계정: 사전 등록에 자동 연결 안 됨');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is(
  (select add_department_member(current_setting('test.youth_dept')::uuid, '변경', 'changed-old@example.com', 'teacher')),
  'pending', '이메일 추가: 바뀌기 전 이메일로는 연결 안 됨');
select is(
  (select add_department_member('66666666-6666-6666-6666-666666666602', '변경', 'changed-new@example.com', 'teacher')),
  'linked', '이메일 추가: 지금의 확인된 Auth 이메일로 연결');
select is(
  (select add_department_member('66666666-6666-6666-6666-666666666602', '차단', 'blocked@example.com', 'teacher')),
  'pending', '이메일 추가: 차단된 계정은 연결 안 됨');
reset role;

-- ===== 배정 대기 사용자를 id로 추가 =====
-- 첫 로그인 뒤 Auth 이메일이 바뀐 계정도 목록에는 현재 이메일이 보이고, 배정은 사용자 id로 해서 사전 등록이 생기지 않는다.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111112', 'authenticated', 'authenticated',
   'assign-new1@example.com', now(), '{"name":"배정목사"}'),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111113', 'authenticated', 'authenticated',
   'assign-new2@example.com', now(), '{"name":"배정교사"}');
insert into teachers (id, email, name) values
  ('11111111-1111-1111-1111-111111111112', 'assign-old1@example.com', '배정목사'),
  ('11111111-1111-1111-1111-111111111113', 'assign-old2@example.com', '배정교사');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is(
  (select email from list_unassigned_users() where id = '11111111-1111-1111-1111-111111111112'),
  'assign-new1@example.com', '배정 대기 목록: 현재 확인된 Auth 이메일 표시');
select lives_ok(
  format($$ select assign_unassigned_user(%L, '11111111-1111-1111-1111-111111111112', 'pastor') $$, current_setting('test.youth_dept')),
  '배정 대기 추가: 이메일이 바뀐 계정을 목사님으로 배정');
select lives_ok(
  format($$ select assign_unassigned_user(%L, '11111111-1111-1111-1111-111111111113', 'teacher') $$, current_setting('test.youth_dept')),
  '배정 대기 추가: 이메일이 바뀐 계정을 교사로 배정');
select throws_ok(
  $$ select assign_unassigned_user('66666666-6666-6666-6666-666666666602', '11111111-1111-1111-1111-111111111112', 'teacher') $$,
  'P0001', null, '배정 대기 추가: 이미 배정된 사용자는 거부');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select throws_ok(
  format($$ select assign_unassigned_user(%L, '11111111-1111-1111-1111-111111111107', 'teacher') $$, current_setting('test.youth_dept')),
  '42501', null, '배정 대기 추가: 다른 부서에는 배정 불가');
reset role;
select is(
  (select count(*) from teacher_departments where teacher_id is null and email like 'assign-%'), 0::bigint,
  '배정 대기 추가: 사전 등록 행이 생기지 않음');
select is(
  (select role from teacher_departments
   where teacher_id = '11111111-1111-1111-1111-111111111112' and department_id = current_setting('test.youth_dept')::uuid),
  'pastor', '배정 대기 추가: 계정에 연결된 목사님 소속');

-- ===== 정책 전용 헬퍼는 API 비노출 스키마 =====
select hasnt_function('public', 'class_dept', array['uuid'], '정책 전용 헬퍼는 public에 없음');
select has_function('private', 'class_dept', array['uuid'], '정책 전용 헬퍼는 private 스키마');

-- ===== 출석의 반·학생 관계 =====
select set_config('test.moved_student',
  (select student_id::text from attendance where class_id = '22222222-2222-2222-2222-222222222201' and date = '2026-12-13' limit 1), true);
select throws_ok(
  $$ insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
     values ('2027-01-03', '22222222-2222-2222-2222-222222222207', current_setting('test.moved_student')::uuid, '출석',
             '11111111-1111-1111-1111-111111111101', '11111111-1111-1111-1111-111111111101') $$,
  '23514', null, '새 출석은 학생의 현재 반이어야 함');
update students set class_id = '22222222-2222-2222-2222-222222222202' where id = current_setting('test.moved_student')::uuid;
select lives_ok(
  $$ insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '22222222-2222-2222-2222-222222222202', current_setting('test.moved_student')::uuid, '결석',
             '11111111-1111-1111-1111-111111111101', '11111111-1111-1111-1111-111111111101')
     on conflict (date, student_id) do update set status = excluded.status, class_id = excluded.class_id $$,
  '반 이동 후 이전 기록 upsert(현재 반으로 보냄) 가능');
update attendance set class_id = '22222222-2222-2222-2222-222222222203'
where date = '2026-12-13' and student_id = current_setting('test.moved_student')::uuid;
select is(
  (select class_id from attendance where date = '2026-12-13' and student_id = current_setting('test.moved_student')::uuid),
  '22222222-2222-2222-2222-222222222201'::uuid, '기존 출석의 당시 반은 upsert·update로 바뀌지 않음');
select is(
  (select status from attendance where date = '2026-12-13' and student_id = current_setting('test.moved_student')::uuid),
  '결석', '반 이동 전 기록의 상태는 수정됨');

-- ===== 부서 비활성화 =====
-- 비활성 부서의 소속은 권한이 없고, 교회 관리자 권한은 부서 활성 여부와 무관하다.
select set_config('request.jwt.claims', '', true); -- 직전 사용자(차단된 계정) 클레임이 남아 있으면 부서 보호 트리거가 막는다
update departments set is_active = false where name = '초등부';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select is((select count(*) from students), 0::bigint, '비활성 부서 관리자: 학생 조회 0행');
select is((select count(*) from departments), 0::bigint, '비활성 부서 관리자: 부서 조회 0행');
update departments set is_active = true where name = '초등부';
reset role;
select is((select is_active from departments where name = '초등부'), false, '비활성 부서 관리자: 부서 재활성화 불가');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is((select count(*) from students), 25::bigint, '교회 관리자: 비활성 부서 학생도 조회');
select ok(
  exists (select 1 from list_unassigned_users() where id = '11111111-1111-1111-1111-111111111106'),
  '비활성 부서에만 소속된 사용자는 배정 대기');
update departments set is_active = true where name = '초등부';
reset role;
select is((select is_active from departments where name = '초등부'), true, '교회 관리자: 비활성 부서 재활성화 가능');

-- ===== 학생 추가 개인정보·일괄 등록 =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select lives_ok(
  $$ insert into students (name, class_id, birth_date, enrolled_date, school, guardian_name, guardian_relation,
                           infant_baptism, catechumen, baptism)
     values ('일괄등록', '22222222-2222-2222-2222-222222222207', '2015-10-11', '2026-12-01', '학교', '보호자', '모',
             true, false, null) $$,
  '개인정보: 부서 관리자는 자기 부서 학생을 추가 정보와 함께 등록');
select results_eq(
  $$ update students set enrolled_date = '2026-12-02', school = '새학교', guardian_name = 'ㄱ', guardian_relation = '부',
       infant_baptism = false, catechumen = true, baptism = true
     where name = '일괄등록' returning school, enrolled_date $$,
  $$ values ('새학교', date '2026-12-02') $$, '개인정보: 부서 관리자는 추가 정보·등록일 수정');
select throws_ok(
  $$ insert into students (name, class_id) values ('침범', '22222222-2222-2222-2222-222222222201') $$,
  '42501', null, '일괄 등록: 다른 부서 반에는 등록 불가');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select is((select school from students where name = '일괄등록'), '새학교', '개인정보: 그 반을 볼 수 있는 교사는 조회');
select is_empty(
  $$ update students set school = '바꿈' where name = '일괄등록' returning id $$, '개인정보: 교사는 수정 불가');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
select is_empty(
  $$ select school from students where name = '일괄등록' $$, '개인정보: 다른 부서 목사님은 조회 불가');
reset role;
delete from students where name = '일괄등록';

-- ===== 전화번호(student_contacts)·다른 반 전화번호 보기 설정 =====
-- 1반 학생의 번호를 담당 교사(김교사)·다른 반 교사(이교사)로, 새가족 반 학생의 번호를 이교사로 조회한다.
select set_config('test.contact_student',
  (select id::text from students where class_id = '22222222-2222-2222-2222-222222222201' order by name limit 1), true);
insert into students (name, class_id)
select '새가족번호', id from classes where department_id = current_setting('test.youth_dept')::uuid and is_newcomer;
select set_config('test.contact_newcomer', (select id::text from students where name = '새가족번호'), true);
insert into student_contacts (student_id, phone) values (current_setting('test.contact_newcomer')::uuid, '020');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select results_eq(
  $$ insert into student_contacts (student_id, phone) values (current_setting('test.contact_student')::uuid, '010')
     on conflict (student_id) do update set student_id = excluded.student_id, phone = excluded.phone returning phone $$,
  $$ values ('010') $$, '전화번호: 관리자 등록');
select results_eq(
  $$ insert into student_contacts (student_id, guardian_phone) values (current_setting('test.contact_student')::uuid, '011')
     on conflict (student_id) do update set student_id = excluded.student_id, guardian_phone = excluded.guardian_phone
     returning phone, guardian_phone $$,
  $$ values ('010', '011') $$, '전화번호: 관리자 upsert는 보내지 않은 컬럼을 유지');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}', true);
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_student')::uuid), 1::bigint,
  '전화번호(설정 켜짐): 다른 반 교사 조회');
select is_empty(
  $$ update student_contacts set phone = '012' returning student_id $$, '전화번호: 교사는 수정 불가');
select throws_ok(
  $$ insert into student_contacts (student_id, phone)
     select id, '012' from students where class_id = '22222222-2222-2222-2222-222222222203' limit 1 $$,
  '42501', null, '전화번호: 교사는 담당 반 학생도 등록 불가');
select throws_ok(
  $$ delete from student_contacts $$, '42501', null, '전화번호: 삭제 권한 없음');
update departments set teachers_can_view_other_phones = false;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
update departments set teachers_can_view_other_phones = false;
select is_empty(
  $$ update student_contacts set phone = '012' returning student_id $$, '전화번호: 목사님은 수정 불가');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select is((select count(*) from student_contacts), 0::bigint, '전화번호: 다른 부서 관리자는 0건');
select throws_ok(
  $$ insert into student_contacts (student_id, phone) values (current_setting('test.contact_student')::uuid, '012') $$,
  '42501', null, '전화번호: 다른 부서 관리자는 등록 불가');
update departments set teachers_can_view_other_phones = false;
reset role;
select is(
  (select array_agg(id) from departments where not teachers_can_view_other_phones),
  array['66666666-6666-6666-6666-666666666602'::uuid], '전화번호 설정: 부서 관리자만 자기 부서를 수정(교사·목사님은 0건)');
update departments set teachers_can_view_other_phones = true;
reset role;
update departments set teachers_can_view_all = true, teachers_can_view_other_phones = false where id = current_setting('test.youth_dept')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}', true);
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_student')::uuid), 0::bigint,
  '전화번호(설정 꺼짐): 다른 반 교사는 0건');
select is((select count(*) from students where id = current_setting('test.contact_student')::uuid), 1::bigint,
  '전화번호(설정 꺼짐): 다른 반 교사에게 학생 행은 계속 보임');
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_newcomer')::uuid), 1::bigint,
  '전화번호(설정 꺼짐): 새가족 반은 담당이 아니어도 조회');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_student')::uuid), 1::bigint,
  '전화번호(설정 꺼짐): 담당 반 교사 조회');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_student')::uuid), 1::bigint,
  '전화번호(설정 꺼짐): 관리자 조회');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_student')::uuid), 1::bigint,
  '전화번호(설정 꺼짐): 목사님 조회');
reset role;
update departments set teachers_can_view_all = false, teachers_can_view_other_phones = true where id = current_setting('test.youth_dept')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}', true);
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_student')::uuid), 0::bigint,
  '전화번호(전체보기 꺼짐·설정 켜짐): 다른 반 교사는 0건');
select is(can_view_contacts('22222222-2222-2222-2222-222222222201'), false, '전화번호(전체보기 꺼짐·설정 켜짐): 판정 함수도 false');
reset role;
update departments set teachers_can_view_all = false, teachers_can_view_other_phones = false where id = current_setting('test.youth_dept')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}', true);
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_newcomer')::uuid), 1::bigint,
  '전화번호(둘 다 꺼짐): 새가족 반은 그 부서 교사 조회');

-- 다른 부서: 초등부 학생의 번호는 청소년부에만 속한 교사·목사님에게 0건
-- 앞 블록에서 이교사가 초등부에도 배정됐으므로 그 소속을 잠시 끈다.
reset role;
update teacher_departments set is_active = false
where teacher_id = '11111111-1111-1111-1111-111111111103' and department_id = '66666666-6666-6666-6666-666666666602';
update departments set teachers_can_view_all = true, teachers_can_view_other_phones = true;
insert into students (name, class_id)
select '초등새가족번호', id from classes where department_id = '66666666-6666-6666-6666-666666666602' and is_newcomer;
insert into student_contacts (student_id, phone) select id, '030' from students where name = '초등새가족번호';
select set_config('test.contact_elem', (select id::text from students where name = '초등새가족번호'), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}', true);
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_elem')::uuid), 0::bigint,
  '전화번호: 다른 부서 새가족 반은 교사 0건');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
select is((select count(*) from student_contacts where student_id = current_setting('test.contact_elem')::uuid), 0::bigint,
  '전화번호: 다른 부서 목사님은 0건');
reset role;
select ok(
  not has_table_privilege('anon', 'student_contacts', 'select')
  and not has_function_privilege('anon', 'can_view_contacts(uuid)', 'execute'), '전화번호: anon 조회·판정 함수 실행 불가');
update teacher_departments set is_active = true
where teacher_id = '11111111-1111-1111-1111-111111111103' and department_id = '66666666-6666-6666-6666-666666666602';
delete from students where name in ('새가족번호', '초등새가족번호');
select is((select count(*) from student_contacts), 1::bigint, '전화번호: 학생을 지우면 함께 지워짐');

-- ===== 부서 간 학생 이동 =====
-- 출발(using)·도착(with check) 반 모두 그 부서 관리자여야 한다. 과거 출석은 당시 반에 남고 메모는 학생을 따라간다.
select set_config('test.moving_student',
  (select id::text from students where class_id = '22222222-2222-2222-2222-222222222207' order by name limit 1), true);
insert into student_notes (student_id, note, created_by)
values (current_setting('test.moving_student')::uuid, '이동 전 메모', '11111111-1111-1111-1111-111111111106');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select throws_ok(
  format($$ update students set class_id = '22222222-2222-2222-2222-222222222201' where id = %L $$,
         current_setting('test.moving_student')),
  '42501', null, '학생 이동: 출발 부서 관리자만이면 다른 부서 반으로 이동 불가');

-- 양쪽 부서 교사(김교사)는 학생 쓰기 권한이 없어 using에서 걸러진다(0행 수정).
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
update students set class_id = '22222222-2222-2222-2222-222222222201' where id = current_setting('test.moving_student')::uuid;
reset role;
select is(
  (select class_id::text from students where id = current_setting('test.moving_student')::uuid),
  '22222222-2222-2222-2222-222222222207', '학생 이동: 양쪽 부서 교사는 이동 불가');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select lives_ok(
  format($$ update students set class_id = '22222222-2222-2222-2222-222222222201' where id = %L $$,
         current_setting('test.moving_student')),
  '학생 이동: 양쪽 부서 관리자(교회 관리자)는 이동 가능');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
select is(
  (select count(*) from student_notes where student_id = current_setting('test.moving_student')::uuid), 1::bigint,
  '학생 이동: 메모는 학생을 따라 도착 부서(청소년부 목사님)에서 보임');
select is(
  (select count(*) from attendance where student_id = current_setting('test.moving_student')::uuid), 0::bigint,
  '학생 이동: 이전 출석은 당시 반(초등부)에 남아 도착 부서에서 안 보임');

-- 도착 부서 전담 교사(박교사 — 이교사는 앞에서 초등부에 겸임 추가됨, 박교사는 앞에서 차단돼 다시 켠다)는 이전 부서 기록을
-- 못 보지만, 같은 날짜에 이전 부서 기록이 있다는 사실(학생 id)만 알 수 있다.
reset role;
update teachers set is_active = true where id = '11111111-1111-1111-1111-111111111104';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}', true);
select is(
  (select count(*) from attendance
   where student_id = current_setting('test.moving_student')::uuid and date = '2026-12-13'), 0::bigint,
  '이동 학생: 도착 부서 전담 교사는 이전 부서 출석을 못 봄');
select results_eq(
  format($$ select * from students_recorded_elsewhere('2026-12-13', array[%L::uuid, %L::uuid]) $$,
         current_setting('test.moving_student'),
         (select id::text from students where class_id = '22222222-2222-2222-2222-222222222202' order by name limit 1)),
  format($$ values (%L::uuid) $$, current_setting('test.moving_student')),
  '이전 부서 기록 판정: 도착 부서 교사에게 이동 학생 id만(같은 부서 학생 제외)');
select is_empty(
  $$ select * from students_recorded_elsewhere('2026-12-20', (select array_agg(id) from students)) $$,
  '이전 부서 기록 판정: 그 날짜에 기록이 없으면 빈 결과');

-- 접근할 수 없는 학생(현재 반이 다른 부서)은 판정 대상에서 빠진다.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select is_empty(
  format($$ select * from students_recorded_elsewhere('2026-12-13', array[%L::uuid]) $$, current_setting('test.moving_student')),
  '이전 부서 기록 판정: 현재 반에 접근할 수 없는 학생은 제외(초등부 관리자)');
reset role;
select is(
  (select class_id::text from attendance where student_id = current_setting('test.moving_student')::uuid),
  '22222222-2222-2222-2222-222222222207', '학생 이동: 이전 출석의 class_id 유지');
select ok(
  not has_function_privilege('anon', 'students_recorded_elsewhere(date, uuid[])', 'execute'),
  '이전 부서 기록 판정: anon 실행 불가');

-- ===== 부서 관리·계정 관리(교회 관리자 전용) =====
-- 부서 생성·이름·순서·활성, 교회 관리자 지정·계정 차단은 교회 관리자만. 부서 관리자·교사·차단된 교회 관리자는 거부.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select lives_ok($$ select create_department('영아부') $$, '교회 관리자: 부서 생성 가능(create_department)');
select is(
  (select count(*) from classes c join departments d on d.id = c.department_id
   where d.name = '영아부' and c.is_newcomer and c.name = '새가족' and c.is_active), 1::bigint,
  'create_department: 새가족 반이 함께 생김');
select throws_ok(
  $$ insert into departments (name) values ('유치부') $$,
  '42501', null, '교회 관리자: 부서 직접 insert 불가(create_department로만)');
select throws_ok($$ select create_department('  영아부 ') $$, '23505', null, '부서 이름 중복(앞뒤 공백 무시) 거부');
select lives_ok(
  $$ update departments set name = '영아부2', is_active = false where name = '영아부' $$,
  '교회 관리자: 부서 이름·활성 직접 변경 가능');
select throws_ok(
  $$ update departments set sort_order = 11 where name = '영아부2' $$,
  '42501', null, '교회 관리자: sort_order 직접 update 불가(move_department로만)');
select is(
  (select count(*) from departments where name = '영아부2' and not is_active and sort_order = 2), 1::bigint,
  '교회 관리자: 비활성 부서도 조회');
select lives_ok(
  $$ update teachers set is_church_admin = true where id = '11111111-1111-1111-1111-111111111106' $$,
  '교회 관리자: 다른 계정을 교회 관리자로 지정 가능');
select lives_ok(
  $$ update teachers set is_church_admin = false where id = '11111111-1111-1111-1111-111111111106' $$,
  '교회 관리자: 다른 교회 관리자가 있으면 해제 가능');
select throws_ok(
  $$ update teachers set is_church_admin = false where id = '11111111-1111-1111-1111-111111111101' $$,
  'P0001', null, '교회 관리자: 본인이 마지막이면 본인 해제 불가');
select throws_ok(
  $$ update teachers set is_active = false where id = '11111111-1111-1111-1111-111111111101' $$,
  'P0001', 'cannot_block_self', '교회 관리자: 본인 차단 불가');
select throws_ok(
  $$ update teachers set email = 'x@example.com' where id = '11111111-1111-1111-1111-111111111103' $$,
  '42501', null, '교회 관리자: 계정 email 수정 불가(컬럼 권한)');
select throws_ok(
  $$ update teachers set name = '바꾼 이름' where id = '11111111-1111-1111-1111-111111111103' $$,
  '42501', null, '교회 관리자: 계정 name 수정 불가(컬럼 권한)');
select throws_ok(
  $$ update teachers set id = gen_random_uuid() where id = '11111111-1111-1111-1111-111111111103' $$,
  '42501', null, '교회 관리자: 계정 id 수정 불가(컬럼 권한)');
select throws_ok(
  $$ update teachers set created_at = now() where id = '11111111-1111-1111-1111-111111111103' $$,
  '42501', null, '교회 관리자: 계정 created_at 수정 불가(컬럼 권한)');

-- 부서 추가·순서 변경 함수: 순서 잠금 안에서 맨 뒤 순서를 주고, 인접 부서와 자리를 바꾼 뒤 0..n-1로 다시 매긴다.
select lives_ok($$ select create_department('  유치부 ') $$, '교회 관리자: create_department로 부서 추가');
select is((select sort_order from departments where name = '유치부'), 3, 'create_department: 맨 뒤 순서(max + 1)');
select throws_ok($$ select create_department('유치부') $$, '23505', null, 'create_department: 중복 이름 거부');
select throws_ok($$ select create_department('   ') $$, '22023', null, 'create_department: 빈 이름 거부');
select lives_ok(
  $$ select move_department((select id from departments where name = '유치부'), -1) $$,
  '교회 관리자: move_department로 한 칸 위');
select is(
  (select string_agg(name || ':' || sort_order, ',' order by sort_order) from departments),
  '청소년부:0,초등부:1,유치부:2,영아부2:3', 'move_department: 자리 교환 후 0..n-1로 다시 매김');
select throws_ok(
  $$ select move_department((select id from departments where name = '청소년부'), -1) $$,
  'P0001', 'cannot_move', 'move_department: 맨 위에서 위로 불가');
select throws_ok(
  $$ select move_department((select id from departments where name = '청소년부'), 0) $$,
  '22023', null, 'move_department: 잘못된 방향 거부');

-- 부서 관리자(정부장)
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select throws_ok(
  $$ insert into departments (name) values ('유치부') $$,
  '42501', null, '부서 관리자: 부서 생성 불가');
select throws_ok(
  $$ update departments set name = '초등부X' where name = '초등부' $$,
  '42501', null, '부서 관리자: 자기 부서 이름 변경 불가');
select throws_ok(
  $$ update departments set sort_order = 99 where name = '초등부' $$,
  '42501', null, '부서 관리자: 자기 부서 순서 변경 불가');
select throws_ok($$ select create_department('소년부') $$, '42501', null, '부서 관리자: create_department 불가');
select lives_ok(
  $$ update departments set show_late_button = false, age_display = 'months', updated_by = auth.uid() where name = '초등부' $$,
  '부서 관리자: 컬럼 권한 축소 후에도 부서 설정 수정 가능');
select is(
  (select show_late_button::text || age_display from departments where name = '초등부'), 'falsemonths',
  '부서 관리자: 부서 설정 수정 반영');
select throws_ok(
  $$ select move_department('66666666-6666-6666-6666-666666666602', -1) $$,
  '42501', null, '부서 관리자: move_department 불가');
-- 소속 연결(teacher_id·department_id)은 함수로만. 직접 쓰기 권한이 없다. 정상 관리 흐름은 그대로 된다.
select is(
  add_department_member('66666666-6666-6666-6666-666666666602', '권한점검', 'grant-check@example.com', 'teacher'), 'pending',
  '부서 관리자: 사전 등록 가능');
select throws_ok(
  $$ update teacher_departments set teacher_id = '11111111-1111-1111-1111-111111111107'
     where email = 'grant-check@example.com' $$,
  '42501', null, '부서 관리자: 사전 등록 행 teacher_id 직접 변경 불가');
select throws_ok(
  format($$ update teacher_departments set department_id = %L where email = 'grant-check@example.com' $$,
         current_setting('test.youth_dept')),
  '42501', null, '부서 관리자: 소속 department_id 직접 변경 불가');
select throws_ok(
  $$ insert into teacher_departments (department_id, name, role)
     values ('66666666-6666-6666-6666-666666666602', '직접', 'teacher') $$,
  '42501', null, '부서 관리자: 소속 직접 insert 불가');
select is(
  (select coalesce(teacher_id::text, 'null') || ' ' || department_id::text
   from teacher_departments where email = 'grant-check@example.com'),
  'null 66666666-6666-6666-6666-666666666602', '부서 관리자: 사전 등록 행 연결·부서는 바뀌지 않음');
select lives_ok(
  $$ update teacher_departments set name = '권한점검2', email = 'grant-check2@example.com'
     where email = 'grant-check@example.com' $$,
  '부서 관리자: 사전 등록 이름·이메일 수정 가능');
select lives_ok(
  $$ delete from teacher_departments where email = 'grant-check2@example.com' $$,
  '부서 관리자: 사전 등록 삭제 가능');
select lives_ok(
  $$ update teacher_departments set is_active = false where id = '44444444-4444-4444-4444-444444444412' $$,
  '부서 관리자: 소속 비활성화 가능');
select lives_ok(
  $$ update teacher_departments set is_active = true, role = 'pastor' where id = '44444444-4444-4444-4444-444444444412' $$,
  '부서 관리자: 소속 재활성화·역할 변경 가능');
select lives_ok(
  $$ update teacher_departments set role = 'teacher' where id = '44444444-4444-4444-4444-444444444412' $$,
  '부서 관리자: 역할 되돌리기 가능');
select is(
  (select is_active::text || role || coalesce(teacher_id::text, '')
   from teacher_departments where id = '44444444-4444-4444-4444-444444444412'),
  'trueteacher11111111-1111-1111-1111-111111111102', '부서 관리자: 소속 수정 반영(연결은 유지)');
select is(
  (select count(*) from teacher_departments where email like 'grant-check%'), 0::bigint,
  '부서 관리자: 사전 등록 삭제 반영');
select ok(
  not exists (select 1 from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'),
  'anon: public 테이블 권한 없음');
update departments set is_active = true where name = '영아부2';
update teachers set is_church_admin = true where id = '11111111-1111-1111-1111-111111111106';
update teachers set is_active = false where id = '11111111-1111-1111-1111-111111111102';

-- 교사(김교사)
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select throws_ok(
  $$ insert into departments (name) values ('유치부') $$,
  '42501', null, '교사: 부서 생성 불가');
update teachers set is_active = false where id = '11111111-1111-1111-1111-111111111103';
update teachers set is_church_admin = true where id = '11111111-1111-1111-1111-111111111102';
reset role;
select is((select is_active from departments where name = '영아부2'), false, '부서 관리자: 다른 부서 재활성화 불가(0행)');
select is(
  (select count(*) from teachers
   where id in ('11111111-1111-1111-1111-111111111102', '11111111-1111-1111-1111-111111111103', '11111111-1111-1111-1111-111111111106')
     and (is_church_admin or not is_active)), 0::bigint,
  '부서 관리자·교사: 교회 관리자 지정·계정 차단 불가(0행)');

-- 차단된 교회 관리자: 권한을 모두 잃는다.
select set_config('request.jwt.claims', '', true);
update teachers set is_church_admin = true where id = '11111111-1111-1111-1111-111111111106';
update teachers set is_active = false where id = '11111111-1111-1111-1111-111111111106';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select throws_ok(
  $$ insert into departments (name) values ('유치부') $$,
  '42501', null, '차단된 교회 관리자: 부서 생성 불가');
update teachers set is_active = true where id = '11111111-1111-1111-1111-111111111106';
reset role;
select is((select is_active from teachers where id = '11111111-1111-1111-1111-111111111106'), false,
  '차단된 교회 관리자: 본인 차단 해제 불가');
select set_config('request.jwt.claims', '', true);
update teachers set is_active = true, is_church_admin = false where id = '11111111-1111-1111-1111-111111111106';
delete from classes where department_id in (select id from departments where name in ('영아부2', '유치부'));
delete from departments where name in ('영아부2', '유치부');
update departments set show_late_button = true, age_display = 'grade' where name = '초등부';

-- ===== 새가족 반·새가족 추가(add_newcomer) =====
select set_config('test.youth_newcomer',
  (select id::text from classes where department_id = current_setting('test.youth_dept')::uuid and is_newcomer), true);
select set_config('test.elem_newcomer',
  (select id::text from classes where department_id = '66666666-6666-6666-6666-666666666602' and is_newcomer), true);
select is(
  (select count(*) from departments d where (select count(*) from classes c where c.department_id = d.id and c.is_newcomer) <> 1),
  0::bigint, '새가족 반: 모든 부서에 정확히 1개');
select throws_ok(
  format($$ insert into classes (name, department_id, is_newcomer) values ('새가족2', %L, true) $$, current_setting('test.youth_dept')),
  '23505', null, '새가족 반: 한 부서에 두 번째 지정 거부');

-- 담당 반만 보는 교사(박교사, 5·6반)
update departments set teachers_can_view_all = false where id = current_setting('test.youth_dept')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}', true);
select set_config('test.newcomer',
  add_newcomer(current_setting('test.youth_dept')::uuid, '  새얼굴 ', '2012-03-04', '2026-12-20', false)::text, true);
select results_eq(
  $$ select name, class_id::text, birth_date, enrolled_date, is_active from students where id = current_setting('test.newcomer')::uuid $$,
  $$ values ('새얼굴', current_setting('test.youth_newcomer'), date '2012-03-04', date '2026-12-20', true) $$,
  '새가족 추가(전체 보기 off 교사): 새가족 반 학생으로 등록되고 바로 조회됨');
select results_eq(
  $$ select date, class_id::text, status, recorded_by, last_modified_by from attendance
     where student_id = current_setting('test.newcomer')::uuid $$,
  $$ values (date '2026-12-20', current_setting('test.youth_newcomer'), '출석', auth.uid(), auth.uid()) $$,
  '새가족 추가: 그 날짜 출석 1건이 추가한 사람 이름으로 저장됨');
select results_eq(
  $$ update attendance set status = '지각', last_modified_by = auth.uid()
     where student_id = current_setting('test.newcomer')::uuid returning status $$,
  $$ values ('지각') $$, '새가족 반(전체 보기 off 교사): 출석 수정 가능');
select lives_ok(
  $$ insert into class_weekly_reviews (week_start, class_id, body, recorded_by, last_modified_by)
     values ('2026-12-20', current_setting('test.youth_newcomer')::uuid, '총평', auth.uid(), auth.uid()) $$,
  '새가족 반(전체 보기 off 교사): 총평 쓰기 가능');
select is(can_access_class('22222222-2222-2222-2222-222222222201'), false,
  '새가족 반(전체 보기 off 교사): 담당 밖 일반 반은 여전히 불가');
select is(can_access_class(current_setting('test.elem_newcomer')::uuid), false,
  '새가족 반: 다른 부서의 새가족 반은 불가');

-- 교사는 추가만 할 수 있다.
select is_empty(
  $$ update students set name = '바꿈' where id = current_setting('test.newcomer')::uuid returning id $$,
  '새가족 추가(교사): 학생 정보 수정 불가');
select throws_ok(
  $$ delete from students where id = current_setting('test.newcomer')::uuid $$,
  '42501', null, '새가족 추가(교사): 학생 삭제 불가');
select throws_ok(
  $$ insert into students (name, class_id) values ('직접', current_setting('test.youth_newcomer')::uuid) $$,
  '42501', null, '새가족 추가(교사): 학생 직접 insert 불가(함수로만)');
select throws_ok(
  $$ select add_newcomer('66666666-6666-6666-6666-666666666602', '침입', null, '2026-12-20', false) $$,
  '42501', null, '새가족 추가(교사): 다른 부서에는 불가');
select throws_ok(
  $$ select add_newcomer(current_setting('test.youth_dept')::uuid, '   ', null, '2026-12-20', false) $$,
  '22023', null, '새가족 추가: 빈 이름 거부');
select throws_ok(
  $$ select add_newcomer(current_setting('test.youth_dept')::uuid, repeat('가', 51), null, '2026-12-20', false) $$,
  '22023', null, '새가족 추가: 50자 초과 이름 거부');

-- 동명이인: 이 교사에게 보이지 않는 담당 밖 비활성 학생과도 비교한다.
reset role;
insert into students (name, class_id, is_active) values ('Same Name', '22222222-2222-2222-2222-222222222201', false);
set local role authenticated;
select is(
  add_newcomer(current_setting('test.youth_dept')::uuid, ' same name', null, '2026-12-20', false), null::uuid,
  '새가족 추가: 같은 이름(대소문자·공백 무시, 비활성 포함)이 있으면 null');
reset role;
select is((select count(*) from students where lower(name) = 'same name'), 1::bigint, '새가족 추가: 중복이면 저장하지 않음');
set local role authenticated;
select isnt(
  add_newcomer(current_setting('test.youth_dept')::uuid, 'same name', null, '2026-12-20', true), null::uuid,
  '새가족 추가: 확인 후(allow_duplicate)에는 같은 이름도 추가');
reset role;
select is((select count(*) from students where lower(name) = 'same name'), 2::bigint, '새가족 추가: 확인 후 추가 반영');
update departments set teachers_can_view_all = true where id = current_setting('test.youth_dept')::uuid;

-- 다른 역할
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
select isnt(
  add_newcomer(current_setting('test.youth_dept')::uuid, '목사님추가', null, '2026-12-20', false), null::uuid,
  '새가족 추가: 목사님 가능');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
select isnt(
  add_newcomer('66666666-6666-6666-6666-666666666602', '관리자추가', null, '2026-12-20', false), null::uuid,
  '새가족 추가: 부서 관리자 가능');
select throws_ok(
  $$ update classes set is_active = false where id = current_setting('test.elem_newcomer')::uuid $$,
  'P0001', 'newcomer_class_must_be_active', '새가족 반: 관리자도 비활성화 불가');
select results_eq(
  $$ update classes set name = '새친구' where id = current_setting('test.elem_newcomer')::uuid returning name $$,
  $$ values ('새친구') $$, '새가족 반: 이름 변경은 가능');
select throws_ok(
  $$ update classes set is_newcomer = false where id = current_setting('test.elem_newcomer')::uuid $$,
  '42501', null, '새가족 반: 지정은 앱에서 바꿀 수 없음(컬럼 권한)');

-- 관리자가 정식 반으로 옮겨도 이전 출석은 새가족 반에 남는다.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
update students set class_id = '22222222-2222-2222-2222-222222222201' where id = current_setting('test.newcomer')::uuid;
select results_eq(
  $$ select s.class_id::text, a.class_id::text, a.status from students s join attendance a on a.student_id = s.id
     where s.id = current_setting('test.newcomer')::uuid $$,
  $$ values ('22222222-2222-2222-2222-222222222201', current_setting('test.youth_newcomer'), '지각') $$,
  '새가족 반 이동: 이전 출석은 새가족 반 기록으로 유지');

-- 배정 대기(활성 소속 없음)·차단 계정·anon
reset role;
update teacher_departments set is_active = false where teacher_id = '11111111-1111-1111-1111-111111111107';
select set_config('request.jwt.claims', '', true);
update teachers set is_active = false where id = '11111111-1111-1111-1111-111111111104';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111107","role":"authenticated"}', true);
select throws_ok(
  $$ select add_newcomer('66666666-6666-6666-6666-666666666602', '대기', null, '2026-12-20', false) $$,
  '42501', null, '새가족 추가: 배정 대기 계정 불가');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}', true);
select throws_ok(
  $$ select add_newcomer(current_setting('test.youth_dept')::uuid, '차단', null, '2026-12-20', false) $$,
  '42501', null, '새가족 추가: 차단된 계정 불가');
reset role;
select set_config('request.jwt.claims', '', true);
update teachers set is_active = true where id = '11111111-1111-1111-1111-111111111104';
update teacher_departments set is_active = true where teacher_id = '11111111-1111-1111-1111-111111111107';
select ok(
  not has_function_privilege('anon', 'add_newcomer(uuid, text, date, date, boolean)', 'execute'),
  '새가족 추가: anon 실행 불가');

-- ===== DB 제약·트리거 =====
select throws_ok(
  $$ update teachers set is_church_admin = false where id = '11111111-1111-1111-1111-111111111101' $$,
  'P0001', null, '마지막 활성 교회 관리자 해제 불가');
update teachers set is_church_admin = true where id = '11111111-1111-1111-1111-111111111106';
update teachers set is_church_admin = false where id = '11111111-1111-1111-1111-111111111101';
select throws_ok(
  $$ update teachers set is_active = false where id = '11111111-1111-1111-1111-111111111106' $$,
  'P0001', null, '관리자 둘을 차례로 해제·차단하면 마지막 한 명은 거부');
update teachers set is_church_admin = true where id = '11111111-1111-1111-1111-111111111101';
select throws_ok(
  $$ insert into teacher_classes (teacher_id, class_id)
     values ('11111111-1111-1111-1111-111111111104', '22222222-2222-2222-2222-222222222207') $$,
  'P0001', null, '담당 반은 그 반 부서 소속에게만 매핑');
select throws_ok(
  format($$ insert into teacher_departments (department_id, name, role) values (%L, '관리', 'pastor') $$,
         current_setting('test.youth_dept')),
  '23514', null, '사전 등록(teacher_id null)은 teacher 역할만');
select throws_ok(
  $$ update students set birth_date = (now() at time zone 'Asia/Seoul')::date + 1 where name = '김민준' $$,
  '23514', null, '미래 생년월일 저장 거부');

-- ===== 교사 월간 통계(teacher_month_stats) =====
-- 대상이 아닌 목사님 소속(...405)과 다른 달 기록은 집계에서 빠져야 한다.
insert into teacher_attendance (date, member_id, status, recorded_by, last_modified_by)
select v.date::date, v.member_id::uuid, v.status, '11111111-1111-1111-1111-111111111101', '11111111-1111-1111-1111-111111111101'
from (values
  ('2026-08-02', '44444444-4444-4444-4444-444444444402', '출석'),
  ('2026-08-09', '44444444-4444-4444-4444-444444444402', '지각'),
  ('2026-08-16', '44444444-4444-4444-4444-444444444402', '공예배'),
  ('2026-08-23', '44444444-4444-4444-4444-444444444402', '결석'),
  ('2026-09-06', '44444444-4444-4444-4444-444444444402', '출석'),
  ('2026-08-02', '44444444-4444-4444-4444-444444444403', '결석'),
  ('2026-08-02', '44444444-4444-4444-4444-444444444405', '출석'),
  ('2026-08-02', '44444444-4444-4444-4444-444444444412', '출석')
) as v(date, member_id, status);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
select results_eq(
  $$ select * from teacher_month_stats('2026-08-15', current_setting('test.youth_dept')::uuid) order by member_id nulls first $$,
  $$ values (null::uuid, 5, 1, 1, 2, 1, 60),
            ('44444444-4444-4444-4444-444444444402'::uuid, 4, 1, 1, 1, 1, 75),
            ('44444444-4444-4444-4444-444444444403'::uuid, 1, 0, 0, 1, 0, 0) $$,
  '교사 통계: 목사님도 부서 합계·교사별 집계 조회(대상 아닌 소속·다른 달 제외)');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select results_eq(
  $$ select * from teacher_month_stats('2026-08-01', '66666666-6666-6666-6666-666666666602') order by member_id nulls first $$,
  $$ values (null::uuid, 1, 1, 0, 0, 0, 100),
            ('44444444-4444-4444-4444-444444444412'::uuid, 1, 1, 0, 0, 0, 100) $$,
  '교사 통계: 겸임 교사도 요청한 부서 기록만 집계');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111107","role":"authenticated"}', true);
select results_eq(
  $$ select * from teacher_month_stats('2026-08-01', current_setting('test.youth_dept')::uuid) $$,
  $$ values (null::uuid, 0, 0, 0, 0, 0, null::integer) $$,
  '교사 통계: 소속이 없는 부서는 0건 합계 행뿐(출석률 null)');
reset role;
select ok(
  not has_function_privilege('anon', 'teacher_month_stats(date, uuid)', 'execute'), '교사 통계: anon 실행 불가');

-- ===== 웹 푸시 구독·발송 기록·리마인드 설정 =====
select set_config('test.p256dh', repeat('B', 87), true), set_config('test.auth', repeat('a', 22), true);

-- 김교사: 저장·조회, 직접 insert·update 불가
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select lives_ok(
  $$ select save_push_subscription('https://fcm.googleapis.com/fcm/send/kim', current_setting('test.p256dh'), current_setting('test.auth')) $$,
  '푸시: 본인 구독 저장');
select lives_ok(
  $$ select save_push_subscription('https://web.push.apple.com/shared', current_setting('test.p256dh'), current_setting('test.auth')) $$,
  '푸시: 두 번째 기기 저장');
select is((select count(*) from push_subscriptions), 2::bigint, '푸시: 본인 구독 조회');
select throws_ok(
  $$ insert into push_subscriptions (endpoint, teacher_id, p256dh, auth)
     values ('https://fcm.googleapis.com/fcm/send/x', auth.uid(), current_setting('test.p256dh'), current_setting('test.auth')) $$,
  '42501', null, '푸시: 직접 insert 불가');
select throws_ok(
  $$ update push_subscriptions set teacher_id = '11111111-1111-1111-1111-111111111103' $$,
  '42501', null, '푸시: 직접 update 불가');
select throws_ok(
  $$ select save_push_subscription('https://example.com/a', current_setting('test.p256dh'), current_setting('test.auth')) $$,
  '23514', null, '푸시: 알려진 푸시 서비스가 아닌 호스트 거부');
select throws_ok(
  $$ select save_push_subscription('https://fcm.googleapis.com@10.0.0.1/a', current_setting('test.p256dh'), current_setting('test.auth')) $$,
  '23514', null, '푸시: 사용자 정보로 위장한 호스트 거부');
select throws_ok(
  $$ select save_push_subscription('http://fcm.googleapis.com/a', current_setting('test.p256dh'), current_setting('test.auth')) $$,
  '23514', null, '푸시: https가 아니면 거부');
select throws_ok($$ select * from notification_log $$, '42501', null, '푸시: 발송 기록 조회 불가');
select throws_ok(
  $$ insert into notification_log (dedupe_key, teacher_id) values ('k', auth.uid()) $$,
  '42501', null, '푸시: 발송 기록 쓰기 불가');

-- 교회 관리자도 남의 구독은 보거나 지우지 못한다. 같은 기기에서 켜면 소유자가 바뀐다.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is((select count(*) from push_subscriptions), 0::bigint, '푸시: 남의 구독은 교회 관리자도 조회 불가');
delete from push_subscriptions;
reset role;
select is((select count(*) from push_subscriptions), 2::bigint, '푸시: 남의 구독 삭제 불가');
set local role authenticated;
select save_push_subscription('https://web.push.apple.com/shared', current_setting('test.p256dh'), current_setting('test.auth'));
select is((select count(*) from push_subscriptions), 1::bigint, '푸시: 같은 기기를 다른 계정이 켜면 새 소유자의 구독이 된다');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select is(
  (select array_agg(endpoint) from push_subscriptions), array['https://fcm.googleapis.com/fcm/send/kim'],
  '푸시: 이전 소유자에게서는 빠진다');
delete from push_subscriptions;
select is((select count(*) from push_subscriptions), 0::bigint, '푸시: 본인 구독 삭제');

-- 차단 계정·anon
select save_push_subscription('https://fcm.googleapis.com/fcm/send/kim', current_setting('test.p256dh'), current_setting('test.auth'));
reset role;
select set_config('request.jwt.claims', '', true);
update teachers set is_active = false where id = '11111111-1111-1111-1111-111111111102';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select throws_ok(
  $$ select save_push_subscription('https://fcm.googleapis.com/fcm/send/b', current_setting('test.p256dh'), current_setting('test.auth')) $$,
  '42501', null, '푸시: 차단 계정은 저장 불가');
select is((select count(*) from push_subscriptions), 0::bigint, '푸시: 차단 계정은 본인 구독도 조회 불가');
reset role;
select set_config('request.jwt.claims', '', true);
update teachers set is_active = true where id = '11111111-1111-1111-1111-111111111102';
select ok(
  not has_function_privilege('anon', 'save_push_subscription(text, text, text)', 'execute'), '푸시: anon 저장 함수 실행 불가');
select ok(
  not has_table_privilege('anon', 'push_subscriptions', 'select') and not has_table_privilege('anon', 'notification_log', 'select'),
  '푸시: anon 테이블 조회 불가');

-- service_role: 발송에 필요한 조회와 기록만
set local role service_role;
select lives_ok(
  $$ select count(*) from departments, teacher_departments, teachers, classes, teacher_classes, students, attendance,
     class_weekly_reviews, push_subscriptions where false $$,
  '푸시: service_role은 발송 대상 계산에 필요한 테이블 조회');
select lives_ok(
  $$ insert into notification_log (dedupe_key, teacher_id) values ('k', '11111111-1111-1111-1111-111111111102') $$,
  '푸시: service_role은 발송 기록 쓰기');
select throws_ok(
  $$ update students set name = name $$, '42501', null, '푸시: service_role에 학생 쓰기 권한은 주지 않는다');
reset role;

-- 리마인드 총평 포함 설정: 부서 관리자만 수정(그 외는 0건 갱신)
-- 앞 블록에서 교회 관리자로 바꾼 정부장을 초등부 관리자로 되돌리고 시작한다.
select set_config('request.jwt.claims', '', true);
update teachers set is_church_admin = false where id = '11111111-1111-1111-1111-111111111106';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
update departments set reminder_include_review = false;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
update departments set reminder_include_review = false;
reset role;
select is(
  (select count(*) from departments where not reminder_include_review), 0::bigint, '리마인드 설정: 교사·목사님은 수정 불가');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}', true);
update departments set reminder_include_review = false;
reset role;
select is(
  (select array_agg(id) from departments where not reminder_include_review), array['66666666-6666-6666-6666-666666666602'::uuid],
  '리마인드 설정: 부서 관리자는 자기 부서만 수정');

-- ===== 첫 접속 튜토리얼(mark_tutorial_seen) =====
select set_config('request.jwt.claims', '', true);
update teachers set tutorial_seen_at = null;
update teachers set tutorial_seen_at = timestamptz '2026-01-01' where id = '11111111-1111-1111-1111-111111111103';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);
select throws_ok(
  $$ update teachers set tutorial_seen_at = now() $$, '42501', null, '튜토리얼: 교사는 teachers를 직접 수정 불가');
select lives_ok($$ select mark_tutorial_seen() $$, '튜토리얼: 교사 본인 기록');
select isnt((select tutorial_seen_at from teachers), null, '튜토리얼: 본인 기록 조회');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}', true);
select mark_tutorial_seen();
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
select lives_ok($$ select mark_tutorial_seen() $$, '튜토리얼: 교역자 본인 기록');
reset role;
select is(
  (select tutorial_seen_at from teachers where id = '11111111-1111-1111-1111-111111111103'), timestamptz '2026-01-01',
  '튜토리얼: 이미 본 기록은 바꾸지 않는다');
select is(
  (select array_agg(right(id::text, 3) order by id) from teachers where tutorial_seen_at is not null), array['102', '103', '105'],
  '튜토리얼: 다른 사람의 기록은 바뀌지 않는다');
select ok(not has_function_privilege('anon', 'mark_tutorial_seen()', 'execute'), '튜토리얼: anon 실행 불가');

select * from finish();
rollback;
