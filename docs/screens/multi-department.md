# 멀티 부서 확장 설계

- as-is: 청소년부 한 부서 전용, 관리자가 이메일로 초대한 사람만 로그인
- to-be: 한 교회 안의 여러 부서(영아부·유치부·초등부·청소년부)가 한 앱·한 Supabase 프로젝트를 함께 쓴다. 초대 없이 누구나 Google로 로그인하고, 관리자가 부서에 배정해야 화면이 열린다.
- 상태: **설계 확정 (2026-12-18) — 1·2·3단계 구현 완료(`0012`, 프로덕션 미적용). 남은 것은 `grade` 삭제(운영 생년월일 입력 후)뿐이다**. 청년부 지원(`0019`)은 아래 "청년부" 절. 구현 내용은 AGENTS.md·`docs/data-model-guide.md`·`docs/auth-setup.md`·`docs/screens/teacher-attendance.md`·`docs/screens/master-management.md`의 현행 설명에 반영했다.
- 마이그레이션 번호: `0011`은 통계 대시보드(`0011_dashboard_functions.sql`)가 먼저 사용했다. 부서 확대는 `0012`, `grade` 컬럼 삭제는 삭제 시점의 다음 번호를 쓴다(`0013`은 관리자 비밀번호 재설정 `can_reset_password`, `0015`는 교사 통계, `0016`은 학생 추가 개인정보가 먼저 사용했다. 이미 적용한 번호보다 앞선 마이그레이션은 `db push`가 거부하므로 비어 있는 앞 번호는 쓰지 않는다).

## 확정된 결정 (2026-11-09, 2026-12-18 추가)

| 항목 | 결정 |
| --- | --- |
| 겸임 | 한 사람이 여러 부서에 속할 수 있다. 부서마다 역할이 다를 수 있다(예: 초등부 관리자 + 청소년부 교사). |
| 관리자 | **부서 관리자**(자기 부서의 교사·학생·반·설정) + **교회 관리자**(부서 생성/수정, 모든 부서 관리). |
| 설정 | `teachers_can_view_all`, `show_late_button`은 부서별. |
| 학년 | **학생은 생년월일 + Grade Offset(유급/빠른, 기본 0)을 저장**하고, 학년·나이는 DB에 저장하지 않고 앱 서버(`lib/`)에서 계산한다. 부서 설정으로 학년 표시(초1·중2…) / 나이 표시(5세…)를 고른다. 아래 "학년·나이 계산". |
| 초대 폐지 · 사전 등록 | 초대 제도(`teacher_invites`)를 폐지하고 **부서 소속 사전 등록**으로 대체한다. 부서 관리자가 아직 로그인하지 않은 교사를 이름(+이메일 선택)으로 부서에 등록하면 바로 교사 출석 대상이 되고, 그 교사가 처음 로그인하면 이메일로 소속이 자동 연결되어 그동안의 출석 기록이 이어진다. 아래 "로그인 흐름"·"권한". (2026-12-18 확정) |
| 영아부 표시 | 부서 표시 설정에 **개월 수**(`age_display = 'months'`)를 추가한다. 영아부는 이 모드를 쓴다. 아래 "학년·나이 계산". (2026-12-18 확정) |
| 목사님 | 소속 부서 학생의 출석·당일 코멘트·학생 메모를 **조회하고 수정**할 수 있다(현재 DB의 조회 전용에서 확대). 아래 "권한". (2026-12-18 확정) |
| 로그인 | **초대 없음.** Google 계정이면 누구나 로그인되고 사용자 행이 생긴다. 활성 부서 소속이 없으면 아무 데이터도 보이지 않는다(대기 화면). 관리자가 부서에 배정하면 그때부터 사용 가능. 미리 사전 등록된 이메일이면 첫 로그인에 바로 사용 가능. |

## 원칙

1. **부서는 "반"에 붙인다.** 출석·코멘트·메모·주간 총평은 모두 이미 `class_id`(직접 또는 학생 경유)를 갖고 있다. 그래서 `classes.department_id` 하나만 추가하면 학생 데이터 전부의 부서가 결정된다. `students`·`attendance`·`student_notes`·`class_weekly_reviews`에는 컬럼을 추가하지 않는다. 부서를 직접 가져야 하는 것은 반에 종속되지 않는 것뿐이다: 교사 소속·역할, 교사 출석, 설정.
2. **권한은 "로그인 여부"가 아니라 "활성 부서 소속"으로 판단한다.** 화이트리스트(= `teachers`에 행이 있는가)는 더 이상 접근 제어가 아니다 — 아무나 행을 가질 수 있다. 모든 RLS 헬퍼가 `teacher_departments`의 활성 소속을 기준으로 하므로, 소속 없는 사용자는 정책상 어떤 행도 읽거나 쓸 수 없다.

## 스키마 변경 (마이그레이션 `0012_departments.sql` 한 개)

