-- 로컬 개발용 시드 데이터: 부서 2개(청소년부 · 초등부), 청소년부 반 6개 · 학생 20명, 초등부 반 2개 · 학생 5명,
-- 테스트 계정 8개. `supabase db reset` 시 migrations 적용 후 자동 실행된다 (supabase/config.toml [db.seed]).
-- 프로덕션 Supabase 프로젝트에는 절대 실행하지 않는다 — 로컬(`supabase start`) 전용 더미 데이터다.
--
-- 계정(공통 비밀번호 `password123`, 개발 모드 /login "테스트 계정으로 로그인" 버튼이 쓴다)
--   관리자   교회 관리자 + 청소년부 관리자
--   김교사   청소년부 교사(1·2반) + 초등부 교사(사랑반) — 겸임
--   이교사   청소년부 교사(3·4반)
--   박교사   청소년부 교사(5·6반)
--   최목사   청소년부 목사님
--   정부장   초등부 관리자
--   신규     로그인은 했지만 부서 배정 대기(소속 없음)
--   한교사   청소년부에 이메일로 사전 등록, 아직 로그인 안 함 → 첫 로그인 때 소속이 자동 연결된다
-- 초등부에는 이메일 없이 사전 등록된 강교사(계정 없음)가 있다 — 배정 대기 사용자와 수동 연결 확인용.
-- 청소년부(마이그레이션 0012가 만든 부서)는 이름으로 찾는다.

-- 1) auth.users (이메일 로그인용 비밀번호 포함)
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111101', 'authenticated', 'authenticated', 'admin@example.com',    extensions.crypt('password123', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"관리자"}', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111102', 'authenticated', 'authenticated', 'teacher1@example.com', extensions.crypt('password123', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"김교사"}', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111103', 'authenticated', 'authenticated', 'teacher2@example.com', extensions.crypt('password123', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"이교사"}', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111104', 'authenticated', 'authenticated', 'teacher3@example.com', extensions.crypt('password123', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"박교사"}', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111105', 'authenticated', 'authenticated', 'pastor@example.com',   extensions.crypt('password123', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"최목사"}', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111106', 'authenticated', 'authenticated', 'admin2@example.com',   extensions.crypt('password123', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"정부장"}', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111107', 'authenticated', 'authenticated', 'newbie@example.com',   extensions.crypt('password123', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"신규"}', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111108', 'authenticated', 'authenticated', 'pending@example.com',  extensions.crypt('password123', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"한교사"}', '', '', '', '')
on conflict (id) do nothing;

-- 1-1) 이메일 로그인용 identity (GoTrue는 identities 행이 있어야 비밀번호 로그인을 허용한다)
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from auth.users u
where u.email like '%@example.com'
on conflict (provider_id, provider) do nothing;

-- 2) teachers(로그인한 사용자). 한교사(pending@)는 아직 로그인하지 않았으므로 행이 없다.
insert into teachers (id, email, name, is_church_admin) values
  ('11111111-1111-1111-1111-111111111101', 'admin@example.com',    '관리자', true),
  ('11111111-1111-1111-1111-111111111102', 'teacher1@example.com', '김교사', false),
  ('11111111-1111-1111-1111-111111111103', 'teacher2@example.com', '이교사', false),
  ('11111111-1111-1111-1111-111111111104', 'teacher3@example.com', '박교사', false),
  ('11111111-1111-1111-1111-111111111105', 'pastor@example.com',   '최목사', false),
  ('11111111-1111-1111-1111-111111111106', 'admin2@example.com',   '정부장', false),
  ('11111111-1111-1111-1111-111111111107', 'newbie@example.com',   '신규',   false)
on conflict (id) do nothing;

-- 3) 초등부(청소년부는 마이그레이션이 이미 만들었다, sort_order 0). 겸임 교사의 현재 부서는 정렬상 첫 부서라
--    청소년부가 먼저 오게 둔다(부서 선택 UI가 생기기 전까지 기존 화면 확인용).
insert into departments (id, name, sort_order) values
  ('66666666-6666-6666-6666-666666666602', '초등부', 1)
on conflict (id) do nothing;

-- 4) 소속. id를 고정해 RLS 테스트(supabase/tests/rls.test.sql)에서 교사 출석 대상으로 쓴다.
insert into teacher_departments (id, department_id, teacher_id, name, email, role)
select v.id::uuid, coalesce(v.dept::uuid, (select id from departments where name = '청소년부')),
       v.teacher_id::uuid, v.name, v.email, v.role
