-- 역할별 RLS 기대값 검증 (pgTAP). 실행: `supabase test db` — 로컬 DB 전용, 시드(supabase/seed.sql) 적용 상태를 전제한다.
-- 전체를 한 트랜잭션으로 돌리고 rollback하므로 시드 데이터는 바뀌지 않는다.
--
-- 시드 계정 auth uid
--   관리자          11111111-1111-1111-1111-111111111101
--   김교사(1·2반)   11111111-1111-1111-1111-111111111102
--   이교사(3·4반)   11111111-1111-1111-1111-111111111103
--   박교사(5·6반)   11111111-1111-1111-1111-111111111104
--   최목사          11111111-1111-1111-1111-111111111105
-- 사용자 전환: set local role authenticated + request.jwt.claims(sub). 되돌릴 때는 reset role(postgres).

begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- 픽스처(postgres 권한): 학생 20명 전원의 출석 1건씩, 1반 주간 총평 1건
insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
select date '2026-12-13', class_id, id, '출석', '11111111-1111-1111-1111-111111111101', '11111111-1111-1111-1111-111111111101'
from students;

insert into class_weekly_reviews (id, week_start, class_id, body, recorded_by, last_modified_by)
values ('33333333-3333-3333-3333-333333333301', date '2026-12-13', '22222222-2222-2222-2222-222222222201', '총평',
        '11111111-1111-1111-1111-111111111102', '11111111-1111-1111-1111-111111111102');

-- ===== 관리자 =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);

select is((select count(*) from students), 20::bigint, '관리자: 학생 전체 조회');
select is((select count(*) from attendance), 20::bigint, '관리자: 출석 전체 조회');
select is((select count(*) from teachers), 5::bigint, '관리자: 교사 전체 조회');
select lives_ok(
  $$ insert into teacher_attendance (date, teacher_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '11111111-1111-1111-1111-111111111104', '출석', auth.uid(), auth.uid()) $$,
  '관리자: 교사 출석 입력 가능');
select throws_ok(
  $$ insert into class_review_replies (review_id, body, created_by)
     values ('33333333-3333-3333-3333-333333333301', '답글', auth.uid()) $$,
  '42501', null, '관리자: 총평 답글 작성 불가(목사님 전용)');
update app_settings set show_late_button = false;
reset role;
select is((select show_late_button from app_settings), false, '관리자: app_settings 수정 가능');
update app_settings set show_late_button = true;

-- ===== 목사님 =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);

select is((select count(*) from students), 20::bigint, '목사님: 학생 전체 조회');
select is((select count(*) from attendance), 20::bigint, '목사님: 출석 전체 조회');
select is((select count(*) from teachers), 1::bigint, '목사님: teachers는 본인 행만 조회');
select throws_ok(
  $$ insert into attendance (date, class_id, student_id, status, recorded_by, last_modified_by)
     select '2026-12-20', class_id, id, '출석', auth.uid(), auth.uid() from students limit 1 $$,
  '42501', null, '목사님: 학생 출석 쓰기 불가');
select lives_ok(
  $$ insert into teacher_attendance (date, teacher_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '11111111-1111-1111-1111-111111111102', '출석', auth.uid(), auth.uid()) $$,
  '목사님: 교사 출석 입력 가능');
select lives_ok(
  $$ insert into class_review_replies (review_id, body, created_by)
     values ('33333333-3333-3333-3333-333333333301', '답글', auth.uid()) $$,
  '목사님: 본인 명의 총평 답글 작성 가능');
select throws_ok(
  $$ insert into class_review_replies (review_id, body, created_by)
     values ('33333333-3333-3333-3333-333333333301', '답글', '11111111-1111-1111-1111-111111111101') $$,
  '42501', null, '목사님: 다른 사람 명의 답글 작성 불가');
update app_settings set show_late_button = false;
reset role;
select is((select show_late_button from app_settings), true, '목사님: app_settings 수정 불가');

-- ===== 교사(김교사), teachers_can_view_all = true(기본) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);

select is((select count(*) from students), 20::bigint, '교사(전체 보기 on): 학생 전체 조회');
select is((select count(*) from attendance), 20::bigint, '교사(전체 보기 on): 출석 전체 조회');
select is((select count(*) from teachers), 1::bigint, '교사: teachers는 본인 행만 조회');
select lives_ok(
  $$ insert into teacher_attendance (date, teacher_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '11111111-1111-1111-1111-111111111103', '출석', auth.uid(), auth.uid()) $$,
  '교사: 다른 교사 출석 대리 입력 가능');
select throws_ok(
  $$ insert into teacher_attendance (date, teacher_id, status, recorded_by, last_modified_by)
     values ('2026-12-13', '11111111-1111-1111-1111-111111111101', '출석', auth.uid(), auth.uid()) $$,
  '42501', null, '교사: 관리자는 교사 출석 대상이 아님');
select throws_ok(
  $$ insert into class_review_replies (review_id, body, created_by)
     values ('33333333-3333-3333-3333-333333333301', '답글', auth.uid()) $$,
  '42501', null, '교사: 총평 답글 작성 불가');
update app_settings set show_late_button = false;
reset role;
select is((select show_late_button from app_settings), true, '교사: app_settings 수정 불가');

-- ===== 교사(김교사), teachers_can_view_all = false → 담당 반(1·2반)만 =====
update app_settings set teachers_can_view_all = false;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}', true);

select is((select count(*) from students), 8::bigint, '교사(전체 보기 off): 담당 반 학생만 조회');
select is((select count(*) from attendance), 8::bigint, '교사(전체 보기 off): 담당 반 출석만 조회');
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

-- ===== 관리자·목사님은 스위치와 무관 =====
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);
select is((select count(*) from students), 20::bigint, '관리자(전체 보기 off): 학생 전체 조회');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}', true);
-- 21 = 픽스처 20건 + 위에서 교사가 입력한 1건
select is((select count(*) from attendance), 21::bigint, '목사님(전체 보기 off): 출석 전체 조회');
reset role;

select * from finish();
rollback;
