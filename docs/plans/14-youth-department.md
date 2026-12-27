# 계획: 청년부 추가 (GitHub #14)

- 상태: 결정 1~11 확정, 구현 완료(커밋 전). 프로덕션 반영은 #15 이후.
- 기준 커밋: `bb02f3b`, 작성일 2026-12-26. 줄 번호는 이 커밋 기준이다.
- `docs/screens/multi-department.md`는 구현 단계에서 고친다.

## 요구사항 요약

- 학생 이름 옆에 학년·나이 대신 **기수**를 보인다. `기수 = 출생연도 − 1947 − grade_offset`
- 리더도 청년이다. 자기 목장의 출석을 입력하고, 본인도 출석 대상이다.
- 목장 편성이 주기적으로 바뀐다.
- 교사 대신 임원단이 부서 전체 출석을 관리한다.

## 수용 기준

| # | 기준 | 충족 방법 |
| --- | --- | --- |
| 1 | 2002년생 55기, 2003년생 56기, 빠른 2003년생(offset +1) 55기 | `lib/studentAge.ts`의 `cohort` 모드 + 유닛 테스트 |
| 2 | 리더가 목장 출석을 입력하고 본인도 대상에 나온다 | 소속(`teacher`)과 청년을 연결하고 담당 목장을 본인 목장으로 지정 |
| 3 | 임원단은 청년부 전체를 관리하고 다른 부서에는 접근할 수 없다 | 청년부의 부서 관리자 역할 + pgTAP |
| 4 | 목장을 재편성해도 과거 출석은 당시 목장에 남는다 | 옛 반을 남기고 비활성화 + 트리거 `attendance_keep_student_class`(`0012_departments.sql:401`) |
| 5 | 기존 부서의 표시와 권한은 그대로다 | 새 컬럼 기본값이 현재 동작과 같다. 기존 `rls.test.sql` 통과 |

## 확정한 결정

| # | 항목 | 결정 |
| --- | --- | --- |
| 1 | 리더 연결 | `teacher_departments.student_id`로 연결한다. 재편성하면 리더의 담당 목장이 본인 목장으로 바뀐다 |
| 2 | 리더 출석 | 청년 출석(`attendance`)으로만 센다 |
| 3 | 임원단 권한 | 청년부의 부서 관리자(`admin`). 새 역할은 만들지 않는다 |
| 4 | 리더 조회 범위 | **담당 목장만**. 청년부의 `교사 전체보기`를 끈다 |
| 5 | 지난 목장 보관 | **재편성마다 새 반**(`2027-1 1목장`)을 만들고 옛 반은 비활성화한다 |
| 6 | 재편성 주기·화면 | 주기는 정하지 않는다. `반` 탭의 일괄 재편성 시트 |
| 7 | `교사` 출석 탭 | 부서 설정 `show_teacher_attendance`로 숨긴다 |
| 8 | 화면 용어 | **부서별 용어**(목장·리더·청년) |
| 9 | `0017` 번호 | 예약을 푼다. `grade` 삭제는 만들 때의 다음 번호를 쓴다 |
| 10 | 지난 목장의 통계 | **통계에서 숨긴다.** 과거 기록은 출석 기록 엑셀과 학생 상세에서 확인한다 |
| 11 | 용어 방식 | 두 벌 중 선택. `학교형`(반·교사·학생, 기본) / `청년형`(**목장**·리더·청년) |

이 문서의 "목장"은 청년부의 반(`classes`)이다. 이슈 본문의 "조"와 같다.

- 결정 6은 "1" 하나로 받아 주기와 화면 모두 1안으로 해석했다.
- 추천안을 고른 3번의 결과: 임원은 청년부의 설정·명단도 관리하고, 청년부에만 속한 비관리자 계정의 임시 비밀번호를 재설정할 수 있다.

## 결정 10의 결과

월간 통계(`class_month_stats`, `0012_departments.sql:724`), 대시보드(`:815`), 주별 모아보기, 통계 엑셀은 활성 반만 보여 준다. 통계 코드와 함수는 바꾸지 않는다.

- 재편성 전 기간의 통계는 청년부에서 **사실상 비어 보인다.** 옛 목장은 빠지고, 새 목장에는 그 기간의 기록이 없다. 부서 합계에서도 빠진다.
- 기록은 지워지지 않는다. 출석 기록 원본 엑셀은 비활성 반을 포함한다(`lib/db/attendanceExport.ts`). 임원은 전체를, 리더는 RLS상 담당 목장만 받는다.