```
departments                (신규)
  id uuid pk, name text unique, sort_order int, is_active bool,
  age_display text not null default 'grade' check (age_display in ('grade', 'age', 'months')), -- 학생 옆에 학년/나이/개월 수 중 무엇을 보일지(0019에서 'cohort' 추가)
  teachers_can_view_all bool not null default true, -- app_settings에서 이동
  show_late_button bool not null default true,      -- app_settings에서 이동
  updated_by, updated_at, created_at

classes             + department_id uuid not null references departments
                      반 이름 unique를 (department_id, lower(btrim(name)))로 변경 — 부서가 다르면 같은 반 이름 허용

teachers            = "로그인한 사용자" 테이블로 의미가 바뀐다(이름은 유지 — 코드·FK 변경 최소화)
                    + is_church_admin bool not null default false
                    - role (teacher_departments로 이동 후 drop)
                    is_active는 "계정 전체 차단"(스팸 계정 숨김 등) 용도로 좁아지고 교회 관리자만 바꾼다.
                    행 생성: 본인만, register_self() 함수로(아래 "로그인 흐름").

teacher_departments (신규, teachers.role 대체 — 실질적인 화이트리스트 + 교사 출석 대상 명부)
  id uuid pk,                             -- 소속(멤버) id. 교사 출석이 이 id를 가리킨다
  department_id not null,
  teacher_id uuid null references teachers, -- null = 사전 등록만 되고 아직 로그인하지 않은 교사
  name text not null,                     -- 사전 등록 때 입력한 이름. 연결 후 화면 표시는 teachers.name 우선
  email text null,                        -- 첫 로그인 자동 연결용(선택). 저장 시 lower(btrim())
  role in ('admin','teacher','pastor'),
  is_active bool not null default true,   -- 부서 단위 비활성화 (부서 관리자가 쓰는 스위치)
  unique(teacher_id, department_id)       -- 연결된 사람은 부서당 1행 (null은 중복 허용)
  unique(department_id, email) where teacher_id is null and email is not null
  check: 사전 등록(teacher_id null)은 role = 'teacher'만 허용 — 권한 역할은 로그인한 사람에게만 준다

teacher_classes     반의 부서에 활성 소속(teacher_id 연결됨)인 교사만 매핑 가능 — 트리거로 검사.
                    소속을 비활성화해도 그 부서 반 매핑은 남긴다(권한은 dept_role이 막고, 다시 켜면 복구).

teacher_invites, teacher_invite_classes, claim_teacher_invite(), is_attendance_invite()
                    drop (초대 제도 폐지 — 남은 초대는 사전 등록 소속으로 이관, 아래 "기존 데이터 이관" 4번)

teacher_attendance  + member_id uuid not null references teacher_departments(id) on delete restrict
                    - teacher_id, - invite_id
                    unique(date, teacher_id) → unique(date, member_id)
                    → 부서는 member_id로 정해지므로 department_id 컬럼을 따로 두지 않는다.
                      겸임 교사는 부서별 소속 행이 다르므로 부서별로 따로 출석 기록
                    → 출석 기록이 있는 소속은 삭제하지 않고 비활성화한다(restrict).
                      기록 없는 사전 등록은 삭제 가능

students            + birth_date date (nullable — 기존 학생은 값이 없음. 미래 날짜 금지 check)
                    + grade_offset smallint not null default 0 check (grade_offset between -3 and 3)
                      (+1 = 또래보다 한 학년 위: 빠른 년생·조기 입학 / -1 = 한 학년 아래: 유급·유예)
                    grade 컬럼은 생년월일 입력이 끝난 뒤 drop (아래 "기존 데이터 이관" 7번 — 0012에서 바로 지우지 않음)

app_settings        drop (값은 청소년부 행으로 이관)
```

### 기존 데이터 이관 (같은 마이그레이션, 트랜잭션 1개)

1. `departments`에 `청소년부` 1행 생성. `app_settings` 값 복사, `age_display = 'grade'`.
2. 모든 `classes`의 `department_id` = 청소년부.
3. 모든 `teachers` → `teacher_departments(청소년부, teacher_id, name, 기존 role, 기존 is_active)`. 기존 활성 `admin`은 `is_church_admin = true`도 켠다(지금 관리자가 새 부서를 만들 수 있어야 하므로).
4. **남은 초대 이관**: `teacher_invites`의 각 행 → `teacher_departments(청소년부, teacher_id = null, 초대 name·email, role)`. 초대 role이 `teacher`가 아니면(사전 등록은 teacher만 허용) 예외로 중단한다 — 적용 전에 프로덕션 남은 초대(2026-12-18 기준 4건)의 role을 확인한다. 초대 담당 반(`teacher_invite_classes`)은 사전 등록에 반 매핑이 없으므로 버리고, 첫 로그인 후 관리자가 다시 지정한다.
5. `teacher_attendance.member_id` 채우기: `teacher_id` 행은 3번의 소속 id, `invite_id` 행은 4번의 소속 id. 채운 뒤 `teacher_id`·`invite_id` drop, `member_id not null`. 가입 전 출석 기록이 그대로 보존된다.
6. 나머지 부서(영아부·유치부·초등부)는 마이그레이션에 넣지 않고 교회 관리자가 앱에서 만든다.
7. **학년 → 생년월일 전환**: 기존 `students.grade`에서 생년월일을 역산할 수 없으므로(연도만 추정 가능, 날짜는 모름) 값을 지어내지 않는다.
   - `0012`: `birth_date`·`grade_offset` 추가, `grade`는 그대로 두되 앱에서 쓰기 중단(읽기 전용 폴백). 표시 규칙: `birth_date`가 있으면 계산값, 없으면 기존 `grade` 값, 둘 다 없으면 "미지정".
   - 관리자가 학생 마스터에서 생년월일을 입력한다(청소년부 20명 규모). 학생 탭에 "생년월일 미입력" 표시로 남은 학생을 알 수 있게 한다.
   - `grade` 삭제 마이그레이션: 활성 학생 중 `birth_date`가 없고 `grade`만 있는 행이 있으면 예외로 중단, 없으면 `grade` drop + 폴백 코드 삭제.

