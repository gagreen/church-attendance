# 데이터 모델 가이드 — Supabase Postgres

[AGENTS.md](../AGENTS.md)의 데이터 모델 규칙을 구현 가능한 수준으로 풀어쓴 문서. 스키마·RLS·마이그레이션을 다룰 때 이 문서를 먼저 확인한다.

## 설계 원칙

- `attendance`는 1행 = 학생 1명 × 1일인 세로형(long format) 구조로 두고 데이터 모델의 중심으로 삼는다 — 조회·통계 쿼리를 단순하게 유지하기 위함이다.
- 기본키는 전부 `uuid default gen_random_uuid()`를 쓴다. 사람이 읽기 좋은 코드형 ID(`c01`/`s014` 등)는 만들지 않는다 — 수동 채번 로직이 필요 없도록 하기 위함이며, 화면에 표시할 때는 `name`/`date` 등 실제 값으로 보여주고 uuid는 노출하지 않는다. 출석 일괄 저장만 새 행의 `id`를 저장 요청 id의 해시로 직접 정한다([선행 요청의 식별](screens/attendance-input.md#저장-탭마다-즉시-저장하지-않고-일괄-저장한다api-호출-절약)).
- 정규화 원칙: 한 사실은 한 곳에만 저장한다. 예외적으로 `attendance.class_id`는 `students.class_id`와 별개로 유지하는데, 이는 정규화 위반이 아니라 "그 날짜 시점에 속했던 반"이라는 별개의 사실이기 때문이다(아래 "반 이동 처리" 참고).
- 코멘트는 2종을 구분해서 유지한다: `attendance.comment`(당일 사유, 예: 지각 이유)와 `student_notes`(지속적 특이사항, 예: 알레르기). 하나로 합치지 않는다.
- 모든 테이블에 RLS(Row Level Security)를 활성화한다. 클라이언트(브라우저)는 `anon` 키로만 접근하므로, 권한 체크를 애플리케이션 코드에만 의존하지 않고 DB가 강제한다.

## Supabase 초기 세팅 체크리스트

1. [supabase.com](https://supabase.com)에서 새 프로젝트 생성 (무료 티어, 리전은 한국에서 가까운 곳 예: Northeast Asia).
2. Authentication → Providers → Google 활성화. Google Cloud Console에서 발급한 Client ID/Secret 등록, 리디렉션 URL(`https://<project-ref>.supabase.co/auth/v1/callback`)을 Google OAuth 클라이언트에도 등록.
3. Authentication → URL Configuration에 로컬(`http://localhost:3000`)과 프로덕션(Vercel 도메인) 리디렉션 URL을 모두 추가.
4. Database → Extensions에서 `pgcrypto`(uuid 생성용) 활성화 확인 — Supabase는 기본으로 켜져 있는 경우가 많지만 확인 필요.
5. 로컬에서 `supabase init` → `supabase link --project-ref <project-ref>` 후, 아래 스키마를 `supabase/migrations/0001_init.sql`로 작성하고 `supabase db push`.
6. 최초 교회 관리자 지정 — 본인이 앱에 Google 로그인을 한 번 하면 `register_self()`가 `teachers` 행을 만든다(이때는 소속이 없어 대기 화면). 그다음 SQL Editor에서 `is_church_admin = true`를 1회 설정한다(예시 SQL: [auth-setup.md](auth-setup.md#3-최초-교회-관리자-지정)). 이후 부서 생성(설정 > `교회 관리` 탭)·교사 배정은 앱에서 한다.

## 테이블 스키마

`0021_tutorial_seen.sql` 적용 후 기준. 부서는 반에 붙고(`classes.department_id`), 학생·출석·메모·총평은 반을 통해 부서가 정해진다. 부서를 직접 갖는 것은 반에 종속되지 않는 교사 소속·교사 출석·부서 설정뿐이다. 설계: [multi-department.md](screens/multi-department.md).

```sql
-- teachers: 로그인한 사용자(계정). 행이 있다는 것만으로는 아무 권한도 없다 — 권한은 teacher_departments가 준다.
-- 행은 본인 로그인 때 register_self()로만 생긴다(직접 insert 정책 없음).
create table teachers (
  id uuid primary key references auth.users(id),
  email text not null unique,
  name text not null,
  is_active boolean not null default true,          -- false = 계정 차단(교회 관리자만 변경)
  is_church_admin boolean not null default false,   -- 교회 관리자: 모든 부서에서 admin, 부서 생성
  created_at timestamptz not null default now(),
  tutorial_seen_at timestamptz                      -- 첫 접속 튜토리얼을 본 시각, null = 아직 안 봄 (0021)
);

-- departments: 부서 + 부서별 설정 (0012, 기존 app_settings 대체)
create table departments (
  id uuid primary key default gen_random_uuid(),
  name text not null,                               -- unique index는 lower(btrim(name)) 기준
  sort_order integer not null default 0,
  is_active boolean not null default true,
  age_display text not null default 'grade' check (age_display in ('grade', 'age', 'months', 'cohort')), -- cohort = 기수(0019)
  teachers_can_view_all boolean not null default true,
  teachers_can_view_other_phones boolean not null default true, -- 담당 반이 아닌 학생의 전화번호(0016)
  show_late_button boolean not null default true,
  show_teacher_attendance boolean not null default true, -- false면 출석·통계 화면의 교사 탭을 숨긴다(0019)
  term_preset text not null default 'school' check (term_preset in ('school', 'youth')), -- 화면 용어(0019)
  reminder_include_review boolean not null default true, -- 미입력 리마인드가 주간 총평도 볼지 (0020)
  updated_by uuid references teachers(id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- teacher_departments: 부서 소속·역할 = 실질적인 화이트리스트 + 교사 출석 대상 명부 (0012)
create table teacher_departments (
  id uuid primary key default gen_random_uuid(),    -- 소속 id. 교사 출석이 이 id를 가리킨다
  department_id uuid not null references departments(id),
  teacher_id uuid references teachers(id),          -- null = 사전 등록(아직 로그인 안 함)
  name text not null,                               -- 사전 등록 때 입력한 이름. 연결 후 표시는 teachers.name 우선
  email text check (email = lower(btrim(email))),   -- 첫 로그인 자동 연결용(선택)
  role text not null check (role in ('admin', 'teacher', 'pastor')),
  is_active boolean not null default true,          -- 부서 단위 비활성화(부서 관리자)
  student_id uuid unique references students(id),   -- 리더 본인의 학생(청년) 행(0019)
  created_at timestamptz not null default now(),
  unique (teacher_id, department_id),
  constraint teacher_departments_pending_role check (teacher_id is not null or role = 'teacher')
);
-- unique (department_id, email) where teacher_id is null and email is not null

-- classes: 반 마스터. 반 이름은 부서 안에서 유일(classes_name_key = (department_id, lower(btrim(name))))
create table classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  department_id uuid not null references departments(id),
  is_active boolean not null default true,
  is_newcomer boolean not null default false,        -- 새가족 반(0018). 부서마다 하나, 비활성화 불가
  created_at timestamptz not null default now()
);
-- unique (department_id) where is_newcomer

-- teacher_classes: 교사 ↔ 반 다대다 매핑. 반의 부서에 활성 소속인 사람만 매핑 가능(트리거)
create table teacher_classes (
  teacher_id uuid not null references teachers(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  primary key (teacher_id, class_id)
);

-- students: 학생 마스터
create table students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  class_id uuid not null references classes(id),
  enrolled_date date not null default current_date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  grade text check (grade in ('중1', '중2', '중3', '고1', '고2', '고3')), -- 읽기 전용 폴백, 생년월일 입력 후 삭제 예정
  birth_date date check (birth_date >= '1900-01-01' and birth_date <= (now() at time zone 'Asia/Seoul')::date),
  grade_offset smallint not null default 0 check (grade_offset between -3 and 3),
  -- 추가 개인정보(0016). 전부 선택 입력, null = 모름/미입력
  school text,
  guardian_name text,
  guardian_relation text,
  infant_baptism boolean,                            -- 유아세례
  catechumen boolean,                                -- 학습
  baptism boolean                                    -- 세례/입교
);

-- student_contacts: 학생·보호자 전화번호 (0016). 행이 없으면 미입력
create table student_contacts (
  student_id uuid primary key references students(id) on delete cascade,
  phone text,
  guardian_phone text
);

-- attendance: 출석 기록 (1행 = 1명 × 1일)
create table attendance (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  class_id uuid not null references classes(id),
  student_id uuid not null references students(id),
  status text not null check (status in ('출석', '지각', '결석', '공예배')),
  comment text,
  recorded_by uuid not null references teachers(id),
  recorded_at timestamptz not null default now(),
  last_modified_by uuid not null references teachers(id),
  last_modified_at timestamptz not null default now(),
  unique (date, student_id)
);

-- student_notes: 학생 프로필 메모 (날짜 무관, 지속 특이사항)
create table student_notes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id),
  note text not null,
  created_by uuid not null references teachers(id),
  created_at timestamptz not null default now()
);

-- teacher_attendance: 교사 출석 (1행 = 1소속 × 1일). 학생 attendance와 섞지 않는다(통계 오염 방지).
-- 대상은 소속 id(member_id) 하나 — 사전 등록 교사도 같은 id라 첫 로그인 후에도 기록이 이어진다(0012).
-- 부서는 member_id로 정해지므로 department_id를 따로 두지 않는다. 겸임 교사는 부서별로 따로 기록된다.
create table teacher_attendance (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  member_id uuid not null references teacher_departments(id) on delete restrict,
  status text not null check (status in ('출석', '지각', '결석', '공예배')),
  comment text,
  recorded_by uuid not null references teachers(id),
  recorded_at timestamptz not null default now(),
  last_modified_by uuid not null references teachers(id),
  last_modified_at timestamptz not null default now(),
  unique (date, member_id)
);

-- 0009_weekly_review.sql: 반별 주간 총평(반·주당 1건, 공동 작성) + 교역자 답글. docs/screens/weekly-review.md.
create table class_weekly_reviews (
  id uuid primary key default gen_random_uuid(),
  week_start date not null check (extract(dow from week_start) = 0), -- 항상 일요일
  class_id uuid not null references classes(id),
  body text not null default '' check (char_length(body) <= 3000),
  recorded_by uuid not null references teachers(id),
  recorded_at timestamptz not null default now(),
  last_modified_by uuid not null references teachers(id),
  last_modified_at timestamptz not null default now(),
  unique (week_start, class_id)
);
create table class_review_replies (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references class_weekly_reviews(id),
  body text not null check (char_length(body) between 1 and 2000),
  created_by uuid not null references teachers(id),
  created_at timestamptz not null default now()
);

-- 0020_web_push.sql: 웹 푸시 구독(기기별)과 발송 기록. docs/screens/notifications.md.
create table push_subscriptions (
  endpoint text primary key check (...),             -- https + 알려진 푸시 서비스 호스트만
  teacher_id uuid not null references teachers(id) on delete cascade,
  p256dh text not null check (...),
  auth text not null check (...),
  created_at timestamptz not null default now()
);
create table notification_log (
  dedupe_key text not null,                          -- '부서 id:주 시작일'
  teacher_id uuid not null references teachers(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (dedupe_key, teacher_id)
);
```

`app_settings`(전역 설정)와 `teacher_invites`/`teacher_invite_classes`(초대 대기열)는 0012에서 삭제됐다 — 설정은 `departments`로, 남은 초대는 사전 등록 소속으로 옮겼다.

### 컬럼 설명이 필요한 부분

- `teacher_departments.role`: 그 부서에서의 역할. `admin`(부서 관리자 — 그 부서의 교사·학생·반·설정 관리), `teacher`(그 부서 `teachers_can_view_all`이 켜져 있으면 부서 전체 반, 꺼져 있으면 `teacher_classes` 담당 반 조회·수정), `pastor`(교역자 — 그 부서 모든 학생의 출석·코멘트·메모 조회·수정, 반·학생 마스터와 총평 본문은 쓰기 불가, 총평 답글 작성). 한 사람이 부서마다 다른 역할로 여러 부서에 속할 수 있다(겸임).
- `teachers.is_church_admin`: 교회 관리자. 모든 부서에서 `admin`으로 취급되고, 소속이 없어도 앱에 들어올 수 있고, 모든 활성 부서를 헤더에서 골라 들어간다. 활성 교회 관리자는 최소 1명(`teachers_guard_last_church_admin_trigger`, `last_active_church_admin` 예외). 같은 트리거가 본인 계정 차단도 거부한다(`cannot_block_self`).
- `teachers.is_active`: 계정 차단(스팸 계정 숨김 등). 차단되면 소속이 있어도 모든 헬퍼가 권한 없음으로 판단한다. 부서 단위 비활성화는 `teacher_departments.is_active`로 한다(0012 이관 때 기존 비활성 교사는 소속 비활성으로 옮기고 계정은 활성으로 되돌렸다).
- 사전 등록(`teacher_departments.teacher_id is null`): 부서 관리자가 아직 로그인하지 않은 교사를 이름(+이메일 선택)으로 등록한 행. 즉시 교사 출석 대상이 되지만 권한은 없다. 그 이메일로 첫 로그인하면 `register_self()`가 `teacher_id`를 채워 연결한다. 이메일이 없거나 다른 이메일로 로그인한 경우 `link_pending_member()`로 수동 연결한다. 사전 등록은 `teacher` 역할만 허용한다.
- 소속을 비활성화해도 `teacher_classes` 매핑은 남긴다. 비활성 소속은 `dept_role`이 권한을 주지 않으므로 매핑이 남아도 접근할 수 없고, 다시 켜면 담당 반이 그대로 돌아온다(학생과 연결된 교사는 그 학생의 현재 반으로 맞춘다). 출석 기록이 있는 소속은 지울 수 없다(`teacher_attendance.member_id` on delete restrict) — 비활성화한다.
- `departments`의 이름·순서·활성 여부는 교회 관리자만 바꾼다(트리거 `church_admin_only`). 비활성 부서의 소속은 아무 권한도 없고(`dept_role`), 활성 부서 소속이 없으면 배정 대기로 본다. 교회 관리자 권한은 부서 활성 여부와 무관하다. 부서 관리자는 설정 컬럼(`teachers_can_view_all`·`teachers_can_view_other_phones`·`show_late_button`·`age_display`·`show_teacher_attendance`·`term_preset`·`reminder_include_review`)만 바꾼다.
- `departments.teachers_can_view_all`: 부서 단위 일괄 스위치(기존 `app_settings`에서 이동). 판단은 RLS(`can_access_class`)가 한 곳에서 한다. 교사별 개별 설정은 두지 않는다.
- `departments.teachers_can_view_other_phones`: 교사가 담당 반이 아닌 학생의 전화번호를 볼 수 있는지. `teachers_can_view_all`이 켜져 있을 때만 의미가 있다.
- `student_contacts`: RLS는 행 단위라 `students` 컬럼으로는 전화번호만 막을 수 없어 분리했다. 볼 수 없는 번호는 조회 결과에서 빠져 미입력과 구분되지 않으므로, 화면은 `can_view_contacts(class)`를 따로 물어 안내 문구를 정한다. 학생과 따로 저장하므로 전화번호만 실패할 수 있다.
- `classes.is_newcomer`: 출석 입력 화면의 새가족 추가가 학생을 넣는 반. 부서 생성 시 트리거(`departments_create_newcomer_class_trigger`)가 `새가족`이라는 이름으로 만들고, 기존 부서는 `0018`이 이름이 `새가족`·`새친구`인 반을 지정하거나 새로 만들었다. 이름은 바꿀 수 있으므로 이름이 아니라 이 컬럼으로 찾는다. 비활성화는 트리거(`classes_keep_newcomer_active_trigger`, `newcomer_class_must_be_active`)가 막고, authenticated는 이 컬럼을 update할 수 없다.
- `departments.show_teacher_attendance`·`term_preset`: 표시 전용 설정. 기록·권한·통계 함수에는 영향이 없다. 용어 두 벌은 `lib/terms.ts`에 있다(`school` = 반·교사·학생, `youth` = 목장·리더·청년).
- `teacher_departments.student_id`: 청년부 리더는 출석 대상인 청년이기도 해서 소속과 학생 행을 연결한다. 한 학생은 한 소속에만 연결되고(unique), 연결할 때 그 학생의 반이 소속 부서 반이어야 한다(트리거 `teacher_departments_check_student_trigger`, `student_not_in_department`). 연결한 뒤 학생만 다른 부서로 옮기면 연결은 남지만 재편성에서 무시된다.
- `students.birth_date`·`grade_offset`: 학년·나이는 저장하지 않고 앱(`lib/studentAge.ts`)이 조회 기준일로 계산한다 — 진급은 매년 1월 첫 주일, 학년 = 학년도 − 출생연도 − 6 + `grade_offset`(+1 = 빠른 년생, −1 = 유급·유예). 표시 방식(학년/나이/개월 수/기수)은 부서 `age_display`가 정한다. `birth_date`가 없으면 기존 `grade`로 폴백 표시한다(`grade`는 읽기 전용, 생년월일 입력이 끝나면 그 시점의 다음 번호 마이그레이션에서 삭제).
- `students`의 추가 개인정보 6개(`school`~`baptism`): 조회·쓰기 범위는 `students` 행과 같다. 이름+생년월일 unique 제약은 없다 — 동명이인·같은 생일이 있을 수 있어 일괄 등록의 같은 학생 판단은 앱(`lib/studentImport.ts`)이 한다. 설계: [student-import.md](screens/student-import.md).

- `push_subscriptions.endpoint`: 푸시 서비스가 기기마다 준 주소이고 서버가 여기로 POST한다. 내부망 주소를 넣을 수 없게 호스트를 제한한다. 기본키를 uuid로 두지 않는 이유는 같은 기기의 재구독·계정 변경을 `on conflict (endpoint)`로 한 행에 모으기 위해서다.
- `notification_log`: 중복 발송 방지용. 먼저 insert에 성공한 호출만 보낸다. 앱 화면에는 쓰지 않는다.
- `attendance` unique `(date, student_id)`: 같은 학생이 같은 날 두 번 기록되는 것을 DB가 막는다. 저장 로직은 먼저 조회해서 insert·update를 고르지 않는다. 단건은 `upsert(onConflict: 'date,student_id')`, 일괄 저장은 `ON CONFLICT DO NOTHING` insert와 `last_modified_at`을 조건으로 건 update로 쓴다(`lib/db/versionedWrite.ts`) — 동시에 저장해도 하나로 수렴하고, 늦게 도착한 이전 요청이 나중 값을 덮지 않는다.
- `attendance.recorded_by`/`last_modified_by`는 `teachers.id`(uuid, Supabase Auth 사용자 id와 동일)를 참조한다. 화면에 표시할 이름이 필요하면 조인해서 가져온다 — 별도 텍스트 컬럼으로 이름을 중복 저장하지 않는다.
- `classes`에는 담당 교사 컬럼을 두지 않는다. "이 반 담당 교사가 누구인지"는 `teacher_classes` 조인으로 구한다.
- `class_weekly_reviews` 행은 삭제하지 않는다(delete 미부여) — 답글이 FK로 걸려 있어 행이 사라지면 답글이 유실되기 때문이다. 내용을 지우면 빈 문자열(`body = ''`)로 남고, 화면은 이를 "총평 없음"으로 취급한다.
- 총평 마지막 수정자·답글 작성자 이름은 `list_teacher_names(ids uuid[])`(security definer, 활성 소속이 있는 사용자만 호출)로만 읽는다 — `teachers`는 본인·교회 관리자·그 사람이 속한 부서의 관리자만 조회할 수 있기 때문이다. id/이름만 반환한다.

### 인덱스

`teacher_attendance(member_id, date desc)`(소속별 이력), `teacher_departments(teacher_id)`, `push_subscriptions(teacher_id)`, `classes(department_id)`, `attendance(student_id, date desc)`(학생 상세의 출석 이력), `attendance(class_id, date)`(반별 조회), `students(class_id)`(반별 학생 목록·RLS 조인). `unique(date, student_id)`는 `student_id` 단독 조회를 커버하지 못해서 별도로 둔다.

## RLS 정책

기본 방침: 권한은 "로그인 여부"가 아니라 **활성 부서 소속**으로 판단한다. 모든 헬퍼가 `teacher_departments`의 활성 소속(로그인해 연결된 행만)과 `teachers.is_active`/`is_church_admin`을 기준으로 하므로, 소속 없는 사용자·차단된 계정은 어떤 행도 읽거나 쓸 수 없다. 최종 정의는 `supabase/migrations/0012_departments.sql`이 단일 소스다(`can_access_class`·`can_view_contacts`는 `0018_newcomer_class.sql`).

정책에서만 쓰는 조회 헬퍼(`class_dept`·`member_dept`·`is_attendance_member`·`is_account_active`)는 API(PostgREST)에 노출되지 않는 `private` 스키마에 있다. authenticated에 스키마 usage와 실행 권한만 준다.

| 헬퍼 (모두 security definer) | 의미 |
| --- | --- |
| `is_church_admin()` | 활성 계정 + `is_church_admin` |
| `dept_role(dept)` | 그 부서에서의 활성 역할. 교회 관리자는 모든 부서에서 `'admin'`, 차단 계정은 항상 null, 사전 등록 행은 권한 없음 |
| `private.is_account_active()` | 본인 계정이 차단되지 않음. `teacher_departments`·`teacher_classes`의 본인 행 조회 조건(차단되면 본인 소속·담당 반도 안 보인다. `teachers` 본인 행은 차단 안내용으로 계속 보인다) |
| `private.class_dept(class)` / `private.member_dept(member)` | 반 / 소속의 부서 |
| `can_access_class(class)` | admin → true, teacher → 그 부서 `teachers_can_view_all` 또는 담당 반 또는 새가족 반(`is_newcomer`), 그 외 false |
| `can_view_class(class)` | `can_access_class` 또는 그 부서 pastor |
| `can_view_contacts(class)` | 전화번호 조회: admin·pastor → true, teacher → 담당 반 또는 새가족 반 또는 (`teachers_can_view_all`과 `teachers_can_view_other_phones`가 모두 켜짐), 그 외 false |
| `private.is_attendance_member(member)` | 활성 `role='teacher'` 소속(사전 등록 포함, 연결된 계정이 차단됐으면 제외) |

| 테이블 | 조회 | 쓰기 |
| --- | --- | --- |
| `departments` | 그 부서에 역할이 있는 사람 | update: 그 부서 admin(이름·활성은 교회 관리자만, 트리거). GRANT는 `name`·`is_active`·`age_display`·`teachers_can_view_all`·`teachers_can_view_other_phones`·`show_late_button`·`reminder_include_review`·`updated_by` 컬럼만 / 추가·순서(`sort_order`) 변경은 `create_department`·`move_department`로만(직접 insert·delete 권한 없음, 삭제는 하지 않고 비활성화) |
| `teacher_departments` | 본인 행(차단 계정 제외), 그 부서 admin | insert는 함수로만(`add_department_member`). update(`name`·`email`·`role`·`is_active` 컬럼만 GRANT): 그 부서 admin. delete: 그 부서 admin, 사전 등록 행만 |
| `teachers` | 본인, 교회 관리자, 그 사람이 속한 부서의 admin | insert는 `register_self()`로만, update는 교회 관리자(`is_active`·`is_church_admin` 컬럼만 GRANT — id·email·name·created_at은 바꿀 수 없다) |
| `classes` | 그 부서에 역할이 있는 사람 | 그 부서 admin |
| `teacher_classes` | 본인 행(차단 계정 제외), 반 부서의 admin | 반 부서의 admin |
| `students` | `can_view_class` | 반 부서의 admin(다른 부서 반으로 옮기려면 두 부서 모두 admin). 교사·교역자는 `add_newcomer`로 새가족 반에 추가만 |
| `student_contacts` | 학생의 현재 반 기준 `can_view_contacts` | insert·update: 그 반 부서의 admin |
| `attendance` · `student_notes` | `can_view_class` | `can_view_class`(교역자 쓰기 포함). `attendance`는 트리거(`attendance_keep_student_class`)가 새 행의 `class_id` = 학생의 현재 반을 강제하고, 기존 행의 `student_id`·`class_id`(당시 반)는 바꾸지 않는다 |
| `teacher_attendance` | 소속 부서에 역할이 있는 사람 | 같음 + 대상이 `is_attendance_member` |
| `class_weekly_reviews` | `can_view_class` | `can_access_class`(교역자 제외) |
| `class_review_replies` | 부모 총평 반 기준 `can_view_class` | insert: 본인 명의 + 총평 반 부서의 pastor / delete: 본인 답글 |
| `push_subscriptions` | 본인 행(차단 계정 제외) | insert·update는 `save_push_subscription`로만 / delete: 본인 행(차단 계정 제외) |
| `notification_log` | 없음(정책·GRANT 없음, service_role만) | 없음 |

테이블 권한(GRANT): `0012`가 모든 public 테이블에서 anon·authenticated 권한을 먼저 회수하고(클라우드는 새 테이블에 전체 권한을 기본으로 준다), authenticated에 select와 앱이 쓰는 쓰기만 다시 준다. update는 컬럼 단위다(upsert는 보내는 컬럼 전부에 update 권한이 필요하다). anon은 테이블 권한이 없다.

| 테이블 | insert | update 컬럼 | delete |
| --- | --- | --- | --- |
| `departments` | — (`create_department`) | name, is_active, age_display, teachers_can_view_all, teachers_can_view_other_phones, show_late_button, show_teacher_attendance, term_preset, reminder_include_review, updated_by | — |
| `teacher_departments` | — (함수) | name, email, role, is_active, student_id | O |
| `teachers` | — (`register_self`) | is_active, is_church_admin | — |
| `classes` | O | name, is_active | — |
| `teacher_classes` | O | — | O |
| `students` | O | name, class_id, birth_date, grade_offset, is_active, enrolled_date, school, guardian_name, guardian_relation, infant_baptism, catechumen, baptism | — |
| `student_contacts` | O | student_id, phone, guardian_phone | — |
| `attendance` | O | date, class_id, student_id, status, comment, recorded_by, last_modified_by | — |
| `student_notes` | O | — | O |
| `teacher_attendance` | O | date, member_id, status, comment, recorded_by, last_modified_by | — |
| `class_weekly_reviews` | O | week_start, class_id, body, recorded_by, last_modified_by | — |
| `class_review_replies` | O | — | O |
| `push_subscriptions` | — (`save_push_subscription`) | — | O |

service_role 권한(`0020`): 리마인드 발송이 쓰는 것만 준다. `departments`·`teacher_departments`·`teachers`·`classes`·`teacher_classes`·`students`·`attendance`·`class_weekly_reviews`는 select, `push_subscriptions`는 select·delete, `notification_log`는 select·insert·delete. RLS를 우회하므로 `lib/db/push.ts`의 발송용 함수에서만 쓴다.

함수: `register_self()`(로그인마다 호출 — 본인 계정 행 생성 + 이메일로 사전 등록 연결), `list_unassigned_users()`(부서·교회 관리자만, 활성 소속 없는 사용자의 id·이름·현재 확인된 Auth 이메일·가입 시각), `add_department_member(dept, name, email, role)`(이미 로그인한 이메일이면 연결된 소속 `'linked'`, 아니면 사전 등록 `'pending'`), `link_pending_member(member, user)`(사전 등록을 배정 대기 사용자에게 수동 연결), `assign_unassigned_user(dept, user, role)`(배정 대기 목록에서 고른 사용자를 사용자 id로 추가 — 이메일로 다시 찾지 않는다), `list_attendance_teachers(dept)`(교사 출석 대상 명단 — 소속 id·이름·담당 반·로그인 전 여부만), `list_teacher_names(ids)`(호출자가 볼 수 있는 총평·답글·메모의 작성자 이름만), `create_department(name)`·`move_department(dept, direction)`(교회 관리자 전용, 부서 추가 시 맨 뒤 순서 할당과 한 칸 이동을 같은 advisory lock 안의 한 트랜잭션에서 처리 — 이동 후 전체 순서를 0..n-1로 다시 매긴다), `students_recorded_elsewhere(date, student_ids)`(호출자가 현재 반 출석을 쓸 수 있는(`can_view_class`) 학생 중 같은 날짜에 다른 부서 반으로 기록된 출석이 있는 학생 id만 — 반 이동 학생의 이전 부서 기록을 출석 입력에서 덮어쓰지 않게 하는 판정용, 이전 부서·상태·코멘트는 주지 않음), `add_newcomer(dept, name, birth_date, date, allow_duplicate)`(`0018`, 그 부서의 관리자·교사·교역자 — 새가족 반에 학생을 등록하고 그 날짜를 `출석`으로 기록, 한 트랜잭션. 같은 부서에 같은 이름(대소문자·앞뒤 공백 무시, 비활성 포함)의 학생이 있고 `allow_duplicate`가 false면 저장하지 않고 null. 부서 단위 advisory lock으로 동시 추가를 직렬화), `can_reset_password(target)`(`0013`, 관리자 임시 비밀번호 재설정 판정 — 호출자 세션 기준 boolean만. 본인·차단 계정·계정 행 없는 대상은 false, 활성 교회 관리자는 그 외 모두 true, 부서 관리자는 대상이 교회 관리자가 아니고 활성 부서의 활성 소속이 1개 이상이며 그중 관리자 소속이 없고 전부가 호출자가 관리하는(`dept_role = 'admin'`) 부서일 때만 true. 실제 재설정은 앱 서버가 true일 때만 서비스 키로 Auth admin API를 부른다), `save_push_subscription(endpoint, p256dh, auth)`(`0020`, 본인 명의로 구독 저장 — 같은 endpoint가 있으면 소유자를 호출자로 바꾼다. 차단 계정·anon 불가). 연결은 그 시점 `auth.users`의 확인된 이메일(소문자, `email_confirmed_at` not null)과 활성 계정 기준이며, 차단된 계정은 자동·이메일 연결하지 않는다. 마지막 교회 관리자 보호 트리거는 `pg_advisory_xact_lock`으로 동시 해제를 직렬화한다. 통계 함수 `class_month_stats(month, dept)`·`student_month_stats(class, month, dept)`·`attendance_trend(from, to, unit, dept)`는 security invoker라 호출자 RLS가 그대로 적용되고, 반 목록은 부서와 `can_view_class`로 거른다. `teacher_month_stats(month, dept)`(`0015`)도 security invoker이고, 활성 교사 소속(`is_attendance_member`)의 기록만 교사별 행과 부서 합계 행(`member_id` null)으로 집계한다.

`mark_tutorial_seen()`(`0021`, security definer): 본인 행의 `tutorial_seen_at`이 null일 때만 현재 시각으로 채운다. authenticated만 실행할 수 있다. 로그인 확인이 이 컬럼을 읽으므로 프로덕션에는 코드 배포보다 `0021`을 먼저 적용한다. 설계: [tutorial.md](screens/tutorial.md).

`0019`에서 바뀌거나 더해진 함수:

- `students_recorded_elsewhere(date, student_ids)`: 다른 부서 반으로 기록된 학생에 더해, 기록의 반을 호출자가 볼 수 없는(`can_view_class`가 false) 학생도 돌려준다. 담당 반만 보는 교사가 재편성·반 이동 전 기록을 덮어쓰려다 일괄 저장 전체가 RLS에 막히는 것을 피한다.
- `update_department_member(member, patch)`: 로그인한 소속의 활성·역할·학생 연결·담당 반을 한 트랜잭션에서 바꾼다(하나라도 실패하면 아무것도 바뀌지 않는다). `patch`는 `{"is_active", "role", "student_id", "class_ids"}` 중 바꿀 것만 담는다. 결과가 활성 `teacher`이고 이 부서의 활성 학생과 연결돼 있으면 담당 반은 그 학생의 반 하나가 된다. 결과가 비활성이면 연결만 저장하고, 다시 활성화할 때 담당 반을 맞춘다. 비활성 소속에 담당 반을 더하면 `member_inactive`, 로그인 전 소속에 연결·담당 반을 주면 `member_not_logged_in`이다. security invoker이고, 그 부서 `admin`이 아니면 `member_not_found`다.
- `reorganize_classes(dept, groups)`: 목장(반) 재편성. `groups`는 `[{"name", "student_ids"}]`. 새 반 생성 → 학생 이동 → 옛 반 비활성화 → 연결된 활성 `teacher` 소속의 담당 반을 본인 반 하나로 교체를 한 트랜잭션에서 한다. `attendance`는 건드리지 않는다. security invoker라 기존 RLS가 쓰기를 막고, 그 부서 `admin`이 아니면 `forbidden`이다. 부서의 활성 학생이 빠지거나(`missing_student`, 비활성 반에 남은 활성 학생 포함) 두 번 배정되거나(`duplicate_student`) 다른 부서·비활성 학생이 섞이거나(`invalid_student`) 반 이름이 겹치면 전체를 취소한다. 새가족 반(`classes.is_newcomer`가 있는 스키마)은 비활성화하지 않고, 그 반 학생의 배정은 선택이다.

정책을 추가/수정할 때마다 교사·관리자·교역자·배정 대기 계정으로, 그리고 `teachers_can_view_all`을 켠 상태/끈 상태 양쪽에서 실제 조회·쓰기 동작을 확인한다 — RLS는 조건을 하나만 잘못 걸어도 "테이블은 있는데 아무것도 안 보이는" 문제가 조용히 발생한다. 핵심 케이스는 `supabase/tests/rls.test.sql`에 있고, 청년부(리더 연결·재편성·읽기 전용 판정)는 `supabase/tests/youth.test.sql`에 있다.

## 마이그레이션 관리

- 모든 스키마 변경은 `supabase/migrations/NNNN_설명.sql` 파일로 작성하고 git으로 버전 관리한다. Supabase Studio(웹 UI)에서 테이블을 직접 고치고 마이그레이션 파일에 반영하지 않는 방식은 로컬 스키마와 실제 DB가 어긋나는(drift) 원인이 되므로 지양한다.
- 컬럼 추가/제약조건 변경처럼 기존 데이터에 영향을 주는 마이그레이션은 로컬(`supabase start`)에서 먼저 검증한 뒤 `supabase db push`로 반영한다.

## 반 이동 처리

학생이 다른 반으로 옮기면 `students.class_id`만 새 반으로 `update`한다. 이미 쌓인 `attendance` 행들의 `class_id`는 건드리지 않는다 — "그 날짜에 어느 반 소속으로 출석했는지"라는 과거 사실이 바뀌면 안 되기 때문이다. 따라서:

- "현재 이 반 학생 목록"이 필요하면 `students.class_id`로 조회.
- "이 반의 과거 출석 이력"이 필요하면 `attendance.class_id`로 조회 (반이 바뀌기 전 학생의 기록도 그 반에 남아 있어야 정확함).

목장 재편성(`reorganize_classes`)도 같은 원칙이다. 재편성마다 새 반을 만들고 옛 반을 비활성화하므로 과거 기록은 당시 목장에 남는다. 통계 함수는 활성 반만 집계해 지난 목장은 통계에 나오지 않고, 출석 기록 엑셀과 학생 상세에서 확인한다.

## 엑셀 내보내기 쿼리 가이드

엑셀 산출물은 화면에 필요한 최소 컬럼만 내려주는 조회 함수와 별개로, 내보내기 전용 쿼리에서는 조인해서 사람이 읽을 수 있는 형태로 만든다.

- **출석 기록 원본 내보내기 (P1)**: `attendance` × `students.name` × `classes.name`(기록 당시의 반) 조인 — `lib/db/attendanceExport.ts`. 컬럼: 날짜, 반, 학생, 상태, 코멘트, 최종수정시각. 기록자·최종수정자 이름은 일반 교사가 RLS상 읽을 수 없어 넣지 않는다. API `max_rows`(1,000행)를 넘으면 조용히 잘리므로 `range`로 끝까지 나눠 읽는다. 범위·버튼 동작은 [attendance-input.md](screens/attendance-input.md#엑셀로-내보내기).
- **통계 리포트 내보내기 (P3)**: 반별/학생별로 `status`를 `group by`해서 월간 집계(출석/지각/결석/공예배 횟수, 출석률)한 결과를 내보낸다. 집계는 Postgres 함수(`class_month_stats`, `student_month_stats` — `0006_statistics_functions.sql`, 0012에서 부서 인자 추가, 출석률 정의는 [statistics.md](screens/statistics.md#출석률-정의-중요--반드시-이-정의를-그대로-구현할-것))로 계산하고(대시보드 추세는 `attendance_trend` — `0011_dashboard_functions.sql`, 교사 통계는 `teacher_month_stats` — `0015_teacher_statistics.sql`), Next.js는 결과 행을 `exceljs`로 `.xlsx`로 변환하는 역할만 한다 — 통계 로직을 클라이언트나 애플리케이션 코드에 중복 구현하지 않는다.
- 내보내기 Route Handler는 `lib/xlsx.ts`의 산출물별 `build*Workbook` 함수(조회 결과 → `.xlsx` 버퍼)를 통해서만 파일을 생성한다 — 화면마다 `exceljs` 호출 코드를 따로 짜지 않는다.