## 결정 4와 5를 함께 쓸 때의 처리

재편성 뒤 리더는 옛 목장의 기록을 조회할 수 없다. 지금 코드로는 과거 날짜 화면에서 그 학생이 `미체크`로 보이고, 저장하면 `upsert`의 update가 RLS에 막혀 **일괄 저장 전체가 실패한다**(Postgres 동작과 정책을 읽고 판단, 실행해 확인하지 않음).

처리: 이미 있는 "이전 부서에서 기록됨" 방식을 넓힌다.

- `students_recorded_elsewhere`에 "기록의 반을 호출자가 볼 수 없는 학생"을 추가한다.
- 그 학생은 `이전 부서·목장에서 기록됨`으로 읽기 전용이 되고, 저장에서 빠진다(`app/actions/attendance.ts:79`, `lib/auth/permissions.ts:61`, `app/api/attendance/flush/route.ts:30`, `components/attendance/StudentRow.tsx:46`, `StudentAttendancePanel.tsx:99`).
- 옛 기록 수정은 임원만 한다. 새로 막는 것은 아니고, RLS가 이미 거부하는 것을 화면에 반영한다.
- 담당 반 방식의 다른 부서에도 적용되며, 저장 실패가 읽기 전용 표시로 바뀐다.

## 구현 계획

### 1단계: 마이그레이션 `supabase/migrations/0019_youth_department.sql`

- `departments_age_display_check`를 교체해 `'cohort'`를 허용한다(`0012_departments.sql:25`의 인라인 check. 제약 이름은 로컬 DB에서 확인).
- `departments.show_teacher_attendance boolean not null default true`
- `departments.term_preset text not null default 'school' check (term_preset in ('school','youth'))`
- 위 두 컬럼의 update GRANT
- `teacher_departments.student_id uuid references students(id)`, unique, update GRANT(`:325`), 연결 학생의 반이 소속 부서인지 확인하는 트리거
- `students_recorded_elsewhere` 확장
- `reorganize_classes(p_department_id uuid, p_groups jsonb)` (`security invoker`, `authenticated`만 실행)
  - 입력은 새 목장의 이름과 청년 id 목록이다.
  - 새 반 생성 → 청년 이동 → 옛 반 비활성화 → 연결된 `teacher` 리더의 담당 목장 교체를 한 트랜잭션에서 한다.
  - 옛 목장의 활성 청년이 빠짐없이 배정돼야 한다. 다른 부서 대상, 중복 배정, 반 이름 중복이면 전체를 취소한다.
  - `attendance`는 건드리지 않는다.

RLS 정책은 바꾸지 않는다. 쓰기는 기존 `students_write`(`:262`), `teacher_classes_write`(`:256`), `classes_write`, `teacher_departments_update`가 막는다.

### 2단계: 기수 표시

| 파일 | 변경 |
| --- | --- |
| `lib/studentAge.ts:5,8` | `AgeDisplay`에 `'cohort'`, 라벨 `기수` |
| `lib/studentAge.ts:70` | `cohort` 분기: 라벨 `55기`, rank는 `-기수`(선배가 위) |
| `lib/studentAge.ts:87` | 변경 없음. 생년월일이 없으면 기존 학년 라벨, 정렬은 맨 아래 |
| `components/settings/StudentsTab.tsx:95,257-261` | 미리보기와 `미지정` 문구를 표시 방식에 맞춘다 |
| `components/settings/SettingsScreen.tsx:85` | `StudentsTab`에 `ageDisplay` 전달 |

학생 조회, 통계, 일괄 등록, 통계 엑셀 헤더, 설정 선택지는 `studentAge`·`AGE_DISPLAY_LABELS`를 거치므로 그대로다.

### 3단계: 부서 설정 (`교사` 탭 숨김, 용어 선택)

| 파일 | 변경 |
| --- | --- |
| `lib/db/teachers.ts:11,21,36`, `lib/db/settings.ts:6,19` | 두 설정 읽기·쓰기 |
| `app/actions/teachers.ts:197` 부근 | 저장 액션 2개(`setShowLateButton` 방식) |
| `app/actions/settings.ts:63-66`, `components/settings/GlobalSettings.tsx:62` 부근 | 토글과 선택 추가 |
| `app/actions/attendance.ts:39,59` | 초기 컨텍스트에 값 전달 |
| `components/attendance/AttendanceScreen.tsx:12,40,59` | 탭 숨김. localStorage의 `teacher` 탭은 복원하지 않는다 |
| `components/statistics/StatisticsScreen.tsx:21`, `app/statistics/page.tsx:17,26` | 탭 숨김, `?view=teacher`는 대시보드로 |