## 학년·나이 계산 (`lib/studentAge.ts`, 순수 함수 + Vitest)

DB에는 생년월일·offset만 있고, 학년·나이는 **조회 기준일**(출석 화면은 선택한 날짜, 통계는 그 달/주, 학생 상세는 오늘)로 서버에서 계산해 내려준다. 기준일을 오늘로 고정하지 않는 이유: 작년 기록을 볼 때 그 당시 학년으로 보여야 하므로.

**진급은 매년 1월 첫 주**에 한다(교회 기준 — 학교의 3월 진급과 다름). 출석이 주일 단위이므로 경계는 "1월 첫 주일"로 정한다.

```
진급일(Y)        = Y년 1월의 첫 일요일                                 (1/1이 일요일이면 1/1)
학년도(기준일)   = 기준일 >= 그 해 진급일이면 그 해, 아니면 전년도       (예: 2027-01-02(토)은 아직 2026학년도, 2027-01-03(주일)부터 2027학년도)
나이             = 학년도 - 출생연도                                    (offset 미적용, 한 학년도 동안 바뀌지 않음)
학년 번호        = 나이 - 6 + grade_offset                              (2019년생 → 2026학년도 초1, offset +1이면 초2)
학년 표시        = 1~6 → 초1~초6, 7~9 → 중1~중3, 10~12 → 고1~고3, 0 이하 → "미취학", 13 이상 → "졸업"
나이 표시        = "{나이}세"
개월 수 표시     = 기준일까지 실제 경과 개월(생일 일자가 안 지났으면 1개월 덜 셈) → "{n}개월"   (학년도·offset 무관)
기수 표시        = 출생연도 - 1947 - grade_offset → "{n}기"              (기준일 무관. 2002년생 55기, 2003년생 56기, 빠른 2003년생(offset +1) 55기)
```

- `age_display = 'grade'`면 학년 표시, `'age'`면 나이 표시, `'months'`면 개월 수 표시, `'cohort'`면 기수 표시(선배, 즉 숫자가 작은 기수가 위). 정렬은 표시값 기준 내림차순 → 이름(학년 모드는 학년 번호, 나이 모드는 나이, 개월 수 모드는 개월 수. 현행 "고3 → 중1 → 미지정" 순서와 같고, 미지정은 맨 아래).
- 생일이 지났는지에 따른 실제 만 나이는 쓰지 않는다 — 같은 반 아이들 나이가 학년도 중에 제각각 바뀌어 반 운영 단위와 맞지 않기 때문.
- `grade_offset`은 **학년에만** 적용한다. 나이 표시는 생년월일 그대로(유급·빠른과 무관하게 실제 출생연도 기준).
- 1월 첫 주일 이전 며칠(1/1~첫 주일 전날)은 전년도로 본다 — 그 사이에 주일이 없으므로 출석 화면에서는 문제가 없고, 통계의 월 단위 집계(1월)는 날짜마다 학년도를 따로 계산한다.
- 계산은 `lib/db/students.ts`·`lib/db/statistics.ts`·`lib/db/weeklyReview.ts` 등 학생을 내려주는 쿼리 헬퍼가 공통 함수를 호출해 `gradeLabel`(표시 문자열)·`ageRank`(정렬용)를 붙인다. 화면에는 생년월일 원본을 꼭 필요한 곳(학생 상세·학생 마스터)에만 내려준다(AGENTS.md "최소 데이터" 원칙).
- 통계 함수 `student_month_stats`는 `grade` 대신 `birth_date`·`grade_offset`을 반환하도록 바꾼다(반환 타입 변경이라 drop 후 create).

이관 직후 앱은 부서가 하나뿐이므로 기존 사용자에게는 지금과 똑같이 동작해야 한다 — 이것이 1단계의 검증 기준이다.

## 로그인 흐름

```
Google 로그인 (누구나 성공)
  → /auth/callback: 세션 교환 → register_self() 호출
      teachers에 본인 행이 없으면 생성(id = auth.uid(), email·name = Google 계정 정보). 있으면 생성은 건너뜀.
      그다음 매 로그인마다 사전 등록 연결: teacher_departments에서 teacher_id is null이고
      email = 본인 Google 이메일(소문자)인 행의 teacher_id를 본인으로 채운다.
      단, 이미 그 부서에 연결된 소속이 있으면 그 행은 건너뛴다(unique 충돌 방지 — 관리자가 정리).
      security definer, 본인 행만 만들 수 있고 is_church_admin/is_active는 기본값 고정(클라이언트가 지정 불가).
  → getAccess()
      unauthenticated              → /login
      teachers.is_active = false   → 로그인 차단 (교회 관리자가 막은 계정)
      활성 소속 0개                → 대기 화면 (아래)
      활성 소속 1개 이상           → 현재 부서로 앱 진입
```

