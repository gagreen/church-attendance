# 멀티 부서 확장 설계 (초안)

- as-is: 청소년부 한 부서 전용, 관리자가 이메일로 초대한 사람만 로그인
- to-be: 한 교회 안의 여러 부서(영아부·유치부·초등부·청소년부)가 한 앱·한 Supabase 프로젝트를 함께 쓴다. 초대 없이 누구나 Google로 로그인하고, 관리자가 부서에 배정해야 화면이 열린다.
- 상태: **설계 초안 — 구현 전**. 확정되면 CLAUDE.md·`docs/data-model-guide.md`·`docs/auth-setup.md`·`docs/screens/teacher-attendance.md`·`docs/screens/master-management.md`에 반영한다.

## 확정된 결정 (2026-11-09)

| 항목 | 결정 |
| --- | --- |
| 겸임 | 한 사람이 여러 부서에 속할 수 있다. 부서마다 역할이 다를 수 있다(예: 초등부 관리자 + 청소년부 교사). |
| 관리자 | **부서 관리자**(자기 부서의 교사·학생·반·설정) + **교회 관리자**(부서 생성/수정, 모든 부서 관리). |
| 설정 | `teachers_can_view_all`, `show_late_button`은 부서별. |
| 학년 | **학생은 생년월일 + Grade Offset(유급/빠른, 기본 0)을 저장**하고, 학년·나이는 DB에 저장하지 않고 앱 서버(`lib/`)에서 계산한다. 부서 설정으로 학년 표시(초1·중2…) / 나이 표시(5세…)를 고른다. 아래 "학년·나이 계산". |
| 로그인 | **초대 없음.** Google 계정이면 누구나 로그인되고 사용자 행이 생긴다. 활성 부서 소속이 없으면 아무 데이터도 보이지 않는다(대기 화면). 관리자가 부서에 배정하면 그때부터 사용 가능. |

## 원칙

1. **부서는 "반"에 붙인다.** 출석·코멘트·메모·주간 총평은 모두 이미 `class_id`(직접 또는 학생 경유)를 갖고 있다. 그래서 `classes.department_id` 하나만 추가하면 학생 데이터 전부의 부서가 결정된다. `students`·`attendance`·`student_notes`·`class_weekly_reviews`에는 컬럼을 추가하지 않는다. 부서를 직접 가져야 하는 것은 반에 종속되지 않는 것뿐이다: 교사 소속·역할, 교사 출석, 설정.
2. **권한은 "로그인 여부"가 아니라 "활성 부서 소속"으로 판단한다.** 화이트리스트(= `teachers`에 행이 있는가)는 더 이상 접근 제어가 아니다 — 아무나 행을 가질 수 있다. 모든 RLS 헬퍼가 `teacher_departments`의 활성 소속을 기준으로 하므로, 소속 없는 사용자는 정책상 어떤 행도 읽거나 쓸 수 없다.

## 스키마 변경 (마이그레이션 `0011_departments.sql` 한 개)

```
departments                (신규)
  id uuid pk, name text unique, sort_order int, is_active bool,
  age_display text not null default 'grade' check (age_display in ('grade', 'age')), -- 학생 옆에 학년/나이 중 무엇을 보일지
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

teacher_departments (신규, teachers.role 대체 — 실질적인 화이트리스트)
  teacher_id, department_id, role in ('admin','teacher','pastor'),
  is_active bool not null default true,   -- 부서 단위 비활성화 (부서 관리자가 쓰는 스위치)
  pk(teacher_id, department_id)

teacher_classes     반의 부서에 활성 소속인 교사만 매핑 가능 — 트리거로 검사.
                    소속을 비활성화/삭제하면 그 부서 반 매핑도 함께 삭제한다.

teacher_invites, teacher_invite_classes, claim_teacher_invite(), is_attendance_invite()
                    drop (초대 제도 폐지)

teacher_attendance  + department_id not null
                    - invite_id (가입 전 교사 출석 폐지 — 0010 되돌림)
                    teacher_id not null 복원, unique(date, teacher_id) → unique(date, department_id, teacher_id)
                    → 겸임 교사는 부서별로 따로 출석 기록

students            + birth_date date (nullable — 기존 학생은 값이 없음. 미래 날짜 금지 check)
                    + grade_offset smallint not null default 0 check (grade_offset between -3 and 3)
                      (+1 = 또래보다 한 학년 위: 빠른 년생·조기 입학 / -1 = 한 학년 아래: 유급·유예)
                    grade 컬럼은 생년월일 입력이 끝난 뒤 drop (아래 "기존 데이터 이관" 6번 — 0011에서 바로 지우지 않음)

app_settings        drop (값은 청소년부 행으로 이관)
```