from (values
  ('44444444-4444-4444-4444-444444444401', null, '11111111-1111-1111-1111-111111111101', '관리자', null, 'admin'),
  ('44444444-4444-4444-4444-444444444402', null, '11111111-1111-1111-1111-111111111102', '김교사', null, 'teacher'),
  ('44444444-4444-4444-4444-444444444403', null, '11111111-1111-1111-1111-111111111103', '이교사', null, 'teacher'),
  ('44444444-4444-4444-4444-444444444404', null, '11111111-1111-1111-1111-111111111104', '박교사', null, 'teacher'),
  ('44444444-4444-4444-4444-444444444405', null, '11111111-1111-1111-1111-111111111105', '최목사', null, 'pastor'),
  ('44444444-4444-4444-4444-444444444408', null, null, '한교사', 'pending@example.com', 'teacher'),
  ('44444444-4444-4444-4444-444444444412', '66666666-6666-6666-6666-666666666602', '11111111-1111-1111-1111-111111111102', '김교사', null, 'teacher'),
  ('44444444-4444-4444-4444-444444444416', '66666666-6666-6666-6666-666666666602', '11111111-1111-1111-1111-111111111106', '정부장', null, 'admin'),
  ('44444444-4444-4444-4444-444444444419', '66666666-6666-6666-6666-666666666602', null, '강교사', null, 'teacher')
) as v(id, dept, teacher_id, name, email, role)
on conflict (id) do nothing;

-- 5) classes: 청소년부 6개(학년별) + 초등부 2개
insert into classes (id, name, department_id)
select v.id::uuid, v.name, coalesce(v.dept::uuid, (select id from departments where name = '청소년부'))
from (values
  ('22222222-2222-2222-2222-222222222201', '1', null),
  ('22222222-2222-2222-2222-222222222202', '2', null),
  ('22222222-2222-2222-2222-222222222203', '3', null),
  ('22222222-2222-2222-2222-222222222204', '4', null),
  ('22222222-2222-2222-2222-222222222205', '5', null),
  ('22222222-2222-2222-2222-222222222206', '6', null),
  ('22222222-2222-2222-2222-222222222207', '사랑반', '66666666-6666-6666-6666-666666666602'),
  ('22222222-2222-2222-2222-222222222208', '믿음반', '66666666-6666-6666-6666-666666666602')
) as v(id, name, dept)
on conflict (id) do nothing;

-- 6) teacher_classes: teachers_can_view_all을 끈 경우를 테스트할 수 있도록 교사마다 담당 반을 나눈다
--    (관리자·목사님은 매핑 불필요 — 전체 접근/전체 조회).
insert into teacher_classes (teacher_id, class_id)
select t.id, c.id from teachers t, classes c
where (t.email, c.name) in (
  ('teacher1@example.com', '1'), ('teacher1@example.com', '2'), ('teacher1@example.com', '사랑반'),
  ('teacher2@example.com', '3'), ('teacher2@example.com', '4'),
  ('teacher3@example.com', '5'), ('teacher3@example.com', '6')
)
on conflict do nothing;

-- 7) students
-- 청소년부 20명: 반 이름과 같은 학년(grade, 생년월일 입력 전 폴백 표시 확인용). 김민준만 생년월일이 있다.
insert into students (name, class_id, grade)
select v.name, c.id, v.grade
from (values
  ('김민준', '1', '중1'), ('이서연', '1', '중1'), ('박도윤', '1', '중1'), ('최지우', '1', '중1'),
  ('정하은', '2', '중2'), ('강주원', '2', '중2'), ('조서아', '2', '중2'), ('윤도현', '2', '중2'),
  ('장하윤', '3', '중3'), ('임예준', '3', '중3'), ('한소율', '3', '중3'),
  ('오은우', '4', '고1'), ('서지안', '4', '고1'), ('신현우', '4', '고1'),
  ('권다은', '5', '고2'), ('황민서', '5', '고2'), ('안준서', '5', '고2'),
  ('송서준', '6', '고3'), ('전예은', '6', '고3'), ('홍시우', '6', '고3')
) as v(name, class_name, grade)
join classes c on c.name = v.class_name;
update students set birth_date = '2013-05-01' where name = '김민준';

-- 초등부 5명: 생년월일 + 학년 보정(grade_offset +1 = 빠른 년생)
insert into students (name, class_id, birth_date, grade_offset) values
  ('나은솔', '22222222-2222-2222-2222-222222222207', '2019-03-05', 0),
  ('문하준', '22222222-2222-2222-2222-222222222207', '2019-11-20', 0),
  ('배지아', '22222222-2222-2222-2222-222222222207', '2018-12-31', 0),
  ('양시윤', '22222222-2222-2222-2222-222222222208', '2017-01-15', 0),
  ('유건우', '22222222-2222-2222-2222-222222222208', '2018-06-01', 1);
