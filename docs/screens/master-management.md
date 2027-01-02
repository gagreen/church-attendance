# 화면 설계 — 마스터 관리 (교사 · 학생 · 반)

[AGENTS.md](../../AGENTS.md) 로드맵 P3 "교사·학생 마스터 관리 화면" 상세 설계. 반(classes) 마스터 관리도 이 화면에 함께 포함한다(원래 로드맵엔 빠져 있었으나, 별도 화면을 새로 만들기보다 같은 관리자 화면 안에 탭으로 묶는 것이 합리적이라고 판단). 상단 내비게이션의 관리자 전용 "설정" 항목(`/settings`)으로 진입한다(구현: [app/settings/page.tsx](../../app/settings/page.tsx), [components/settings/](../../components/settings/)).

> **구현 상태**: 화면·Server Action·마이그레이션(`0007_master_management.sql`, 부서 기준 전환은 `0012_departments.sql`)·`show_late_button` 반영까지 구현했다. 설계 대비 추가한 것: 교사 수정에서 **역할 변경**, 학생 수정에서 **이름 변경**(오타 정정).

> **부서 확대 1단계(0012) 반영**: 이 화면은 **현재 부서**의 마스터 관리다. 진입 조건은 "현재 부서 admin"(교회 관리자 포함), 전역 설정은 부서 설정이 됐다. 교사 탭의 초대 흐름은 교사 등록(사전 등록 또는 기존 사용자 바로 연결)·배정 대기 목록·수동 연결로 바뀌었고, 학생 탭의 학년 선택은 생년월일 + 학년 보정(Grade Offset) 입력이 됐다. 2단계에서 부서 설정에 학년/나이/개월 수 표시 선택과 부서 간 학생 이동을 더했다. 3단계에서 교회 관리자 전용 `부서` 탭(부서 추가·이름·순서·활성, 교회 관리자 지정·계정 차단)을 더했다. 겸임자는 헤더에서 부서를 바꿔 각 부서를 관리한다 — [multi-department.md](multi-department.md).

## 화면 목적 & 권한

현재 부서의 교사·학생·반 마스터 데이터를 관리자가 직접 등록/수정/비활성화한다. **이 화면 전체는 현재 부서의 admin(교회 관리자 포함)만 접근한다** — 메뉴 자체를 관리자가 아니면 렌더링하지 않고, `teacher_departments_*`/`students_write`/`classes_write`/`departments_update` RLS 정책(`dept_role(부서) = 'admin'`)이 DB 레벨에서도 동일하게 막아준다(이중 방어).

## 레이아웃

```
┌─────────────────────────────────────┐
│ ☰  마스터 관리                        │
│ [교사]  학생  반                      │  ← 탭
├─────────────────────────────────────┤
│ 교사 (3)                 [+ 교사 등록] │
│ 박교사  교사  park@gmail.com  활성 ▾   │
│  담당 반: 중등부, 초등2부  [수정]       │
│ 김목사  목사님  pastor@gmail.com 활성▾ │
│ 이교사  교사 [로그인 전] lee@gmail.com │
│  첫 로그인 때 자동 연결     [수정]      │
├─────────────────────────────────────┤
│ 배정 대기 (1)                         │
│ 최신규  new@gmail.com · 로그인 12/18   │
│   [로그인 전 교사와 연결] [이 부서에 추가]│
├─────────────────────────────────────┤
│ 부서 설정                             │
│ 교사 전체보기 허용        [켜짐 ▾]      │  ← departments.teachers_can_view_all
│ 다른 반 전화번호 보기     [켜짐 ▾]      │  ← departments.teachers_can_view_other_phones
│ 지각 버튼 표시            [켜짐 ▾]      │  ← departments.show_late_button
│ 리마인드에 주간 총평 포함   [켜짐 ▾]      │  ← departments.reminder_include_review
└─────────────────────────────────────┘
```

## 교사 탭

### 목록