- **대기 화면**: 데이터·메뉴 없이 "아직 부서에 배정되지 않았습니다. 담당 관리자에게 아래 이메일을 알려 주세요" + 로그인한 이메일 + 로그아웃 버튼만. 기존 `/login?error=not_allowed` 안내를 대체한다. 앱 내부 페이지·Server Action은 모두 이 상태에서 대기 화면으로 보낸다(`requireTeacher()`가 처리).
- 소속이 전부 비활성화된 기존 사용자도 같은 대기 화면을 본다.
- 교회 관리자는 소속이 없어도 앱에 들어올 수 있다(부서를 만들어야 하므로) — `교회 관리` 탭만 보이는 상태.
- 사전 등록된 교사는 첫 로그인에서 소속이 연결되므로 대기 화면을 거치지 않고 바로 앱에 들어온다.
- 최초 교회 관리자: 프로덕션은 이관 3단계로 해결. 새로 세팅하는 환경은 본인이 한 번 로그인한 뒤 SQL로 `is_church_admin = true` 1회 설정(`docs/auth-setup.md`에 기록).

## 권한 (RLS 헬퍼 재정의)

| 헬퍼 | 의미 |
| --- | --- |
| `is_church_admin()` | `teachers.is_active` + `is_church_admin` |
| `dept_role(dept)` | 그 부서에서의 활성 역할(`teacher_departments.teacher_id = auth.uid()`인 행만 — 사전 등록 행은 아무 권한도 주지 않는다. 없으면 null). 비활성 부서(`departments.is_active = false`)의 소속도 권한이 없다. 교회 관리자는 부서 활성 여부와 무관하게 모든 부서에서 `'admin'`(비활성 부서를 다시 켤 수 있어야 하므로). 계정이 차단(`teachers.is_active = false`)이면 항상 null |
| `private.class_dept(class)` | 반의 부서 (security definer, API에 노출되지 않는 `private` 스키마) |
| `can_access_class(class)` | `dept_role(class_dept(class))`가 admin → true / teacher → 그 부서 `teachers_can_view_all` 또는 `teacher_classes` 매핑 / 그 외 false |
| `can_view_class(class)` | `can_access_class` 또는 그 부서 pastor (기존 `or is_pastor()` 자리) |

- 기존 `is_admin()`·`is_pastor()`·`current_role_name()`을 쓰는 정책을 모두 위 헬퍼로 교체한다. 학생 데이터 정책은 대부분 `can_access_class(class_id)` 호출이라 헬퍼 교체만으로 바뀐다. 소속 없는 사용자는 모든 헬퍼가 false/null이라 자동으로 아무것도 못 본다.
- 마스터 쓰기 정책(`classes`, `students`, `teacher_classes`, `teacher_departments`): "대상 부서의 admin". `departments` 추가·순서 변경은 교회 관리자 전용 함수(`create_department`·`move_department`)로만 하고 직접 insert·delete 권한은 없다. 이름·활성 변경은 교회 관리자, 부서 설정 update는 그 부서 admin.
- `teachers`: 조회는 본인 / 교회 관리자 / 그 사용자가 속한 부서의 관리자. insert는 `register_self()`로만(직접 insert 정책 없음). update(이름·계정 차단·교회 관리자 지정)는 교회 관리자만.
- **미배정 사용자 조회**: 부서 관리자가 새로 로그인한 사람을 찾아 배정할 수 있도록 `list_unassigned_users()`(security definer)를 둔다 — 부서 관리자·교회 관리자만 호출 가능, 활성 소속이 하나도 없고 차단되지 않은 사용자의 id·이름·이메일·가입 시각만 반환. 교회 내부 도구라 미배정자의 이메일을 모든 부서 관리자에게 보여주는 것은 허용한다.
- **사전 등록·이메일 추가**: `add_department_member(dept, name, email, role)`(security definer) 하나로 처리한다. 호출자가 그 부서 admin인지 검사.
  - 그 이메일의 사용자(`teachers`)가 이미 있으면 바로 연결된 소속을 만든다(겸임 추가 — 부서 관리자는 다른 부서 사람을 조회할 수 없으므로 이메일로 추가).
  - 없거나 이메일을 비우면 사전 등록(`teacher_id = null`, role은 `teacher`만)으로 만든다. 즉시 교사 출석 대상이 된다.
  - 반환은 성공/실패와 "연결됨/사전 등록됨" 구분뿐이라 다른 부서 정보는 새지 않는다.
- **사전 등록 수동 연결**: 이메일 없이 등록했거나 다른 이메일로 로그인한 경우, 부서 관리자가 배정 대기 사용자 한 명을 사전 등록 소속 하나에 연결한다(`teacher_id`를 채움). 그 부서에 이미 연결된 소속이 있는 사용자는 거부.
- 사전 등록 소속의 이메일·이름 수정과 삭제(출석 기록이 없을 때만)는 그 부서 admin.
- 목사님: "모든 학생" → "소속 부서의 모든 학생". 전 부서 담당 교육목사님은 부서마다 pastor로 소속시킨다.
  목사님은 소속 부서 학생의 `attendance`·`student_notes`를 **조회·수정**한다(현재 DB는 조회 전용이라 이번에 확대).
  `attendance`·`student_notes`의 쓰기 정책을 `can_access_class` → `can_view_class`로 바꾼다. 반·학생 마스터(`classes`·`students`)와
  주간 총평 본문(`class_weekly_reviews`) 쓰기는 지금처럼 목사님에게 허용하지 않는다(총평은 답글로 참여).
- 총평 답글 작성(`class_review_replies_insert`): `current_role_name() = 'pastor'` → "답글 대상 총평의 반이 속한 부서의 pastor".
- 학생의 다른 부서 반 이동: `students` 쓰기 정책이 이동 전(using)·이동 후(with check) 반 모두 접근 가능해야 하므로
  두 부서 모두 관리 권한이 있는 사람(사실상 교회 관리자)만 가능하다. 과거 출석은 당시 반=당시 부서에 남고,
  `student_notes`는 학생을 따라가므로 새 부서에서 이전 메모가 보인다(진급 시 인수인계 목적상 의도된 동작).