`교사 전체보기`(결정 4)는 기존 설정이라 코드 변경 없이 청년부에서 끈다.

### 4단계: 리더 연결

| 파일 | 변경 |
| --- | --- |
| `lib/db/teachers.ts:100,115,234` | `studentId` 조회·저장 |
| `app/actions/teachers.ts:66-94` | `updateMember`에 `studentId`. 현재 부서 청년인지 확인하고, `teacher`면 담당 목장을 그 청년의 목장으로 지정 |
| `components/settings/TeachersTab.tsx:281` | 수정 시트에 `청년 명단 연결`(청년형 부서만) |
| `components/settings/SettingsScreen.tsx` | `TeachersTab`에 학생 목록 전달 |

담당 목장만 보이므로, 연결되지 않은 리더는 아무 목장도 볼 수 없다. 로그인 전 리더는 첫 로그인 뒤에 연결한다.

### 5단계: 목장 재편성

| 파일 | 변경 |
| --- | --- |
| `components/settings/ClassesTab.tsx:32` | `목장 재편성` 버튼(청년형 부서만) |
| `components/settings/ReorganizeSheet.tsx` (신규) | 새 목장 이름 입력, 청년별 새 목장 선택, 연결 안 된 리더 경고, 저장 전 확인, 실패 시 입력 유지와 에러 표시, 모바일 폭 |
| `app/actions/classes.ts` | `reorganizeClasses`: `requireDepartmentAdmin` + 입력 검증 |
| `lib/db/classes.ts` | RPC 호출 헬퍼 |

### 6단계: 부서별 용어

- 신규 `lib/terms.ts`: 용어 두 벌의 상수 표. `반→목장`, `교사→리더`, `학생→청년`은 받침 유무가 각각 같아 조사(을/를, 이/가)를 바꿀 필요가 없다. 조사 처리 코드는 만들지 않는다.
- 적용 대상: `components/{attendance,settings,statistics,student-detail,teacher-detail,shared,layout}`, `app/actions/{classes,students,teachers,teacherAttendance}.ts`의 안내 문구, `lib/xlsx.ts`, 교사 통계 route.
- 바꾸지 않는 것: 일괄 등록 양식의 열 이름(여러 부서를 한 파일로 올리고 파서가 열 이름을 읽는다), 부서 소속이 없는 화면, `관리자`·`목사님`, 코드 식별자와 DB 이름.
- 변경 파일이 가장 많으므로 별도 커밋으로 마지막에 한다.

### 7단계: 앱 설정과 문서

- `lib/database.types.ts`를 로컬 DB 기준으로 재생성한다.
- 청년부 생성 → 기수 표시, `교사` 탭 끔, `교사 전체보기` 끔, 청년형 용어.
- 목장·청년·리더(`teacher`)·임원(`admin`) 등록, 리더 연결. 프로덕션은 #15 이후.

## 테스트

**Vitest**
- 2002년생 55기, 2003년생 56기, 2003년 2월생 offset +1 55기, offset −1, 조회 날짜 무관, 선배 우선 정렬, 생년월일 없음.
- 부서 설정 값에 따른 용어 선택.

**pgTAP** (신규 `supabase/tests/youth.test.sql`, 픽스처를 파일 안에서 만든다)

`rls.test.sql`(`:19`의 `plan(188)`)과 `seed.sql`은 건드리지 않아 #13·#18과의 충돌을 피한다.

- `admin`: 전 목장 읽기·쓰기. 다른 부서는 조회 0행, 쓰기 거부.
- 리더: 담당 목장과 본인 출석만 읽기·쓰기. 다른 목장, 재편성, 연결 변경은 거부.
- 다른 부서 청년 연결, 한 청년 중복 연결 거부.
- 재편성: 과거 `attendance.class_id` 유지, 리더 담당 목장 교체, 누락·중복 배정 시 전체 취소, 다른 부서 `admin` 거부.
- 재편성 뒤 새 리더: 옛 기록 조회 0행, `students_recorded_elsewhere`에 포함.

**명령**: `supabase db reset`, `supabase test db`, `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`. 로컬 Supabase는 worktree들이 함께 쓰므로 `db reset` 전에 다른 작업이 쓰는지 확인한다.