- 현재 부서 소속(`teacher_departments`) 목록, 이름 가나다순: 이름, 역할(`admin`/`teacher`/`pastor`), 이메일, 활성 토글(소속 `is_active`), 담당 반(교사 역할일 때만, 이 부서 반의 `teacher_classes`) + 수정 버튼. 연결된 소속의 이름·이메일은 계정(`teachers`) 값을 보여준다.
- 활성 토글은 소속을 끄고 켜는 것 — 연결된 소속은 삭제하지 않는다(감사 추적 보존). 끄면 그 부서 권한만 사라지고 담당 반 설정은 남아 다시 켜면 복구된다. 다른 부서 소속은 영향이 없다. 본인 소속을 끄거나 본인 관리자 권한을 내려놓을 때는 확인창을 띄운다.
- **비밀번호 재설정** 버튼: 계정이 연결된 행 중 `can_reset_password`가 true인 행에만 보인다(대상이 교회 관리자·관리자 소속이 아니고 활성 소속 전부가 내가 관리하는 부서일 때). 확인창 → 임시 비밀번호(10자)를 시트에 한 번만 보여주고 복사 버튼을 둔다. 대상은 다음 로그인 때 새 비밀번호로 바꿔야 한다. 교회 관리자는 `부서` 탭 계정 목록에서 같은 버튼을 쓴다 — 규칙: [auth-setup.md](../auth-setup.md).
- **로그인 전(사전 등록) 행**: 점선 테두리 + `로그인 전` 칩. 수정에서 이름·이메일만 바꾸고(역할은 teacher 고정, 담당 반 지정 불가), 출석 기록이 없을 때만 삭제할 수 있다(있으면 비활성화 안내).

### 청년 명단 연결 (청년형 부서)

화면 용어가 청년형(`term_preset = 'youth'`)인 부서에서만 수정 시트에 `청년 명단 연결`이 보인다. 로그인한 소속만 연결할 수 있다(로그인 전 행의 수정 시트에는 없다).

- 이 부서의 활성 청년 중 다른 소속에 연결되지 않은 사람을 고른다. 저장하면 `teacher_departments.student_id`가 바뀐다.
- 역할이 리더(`teacher`)면 담당 목장은 고르지 않고 연결한 청년의 목장 하나로 정해진다. 청년만 다른 목장으로 옮겨 어긋났으면 시트를 열어 다시 저장해 맞춘다.
- 비활성 리더도 연결할 수 있다. 연결만 저장되고 담당 목장은 활성화할 때 연결한 청년의 목장으로 바뀐다.
- 연결을 해제하면 담당 목장은 그대로 남고 다시 직접 고를 수 있다.

### 교사 등록 — 사전 등록 방식 (`add_department_member`)

- 폼: 이름 + 구글 이메일(선택) + 역할.
- 그 이메일로 이미 로그인한 사용자가 있으면 바로 연결된 소속이 된다(다른 부서 교사를 겸임으로 추가하는 것도 이 경로). 없거나 이메일을 비우면 **로그인 전 교사**로 사전 등록되어 즉시 교사 출석 대상이 된다 — 사전 등록은 `teacher` 역할만 가능하다.
- 사전 등록된 사람이 그 이메일(대소문자 무관)로 처음 로그인하면 `register_self()`가 소속을 자동 연결하므로 대기 화면 없이 바로 들어온다.
- 이미 그 부서에 있는 사람(비활성 포함)이면 거부하고 "목록에서 활성화하거나 역할을 바꿔 달라"고 안내한다.

### 배정 대기 목록 (`list_unassigned_users`)

- 로그인했지만 활성 소속이 하나도 없는(교회 관리자·차단 계정 제외) 사용자: 이름·이메일·로그인 시각. 부서 관리자 누구나 볼 수 있다(교회 내부 도구라 허용).
- **이 부서에 추가**: 역할을 골라 연결된 소속을 만든다. 이메일로 다시 찾지 않고 사용자 id로 배정한다(`assign_unassigned_user` — Auth 이메일이 바뀐 계정도 사전 등록이 생기지 않는다). 목록의 이메일은 현재 확인된 Auth 이메일이다.
- **로그인 전 교사와 연결**(`link_pending_member`): 이메일 없이 등록했거나 다른 이메일로 로그인한 경우, 이 사용자를 이 부서의 활성 사전 등록 소속 하나에 연결한다. 그동안의 교사 출석 기록이 같은 소속 id로 이어진다. 이미 그 부서에 연결된 소속이 있는 사용자는 거부한다.

### 데이터 계약

`app/actions/teachers.ts`