### 기존 데이터 이관 (같은 마이그레이션, 트랜잭션 1개)

1. `departments`에 `청소년부` 1행 생성. `app_settings` 값 복사, `age_display = 'grade'`.
2. 모든 `classes`, `teacher_attendance`의 `department_id` = 청소년부.
3. 모든 `teachers` → `teacher_departments(청소년부, 기존 role, 기존 is_active)`. 기존 활성 `admin`은 `is_church_admin = true`도 켠다(지금 관리자가 새 부서를 만들 수 있어야 하므로).
4. **남은 초대 처리**: 초대 테이블을 지우면 아직 로그인하지 않은 교사의 초대와 그 교사의 가입 전 출석 기록(`invite_id` 행)이 사라진다. 조용히 지우지 않는다 — 마이그레이션 맨 앞에서 `teacher_invites`가 비어 있지 않으면 예외로 중단한다. 적용 전에 프로덕션에서 남은 초대를 확인하고, 해당 교사가 먼저 한 번 로그인(기존 claim으로 이관)하거나 관리자가 초대를 취소한 뒤 적용한다.
5. 나머지 부서(영아부·유치부·초등부)는 마이그레이션에 넣지 않고 교회 관리자가 앱에서 만든다.
6. **학년 → 생년월일 전환**: 기존 `students.grade`에서 생년월일을 역산할 수 없으므로(연도만 추정 가능, 날짜는 모름) 값을 지어내지 않는다.
   - `0011`: `birth_date`·`grade_offset` 추가, `grade`는 그대로 두되 앱에서 쓰기 중단(읽기 전용 폴백). 표시 규칙: `birth_date`가 있으면 계산값, 없으면 기존 `grade` 값, 둘 다 없으면 "미지정".
   - 관리자가 학생 마스터에서 생년월일을 입력한다(청소년부 20명 규모). 학생 탭에 "생년월일 미입력" 표시로 남은 학생을 알 수 있게 한다.
   - `0012`: 활성 학생 중 `birth_date`가 없고 `grade`만 있는 행이 있으면 예외로 중단, 없으면 `grade` drop + 폴백 코드 삭제.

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
```

- `age_display = 'grade'`면 학년 표시, `'age'`면 나이 표시. 정렬은 표시값 기준 내림차순 → 이름(학년 모드는 학년 번호, 나이 모드는 나이. 현행 "고3 → 중1 → 미지정" 순서와 같고, 미지정은 맨 아래).
- 생일이 지났는지에 따른 실제 만 나이는 쓰지 않는다 — 같은 반 아이들 나이가 학년도 중에 제각각 바뀌어 반 운영 단위와 맞지 않기 때문.
- `grade_offset`은 **학년에만** 적용한다. 나이 표시는 생년월일 그대로(유급·빠른과 무관하게 실제 출생연도 기준).
- 1월 첫 주일 이전 며칠(1/1~첫 주일 전날)은 전년도로 본다 — 그 사이에 주일이 없으므로 출석 화면에서는 문제가 없고, 통계의 월 단위 집계(1월)는 날짜마다 학년도를 따로 계산한다.
- 계산은 `lib/db/students.ts`·`lib/db/statistics.ts`·`lib/db/weeklyReview.ts` 등 학생을 내려주는 쿼리 헬퍼가 공통 함수를 호출해 `gradeLabel`(표시 문자열)·`ageRank`(정렬용)를 붙인다. 화면에는 생년월일 원본을 꼭 필요한 곳(학생 상세·학생 마스터)에만 내려준다(CLAUDE.md "최소 데이터" 원칙).
- 통계 함수 `student_month_stats`는 `grade` 대신 `birth_date`·`grade_offset`을 반환하도록 바꾼다(반환 타입 변경이라 drop 후 create).

이관 직후 앱은 부서가 하나뿐이므로 기존 사용자에게는 지금과 똑같이 동작해야 한다 — 이것이 1단계의 검증 기준이다.

## 로그인 흐름

```
Google 로그인 (누구나 성공)
  → /auth/callback: 세션 교환 → register_self() 호출
      teachers에 본인 행이 없으면 생성(id = auth.uid(), email·name = Google 계정 정보, 소속 없음). 있으면 아무것도 안 함.
      security definer, 본인 행만 만들 수 있고 is_church_admin/is_active는 기본값 고정(클라이언트가 지정 불가).
  → getAccess()
      unauthenticated              → /login
      teachers.is_active = false   → 로그인 차단 (교회 관리자가 막은 계정)
      활성 소속 0개                → 대기 화면 (아래)
      활성 소속 1개 이상           → 현재 부서로 앱 진입
