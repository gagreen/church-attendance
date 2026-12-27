# 권한 모델

[AGENTS.md](../AGENTS.md)에서 분리한 문서. 로그인·권한 판단·RLS를 다루기 전에 읽는다. RLS 헬퍼와 정책은 [data-model-guide.md](data-model-guide.md#rls-정책)에 있다.

- **역할은 부서별이다**: `teacher_departments.role`(관리자·교사·목사님)이 그 부서 안의 권한이고, 한 사람이 여러 부서에 다른 역할로 소속될 수 있다. 비활성 소속·비활성 부서의 소속·사전 등록(`teacher_id` null) 행은 권한을 주지 않는다.
- **교회 관리자** (`teachers.is_church_admin`, 복수 가능): 모든 부서(비활성 부서 포함)에서 관리자 권한, 부서 생성·수정, 계정 차단(`teachers.is_active`)을 한다. 부서 활성 여부와 무관하며, 마지막 활성 교회 관리자는 해제·차단할 수 없다(트리거).
- **부서 관리자** (`role='admin'`): 그 부서의 반·학생·통계 전체, 교사·학생·반 마스터 관리, 모든 기록 수정, 학생 엑셀 일괄 등록(파일의 행마다 그 부서의 관리자여야 함, 없는 반 만들기 포함), 부서 설정(`departments.teachers_can_view_all`, `show_late_button`, `show_teacher_attendance`, `age_display`, `term_preset`, `reminder_include_review`) 변경.
- **교사**: 그 부서 설정이 기본(`teachers_can_view_all = true`)이면 부서의 모든 반·학생을 조회하고 출석을 입력·수정할 수 있다(학생 전체보기 포함). 부서 관리자가 스위치를 끄면 `teacher_classes`에 매핑된 담당 반과 `새가족` 반만 가능하다. 스위치는 부서 단위 일괄 적용이며 교사별 개별 설정은 없다. 읽기·쓰기 권한은 분리하지 않는다. `student_notes`와 `attendance.comment`도 같은 범위로 공개된다.
- **목사님** (`role='pastor'`): 소속 부서 모든 학생의 출석·코멘트·메모를 조회·수정할 수 있다. 반별 주간 총평 본문은 읽기만 하고, 총평 답글은 목사님만 쓴다.
- **새가족 추가**: 그 부서의 관리자·교사·목사님은 출석 입력 화면에서 부서의 `새가족` 반(`classes.is_newcomer`)에 학생을 추가할 수 있다. DB 함수 `add_newcomer`로만 열려 있고(이름·생년월일·등록일과 그 날짜 출석만 저장), 교사·목사님의 학생 수정·삭제·직접 insert는 그대로 불가하다. `새가족` 반은 담당 교사가 따로 없으므로 `teachers_can_view_all`을 꺼도 그 부서의 모든 교사가 조회·출석 입력·총평 작성을 할 수 있다(`can_access_class`). 동명이인 확인 때문에 담당 밖(비활성 포함) 학생의 이름 존재 여부는 교사에게 알려진다.
- **청년부의 임원과 리더**: 새 역할은 없다. 임원은 청년부의 부서 관리자(`admin`)이고, 리더는 교사(`teacher`)다. 청년부는 `teachers_can_view_all`을 꺼서 리더가 담당 목장만 조회·입력한다. 목장 재편성·리더 연결은 부서 관리자만 한다.
- **볼 수 없는 반의 기록**: 담당 반만 보는 교사는 학생이 이전 반(재편성 전 목장 포함)에서 남긴 기록을 조회·수정할 수 없다. 출석 입력 화면은 그 학생을 그 날짜에 읽기 전용으로 두고 나머지만 저장한다. 새로 막는 잠금이 아니라 RLS가 이미 거부하는 것을 화면에 반영한 것이다.
- **학생 추가 개인정보**(학교·전화번호·보호자·세례, `students` 컬럼): 조회 범위는 학생 행과 같다 — 비상 연락에 써야 하므로 그 반을 볼 수 있는 교사·목사님도 본다. 별도 테이블·정책은 없고, 등록·수정은 그 부서 관리자만 한다.
- **교사 출석**: 관리 대상은 그 부서의 활성 `role='teacher'` 소속(로그인 전 사전 등록 포함, 기록은 소속 id `member_id`로 저장해 첫 로그인 때 이관이 필요 없다)이고, 그 부서의 활성 소속 전원(교사·관리자·목사님)이 어떤 교사의 출석이든 입력·수정·조회할 수 있다(본인 체크인과 대리 입력을 구분하지 않음). 반에 종속되지 않으므로 `teachers_can_view_all`·`can_access_class`와 무관하며, 대상 검증은 RLS(`private.is_attendance_member`)가 한다. 교사 명단은 `list_attendance_teachers(p_department_id)`(security definer)로만 읽는다.
- 로그인은 Google 계정 또는 앱에서 가입한 이메일·비밀번호(`/signup`, 확인 메일 링크를 눌러야 확인된 계정이 된다)다. 로그인에 성공하면 `register_self()`가 `teachers` 계정 행을 만들고 확인된 이메일이 같은 사전 등록 소속을 연결한다. 활성 부서의 활성 소속이 하나도 없으면 배정 대기 화면(`/pending`)만 보이고, 부서 관리자가 추가해야 들어온다. 차단된 계정(`teachers.is_active = false`)은 로그인 즉시 로그아웃된다. Supabase Auth 자체는 누구나 가입·로그인에 성공하므로 애플리케이션 레벨과 RLS 양쪽에서 이 조건을 확인한다.
- **비밀번호 재설정**: 본인은 `/account/password`에서 바꾼다(현재 비밀번호는 묻지 않음). 관리자 임시 비밀번호 재설정은 `can_reset_password(target)`(security definer)이 호출자 세션으로 판정한다 — 교회 관리자는 본인 외 모든 활성 계정, 부서 관리자는 교회 관리자·관리자 소속이 아닌 대상의 활성 소속 전부가 본인이 관리하는 부서일 때만(겸임 교사는 두 부서 모두 관리해야, 배정 대기 계정은 교회 관리자만), 차단 계정은 불가. 통과했을 때만 서버 전용 `lib/supabase/admin.ts`(서비스 키)가 Auth admin API로 비밀번호와 `app_metadata.must_change_password`를 넣고, `getAccess()`는 그 계정을 바꿀 때까지 `/account/password`로 보낸다(DB RLS는 이 표시를 보지 않는다 — 화면 흐름 강제).
- **알림**: 로그인한 모든 역할이 본인 기기의 구독을 켜고 끌 수 있고, 남의 구독은 교회 관리자도 볼 수 없다. 출석 미입력 리마인드는 그 부서의 활성 `teacher` 소속이면서 담당 반(`teacher_classes`)이 있는 사람에게만, 본인 담당 반에 대해서만 간다. 총평 포함 여부(`departments.reminder_include_review`)는 부서 관리자가 정한다. 설계: [notifications.md](screens/notifications.md).
- **서비스 키 사용처는 둘뿐이다**: 관리자 비밀번호 재설정(호출자 세션의 `can_reset_password` 확인 뒤)과 리마인드 발송(`/api/cron/attendance-reminder`, 로그인 사용자가 없으므로 `CRON_SECRET` 확인 뒤). `proxy.ts`는 `/api/cron/`을 로그인 없이 통과시키므로 그 아래 Route Handler는 반드시 `CRON_SECRET`을 먼저 확인한다.
- 권한은 애플리케이션 코드뿐 아니라 **Supabase RLS(Row Level Security) 정책으로 DB 레벨에서도 이중으로 강제**한다 — Server Action에서의 권한 체크가 누락되더라도 DB가 잘못된 접근을 막아주는 것이 Postgres 전환의 핵심 이점이다.
- **과거 기록 수정에 잠금이 없다** — 모든 교사가 지난 날짜 기록을 자유롭게 수정할 수 있는 것이 확정된 설계다. 이를 막는 잠금/승인 로직을 임의로 추가하지 않는다. 대신 감사 추적을 위해 `attendance`에 `last_modified_by`/`last_modified_at` 컬럼을 둔다 — 최초 입력 시 `recorded_*`와 동일값, 이후 수정 시에만 갱신.
- 동시 편집(두 교사가 같은 날짜·같은 반을 동시에 저장) 경합은 Postgres의 트랜잭션과 `(date, student_id)` unique 제약조건 + `upsert(on conflict)`로 처리한다. 별도의 수동 락은 두지 않는다 — DB가 원자성을 보장해준다.