**화면** (임원·리더 계정, 모바일 폭 포함)
- 출석·학생 상세·통계·엑셀의 기수와 청년형 용어.
- 재편성 뒤 리더의 과거 날짜 화면: 읽기 전용 표시, 나머지 저장 성공.
- `교사` 탭을 본 상태에서 청년부로 바꿔도 학생(청년) 탭이 뜬다.
- 청소년부·초등부 화면이 전과 같다.

## 문서 갱신

| 문서 | 내용 |
| --- | --- |
| `docs/screens/multi-department.md` | 청년부 절, 확정 결정, 기수 식, `0017` 예약 해제 |
| `docs/data-model-guide.md` | `0019` 컬럼·함수·GRANT |
| `docs/permissions.md:7-8` | 임원 = 부서 관리자, 리더 = 담당 목장 교사, 이전 목장 기록 읽기 전용 |
| `docs/screens/master-management.md` | 리더 연결, 목장 재편성, 부서 설정 |
| `docs/screens/attendance-input.md`, `teacher-attendance.md`, `statistics.md`, `weekly-review.md`, `admin-dashboard.md` | 탭 숨김, 지난 목장이 통계에서 빠지는 점, 읽기 전용, 용어 |
| `docs/status.md`, `AGENTS.md` | 구현 현황, 미적용 마이그레이션, `0017` 문구 |

## 선행 작업

- **#15 (열림, 2026-12-26 확인 시 체크 항목 전부 미완료)**: `0012`·`0013`·`0015` 적용, Auth 설정, Vercel 자동 배포 재개가 남았다. 청년부의 프로덕션 반영은 그 뒤다.
- **문서 불일치**: #15의 `db push` 목록에 `0016`이 없다. `AGENTS.md`·`docs/status.md`는 `0016`도 프로덕션 미적용이라고 적었고, 현재 코드는 `0016` 컬럼을 읽는다. 배포 전에 함께 적용해야 한다.
- **#8**: 구현 완료.

## #13·#18과 겹치는 지점

두 계획의 내용은 확인하지 못했다. 이슈 본문 기준이다.

| 지점 | 내용 | 대응 |
| --- | --- | --- |
| 마이그레이션 순서 | 다른 이슈가 `0018`을 쓴다면(추측), `0019`가 프로덕션에 먼저 적용되면 `0018`이 거부된다 | 번호 순서대로 병합·적용 |
| #18 `새가족` 반 | 청년부에도 생긴다 | 재편성에서 `새가족` 반은 비활성화하지 않고, 청년을 새 목장으로 옮기는 것만 허용한다. 식별 방법은 #18 스키마에 맞춘다 |
| #18 반 생성·출석 화면 | 재편성의 새 반, `students` 정책, `AttendanceScreen`이 겹친다 | 뒤에 병합하는 쪽이 맞추고 pgTAP 재실행 |
| #18 용어 | `새가족 추가` 화면의 문구도 부서별 용어를 따라야 한다 | 뒤에 병합하는 쪽이 적용 |
| #13 부서 설정 | `departments` 컬럼, `lib/db/settings.ts`, `GlobalSettings` | 양쪽 컬럼·GRANT 유지 |
| #13 리마인드 | `교사` 탭을 끈 부서는 교사 출석 알림에서 제외, 비활성화한 옛 목장은 대상에서 제외 | #13 계획에 전달 |
| 공통 파일 | `lib/database.types.ts`, 문서 | 타입은 병합 후 재생성 |

## 위험

- 재편성 전 날짜에 기록이 없던 청년을 나중에 입력하면 **새 목장**의 기록이 된다(트리거가 새 행에 현재 반을 요구).
- 출석 입력 당일에 재편성하면 새 리더에게 그날 기록이 읽기 전용이 된다. 주중에 재편성한다.
- 지난 목장의 총평·답글은 화면에서 볼 수 있는 곳이 없어진다(주별 모아보기가 활성 반만 보여 준다). DB에는 남는다.
- 재편성에는 되돌리기가 없다. 저장 전에 확인하게 한다.
- `학생` 탭에서 한 명만 옮기면 그 리더의 담당 목장은 따라가지 않는다. 연결을 다시 저장해야 한다.
- 생년월일이 없는 청년은 기수 대신 옛 학년이 보인다.

## 범위 밖

- 새 역할, 학기 단위 데이터 분리, 재편성 이력 화면, 기수 시작 연도 설정, 임의 용어 입력, 지난 목장의 통계 표시.