```

- **대기 화면**: 데이터·메뉴 없이 "아직 부서에 배정되지 않았습니다. 담당 관리자에게 아래 이메일을 알려 주세요" + 로그인한 이메일 + 로그아웃 버튼만. 기존 `/login?error=not_allowed` 안내를 대체한다. 앱 내부 페이지·Server Action은 모두 이 상태에서 대기 화면으로 보낸다(`requireTeacher()`가 처리).
- 소속이 전부 비활성화된 기존 사용자도 같은 대기 화면을 본다.
- 교회 관리자는 소속이 없어도 앱에 들어올 수 있다(부서를 만들어야 하므로) — `부서` 탭만 보이는 상태.
- 최초 교회 관리자: 프로덕션은 이관 3단계로 해결. 새로 세팅하는 환경은 본인이 한 번 로그인한 뒤 SQL로 `is_church_admin = true` 1회 설정(`docs/auth-setup.md`에 기록).

## 권한 (RLS 헬퍼 재정의)

| 헬퍼 | 의미 |
| --- | --- |
| `is_church_admin()` | `teachers.is_active` + `is_church_admin` |
| `dept_role(dept)` | 그 부서에서의 활성 역할(없으면 null). 교회 관리자는 모든 부서에서 `'admin'`. 계정이 차단(`teachers.is_active = false`)이면 항상 null |
| `is_member()` | 활성 소속이 하나 이상이거나 교회 관리자 (기존 `current_role_name() is not null` 자리) |
| `class_dept(class)` | 반의 부서 (security definer) |
| `can_access_class(class)` | `dept_role(class_dept(class))`가 admin → true / teacher → 그 부서 `teachers_can_view_all` 또는 `teacher_classes` 매핑 / 그 외 false |
| `can_view_class(class)` | `can_access_class` 또는 그 부서 pastor (기존 `or is_pastor()` 자리) |

- 기존 `is_admin()`·`is_pastor()`·`current_role_name()`을 쓰는 정책을 모두 위 헬퍼로 교체한다. 학생 데이터 정책은 대부분 `can_access_class(class_id)` 호출이라 헬퍼 교체만으로 바뀐다. 소속 없는 사용자는 모든 헬퍼가 false/null이라 자동으로 아무것도 못 본다.
- 마스터 쓰기 정책(`classes`, `students`, `teacher_classes`, `teacher_departments`): "대상 부서의 admin". `departments` insert/delete는 교회 관리자만, 부서 설정 update는 그 부서 admin.
- `teachers`: 조회는 본인 / 교회 관리자 / 그 사용자가 속한 부서의 관리자. insert는 `register_self()`로만(직접 insert 정책 없음). update(이름·계정 차단·교회 관리자 지정)는 교회 관리자만.
- **미배정 사용자 조회**: 부서 관리자가 새로 로그인한 사람을 찾아 배정할 수 있도록 `list_unassigned_users()`(security definer)를 둔다 — 부서 관리자·교회 관리자만 호출 가능, 활성 소속이 하나도 없고 차단되지 않은 사용자의 id·이름·이메일·가입 시각만 반환. 교회 내부 도구라 미배정자의 이메일을 모든 부서 관리자에게 보여주는 것은 허용한다.
- **겸임 추가**(이미 다른 부서에 소속된 사람): 부서 관리자는 그 사람을 조회할 수 없으므로 `add_department_member(dept, email, role)`(security definer)로 이메일을 입력해 추가한다. 호출자가 그 부서 admin인지 검사, 해당 이메일의 사용자가 없으면 "아직 로그인하지 않은 사용자" 에러(→ 먼저 한 번 로그인하라고 안내). 반환은 성공/실패뿐이라 다른 부서 정보는 새지 않는다.
- 목사님: "모든 학생" → "소속 부서의 모든 학생". 전 부서 담당 교육목사님은 부서마다 pastor로 소속시킨다.
  현재 DB는 목사님을 학생 데이터 **조회 전용**으로 둔다(쓰기 정책이 `can_access_class`라 pastor 제외). CLAUDE.md의
  "조회/수정" 표현과 다르지만 이번 작업은 현행 DB 동작을 그대로 유지하고, 필요하면 별도로 정한다.
- 총평 답글 작성(`class_review_replies_insert`): `current_role_name() = 'pastor'` → "답글 대상 총평의 반이 속한 부서의 pastor".
- 학생의 다른 부서 반 이동: `students` 쓰기 정책이 이동 전(using)·이동 후(with check) 반 모두 접근 가능해야 하므로
  두 부서 모두 관리 권한이 있는 사람(사실상 교회 관리자)만 가능하다. 과거 출석은 당시 반=당시 부서에 남고,
  `student_notes`는 학생을 따라가므로 새 부서에서 이전 메모가 보인다(진급 시 인수인계 목적상 의도된 동작).
- `list_teacher_names()`의 "로그인 사용자면 허용" 조건은 `is_member()`로 바꾼다.
- 교사 출석: "로그인한 활성 사용자 전원" → "그 부서 활성 소속 전원", 대상은 그 부서 활성 `role='teacher'`.
- 마지막 관리자 보호 트리거: `teachers` → "활성 교회 관리자 최소 1명"으로 변경. 부서 관리자는 0명이어도 교회 관리자가 관리할 수 있으므로 막지 않는다.
- 통계 함수(`class_month_stats` 등)·`list_attendance_teachers()`·`list_teacher_names()`에 `p_department_id` 인자 추가.

## 화면

- **현재 부서**: 상단 헤더에 부서 선택. 소속 부서가 1개면 숨긴다(청소년부만 쓰는 지금 화면과 동일). 선택값은 쿠키에 저장하고 서버(`lib/auth.ts`)가 "활성 소속 부서인지" 검증한 뒤 사용한다 — 쿠키는 신뢰하지 않고 RLS가 최종 방어.
- 출석 입력·학생 상세·통계·엑셀 내보내기: 반 목록·교사 목록·통계를 현재 부서로 한정. 반 id로 들어오는 기존 URL은 반 → 부서로 판단하므로 그대로 동작.
- 학생 탭: 학년 선택 → **생년월일 입력 + Grade Offset 선택**(-1/0/+1 등, 기본 0) + 입력값으로 계산한 학년/나이 미리보기. 생년월일 미입력 학생 표시.
- 설정(`/settings`): 진입 조건이 "현재 부서 admin"으로 바뀐다. 전역 설정 → "부서 설정"(조회 스위치·지각 버튼·**학년/나이 표시 선택**). 교회 관리자에게만 `부서` 탭(부서 추가·이름·순서·비활성화, 계정 차단, 교회 관리자 지정).
- 교사 탭(현재 부서 기준):
  - 소속 교사 목록: 역할 변경·비활성화·담당 반 지정.
  - **배정 대기** 목록(`list_unassigned_users()`): 이름·이메일·로그인 시각 + "이 부서에 추가"(역할 선택).
  - 이메일로 추가(겸임용, `add_department_member`).
  - 기존 초대 폼·초대 목록·초대 취소는 삭제.
- 교사 출석 탭: 가입 전(초대) 교사 행과 "가입 전" 표시가 없어진다. 출석 대상이 되려면 교사가 먼저 한 번 로그인해서 부서에 배정되어야 한다.

## 코드 영향 범위

- `lib/auth.ts`: `completeSignIn`이 화이트리스트 거부 대신 `register_self()` 호출. `getAccess()`에 "대기(소속 없음)" 상태 추가. `Teacher.role` → `memberships: {departmentId, role}[]` + `isChurchAdmin`, `requireTeacher()`가 현재 부서와 역할을 함께 반환, `requireAdmin()` → 현재 부서 admin 검사.
- 대기 화면(신규, `/pending` 등) + `app/login` 의 `not_allowed` 에러 안내 정리, `proxy.ts` 확인.
- 초대 관련 삭제: `app/actions/teachers.ts`의 초대 액션, `lib/db/teachers.ts`의 초대 쿼리, `components/settings/TeachersTab.tsx`·`SettingsScreen.tsx`의 초대 UI, `lib/teacherAttendanceTarget.ts`·`lib/attendanceFlushBody.ts`·`lib/db/teacherAttendance.ts`·`components/attendance/TeacherRow.tsx`·`app/actions/teacherAttendance.ts`의 invite/pending 분기와 관련 테스트.
- `lib/db/settings.ts` → departments 기반으로 교체. `lib/db/teachers.ts`, `teacherAttendance.ts`, `statistics.ts`, `weeklyReview.ts`, `classes.ts`: 부서 인자 추가.
- 학년: `lib/studentAge.ts`(신규, 계산·테스트). `lib/gradeOptions.ts` 삭제(0012 이후), `lib/masterValidation.ts`의 `parseGrade` → `parseBirthDate`·`parseGradeOffset`. `lib/db/students.ts`의 `GRADE_ORDER` 정렬 → `ageRank` 정렬. 학년을 쓰는 곳: `app/actions/students.ts`·`attendance.ts`, `lib/db/weeklyReview.ts`·`statistics.ts`, `lib/weeklyOverview.ts`, `components/attendance/StudentRow.tsx`, `components/student-detail/StudentDetailScreen.tsx`, `components/settings/StudentsTab.tsx`, 통계 엑셀(`lib/xlsx.ts`) — 테스트(`students.test.ts`·`weeklyOverview.test.ts`·`masterValidation.test.ts`) 갱신.
- `app/actions/*`(attendance, classes, settings, students, teachers), 페이지/컴포넌트(`AppHeader`, `TeachersTab`, `AttendanceStatusRow` 등).
- `supabase/seed.sql`: 부서 2개 이상 + 겸임 교사 1명 + 미배정 사용자 1명 포함으로 갱신(권한 검증용).
- `lib/database.types.ts` 재생성.

## 단계별 진행

1. **스키마·이관·RLS·로그인 구조** (`0011`) + 앱을 새 스키마에 맞춤(초대 제거, 대기 화면, 배정 대기 목록 포함 — 초대가 없어지면 배정 수단이 이것뿐이라 같은 단계에 들어가야 한다). 부서 1개 상태로 기존 사용자 동작이 그대로인지 확인 → 프로덕션 남은 초대 정리 → 적용.
2. **부서 전환·부서별 필터** (헤더 선택, 모든 조회 부서 한정, 부서 설정·학년/나이 표시 선택, 겸임 이메일 추가). 학생 생년월일 입력 UI는 1단계에 포함(0011과 함께), 입력 완료 후 `0012`.
3. **부서 관리 UI** (교회 관리자 `부서` 탭). 이후 영아부·유치부·초등부를 앱에서 생성.

## 검증 (CLAUDE.md "테스트 방법" 기준)

로컬 시드로 계정별 확인:
- 처음 로그인한 사용자: `teachers` 행 생성, 대기 화면만 보임, 어떤 테이블도 RLS로 0행(직접 API 호출 포함), `register_self()`로 `is_church_admin` 지정 불가.
- 부서 관리자가 배정 대기 목록에서 추가 → 다음 요청부터 앱 진입. 비활성화 → 다시 대기 화면.
- 교회 관리자 / A부서 관리자(B부서 데이터 안 보임·못 씀, B부서 교사 이메일 안 보임) / A·B 겸임 교사(부서 전환 시 각자 범위, A에서 비활성화해도 B는 정상) / A부서 목사님(B부서 총평에 답글 불가).
- `teachers_can_view_all`을 A만 끈 상태에서 B 교사 영향 없음.
- 학년 계산 유닛 테스트: 1월 첫 주일 전날/당일 경계(1/1이 일요일인 해 포함), 1월생·12월생, offset ±1이 학년만 바꾸고 나이는 그대로, 미취학·졸업 경계, 생년월일 없음(기존 grade 폴백 / 미지정), 과거 날짜 기준 조회 시 당시 학년.
- 부서 `age_display` 전환 시 출석 화면·학생 상세·통계·엑셀의 표시가 함께 바뀜. 미래 생년월일·범위 밖 offset 저장 거부.
- `0012`: 생년월일 미입력 활성 학생이 있으면 중단되는지.
- 이미 가입한 교사를 이메일로 다른 부서에 추가 / 로그인한 적 없는 이메일은 에러.
- 차단(`teachers.is_active = false`)된 계정은 소속이 있어도 진입 불가.
- `teacher_invites`에 행이 있으면 `0011`이 중단되는지.

## 미정·주의

- 운영비: 규모가 약 4배(학생 ~100명, 교사 ~30명)가 되어도 Supabase·Vercel 무료 티어에 충분하다. 추가 비용 없음.
- 아무 Google 계정이나 `teachers` 행을 만들 수 있다. 데이터 노출은 없지만 배정 대기 목록이 지저분해질 수 있다 → 교회 관리자가 계정 차단으로 목록에서 숨긴다. 규모상 이것으로 충분하다고 본다.
- 폐지되는 기능: 가입 전 교사의 출석 기록(`0010`). 새 교사는 첫 주일 전에 한 번 로그인해 두어야 출석 대상이 된다.
- 학생의 부서 간 이동(유치부 → 초등부 진급): 반 이동과 같다(`students.class_id`를 다른 부서 반으로 변경, 과거 출석은 당시 반=당시 부서로 남음). 학년은 생년월일로 계산되므로 진급 때 학년을 따로 고칠 필요가 없다(매년 1월 첫 주일 자동 진급). 단, 반·부서 이동은 자동이 아니다 — 진급 주일에 관리자가 학생의 반을 직접 옮긴다.
- 학년 셈법(출생연도 차 − 6)은 한국 학제의 출생연도 기준 입학을 가정한다.

## ⚠️ 우선 고려 사항: 영아부

영아부(0~3세 무렵)는 위 계산 규칙이 맞지 않을 가능성이 높아, **영아부 생성 전에 반드시 확인·결정**한다.

- 나이 표시가 "0세/1세"처럼 출생연도 차로 나오면, 같은 해 1월생과 12월생이 같은 나이로 묶인다. 영아는 몇 개월 차이가 발달상 크므로 실제 반 편성이 **개월 수**(예: 12개월 미만 / 12~24개월) 기준일 수 있다.
- 확인할 것: 영아부 반 편성 기준(출생연도 / 개월 수 / 걸음마 여부 등 운영 판단), 화면에 보일 값(나이 / 개월 수), 0세 표시 여부.
- 개월 수가 필요하면 `age_display`에 `'months'`를 추가하고 개월 수는 기준일 기준 실제 경과 개월로 계산한다(학년도 개념 없음). 생년월일만 저장하므로 스키마 변경 없이 표시 모드 추가만으로 대응 가능하다.
- 그 전까지 영아부는 `age_display = 'age'`로 운영할 수 있지만, 위 문제를 알고 쓰는 임시 상태로 둔다.
- 생년월일은 개인정보다. 기존 학생 데이터와 같은 RLS 범위로 보호되지만, 화면에는 학생 상세·학생 마스터 외에는 내려주지 않는다.
- 학기/연도 분리(기존 미정 항목)는 이 작업과 별개로 둔다.