- `list_teacher_names()`는 호출자가 볼 수 있는 총평·답글·메모의 작성자 이름만 돌려준다(작성자가 비활성·차단돼도 기록이 보이면 이름도 보인다). 부서 인자는 두지 않는다.
- 교사 출석: 입력·조회는 "로그인한 활성 사용자 전원" → "그 부서 활성 소속 전원". 대상은 그 부서 활성 `role='teacher'` 소속 행(연결 여부 무관 — 사전 등록 포함). `is_attendance_teacher(teacher_id)` → `is_attendance_member(member_id)`.
- 마지막 관리자 보호 트리거: `teachers` → "활성 교회 관리자 최소 1명"으로 변경. 부서 관리자는 0명이어도 교회 관리자가 관리할 수 있으므로 막지 않는다.
- 통계 함수(`class_month_stats`·`student_month_stats`·대시보드 `attendance_trend`)·`list_attendance_teachers()`에 `p_department_id` 인자 추가(`list_teacher_names()`는 볼 수 있는 기록의 작성자로 한정하므로 부서 인자가 없다). `attendance_trend`의 `can_access_class(c.id) or is_pastor()` 조건도 `can_view_class`로 바꾼다.

## 화면

- **현재 부서**: 상단 헤더에 부서 선택. 소속 부서가 1개면 숨긴다(청소년부만 쓰는 지금 화면과 동일). 선택값은 쿠키에 저장하고 서버(`lib/auth/index.ts`)가 "활성 소속 부서인지" 검증한 뒤 사용한다 — 쿠키는 신뢰하지 않고 RLS가 최종 방어.
- 출석 입력·학생 상세·통계·엑셀 내보내기: 반 목록·교사 목록·통계를 현재 부서로 한정. 반 id로 들어오는 기존 URL은 반 → 부서로 판단하므로 그대로 동작.
- 학생 탭: 학년 선택 → **생년월일 입력 + Grade Offset 선택**(-1/0/+1 등, 기본 0) + 입력값으로 계산한 학년/나이 미리보기. 생년월일 미입력 학생 표시.
- 설정(`/settings`): 진입 조건이 "현재 부서 admin"으로 바뀐다. 전역 설정 → "부서 설정"(조회 스위치·지각 버튼·**학년/나이 표시 선택**). 교회 관리자에게만 `교회 관리` 탭(부서 추가·이름·순서·비활성화, 계정 차단, 교회 관리자 지정).
- 교사 탭(현재 부서 기준):
  - 소속 교사 목록: 역할 변경·비활성화·담당 반 지정. 사전 등록 행은 "로그인 전" 표시, 이름·이메일 수정·삭제(출석 기록 없을 때)만 가능(역할은 teacher 고정, 반 지정 불가).
  - **배정 대기** 목록(`list_unassigned_users()`): 이름·이메일·로그인 시각 + "이 부서에 추가"(역할 선택) / "로그인 전 교사와 연결"(사전 등록 행 선택).
  - **교사 등록** 폼(`add_department_member`): 이름 + 이메일(선택) + 역할. 이미 로그인한 이메일이면 바로 소속, 아니면 "로그인 전"으로 등록.
  - 기존 초대 폼·초대 목록·초대 취소는 위 등록 폼과 사전 등록 행으로 대체된다.
- 교사 출석 탭: 사전 등록 교사도 출석 대상으로 함께 나오고 "로그인 전" 표시를 붙인다(현행 "가입 전" 표시와 같은 자리). 첫 로그인으로 연결되어도 같은 소속 id라 기록이 그대로 이어진다.

## 코드 영향 범위

