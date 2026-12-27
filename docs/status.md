# 구현 현황

- **구현 완료**: 로그인(Google OAuth·콜백·화이트리스트, 설정 절차 [docs/auth-setup.md](auth-setup.md)), 출석 입력 화면(`/`), 학생 상세(`/students/[id]`), 통계(`/statistics`)와 통계 엑셀 내보내기(`/statistics/export`), 교사 전체 조회 스위치.
- **마스터 관리(설정) 화면 구현 완료**: `/settings`(부서 관리자 전용, 상단 메뉴의 "설정") — 교사·학생·반 탭(교회 관리자에게는 `부서` 탭 추가), 교사 사전 등록(이메일이 맞으면 첫 로그인 때 자동 연결)·배정 대기 사용자 추가, 부서 설정(`teachers_can_view_all`, `show_late_button`). 마이그레이션 `0007`·`0012`가 필요하다. 설계: [docs/screens/master-management.md](screens/master-management.md).
- **교사 출석 구현 완료**: 출석 입력 화면(`/`)의 `학생 | 교사` 탭에서 교사(`role='teacher'`) 출석을 기록한다. 마이그레이션 `0008`이 필요하다. 설계: [docs/screens/teacher-attendance.md](screens/teacher-attendance.md).
- **반별 주간 총평 · 주별 모아보기 구현 완료**: 출석 입력 화면(`/`) 학생 탭 하단의 반별 주간 총평(반·주당 1건 공동 작성) · 통계(`/statistics`) `주별` 탭의 주별 모아보기(반별 출석·코멘트·총평 + 목사님 답글, 기존 월간 통계는 `월별` 서브 탭). 마이그레이션 `0009`가 필요하다. 설계: [docs/screens/weekly-review.md](screens/weekly-review.md).
- **통계 대시보드 구현 완료**: 통계(`/statistics`)에 `대시보드` 탭(모든 역할의 기본 탭, 반 범위는 RLS) — 요약 카드·주별/월별 추세·반별 비교, PC 우선 + 모바일 반응형. 마이그레이션 `0011`(`attendance_trend`)이 필요하다. 설계: [docs/screens/admin-dashboard.md](screens/admin-dashboard.md).
- **부서 단위 확대 1·2·3단계 구현 완료**: 한 교회의 여러 부서(영아부·유치부·초등부·청소년부)가 한 앱을 함께 쓰도록 구조를 바꿨다. 1단계(마이그레이션 `0012`, **프로덕션 미적용**)는 부서·교회 관리자, 초대 대신 부서 소속 사전 등록(로그인 전 교사도 출석 대상), 배정 대기 화면(`/pending`), 부서별 설정, 학생 생년월일·학년 보정과 생년월일 기반 학년 표시(없으면 기존 `grade` 폴백)다. 2단계(`0012`에 출석 판정 함수 `students_recorded_elsewhere` 1개 추가, 나머지는 앱 코드)는 헤더 부서 선택(이용 가능한 부서가 둘 이상일 때, 쿠키 `department_id`를 `lib/auth/index.ts`가 요청마다 검증), 모든 조회의 현재 부서 한정(반 id가 든 엑셀 URL·학생 상세는 그 반·학생의 부서로 판단), 부서 설정의 학년/나이/개월 수 표시 선택(통계·엑셀에도 표시), 이메일로 겸임 추가, 양쪽 부서 관리자의 부서 간 학생 이동이다. 3단계(`0012`에 부서 추가·순서 이동 함수 `create_department`·`move_department`, `teachers` update 컬럼을 `is_active`·`is_church_admin`으로 축소, 본인 차단 거부 추가)는 교회 관리자 전용 `부서` 탭(`/settings`) — 부서 추가·이름·순서·비활성화/재활성화, 교회 관리자 지정·해제와 계정 차단·해제이고, 활성 부서가 없는 교회 관리자는 이 탭만 열린다. 남은 것은 `grade` 삭제(운영 생년월일 입력 후). 설계: [docs/screens/multi-department.md](screens/multi-department.md).
- **이메일·비밀번호 로그인 구현 완료**: `/signup` 가입(이름·이메일·비밀번호, 확인 메일 token_hash 링크 → `/auth/confirm`), `/login` 이메일·비밀번호 로그인(미확인 시 확인 메일 재발송), 본인 비밀번호 변경(`/account/password`, 헤더·`/pending` 링크), 관리자 임시 비밀번호 재설정(설정 교사 탭·`부서` 탭 계정 목록, 다음 로그인 때 변경 강제). 마이그레이션 `0013`(`can_reset_password`)이 필요하고, 프로덕션은 Email provider·Confirm email·최소 길이 8·확인 메일 템플릿·Gmail SMTP를 대시보드에서 설정해야 한다 — [docs/auth-setup.md](auth-setup.md).
- **출석 기록 원본 엑셀 내보내기 구현 완료**: 출석 입력 화면(`/`) 학생 탭의 `엑셀로 내보내기`(`/attendance/export`) — 고른 날짜가 속한 달 × 화면의 반 선택, 마이그레이션 없음. 설계: [docs/screens/attendance-input.md](screens/attendance-input.md).
- **교사 출석 통계·엑셀·이력 구현 완료**: 통계(`/statistics`) `교사` 탭(월간 출석률·교사 전용 엑셀 `/statistics/export/teachers`)과 읽기 전용 이력 화면(`/teachers/[id]`, id는 소속 id). 현재 부서 활성 소속 전원이 본다. 마이그레이션 `0015`(`teacher_month_stats`, **프로덕션 미적용**)가 필요하다. 설계: [docs/screens/teacher-attendance.md](screens/teacher-attendance.md).
- **학생 엑셀 일괄 등록 구현 완료**: 설정(`/settings`) 학생 탭의 `양식 내려받기`(`/settings/student-import-template`)·`엑셀로 일괄 등록`(검증 미리보기 → 유효 행만 신규/갱신, `없는 반은 새로 만들기`를 켜면 없는 반 생성·비활성 반 다시 활성화). 학생 추가 개인정보 8개(학교·연락처·보호자·세례)를 학생 탭에서 등록·수정하고 학생 상세에 보여 준다. 마이그레이션 `0016`(**프로덕션 미적용**)이 필요하다. 설계: [docs/screens/student-import.md](screens/student-import.md).
- **청년부 지원 구현 완료**: 부서 설정으로 학생 옆에 기수(`age_display = 'cohort'`)를 보이고, 화면 용어를 목장·리더·청년으로 바꾸고(`term_preset`), 교사 출석 탭을 숨길 수 있다(`show_teacher_attendance`). 청년형 부서에서는 리더(교사 소속)를 청년 명단과 연결하고, 설정 `목장` 탭의 `목장 재편성`으로 새 목장을 한 번에 만든다. 재편성 전 목장의 기록은 리더의 출석 화면에서 읽기 전용이다. 마이그레이션 `0019`(**프로덕션 미적용**)가 필요하다. 프로덕션의 청년부 생성과 데이터 등록은 아직 하지 않았다. 설계: [docs/screens/multi-department.md](screens/multi-department.md#청년부).
- **아직 안 된 것**: `grade` 삭제(운영 생년월일 입력 후, 번호는 삭제 시점의 다음 번호).
- `0001`~`0011`은 프로덕션에 모두 적용 완료(`0010` 가입 전 교사 출석, `0011` 대시보드 포함). `0012`·`0013`은 로컬에만 적용했고 `lib/database.types.ts`는 `0013` 기준(로컬)으로 재생성되어 있다. 이후 `0015`(교사 통계)와 `0016`(학생 추가 개인정보)을 로컬에 적용하고 타입을 다시 생성했다.
- `0019`(청년부)를 로컬에 적용하고 타입을 다시 생성했다.

## 화면 흐름

로그인(Google 계정) → 출석 입력(반/날짜 선택은 별도 화면 없이 이 화면 상단 컨텍스트 바에서 처리 — 교사는 담당 반만, 관리자는 전체+필터, 날짜 기본값은 이번 주 일요일. 학생 리스트 + 상태 버튼 + 당일 코멘트 + 반 하나 선택 시 하단에 반별 주간 총평. 상단 `학생 | 교사` 탭으로 교사 출석도 같은 화면에서 입력 — [screens/teacher-attendance.md](screens/teacher-attendance.md). 상세 설계: [screens/attendance-input.md](screens/attendance-input.md)) → 학생 상세(출석 이력 + 프로필 메모, 상세 설계: [screens/student-detail.md](screens/student-detail.md))

통계 화면의 기본 탭은 `대시보드`이고([screens/admin-dashboard.md](screens/admin-dashboard.md)), 반별 출석·코멘트·주간 총평 + 목사님 답글을 모아 보는 "주별 모아보기"는 `주별` 서브 탭, 기존 월간 출석률 통계는 "월별" 서브 탭이다 — [screens/weekly-review.md](screens/weekly-review.md), [screens/statistics.md](screens/statistics.md).

엑셀 내보내기는 별도 화면이 아니라 각 조회 화면(출석 입력 목록, 통계)에 "엑셀로 내보내기" 버튼으로 곁들인다 — 서버(Route Handler)에서 `exceljs`로 `.xlsx`를 생성해 다운로드시킨다 (SheetJS `xlsx`는 npm 배포판에 미패치 취약점이 있어 사용하지 않는다).
