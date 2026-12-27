# 출석 입력 화면에서 새가족 바로 추가 (GitHub #18)

상태: **구현 완료**. 정한 내용은 [결정 사항](#결정-사항)에 있다.

## 요구사항

- 출석 입력 화면 학생 탭에 `새가족 추가` 버튼. 교사·목사님·관리자 모두 사용한다.
- 입력은 이름(필수)·생년월일(선택). 반은 고르지 않는다.
- 학생은 현재 부서의 `새가족` 반에 들어간다. 등록일은 화면에서 고른 날짜, 그 날짜에 `출석`으로 기록한다.
- 배지 없이 바로 정식 학생이다. 정식 반 배정은 관리자가 설정의 학생 수정에서 한다.
- `새가족` 반은 부서마다 하나이고 기존·신규 부서에 자동으로 생긴다.
- `teachers_can_view_all`을 끈 부서에서도 그 부서의 모든 교사가 `새가족` 반을 조회·출석 입력한다.
- 같은 부서에 같은 이름의 학생이 있으면 확인 후 추가한다.
- 다른 반을 보던 중이면 추가됐다고 알려 준다.
- 교사에게는 `새가족` 반 학생 **추가만** 허용한다. 수정·삭제 권한은 그대로다.
- 범위 밖: 교사 추가, 연락처·인도자 등 새 입력 항목, 새가족 전용 통계.

## 수용 기준

- [ ] 교사가 추가한 새가족이 `새가족` 반 목록에 `출석` 상태로 보인다.
- [ ] 전체보기를 끈 부서의 교사도 추가하고 `새가족` 반 출석을 입력할 수 있다.
- [ ] 교사는 다른 부서에 추가할 수 없고, 학생 정보를 수정·삭제할 수 없다(pgTAP).
- [ ] 관리자가 반을 옮긴 뒤에도 이전 출석 기록이 유지된다.
- [ ] 저장에 실패하면 에러를 보여주고 입력값을 유지한다.
- [ ] 모바일 폭에서 동작한다.
- [ ] `data-model-guide.md`, `permissions.md`, `screens/attendance-input.md`, `status.md` 갱신, `AGENTS.md`의 "교사의 학생 등록: 미정" 정리.

## 설계

### 마이그레이션 `supabase/migrations/0018_newcomer_class.sql`

1. `classes.is_newcomer boolean not null default false` + 부분 unique index `(department_id) where is_newcomer`.
2. 기존 부서 백필: 이름(`btrim`)이 `새가족` 또는 `새친구`인 반이 있으면 `is_newcomer = true`, `is_active = true`로 바꾸고, 없으면 `새가족`을 만든다(결정 2). 기존 반 이름은 바꾸지 않는다. 한 부서에 둘 다 있으면 `새가족`을 지정하고 `새친구`는 일반 반으로 둔다.
3. `departments` after insert 트리거(security definer)로 새 부서에 `새가족` 반 생성. `create_department`뿐 아니라 직접 insert(시드)도 처리된다.
4. `classes` before update 트리거: `is_newcomer` 반은 비활성화할 수 없다(결정 3).
5. `can_access_class`를 `create or replace`: teacher 분기에 "그 반이 `is_newcomer`" 조건 추가. 정의 원본은 `0012_departments.sql:185`.
6. 함수 `add_newcomer(p_department_id uuid, p_name text, p_birth_date date, p_date date, p_allow_duplicate boolean) returns uuid` (security definer, `set search_path = public`)
   - `dept_role(p_department_id)`가 `admin`·`teacher`·`pastor`가 아니면 `42501`.
   - 이름은 trim 후 1~50자.
   - 부서 단위 `pg_advisory_xact_lock`(동시 추가가 중복 확인을 함께 통과하지 않게).
   - `p_allow_duplicate = false`이고 부서에 같은 이름(`lower(btrim)`)의 학생이 있으면 **null 반환**(아무것도 저장하지 않음).
   - `students` insert(`enrolled_date = p_date`) + `attendance` insert(`status = '출석'`, `recorded_by`·`last_modified_by = auth.uid()`)를 한 트랜잭션으로.
   - `revoke execute ... from public, anon` 후 `authenticated`에만 grant.

RLS 정책은 바꾸지 않는다. `students_write`(`0012_departments.sql:262`)는 관리자 전용 그대로이고, 교사의 추가는 함수 하나로만 열린다. 함수를 쓰는 이유:
- 교사에게 `students` insert 정책을 열면 추가 개인정보 등 임의 컬럼까지 넣을 수 있다.
- 학생 저장과 출석 저장이 함께 성공하거나 함께 실패해야 재시도 때 중복이 생기지 않는다.
- 전체보기를 끈 교사는 RLS상 다른 반 학생이 안 보여 앱에서는 동명이인을 확인할 수 없다.

### 앱 코드

| 파일 | 변경 |
| --- | --- |
| `lib/database.types.ts` | 0018 적용 후 재생성(`--local`, 수동 수정 금지) |
| `lib/db/students.ts` (`insertStudents` :242 부근) | `addNewcomer()` 추가 — `rpc('add_newcomer')`, null이면 중복 |
| `app/actions/students.ts` (:197 마스터 관리 구획 앞) | `addNewcomer` Server Action. `requireTeacher` → `departmentId` 소속 확인(`roleInDepartment`, `lib/auth/permissions.ts:17`) → `normalizeName`·`parseBirthDate`·날짜 검증 → 결과 `ok` / `duplicate` / `error` → `revalidatePath('/')`(반 학생 수 갱신) |
| `lib/auth/permissions.ts:80-92` `assertCanWriteReview` | `새가족` 반이면 전체보기가 꺼져 있어도 허용(결정 4). DB와 어긋나면 화면에서는 RLS상 가능한 총평 저장이 거부된다 |
| `lib/db/classes.ts` (:53-63, :69-119) | `ClassAdminRow.isNewcomer` 추가 |
| `app/actions/attendance.ts:46-74` | `AttendanceInitialContext.departmentId` 추가 — 다른 탭에서 부서를 바꿔도 화면이 보여 준 부서에 추가되게 |
| `components/attendance/NewcomerSheet.tsx` (신규) | `Sheet` 사용. 이름, 생년월일(`type="date"`, `max` 오늘), 저장 중 버튼 비활성. 실패하면 시트와 입력값 유지 + 에러 표시. 중복이면 `window.confirm` 후 `allowDuplicate: true`로 재호출 |
| `components/attendance/StudentAttendancePanel.tsx:249-267` | 요약 바에 `새가족 추가` 버튼(결정 5), `stale`·로딩 중 비활성. 성공 시 `load(classId, date)`(미저장 입력은 `load`가 다시 덮어 보여줌) + 토스트 `{새가족 반의 실제 이름} 반에 추가했습니다`(`새친구`일 수 있음) |
| `components/settings/ClassesTab.tsx:48-70`, `:111` | `새가족` 반은 활성 토글 숨김(결정 3) |

`app/actions/classes.ts`는 바꾸지 않는다. 비활성화는 DB 트리거가 막고 화면에서는 토글이 없다.

### 그대로 동작하는 것

- 반 이동 후 이전 출석 유지: `attendance_keep_student_class` 트리거(`0012_departments.sql:401`).
- 정식 반 배정: 기존 학생 수정(`app/actions/students.ts:249` `updateStudent`).
- 반 선택 목록: 교사는 전체보기와 무관하게 부서 반 목록을 모두 본다(`classes_select`).

### 알려진 동작 (바꾸지 않음)

- 통계·대시보드에 `새가족` 반이 일반 반처럼 나온다. 학생이 없는 부서에도 0건 행이 생긴다.
- 반을 옮긴 뒤 `새가족` 반 월간 통계는 기록 수는 당시 반, 예상 인원은 현재 학생 수 기준이라 어긋날 수 있다(기존 반 이동과 같음). 학생별 통계에서는 새 반 아래에 나오고 이전 기록은 빠진다.
- 전체보기를 끈 교사는 옮겨 간 학생의 `새가족` 반 과거 기록은 볼 수 있지만 이름은 볼 수 없다(`알 수 없음`).
- 교사는 동명이인 확인을 통해 담당 밖 학생의 "이름 존재 여부"를 알 수 있다.

## 테스트

`supabase/tests/rls.test.sql` — 케이스 추가 후 `plan(188)`(:19) 갱신.

- 백필: `새친구` 반이 있는 부서는 그 반이 지정되고 새 반이 생기지 않음(마이그레이션 시점 동작이라 pgTAP이 아니라, `0018` 적용 전 상태의 로컬 DB에 반을 넣고 `supabase migration up`으로 1회 확인).
- 부서마다 `새가족` 반 1개(청소년부·초등부), `create_department`로 만든 부서에도 생김, 두 번째 `is_newcomer` 반 insert 거부.
- 전체보기 off 교사: `add_newcomer` 성공, 학생·출석 1건씩 생성, `enrolled_date`·`status` 확인, `새가족` 반 출석 수정 가능, 총평 쓰기 가능, 담당 밖 일반 반은 여전히 불가.
- 교사: 학생 update 0행, delete 거부, `students` 직접 insert 거부, 다른 부서 `add_newcomer` `42501`.
- 목사님·관리자 성공, 배정 대기·차단 계정 `42501`, anon 실행 불가.
- 동명이인: `allow_duplicate=false` → null·행 수 불변, `true` → 추가.
- `새가족` 반 비활성화 거부.
- 관리자가 반 이동 후 출석의 `class_id`가 `새가족` 반 그대로.

기존 케이스 중 반 개수를 세는 것은 `:208`(배정 대기 0행)뿐이라 영향 없을 것으로 본다(추측, 실행해서 확인).

검증 명령: `supabase db reset` → `supabase test db` → `npm test` → `npx tsc --noEmit` → `npm run lint` → `npm run build`. 화면은 교사(전체보기 on/off)·목사님·관리자로 모바일 폭에서 확인하고, 저장 실패 시 입력값 유지를 확인한다.

## 문서 갱신

| 문서 | 내용 |
| --- | --- |
| `docs/data-model-guide.md` | `classes.is_newcomer`, `can_access_class` 표, `add_newcomer`, 트리거 |
| `docs/permissions.md` | 교사·목사님의 새가족 추가, `새가족` 반 전체보기 예외 |
| `docs/screens/attendance-input.md` | 버튼·시트·중복 확인·저장 흐름 |
| `docs/screens/master-management.md` | `:160` 교사 학생 등록 문구, `새가족` 반 비활성화 불가 |
| `docs/screens/multi-department.md` | 부서 생성 시 `새가족` 반 자동 생성 |
| `docs/status.md` | 구현 항목, `0018` 프로덕션 미적용 |
| `AGENTS.md`, `status.md`, `data-model-guide.md`, `multi-department.md:6` | `grade` 삭제의 `0017` 예약 문구를 "삭제 시점의 다음 번호"로(결정 7) |
| `AGENTS.md` | "교사가 학생·반 마스터 데이터를 직접 등록…" 항목을 "새가족 추가만 허용, 나머지는 관리자"로, 프로덕션 적용 상태에 `0018` |

## 선행 작업 · 위험

### 순서

- `main` 병합을 #15보다 먼저 할 수 있다(결정 6). 자동 배포가 꺼져 있어 병합만으로는 배포되지 않는다.
- 병합하면 #15의 `supabase db push`와 배포에 `0018`과 새가족 기능이 함께 들어간다. 이슈 #18의 "#15 이후 반영"은 **#15와 동시 반영**이 된다.
- 병합할 때 #15 할 일의 적용 목록에 `0016`·`0018`을 추가한다. 이슈 수정은 내용을 보여주고 승인받은 뒤 한다. 현재 본문은 `0012`·`0013`·`0015`뿐이라 `AGENTS.md`·`status.md`의 `0016` 미적용 기록과도 어긋난다.
- 코드가 `0018`의 함수·컬럼을 쓰므로 `0018` 적용 전에 배포하면 설정 화면과 새가족 추가가 깨진다.
- `0017` 예약은 해제한다(결정 7). 병렬 작업 지시에 남은 "0017은 grade 삭제용" 전제도 함께 바뀐다.

### 프로덕션 반 이름 확인 (미확인)

저장소의 시드·마이그레이션만으로는 운영 데이터에 `새가족`·`새친구` 반이 있는지 알 수 없다. `0018` 적용 전에 프로덕션 SQL Editor에서 확인한다.

```sql
-- 0012 적용 전(부서 컬럼 없음)에도 실행된다.
select id, name, is_active,
  (select count(*) from students s where s.class_id = c.id) as students
from classes c
where name ~ '새\s*(가족|친구)';
```

- `새가족`·`새친구`가 아닌 표기(`새 친구`, `새친구반` 등)가 나오면 백필 조건에 그 이름을 더한다.
- 지정되는 반의 기존 학생·출석 기록은 그 부서 교사 전체에게 공개된다.

### 병렬 작업(#13·#14)과 겹치는 지점

현재 두 브랜치는 `main`과 같은 커밋(`bb02f3b`)이고 커밋된 계획은 없다. 아래는 이슈 본문 기준의 예상이다.

| 지점 | 상대 | 내용 |
| --- | --- | --- |
| `can_access_class` 재정의 | #14 | 임원단 권한을 위해 같은 함수를 `create or replace`하면 **나중 번호가 앞의 조건을 지운다**. 뒤에 적용되는 쪽이 `새가족` 조건을 포함해야 한다. `lib/auth/permissions.ts`도 같다 |
| 마이그레이션 번호 | #13, #14 | 이 이슈가 `0018`. 다른 이슈는 `0019` 이상이어야 한다. `0019` 이상이 먼저 프로덕션에 적용되면 `0018`이 거부된다 |
| 청년부의 반(조) | #14 | 청년부에도 `새가족` 반이 자동 생성된다. 조 재편성 대상에서 `is_newcomer`를 제외해야 하는지, "반→조" 용어와 `교사` 역할 구성이 새가족 버튼에 맞는지 확인 필요 |
| 알림 대상 | #13 | `새가족` 반은 담당 교사가 없어 반별 미입력 리마인드 대상자가 없다. 연속 결석 알림에는 새가족도 포함된다 |
| 공용 파일 | #13, #14 | `lib/database.types.ts`(병합 후 재생성), `rls.test.sql`의 `plan()` 숫자, `seed.sql`, `AGENTS.md`, `status.md`, `data-model-guide.md`, `permissions.md`, `StudentAttendancePanel.tsx` |
| **로컬 Supabase** | #13, #14 | `supabase/config.toml`의 `project_id`가 같아 worktree들이 로컬 DB 하나를 함께 쓸 것으로 본다(추측). 한쪽의 `db reset`이 다른 쪽 스키마를 지우므로 DB 검증 시간을 겹치지 않게 한다 |

## 결정 사항

| # | 항목 | 결정 |
| --- | --- | --- |
| 1 | `새가족` 반 식별 | `classes.is_newcomer` 컬럼 |
| 2 | 같은 용도의 반이 이미 있는 부서 | 그 반(`새가족`·`새친구`)을 지정하고 비활성이면 다시 활성화. 운영 데이터 확인 필요 |
| 3 | 이름 변경·비활성화 | 비활성화만 차단 |
| 4 | 전체보기를 끈 교사의 주간 총평 | 작성 허용 |
| 5 | 버튼 위치 | 상단 요약 바의 `출석 종료` 옆 |
| 6 | `main` 병합 시점 | #15보다 먼저 병합하고 #15 체크리스트에 `0016`·`0018` 추가 |
| 7 | `grade` 삭제 번호 | `0017` 예약 해제, 삭제 시점의 다음 번호 |
| 8 | 동명이인 확인 범위 | 비활성 학생 포함 |