- `lib/auth/index.ts`: `completeSignIn`이 화이트리스트 거부 대신 `register_self()` 호출. `getAccess()`에 "대기(소속 없음)" 상태 추가. `Teacher.role` → `memberships: {departmentId, role}[]` + `isChurchAdmin`, `requireTeacher()`가 현재 부서와 역할을 함께 반환, `requireAdmin()` → 현재 부서 admin 검사.
- 대기 화면(신규, `/pending` 등) + `app/login` 의 `not_allowed` 에러 안내 정리, `proxy.ts` 확인.
- 초대 → 사전 등록 교체: `app/actions/teachers.ts`의 초대 액션 → 교사 등록·연결 액션, `lib/db/teachers.ts`의 초대 쿼리 → 소속 쿼리, `components/settings/TeachersTab.tsx`·`SettingsScreen.tsx`의 초대 UI → 등록 폼·"로그인 전" 행. 교사 출석의 teacher/invite 이중 대상(`lib/teacherAttendanceTarget.ts`·`lib/attendance/attendanceFlushBody.ts`·`lib/db/teacherAttendance.ts`·`components/attendance/TeacherRow.tsx`·`app/actions/teacherAttendance.ts`)은 `member_id` 하나로 단순화하고 관련 테스트 갱신.
- `lib/db/settings.ts` → departments 기반으로 교체. `lib/db/teachers.ts`, `teacherAttendance.ts`, `statistics.ts`, `weeklyReview.ts`, `classes.ts`: 부서 인자 추가.
- 학년: `lib/studentAge.ts`(신규, 계산·테스트). `lib/gradeOptions.ts` 삭제(`grade` 삭제 이후), `lib/masterValidation.ts`의 `parseGrade` → `parseBirthDate`·`parseGradeOffset`. `lib/db/students.ts`의 `GRADE_ORDER` 정렬 → `ageRank` 정렬. 학년을 쓰는 곳: `app/actions/students.ts`·`attendance.ts`, `lib/db/weeklyReview.ts`·`statistics.ts`, `lib/statistics/weeklyOverview.ts`, `components/attendance/StudentRow.tsx`, `components/student-detail/StudentDetailScreen.tsx`, `components/settings/StudentsTab.tsx`, 통계 엑셀(`lib/xlsx.ts`) — 테스트(`students.test.ts`·`weeklyOverview.test.ts`·`masterValidation.test.ts`) 갱신.
- `app/actions/*`(attendance, classes, settings, students, teachers), 페이지/컴포넌트(`AppHeader`, `TeachersTab`, `AttendanceStatusRow` 등).
- `supabase/seed.sql`·`lib/auth/seedAccounts.ts`: 부서 2개 이상 + 겸임 교사 1명 + 미배정 사용자 1명 + 사전 등록 교사 1명(시드 계정 이메일과 일치, 첫 로그인 연결 확인용) 포함으로 갱신(권한 검증용, 개발 모드 테스트 로그인 버튼에도 추가).
- `supabase/tests/rls.test.sql`: 아래 "검증"의 역할별 케이스를 pgTAP으로 추가(기존 케이스는 부서 1개 기준으로 유지).
- `lib/database.types.ts` 재생성.

## 단계별 진행

1. **스키마·이관·RLS·로그인 구조** (`0012`) + 앱을 새 스키마에 맞춤(초대 → 사전 등록 교체, 대기 화면, 배정 대기 목록 포함 — 초대가 없어지면 배정 수단이 이것뿐이라 같은 단계에 들어가야 한다). 부서 1개 상태로 기존 사용자 동작이 그대로인지 확인 → 프로덕션 남은 초대의 role 확인 → 적용.
2. **부서 전환·부서별 필터** (헤더 선택, 모든 조회 부서 한정, 부서 설정·학년/나이 표시 선택, 겸임 이메일 추가). 학생 생년월일 입력 UI는 1단계에 포함(0012와 함께), 입력 완료 후 `grade` 삭제.
   - 2단계 구현 메모: 부서 선택 쿠키는 `department_id`(httpOnly). 선택 목록은 활성 부서의 활성 소속(교회 관리자는 모든 활성 부서, 역할 admin)이고, 쿠키가 목록에 없으면(잘못된 값·권한 상실·비활성 부서) 첫 부서로 돌아간다. 비활성 부서는 선택 목록에 없다(교회 관리자는 3단계 `교회 관리` 탭에서 관리한다). 학생·교사 출석 쓰기 검증은 현재 부서가 아니라 이용 가능한 부서 전체 기준이다(부서 전환 직전의 미저장 입력이 beacon으로 저장되므로). 스키마 변경은 `0012`에 판정 함수 `students_recorded_elsewhere` 1개를 더한 것뿐이고 테이블 구조는 그대로다.
   - 부서 단위 쓰기(설정·반·학생·교사 등록/수정)는 쿠키가 아니라 화면이 보낸 `departmentId` 기준으로 권한을 확인하고 그 부서에만 반영한다(다른 탭에서 부서를 바꿔도 이전 탭 저장이 엉뚱한 부서로 가지 않음). 출석 입력 목록은 기록 당시 반이 현재 부서인 기록만 합치고, 다른 부서에서 옮겨 온 학생의 같은 날짜 이전 부서 기록은 `students_recorded_elsewhere`(0012, security definer)로 판정해 읽기 전용(`이전 부서·반에서 기록됨`)으로 두고, 저장 경로는 그 학생만 빼고 나머지를 저장한다. 설정 화면은 렌더 부서 id를 key로 다시 마운트해, 다른 탭에서 부서가 바뀐 뒤의 재렌더에서 이전 부서 상태가 남지 않는다 — [attendance-input.md](attendance-input.md).
