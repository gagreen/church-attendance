# 화면 설계 — 교사 출석

[출석 입력 화면](attendance-input.md)에 `학생 | 교사` 탭을 추가해 **교사 본인들의 주일 출석**도 기록·조회한다. 이 문서는 학생 출석 설계와 **다른 점만** 적는다 — 적히지 않은 동작(날짜 이동, 낙관적 UI, 미체크 틴트, 요약 바, 에러/로딩 상태, 잠금 없음)은 학생 탭과 동일하게 구현한다. 여기 없는 결정을 임의로 추가하지 않는다.

> **부서 확대(0012) 반영**: 교사 출석은 부서별로 기록하고 부서 소속(`teacher_departments`) id(`member_id`)에 연결한다. 초대(`invite_id`)·`초대 대기` 칩·초대 취소 시 기록 삭제는 없어졌고, 관리자가 미리 등록한 로그인 전(사전 등록) 교사가 `로그인 전` 표시로 대상에 포함된다 — [multi-department.md](multi-department.md).

> **탭 숨김(0019)**: 부서 설정 `show_teacher_attendance`를 끄면 출석 입력과 통계의 `교사` 탭이 사라지고 `/statistics?view=teacher`는 대시보드를 연다. 표시만 제어하며 기록·권한·이력 화면은 그대로다. 청년부는 리더 출석을 청년 출석으로 세므로 끈다 — [multi-department.md](multi-department.md#청년부).

## 확정된 결정

| 항목 | 결정 |
| --- | --- |
| 대상 | 현재 부서의 활성 `role='teacher'` 소속(`teacher_departments`). 아직 로그인하지 않은 사전 등록 교사도 포함한다(연결된 계정이 차단됐으면 제외). 관리자·교역자는 출석 관리 대상이 아니다. 겸임 교사는 부서마다 따로 기록된다. |
| 기록 주체 | **그 부서 활성 소속 전원**(교사·관리자·교역자, 교회 관리자 포함)이 그 부서 어떤 교사의 출석이든 입력·수정할 수 있다. 본인 체크인과 대리 입력을 구분하지 않는다. |
| 상태 | 학생과 같은 4종(출석/지각/결석/공예배). 별도 상태를 만들지 않는다. |
| 화면 | 출석 입력 화면(`/`)의 상단 탭. 별도 메뉴·라우트 없음. |
| 통계·엑셀·이력 | 통계 화면의 `교사` 탭과 교사별 이력 화면(아래 "통계·엑셀·이력"). |

## 권한 모델 — 기존 규칙과 달라지는 점

- **교역자도 이 탭에서 쓰기 가능**하다. 학생 탭의 출석·당일 코멘트·학생 메모도 입력·수정할 수 있고, 교역자에게 읽기 전용인 것은 반별 주간 총평 본문뿐이다([권한 모델](../permissions.md)).
- 교사 출석은 반에 종속되지 않으므로 `teachers_can_view_all` 스위치·`can_access_class`의 영향을 받지 않는다. 그 부서 활성 소속이면 누구나 그 부서 교사 전체를 조회·입력한다.
- 과거 날짜 수정 잠금 없음, 감사 필드(`recorded_*`, `last_modified_*`)로 추적 — 학생 출석과 동일 원칙.

## 데이터 모델 — `0008_teacher_attendance.sql`

> `0010`에서 `invite_id`(가입 전 교사 초대)가 추가됐다가, `0012`에서 `teacher_id`·`invite_id`가 `member_id`(→ `teacher_departments.id`, on delete restrict) 하나로 바뀌었다(unique `(date, member_id)`). 아래 DDL·RLS는 0008 시점 원문이며, 현재 스키마·정책은 [data-model-guide.md](../data-model-guide.md)를 따른다(대상 검증 헬퍼는 `is_attendance_member(member_id)`, 명단 함수는 `list_attendance_teachers(p_department_id)`).

```sql
create table teacher_attendance (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  teacher_id uuid not null references teachers(id),  -- 출석 대상 교사
  status text not null check (status in ('출석', '지각', '결석', '공예배')),
  comment text,
  recorded_by uuid not null references teachers(id),
  recorded_at timestamptz not null default now(),
  last_modified_by uuid not null references teachers(id),
  last_modified_at timestamptz not null default now(),
  unique (date, teacher_id)
);
create index teacher_attendance_teacher_date_idx on teacher_attendance (teacher_id, date desc);
```

- `attendance`에 섞지 않고 **별도 테이블**로 둔다. `attendance`는 `student_id`·`class_id` not null이고 RLS·통계 함수(`class_month_stats` 등)가 학생 기준이라, 억지로 합치면 기존 통계 숫자가 오염된다.
- `class_id`를 두지 않는다. 교사는 여러 반을 맡을 수 있고(다대다), "그 당시 담당 반"을 남길 실익이 없다.
- 감사 트리거는 [0004](../../supabase/migrations/0004_attendance_audit_trigger.sql)와 같은 패턴으로 만든다(`recorded_*` 보존, `last_modified_*` 갱신).

### RLS

```sql
alter table teacher_attendance enable row level security;

-- 조회·쓰기 모두 활성 사용자 전원. 쓰기는 대상이 활성 role='teacher'인 행만 허용.
create policy teacher_attendance_select on teacher_attendance for select
  using (current_role_name() is not null);
create policy teacher_attendance_write on teacher_attendance for all
  using (current_role_name() is not null)
  with check (current_role_name() is not null and is_attendance_teacher(teacher_id));
```

`is_attendance_teacher(uuid)`는 활성 `role='teacher'` 여부를 판단하는 `security definer` 헬퍼다. `teachers`가 본인·관리자만 select 가능해서, 정책 안에서 `exists (select ... from teachers)`로 직접 조회하면 일반 교사·교역자에게는 다른 교사 행이 보이지 않아 항상 거부된다.

- 대상 검증을 RLS `with check`에 둔 이유: Server Action 검증이 누락돼도 관리자·교역자 행이 저장되지 않게 하기 위함(AGENTS.md의 이중 강제 원칙).
- `teachers` 테이블은 본인·관리자만 select 가능하므로, **교사 명단 조회는 RLS 우회 없이는 안 된다** — `security definer` 함수 `list_attendance_teachers()`(0008)가 활성 `role='teacher'`의 `id`, `name`, 담당 반 이름만 반환해 노출한다. 이메일 등 다른 컬럼은 내려주지 않는다.

## 화면

```
┌─────────────────────────────────────┐
│ ☰            2026.09.27(일) ▾        │  ← 컨텍스트 바 (교사 탭: 반 드롭다운 숨김)
├─────────────────────────────────────┤
│ [ 학생 ]  [ 교사 ]                    │  ← 탭
├─────────────────────────────────────┤
│ 출석 5 · 지각 1 · 결석 1 · 공예배 0   │
├─────────────────────────────────────┤
│ 김선생   중등부, 초등2부              │
│ [출석][지각][결석][공예배]        💬  │
│ 박선생   유치부                       │
│ [출석][지각][결석][공예배]        💬  │
└─────────────────────────────────────┘
```

- **탭 전환**: 날짜는 두 탭이 공유한다(탭을 바꿔도 같은 주일). 탭 선택은 `localStorage`에 기억(기본 `학생`).
- **반 드롭다운**: 교사 탭에서는 숨긴다. 교사가 6~8명이라 필터가 불필요하다. 학생 탭으로 돌아가면 기존 반 선택이 그대로 복원된다.
- **정렬**: 이름 가나다순 단일 리스트(학년 개념 없음). 각 행에 담당 반 이름을 작은 태그로 병기하고, 담당 반이 없으면 `담당 반 없음`.
- **행 구성·상태 버튼·💬 코멘트·요약 바·미체크 틴트·지각 버튼 숨김 설정(`show_late_button`)·저장 방식(탭마다 즉시 저장하지 않고 일괄 저장, [attendance-input.md#저장](attendance-input.md#저장-탭마다-즉시-저장하지-않고-일괄-저장한다api-호출-절약))·저장 버튼(`출석 확정` 등)**: 학생 탭과 동일([attendance-input.md#저장-버튼](attendance-input.md#저장-버튼)). 이름은 탭해도 이동하지 않는다(이력 화면은 통계의 `교사` 탭에서 들어간다).
- **요약 바**: 현재 탭 기준 집계. 교사 탭에서는 교사 명단 기준이다.
- **읽기 전용 아님**: 교역자도 버튼이 활성화된다(위 권한 모델). 그 외 사용자도 본인 행과 타인 행을 구분해 표시하지 않는다.

## 데이터 계약 — `app/actions/teacherAttendance.ts`

```ts
type TeacherAttendanceRow = {
  memberId: string;                                     // 부서 소속 id
  teacherName: string;
  classNames: string[];                                 // 담당 반, 이름순
  isPending: boolean;                                   // 로그인 전(사전 등록)
  status: '출석' | '지각' | '결석' | '공예배' | null;     // null = 미체크
  comment: string | null;
  version: string | null;                               // 저장할 때 비교하는 기록의 버전
};

type TeacherAttendanceBatchEntry = {
  memberId: string;
  status: '출석' | '지각' | '결석' | '공예배';
  comment: string | null;
  version: string | null;
};

getTeacherAttendanceView({ date }): TeacherAttendanceRow[]            // 현재 부서 활성 role='teacher' 소속(사전 등록 포함), 이름순
saveTeacherAttendanceBatch({ date, entries: TeacherAttendanceBatchEntry[] })       // 일반 플러시
confirmTeacherAttendance({ departmentId, date, targetIds, missingIds, entries: TeacherAttendanceBatchEntry[] })  // 출석 확정
```

- 탭/코멘트는 즉시 저장하지 않고 로컬 버퍼에 쌓았다가 일괄 저장한다 — 트리거·이탈 전송 엔드포인트(`app/api/attendance/flush`, `kind: 'teacher'`)·실패 시 처리 방식은 전부 학생 탭과 동일하다([attendance-input.md#저장](attendance-input.md#저장-탭마다-즉시-저장하지-않고-일괄-저장한다api-호출-절약) 참고).
- DB I/O는 `lib/db/teacherAttendance.ts` 헬퍼로만 한다. 저장 조건(버전 비교)과 감사 필드 보존 규칙은 학생 출석과 동일.
- 감사 필드는 화면에 내려주지 않는다(저장 비교용 `version`만 예외).

## 엣지 케이스

- **소속 비활성화·역할 변경**: 명단에서 사라지지만 과거 `teacher_attendance` 행은 그대로 남는다. 삭제하지 않는다.
- **역할이 admin/pastor로 바뀐 사람의 기존 행**: 보존하되, 새 입력은 RLS가 막는다.
- **로그인 전(사전 등록) 교사**: 명단에 같은 목록으로 나오고 이름 옆에 `로그인 전` 칩이 붙는다. 출석은 그 소속 id(`member_id`)로 저장되고, 첫 로그인(이메일 자동 연결) 또는 관리자의 수동 연결로 계정이 붙어도 같은 소속 id라 기록이 그대로 이어진다(옮기는 작업 없음).
- **기록이 있는 사전 등록 삭제 불가**: `member_id` FK가 `on delete restrict`라 출석 기록이 있는 소속은 지울 수 없다 — 비활성화한다(마스터 관리 교사 탭).
- **동시 입력**: `(date, member_id)` unique이고 마지막 저장이 이긴다. 학생과 동일.
- **본인 미기록이 곧 결석은 아님**: 통계로 확장할 때도 학생과 같이 미체크는 분자·분모에서 제외하는 원칙([statistics.md](statistics.md#출석률-정의-중요--반드시-이-정의를-그대로-구현할-것))을 따른다.

## 통계·엑셀·이력 — `0015_teacher_statistics.sql`

- **열람 권한**: 그 부서 활성 소속 전원(교사·관리자·교역자). 모두 **현재 부서**로 한정한다.
- **대상**: 입력 화면과 같은 현재 활성 교사 소속(사전 등록 포함). 비활성화·역할 변경된 사람의 과거 기록은 DB에만 남고 통계·엑셀·이력에는 나오지 않는다.
- **출석률**: 학생과 같은 정의([statistics.md](statistics.md#출석률-정의-중요--반드시-이-정의를-그대로-구현할-것)). 기록이 0건이면 `기록 없음`(엑셀 `-`).
- **통계 `교사` 탭**(`/statistics?view=teacher`): 월 이동, 부서 전체 출석률과 `기록 N/M`(M = 교사 수 × 그 달 일요일 수), 이름순 교사 목록(기록이 없는 교사 포함). 이름을 누르면 이력 화면으로 간다.
- **엑셀**(`GET /statistics/export/teachers?month=`): 선택한 월의 `교사 통계` 시트 1개. 교사별 행 뒤에 `부서 전체` 행이 붙는다. 학생 통계 엑셀과 별개 파일이다.
- **이력**(`/teachers/[id]`, id = 소속 id): 읽기 전용. 연도 선택, 연간 합계, 날짜 내림차순의 날짜·상태·코멘트. 수정은 출석 입력 `교사` 탭에서 날짜를 골라서 한다. 현재 부서 명단에 없는 id는 404.
- **집계 함수** `teacher_month_stats(p_month, p_department_id)`: security invoker라 `teacher_attendance` RLS가 그대로 적용된다. 기록이 있는 교사별 행과 부서 합계 행(`member_id` null)을 돌려주고, 이름·담당 반은 `list_attendance_teachers`로 가져와 앱에서 합친다(`lib/db/teacherStatistics.ts`).
- Server Action은 `app/actions/teacherStatistics.ts`의 `getTeacherStatistics({ month })`, `getTeacherDetail({ memberId, year? })`.

## 이번 범위 밖 — 다음 단계 후보

1. 연속 결석 교사 강조 표시(외부 발송 없이 화면 표시만 — 무료 티어 원칙).

## 구현 순서 제안

1. `0008` 마이그레이션 + 명단 조회 함수 → 로컬 `supabase db reset` 후 **관리자·교사·교역자 계정 각각**으로 조회/쓰기, 관리자·교역자 행 저장 거부 확인.
2. `lib/db/teacherAttendance.ts` + 순수 로직 테스트(정렬·담당 반 병합).
3. Server Actions → 탭 UI(`AttendanceScreen`에 탭 추가, 읽기 전용 판단을 탭 단위로 분리).
4. 문서 갱신(아래).

## 구현 현황

구현 완료(2026-09-27): `0008` 마이그레이션, `lib/db/teacherAttendance.ts`, `app/actions/teacherAttendance.ts`, 탭 UI(`AttendanceScreen` 셸 + `StudentAttendancePanel`/`TeacherAttendancePanel`). 타입·린트·유닛 테스트만 통과했고 **DB·RLS·화면은 아직 실행 검증 전**이다(Docker 미실행). 위 "구현 순서 제안" 1번의 계정별 확인이 남아 있다.

## 함께 갱신한 문서

- [AGENTS.md](../../AGENTS.md): 데이터 모델 표에 `teacher_attendance` 추가, 권한 모델에 교사 출석 항목 추가, 화면 흐름에 교사 탭 언급.
- [data-model-guide.md](../data-model-guide.md): 스키마·RLS·인덱스·명단 조회 함수 추가.
- [attendance-input.md](attendance-input.md): 상단에 이 문서로의 링크와 탭 구조 한 줄.