```ts
type AddMemberParams = { name: string; email: string; role: "admin" | "teacher" | "pastor" }; // email '' = 없음
// addMember → { ok: true; linked: boolean } | { ok: false; error }
type UpdateMemberParams = {
  memberId: string;
  isActive?: boolean;
  role?: "admin" | "teacher" | "pastor";
  classIds?: string[];
  studentId?: string | null; // 연결할 청년. 활성 teacher면 담당 반도 그 청년의 반이 된다. null = 연결 해제
};
type UpdatePendingMemberParams = { memberId: string; name: string; email: string };
type DeletePendingMemberParams = { memberId: string }; // removePendingMember
type LinkPendingMemberParams = { memberId: string; userId: string }; // linkMember
type SetTeachersCanViewAllParams = { value: boolean };
type SetTeachersCanViewOtherPhonesParams = { value: boolean };
type SetShowLateButtonParams = { value: boolean };
type SetShowTeacherAttendanceParams = { value: boolean };
type SetTermPresetParams = { value: "school" | "youth" };
```

## 학생 탭

교사와 달리 학생은 로그인 주체가 아니므로(auth 연동 없음) 관리자가 바로 등록한다.

- 목록(현재 부서 반의 학생): 이름, 반, 학년(오늘 기준 계산값, 생년월일이 없으면 기존 `grade` 폴백), 활성 여부, 등록일(`enrolled_date`). 생년월일이 없으면 `생년월일 미입력` 표시, 목록 위에 미입력 활성 학생 수 안내.
- 신규 등록: 이름 · 반 · 생년월일(선택) · 학년 보정(−3~+3, 기본 0) · 등록일(기본값 오늘) 입력 → `students` insert. 입력값으로 계산한 학년·나이를 오늘 기준으로 미리 보여준다.
- 수정: 반 이동(`class_id` 변경 — [data-model-guide.md](../data-model-guide.md#반-이동-처리)대로 과거 `attendance.class_id`는 건드리지 않음), 생년월일·학년 보정 변경, 활성/비활성 토글. 기존 `grade`는 더 이상 쓰지 않는다(읽기 전용 폴백).
- 추가 개인정보(학교·전화번호·보호자·세례, 모두 선택)는 등록·수정 화면에서 함께 입력한다. 전화번호는 학생 저장 뒤 별도 요청으로 저장하며, 이것만 실패하면 시트를 닫고 "학생은 저장됐고 전화번호는 저장되지 않았습니다"를 토스트로 알린다(시트를 열어 두면 다시 등록할 때 학생이 중복된다). 여러 명은 `엑셀로 일괄 등록`으로 올린다 — [student-import.md](student-import.md).
- 미래 생년월일·범위 밖 보정값은 Server Action과 DB check가 모두 거부한다.
- **부서 간 이동**: 수정 화면의 반 선택에 "다른 부서: {부서}" 그룹으로 호출자가 관리자인 다른 활성 부서의 반이 함께 나온다(교회 관리자는 모든 활성 부서). 출발(현재 부서)·도착 부서 모두 관리자여야 하고, Server Action(`assertClassesAdministrable`)과 RLS(`students_write`의 using·with check)가 같은 조건을 강제한다. 과거 출석은 당시 반=당시 부서에 남고, 학생 메모는 학생을 따라 도착 부서에서 보인다. 새 학생 등록은 현재 부서 반에만 한다.

### 데이터 계약

`app/actions/students.ts` (기존 파일에 추가)

```ts
type CreateStudentParams = {
  name: string;
  classId: string;
  birthDate: string | null; // YYYY-MM-DD, null = 미입력
  gradeOffset: number;      // -3 ~ 3
  enrolledDate?: string;
  personalInfo: StudentPersonalInfo; // lib/studentPersonalInfo.ts
};
type UpdateStudentParams = {
  studentId: string;
  name?: string; // 구현 시 추가(오타 정정)
  classId?: string;
  birthDate?: string | null;
  gradeOffset?: number;
  isActive?: boolean;
  personalInfo?: StudentPersonalInfo; // 보내면 전체 항목을 바꾼다(null = 비움)
};
```

## 반 탭 (신규 추가 — 원래 로드맵엔 없었음)

- 목록(현재 부서 반): 이름, 활성 여부, 소속 학생 수, 담당 교사 목록(`teacher_classes` 조인, 이 부서 활성 소속만).
- 신규 등록: 이름만 입력 → 현재 부서로 `classes` insert. 반 이름은 부서 안에서만 유일하면 된다. 학생 엑셀 일괄 등록에서도 만들거나 다시 활성화할 수 있다([student-import.md](student-import.md#없는-반-만들기)).
- 이름 수정, 활성/비활성 토글(soft delete — 기존에 배정된 학생/출석 기록은 그대로 유지되고 반 선택 드롭다운에서만 숨겨짐).
- `새가족` 반(`classes.is_newcomer`, 부서마다 하나 자동 생성)은 이름만 바꿀 수 있고 비활성화할 수 없다 — 활성 토글을 보여주지 않고 DB 트리거도 막는다.

### 데이터 계약

`app/actions/classes.ts` (신규 파일)

```ts
type CreateClassParams = { name: string };
type UpdateClassParams = { classId: string; name?: string; isActive?: boolean };
type ReorganizeClassesParams = { groups: { name: string; studentIds: string[] }[] };
```

### 목장 재편성

청년형 부서의 `목장` 탭에만 `목장 재편성` 버튼이 보인다([components/settings/ReorganizeSheet.tsx](../../components/settings/ReorganizeSheet.tsx)).

- 새 목장 이름 칸은 지금 활성 목장 수만큼 열어 두고 추가·빼기를 할 수 있다. 활성 청년마다 새 목장을 고른다. 이름이 비었거나 배정하지 않은 청년이 있으면 저장할 수 없다.
- 새가족 반은 재편성 대상이 아니다. 그대로 활성으로 남고, 그 반 청년은 새 목장으로 옮기거나 `그대로 두기`를 고른다.
- 청년 명단과 연결되지 않은 활성 리더가 있으면 이름을 경고로 보여 준다(재편성해도 담당 목장이 바뀌지 않는다).
- 저장 전에 확인창을 띄운다. 저장은 DB 함수 `reorganize_classes`가 한 트랜잭션으로 처리하고, 실패하면 바뀐 것 없이 에러를 보여 주며 입력을 유지한다. 입력이 있는 채로 닫으려 하면 확인창을 띄운다.
- 결과: 새 목장 생성, 청년 이동, 옛 목장 비활성화, 연결된 리더의 담당 목장 교체. 과거 출석은 당시 목장에 남는다.

## 부서 설정

현재 부서(`departments` 행)의 설정을 부서 관리자가 바꾸는 영역이다(기존 전역 설정 `app_settings`에서 이동, 0012). 이 화면의 모든 쓰기 액션(설정·반·학생·교사 등록/수정)은 화면을 렌더할 때의 부서 id(`departmentId`)를 함께 보내고, 서버는 쿠키의 현재 부서 대신 그 부서의 관리자인지 확인해 그 부서에만 반영한다(`requireDepartmentAdmin`) — 다른 탭에서 부서를 바꿔도 이전 탭의 저장이 새 부서로 가지 않는다. 교사 탭 하단에 배치하고, 그 부서 admin만 변경 가능(`departments_update` RLS). 변경 시 `updated_by`/`updated_at`을 갱신한다. 각 항목은 토글 즉시 저장하고, 실패하면 토글을 이전 값으로 되돌리며 토스트로 에러를 보여준다.

| 설정 | 컬럼 | 기본값 | 효과 |
| --- | --- | --- | --- |
| 교사 전체보기 허용 | `teachers_can_view_all` | 켜짐 | 끄면 이 부서 교사는 `teacher_classes`에 매핑된 담당 반만 조회·수정 |
| 다른 반 전화번호 보기 | `teachers_can_view_other_phones` (0016) | 켜짐 | 끄면 이 부서 교사는 담당 반과 새가족 반 학생의 전화번호만 본다. 교사 전체보기 허용이 꺼져 있으면 토글이 비활성화된다(항상 담당 반과 새가족 반만) |
| 지각 버튼 표시 | `show_late_button` (신규) | 켜짐 | 끄면 출석 입력·학생 상세의 상태 버튼에서 `지각`이 렌더링되지 않음 |
| 교사 출석 탭 표시 | `show_teacher_attendance` | 켜짐 | 끄면 출석 입력·통계 화면의 `교사` 탭이 사라진다. 표시만 제어하며 기록과 권한은 그대로다 |
| 화면 용어 | `term_preset` | 반·교사·학생 | `목장 · 리더 · 청년`을 고르면 이 부서 화면·안내 문구·엑셀의 단어가 바뀌고, 청년 명단 연결과 목장 재편성이 보인다 |
| 학생 표시 | `age_display` | 학년 | 학년(`grade`)/나이(`age`)/개월 수(`months`)/기수(`cohort`) 중 선택(드롭다운, 즉시 저장). 출석 입력·학생 상세·월별 통계·통계 엑셀(학생별 시트의 열 이름과 값)·학생 탭 목록의 표시와 정렬이 이 값을 따른다. 다른 부서에는 영향이 없다 |
| 리마인드에 주간 총평 포함 | `reminder_include_review` (0020) | 켜짐 | 끄면 주일 미입력 알림이 출석만 보고, 총평이 비어 있어도 보내지 않음 — [notifications.md](notifications.md) |

### 지각 버튼 표시 (`show_late_button`)

지각을 구분해서 기록하지 않는 운영 방식을 위해, 상태 버튼 4개 중 `지각`을 화면에서 숨길 수 있는 표시 전용 설정이다.

**스키마**: `0007`에서 `app_settings.show_late_button`으로 추가됐고, `0012`에서 `departments.show_late_button`(부서별)으로 옮겼다.

**동작 규칙**
- **표시만 제어한다.** `attendance.status`의 `check` 제약(4종 고정)은 그대로 두고, Server Action(`saveAttendanceStatus`)에서도 `지각` 저장을 막지 않는다. 화면을 열어둔 채 설정이 바뀐 오래된 탭에서 `지각`이 저장될 수 있지만 데이터 정합성에는 문제가 없다.
- **이미 `지각`으로 저장된 기록은 숨기지 않는다.** 설정을 꺼도 과거·기존 기록이 사라지거나 `미체크`처럼 보이면 안 되므로, 행의 현재 상태가 `지각`이면 그 행에 한해 `지각` 버튼을 선택된 상태로 계속 렌더링한다(다른 상태로 바꾸면 그 행에서도 사라진다). 새로 `지각`을 선택하는 것만 불가능해진다.
- 상태 버튼 렌더링은 출석 입력 화면과 학생 상세 화면이 공유하는 컴포넌트([components/shared/AttendanceStatusRow.tsx](../../components/shared/AttendanceStatusRow.tsx))의 `STATUS_ORDER`에서 한 번만 처리한다 — 화면별로 필터링 로직을 따로 짜지 않는다. 설정값은 화면 조회 시 서버에서 읽어 prop으로 내려준다.
- 버튼이 3개가 되면 나머지 버튼이 한 줄을 균등 분할한다(레이아웃 재조정 불필요).
- **통계·엑셀은 영향받지 않는다.** 이미 쌓인 `지각` 기록이 있고 출석률 분자에도 포함되므로 집계 정의와 `지각` 컬럼은 그대로 둔다(끈 이후의 달은 `지각`이 0으로 나올 뿐이다).
- 요약 바(출석 입력 화면)의 `지각 n` 항목도 표시를 끄면 숨긴다. 단, 그날 실제로 `지각` 기록이 1건 이상 있으면 숫자가 누락되지 않도록 계속 보여준다.

## 에러/로딩 상태

- 모든 등록/수정 액션은 실패 시 토스트로 에러 표시, 폼 값 유지(재시도 가능하도록) — 실패 처리 없이 호출하지 않는다는 공통 원칙.
- 같은 이메일 사전 등록 중복, 이미 소속된 사람 추가, 반 이름 중복 등 DB 제약 위반은 사용자에게 이해 가능한 메시지로 변환해서 보여준다(원본 Postgres 에러 노출 금지).

## 이 화면에서 다루지 않는 것 (범위 밖)

- 교사·목사님의 학생 등록 — 출석 입력 화면의 [새가족 추가](attendance-input.md#새가족-추가)로만 한다. 이 화면은 관리자 전용이다.
- 예외 케이스 가드: 부서 관리자는 0명이 되어도 막지 않는다(교회 관리자가 관리할 수 있으므로). 활성 교회 관리자 0명은 DB 트리거(`last_active_church_admin`)가 막는다. 본인 소속을 비활성화/강등할 때는 확인창을 띄운다.
- 계정 차단(`teachers.is_active`)·교회 관리자 지정·부서 생성은 교회 관리자 `부서` 탭에서 다룬다(설계: [multi-department.md](multi-department.md) "단계별 진행" 3단계 메모). 새 환경의 최초 교회 관리자 지정만 SQL로 한다([auth-setup.md](../auth-setup.md)).