3. **부서 관리 UI** (교회 관리자 `교회 관리` 탭). 이후 영아부·유치부·초등부를 앱에서 생성.
   - 3단계 구현 메모: `0012`에 부서 추가·순서 이동 함수 `create_department`·`move_department`(순서 읽기·쓰기를 한 트랜잭션·같은 잠금에서), `teachers` update 컬럼 GRANT 축소(`is_active`·`is_church_admin`만), `departments`의 직접 insert·delete·`sort_order` update 권한 회수(관련 insert·delete 정책 삭제), 본인 차단 거부(`cannot_block_self`, 마지막 교회 관리자 보호 트리거 안)를 더했다. 설정(`/settings`)에 교회 관리자에게만 `교회 관리` 탭이 보이고, 서버 가드 `requireChurchAdmin()`이 탭 데이터와 모든 액션(`app/actions/churchAdmin.ts`)을 교회 관리자로 한정한다(부서 관리자·교사는 `교회 관리자만 할 수 있습니다.`, 배정 대기·차단은 각 화면으로 이동). 부서 비활성화 확인 창은 활성 소속 수와, 그중 실제로 앱 접근을 잃는 계정 수(연결된 활성 계정, 교회 관리자 아님, 다른 활성 부서 소속 없음)를 나눠 보여 준다. 계정 차단은 기존 세션도 다음 요청부터 접근이 막히고, 해제하면 같은 세션으로 다시 쓸 수 있다. 부서 탭은 활성·비활성 부서 전체를 보여 주고 추가·이름 변경·한 칸 위/아래 순서 변경·비활성화·다시 활성화를 한다(이름은 앞뒤 공백 제거 후 1~50자, 같은 이름은 대소문자·앞뒤 공백 무시하고 거부). 새 부서는 맨 뒤에 붙고, `새가족` 반이 함께 생긴다(`0018` 트리거). 순서는 헤더 부서 선택 순서다. 같은 탭의 계정 목록에서 교회 관리자 지정·해제와 계정 차단·해제를 하고, 확인 창에 대상 이름·이메일·소속과 영향을 보여 준다. 본인 계정 차단은 거부하고(다른 교회 관리자가 한다), 마지막 활성 교회 관리자 해제·차단은 기존 트리거가 막아 `활성 교회 관리자는 최소 1명이 있어야 합니다.`로 알린다.
   - 활성 부서가 하나도 없는 교회 관리자는 접근 상태 `noDepartment`가 되어 앱의 모든 화면이 `/settings`로 가고, 교회 관리 탭만 보인다(메뉴도 `관리`만). 부서를 만들거나 다시 켜면 다음 요청부터 그 부서로 들어간다. 일반 계정은 활성 소속이 없으면 지금처럼 `/pending`이다. 선택 중인 부서를 끄면 쿠키가 목록에 없으므로 다음 요청에서 첫 활성 부서로 돌아간다.

## 검증 ([development.md](../development.md#테스트-방법) 기준)

로컬 시드로 계정별 확인:
- 처음 로그인한 사용자: `teachers` 행 생성, 대기 화면만 보임, 어떤 테이블도 RLS로 0행(직접 API 호출 포함), `register_self()`로 `is_church_admin` 지정 불가.
- 부서 관리자가 배정 대기 목록에서 추가 → 다음 요청부터 앱 진입. 비활성화 → 다시 대기 화면.
- 교회 관리자 / A부서 관리자(B부서 데이터 안 보임·못 씀, B부서 교사 이메일 안 보임) / A·B 겸임 교사(부서 전환 시 각자 범위, A에서 비활성화해도 B는 정상) / A부서 목사님(B부서 총평에 답글 불가).
- `teachers_can_view_all`을 A만 끈 상태에서 B 교사 영향 없음.
- 학년 계산 유닛 테스트: 1월 첫 주일 전날/당일 경계(1/1이 일요일인 해 포함), 1월생·12월생, offset ±1이 학년만 바꾸고 나이는 그대로, 미취학·졸업 경계, 생년월일 없음(기존 grade 폴백 / 미지정), 과거 날짜 기준 조회 시 당시 학년.
- 개월 수 계산 유닛 테스트: 생일 전날/당일, 월말 생일(1/31생의 2월), 0개월.
- A부서 목사님: A부서 학생 출석·메모 수정 가능, B부서 학생은 조회·수정 불가, 반·학생 마스터 수정 불가.
- 부서 `age_display` 전환 시 출석 화면·학생 상세·통계·엑셀의 표시가 함께 바뀜. 미래 생년월일·범위 밖 offset 저장 거부.
- `grade` 삭제 마이그레이션: 생년월일 미입력 활성 학생이 있으면 중단되는지.
- 이미 가입한 교사를 이메일로 다른 부서에 추가 → 바로 연결 / 로그인한 적 없는 이메일 → 사전 등록.
- 사전 등록 교사: 로그인 전에 출석 입력 가능, RLS상 아무 권한 없음(`dept_role` null). 같은 이메일로 첫 로그인 → 대기 화면 없이 진입, 로그인 전 출석 기록이 그대로 보임. 이메일 대소문자 차이도 연결됨.
- 이메일 없는 사전 등록을 배정 대기 사용자와 수동 연결 → 기록 이어짐. 이미 그 부서 소속인 사용자는 연결 거부.
- 사전 등록에 `admin`·`pastor` 역할 저장 거부. 출석 기록이 있는 소속 삭제 거부(비활성화만 가능).
- 차단(`teachers.is_active = false`)된 계정은 소속이 있어도 진입 불가.
- 이관: 초대 행이 사전 등록 소속으로, `invite_id` 출석 기록이 `member_id`로 옮겨지는지. teacher가 아닌 초대가 있으면 `0012`가 중단되는지.

## 미정·주의

- 운영비: 규모가 약 4배(학생 ~100명, 교사 ~30명)가 되어도 Supabase·Vercel 무료 티어에 충분하다. 추가 비용 없음.
- 아무 Google 계정이나 `teachers` 행을 만들 수 있다. 데이터 노출은 없지만 배정 대기 목록이 지저분해질 수 있다 → 교회 관리자가 계정 차단으로 목록에서 숨긴다. 규모상 이것으로 충분하다고 본다.
- 사전 등록 이메일을 관리자가 잘못 적으면 그 이메일 주인이 첫 로그인 때 그 부서 교사(`teacher`)로 들어온다. 현행 초대와 같은 위험이며, 사전 등록은 teacher 역할만 허용해 피해 범위를 줄인다.
- 교사가 등록한 것과 다른 Google 계정으로 로그인하면 자동 연결되지 않고 배정 대기에 뜬다 → 관리자가 수동 연결한다.
- 학생의 부서 간 이동(유치부 → 초등부 진급): 반 이동과 같다(`students.class_id`를 다른 부서 반으로 변경, 과거 출석은 당시 반=당시 부서로 남음). 학년은 생년월일로 계산되므로 진급 때 학년을 따로 고칠 필요가 없다(매년 1월 첫 주일 자동 진급). 단, 반·부서 이동은 자동이 아니다 — 진급 주일에 관리자가 학생의 반을 직접 옮긴다.
- 학년 셈법(출생연도 차 − 6)은 한국 학제의 출생연도 기준 입학을 가정한다.

## 영아부 (2026-12-18 확정)

영아(0~3세 무렵)는 몇 개월 차이가 발달상 커서, 출생연도 차로 계산하는 나이(0세·1세)로는 같은 해 1월생과 12월생이 같은 값으로 묶인다. 그래서 영아부는 `age_display = 'months'`로 **실제 경과 개월 수**를 표시한다(위 "학년·나이 계산").

- 생년월일만 저장하므로 스키마 변경 없이 표시 모드 추가만으로 대응한다.
- 반 편성(개월 수 구간 등)은 운영 판단이며 앱은 반 이동을 자동으로 하지 않는다 — 다른 부서와 같이 관리자가 직접 옮긴다.

## 청년부

청년부도 부서 하나로 운영한다. 목장은 반(`classes`), 리더는 교사(`teacher`), 청년은 학생(`students`)이고 화면 용어만 다르다. 마이그레이션은 `0019_youth_department.sql`.

| 항목 | 결정 |
| --- | --- |
| 표시 | 학년·나이 대신 **기수**(`age_display = 'cohort'`). 생년월일이 없으면 기존 학년이 보이고 맨 아래로 정렬된다 |
| 용어 | 부서 설정 `term_preset`으로 두 벌 중 선택: `school`(반·교사·학생, 기본) / `youth`(목장·리더·청년). 임의 용어 입력은 없다. 단어는 `lib/terms.ts` 한 곳에 있고, 받침 유무가 같은 단어끼리 짝지어 조사를 그대로 쓴다 |
| 임원단 | 청년부의 부서 관리자(`admin`). 새 역할은 만들지 않는다. 설정·명단도 관리하고, 청년부에만 속한 비관리자 계정의 임시 비밀번호를 재설정할 수 있다 |
| 리더 | 담당 목장만 조회·입력(`teachers_can_view_all`을 끈다). 리더 본인도 출석 대상인 청년이라 소속을 청년 명단과 연결한다(`teacher_departments.student_id`) |
| 리더 출석 | 청년 출석(`attendance`)으로만 센다. `교사` 출석 탭은 `show_teacher_attendance`로 숨긴다 |
| 재편성 | 주기는 정하지 않는다. 재편성마다 **새 목장**(예: `2027-1 1목장`)을 만들고 옛 목장은 비활성화한다. 설정 `목장` 탭의 `목장 재편성`([master-management.md](master-management.md#목장-재편성)) |
| 지난 목장 | 통계(대시보드·월별·통계 엑셀)와 주간보고에 나오지 않는다. 기록은 지워지지 않으며 출석 기록 엑셀과 학생 상세에서 확인한다 |

용어를 바꾸지 않는 곳: 학생 일괄 등록 양식의 열 이름과 그 검증 문구(여러 부서를 한 파일로 올리고 파서가 열 이름을 읽는다), 여러 부서를 함께 다루는 `교회 관리` 탭, 부서 소속이 없는 화면, `관리자`·`목사님`.

재편성 뒤 알아 둘 점:

- 재편성 전 기간의 통계는 사실상 비어 보인다. 옛 목장은 빠지고 새 목장에는 그 기간의 기록이 없다.
- 리더는 옛 목장의 기록을 볼 수 없다. 과거 날짜에서 그 청년은 `이전 부서·목장에서 기록됨`으로 읽기 전용이고, 수정은 임원이 한다([attendance-input.md](attendance-input.md)).
- 재편성 전 날짜에 기록이 없던 청년을 나중에 입력하면 새 목장의 기록이 된다.
- 출석을 입력한 날 재편성하면 새 리더에게 그날 기록이 읽기 전용이 된다. 주중에 재편성한다.
- 지난 목장의 총평·답글은 화면에서 볼 수 있는 곳이 없다(DB에는 남는다).
- 되돌리기가 없다. 저장 전에 확인창을 띄운다.
- `청년` 탭에서 한 명만 옮기면 그 리더의 담당 목장은 따라가지 않는다. 리더 수정 시트를 열어 다시 저장하면 맞춰진다.

청년부를 만드는 순서: 교회 관리자가 `교회 관리` 탭에서 부서를 추가 → 부서 설정에서 청년 표시 `기수`, 화면 용어 `목장 · 리더 · 청년`, 전체보기 끔, 출석 탭 표시 끔 → 목장·청년 등록 → 임원(`admin`)·리더(`teacher`) 등록 → 리더가 처음 로그인한 뒤 청년 명단과 연결. 연결도 담당 목장 지정도 없는 리더는 아무 목장도 볼 수 없다.

## 개인정보·기타

- 생년월일은 개인정보다. 기존 학생 데이터와 같은 RLS 범위로 보호되지만, 화면에는 학생 상세·학생 마스터 외에는 내려주지 않는다.
- 학기/연도 분리(기존 미정 항목)는 이 작업과 별개로 둔다.
