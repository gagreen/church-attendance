# CLAUDE.md

이 파일은 이 저장소에서 작업하는 Claude Code에게 프로젝트 맥락을 제공한다.
데이터 모델 상세: [docs/data-model-guide.md](docs/data-model-guide.md).

## 프로젝트 개요

교회 주일학교용 출석 관리 웹앱. 반 6개 · 학생 20명 · 교사 6~8명 규모, 비상업적(교회 내부용) 운영.
**운영비 0원**이 설계의 최우선 제약이며, Next.js(App Router, TypeScript) + Supabase(Postgres, Auth) + Vercel 조합으로 각 서비스의 무료 티어만으로 구축한다.

현재 상태: Next.js + Supabase + Vercel, 앱 대부분이 구현되어 있고 운영 배포까지 완료되었다. Supabase 프로젝트(리전 `ap-northeast-2`)는 생성·연결되어 있고 GitHub(`gagreen/church-attendance`) 저장소로 관리하며, Vercel 프로젝트가 이 저장소에 연결되어 `main` 브랜치 push 시 자동 배포된다(Vercel 기본 도메인 사용 중). Vercel Analytics(`@vercel/analytics`)가 연결되어 있다.

- **구현 완료**: 로그인(Google OAuth·콜백·화이트리스트, 설정 절차 [docs/auth-setup.md](docs/auth-setup.md)), 출석 입력 화면(`/`), 학생 상세(`/students/[id]`), 통계(`/statistics`)와 통계 엑셀 내보내기(`/statistics/export`), 교사 전체 조회 스위치.
- **마스터 관리(설정) 화면 구현 완료**: `/settings`(부서 관리자 전용, 상단 메뉴의 "설정") — 교사·학생·반 탭(교회 관리자에게는 `부서` 탭 추가), 교사 사전 등록(이메일이 맞으면 첫 로그인 때 자동 연결)·배정 대기 사용자 추가, 부서 설정(`teachers_can_view_all`, `show_late_button`). 마이그레이션 `0007`·`0012`가 필요하다. 설계: [docs/screens/master-management.md](docs/screens/master-management.md).
- **교사 출석 구현 완료**: 출석 입력 화면(`/`)의 `학생 | 교사` 탭에서 교사(`role='teacher'`) 출석을 기록한다. 마이그레이션 `0008`이 필요하다. 설계: [docs/screens/teacher-attendance.md](docs/screens/teacher-attendance.md).
- **반별 주간 총평 · 주별 모아보기 구현 완료**: 출석 입력 화면(`/`) 학생 탭 하단의 반별 주간 총평(반·주당 1건 공동 작성) · 통계(`/statistics`) `주별` 탭의 주별 모아보기(반별 출석·코멘트·총평 + 목사님 답글, 기존 월간 통계는 `월별` 서브 탭). 마이그레이션 `0009`가 필요하다. 설계: [docs/screens/weekly-review.md](docs/screens/weekly-review.md).
- **통계 대시보드 구현 완료**: 통계(`/statistics`)에 `대시보드` 탭(모든 역할의 기본 탭, 반 범위는 RLS) — 요약 카드·주별/월별 추세·반별 비교, PC 우선 + 모바일 반응형. 마이그레이션 `0011`(`attendance_trend`)이 필요하다. 설계: [docs/screens/admin-dashboard.md](docs/screens/admin-dashboard.md).
- **부서 단위 확대 1·2·3단계 구현 완료**: 한 교회의 여러 부서(영아부·유치부·초등부·청소년부)가 한 앱을 함께 쓰도록 구조를 바꿨다. 1단계(마이그레이션 `0012`, **프로덕션 미적용**)는 부서·교회 관리자, 초대 대신 부서 소속 사전 등록(로그인 전 교사도 출석 대상), 배정 대기 화면(`/pending`), 부서별 설정, 학생 생년월일·학년 보정과 생년월일 기반 학년 표시(없으면 기존 `grade` 폴백)다. 2단계(`0012`에 출석 판정 함수 `students_recorded_elsewhere` 1개 추가, 나머지는 앱 코드)는 헤더 부서 선택(이용 가능한 부서가 둘 이상일 때, 쿠키 `department_id`를 `lib/auth.ts`가 요청마다 검증), 모든 조회의 현재 부서 한정(반 id가 든 엑셀 URL·학생 상세는 그 반·학생의 부서로 판단), 부서 설정의 학년/나이/개월 수 표시 선택(통계·엑셀에도 표시), 이메일로 겸임 추가, 양쪽 부서 관리자의 부서 간 학생 이동이다. 3단계(`0012`에 부서 추가·순서 이동 함수 `create_department`·`move_department`, `teachers` update 컬럼을 `is_active`·`is_church_admin`으로 축소, 본인 차단 거부 추가)는 교회 관리자 전용 `부서` 탭(`/settings`) — 부서 추가·이름·순서·비활성화/재활성화, 교회 관리자 지정·해제와 계정 차단·해제이고, 활성 부서가 없는 교회 관리자는 이 탭만 열린다. 남은 것은 `grade` 삭제 `0014`(운영 생년월일 입력 후). 설계: [docs/screens/multi-department.md](docs/screens/multi-department.md).
- **이메일·비밀번호 로그인 구현 완료**: `/signup` 가입(이름·이메일·비밀번호, 확인 메일 token_hash 링크 → `/auth/confirm`), `/login` 이메일·비밀번호 로그인(미확인 시 확인 메일 재발송), 본인 비밀번호 변경(`/account/password`, 헤더·`/pending` 링크), 관리자 임시 비밀번호 재설정(설정 교사 탭·`부서` 탭 계정 목록, 다음 로그인 때 변경 강제). 마이그레이션 `0013`(`can_reset_password`)이 필요하고, 프로덕션은 Email provider·Confirm email·최소 길이 8·확인 메일 템플릿·Gmail SMTP를 대시보드에서 설정해야 한다 — [docs/auth-setup.md](docs/auth-setup.md).
- **출석 기록 원본 엑셀 내보내기 구현 완료**: 출석 입력 화면(`/`) 학생 탭의 `엑셀로 내보내기`(`/attendance/export`) — 고른 날짜가 속한 달 × 화면의 반 선택, 마이그레이션 없음. 설계: [docs/screens/attendance-input.md](docs/screens/attendance-input.md).
- **교사 출석 통계·엑셀·이력 구현 완료**: 통계(`/statistics`) `교사` 탭(월간 출석률·교사 전용 엑셀 `/statistics/export/teachers`)과 읽기 전용 이력 화면(`/teachers/[id]`, id는 소속 id). 현재 부서 활성 소속 전원이 본다. 마이그레이션 `0015`(`teacher_month_stats`, **프로덕션 미적용**)가 필요하다. 설계: [docs/screens/teacher-attendance.md](docs/screens/teacher-attendance.md).
- **아직 안 된 것**: 주별 모아보기 엑셀 내보내기.
- `0001`~`0011`은 프로덕션에 모두 적용 완료(`0010` 가입 전 교사 출석, `0011` 대시보드 포함). `0012`·`0013`은 로컬에만 적용했고 `lib/database.types.ts`는 `0013` 기준(로컬)으로 재생성되어 있다. 이후 `0015`(교사 통계)를 로컬에 적용하고 타입을 다시 생성했다.

이 문서와 `docs/data-model-guide.md`, `docs/screens/*.md`가 앞으로 작성될 모든 코드가 따라야 할 확정 사양이다.

이 제약(운영비 0원, 비상업적 무료 티어 내 운영)을 어기는 방향(유료 플랜 필수, 별도 유료 서버 등)으로 자의적으로 확장하지 말 것.

## 아키텍처

```
교사 브라우저 (모바일 · PC, 반응형)
  → Google 계정으로 로그인 (Supabase Auth의 Google OAuth)
Next.js App (Vercel 배포, App Router)
  → Server Actions / Route Handler에서 로그인 사용자 이메일 확인
  → Supabase `teachers` 테이블 화이트리스트 대조 후 접근 허용/차단
  → 권한 판단 (관리자 / 교사) — Supabase RLS 정책으로 DB 레벨에서도 강제
Supabase Postgres (관리형 DB)
  → 단일 소스. 교사는 앱을 통해서만 접근 (Supabase Studio 직접 편집 금지)
```

- 별도 Node/Express 서버, 별도 인프라, 외부 유료 API 키 관리가 필요한 구조는 이 프로젝트의 설계 원칙과 충돌한다. Next.js의 Server Actions/Route Handler로 서버 로직을 대체하고, DB·인증은 Supabase가 관리형으로 제공하는 것만 사용한다.
- Vercel Hobby(무료) 플랜은 비상업적 프로젝트로 한정되는데, 이 프로젝트는 교회 내부용 비상업적 도구이므로 조건에 부합한다.
- Supabase 무료 프로젝트는 약 1주일 이상 요청이 없으면 일시정지(pause)되고 다음 요청 시 자동으로 깨어난다(첫 응답만 수 초 지연). 매일 쓰이는 앱 특성상 실사용에서 체감될 가능성은 낮지만, 오래 방치되는 방학 기간 등에는 첫 접속이 느릴 수 있다는 점을 인지하고 있을 것.
- Supabase 무료 티어(500MB DB, 월 5만 MAU 등)는 이 프로젝트 규모(반 6·학생 20·교사 6~8)에 압도적으로 여유롭다. 쿼터를 크게 소모하는 설계를 걱정할 규모가 아니다.

## 개발 환경 설정

- 로컬 개발은 Node.js + Next.js 개발 서버(Next.js 16, React 19, Tailwind 4)를 쓴다. Next.js 16은 기존 지식과 다른 점이 있으므로(예: `middleware.ts` 대신 `proxy.ts`) 코드를 쓰기 전 `AGENTS.md`의 안내대로 `node_modules/next/dist/docs/`를 확인한다.
- 이미 셋업된 저장소를 처음 받았을 때: `npm install` → `.env.example`을 `.env.development`(로컬 Supabase, `supabase status` 값)과 `.env.production`(프로덕션 Supabase 대시보드 Project Settings → API 값)로 각각 복사해 채움 — Next.js가 `npm run dev`에서는 development, `npm run build`/`npm start`에서는 production 파일을 자동으로 로드한다 → `supabase login` → `supabase link --project-ref <project-ref>` → `npm run dev`. 값이 비어 있으면 `proxy.ts`가 모든 요청에서 에러를 낸다(의도된 동작).
- 로그인 동작 확인에는 Google Cloud OAuth 클라이언트 발급과 Supabase의 Google 프로바이더·Redirect URL 등록이 필요하다 — [docs/auth-setup.md](docs/auth-setup.md)를 따른다. 스키마 초기 세팅 순서는 `docs/data-model-guide.md`의 "Supabase 초기 세팅 체크리스트"를 따른다.
- 배포는 완료됨: Vercel 프로젝트에 GitHub 저장소를 연결하고 환경변수(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)를 Production에 등록했다. 프로덕션 도메인은 Supabase Redirect URLs에 등록되어 있고, 프로덕션 최초 관리자 계정도 등록되어 있다.
- 로컬 DB는 Supabase CLI의 로컬 환경(`supabase start`, Docker 필요)을 쓴다. `supabase db reset`을 하면 마이그레이션 적용 후 `supabase/seed.sql`이 자동 실행된다 — 부서 2개(청소년부: 반 6개·학생 20명, 초등부: 반 2개·학생 5명)와 테스트 계정 8개(교회 관리자 1·청소년부 교사 3(1명은 초등부 겸임)·목사님 1·초등부 관리자 1·배정 대기 1·사전 등록 후 첫 로그인 전 1), 계정 없는 사전 등록 교사 1명의 **로컬 전용 더미 데이터**이며 프로덕션에는 절대 실행하지 않는다.
- 로컬 테스트 계정 로그인: 시드 계정 8개는 공통 비밀번호 `password123`로 이메일 로그인이 된다(`/login`의 이메일·비밀번호 폼으로도 된다). 이메일 가입의 확인 메일은 Mailpit(`http://127.0.0.1:54324`)에서 열고, 로컬 Site URL이 `http://localhost:3000`이라 앱도 `localhost`로 연다. `npm run dev`(개발 모드)에서만 `/login`에 "테스트 계정으로 로그인" 역할 버튼(관리자·김교사·이교사·박교사·최목사·정부장·신규·한교사)이 보이고, 누르면 Google OAuth 없이 바로 로그인된다(이후 계정·부서 소속 확인은 동일). 계정 목록은 `lib/seedAccounts.ts`, 비밀번호는 `lib/auth.ts`(서버 전용)에 있다. 프로덕션 빌드에서는 버튼이 렌더되지 않고 Server Action(`signInAsSeedUser`)도 거부한다.
- Supabase의 `project-ref`, API 키 등 프로젝트별 민감정보는 `.env.development`/`.env.production`에만 두고(`.env.local`은 모든 모드에 로드되므로 쓰지 않는다) `.gitignore`에 포함해 커밋하지 않는다. 대신 `.env.example`을 키 이름만 채운 템플릿으로 커밋해 둔다. `supabase/.temp`(link 캐시)도 커밋하지 않는다.
- 로컬 저장소에는 앱 코드(`app/`, `lib/`, `components/`)와 `supabase/migrations/*.sql`(스키마 버전 관리), `docs/`만 존재한다. 실제 DB 데이터와 Auth 사용자 목록은 Supabase 클라우드 프로젝트에 있다.

## 자주 쓰는 명령어

```bash
npm run dev                 # Next.js 로컬 개발 서버
npm run build               # 프로덕션 빌드 (타입 체크 포함)
npm run lint                # ESLint
npm test                    # Vitest 유닛 테스트 1회 실행 (lib/ 순수 로직)
npx tsc --noEmit            # 타입 체크만
supabase start              # 로컬 Supabase(Docker) 실행 — DB/Auth 로컬 테스트용
supabase db reset           # 로컬 DB를 마이그레이션 + seed.sql로 초기화 (로컬 전용)
supabase test db            # 로컬 DB에 supabase/tests/*.sql(pgTAP) 실행 — 역할별 RLS 기대값 검증
supabase migration list     # 로컬/원격 마이그레이션 적용 현황 비교
supabase db push            # 미적용 마이그레이션을 연결된 원격 프로젝트에 적용 (DB 비밀번호 필요)
supabase gen types typescript --linked > lib/database.types.ts   # 스키마 변경 후 타입 재생성
```

배포 연결 후에는 `main` 브랜치 push 시 Vercel이 자동 배포하므로 수동 `vercel deploy`는 예외적으로만 쓴다.

## 테스트 방법

- 순수 로직(날짜 계산, 입력 검증, 엑셀 생성, 파라미터 파싱 등)은 `lib/`에 일반 함수로 분리하고 같은 위치에 `*.test.ts`로 Vitest 유닛 테스트를 둔다(현재 `lib/date`, `lib/departmentSelection`, `lib/passwordRules`, `lib/redirect`, `lib/masterValidation`, `lib/studentAge`, `lib/statisticsParams`, `lib/weeklyReviewParams`, `lib/weeklyOverview`, `lib/xlsx`, `lib/db/students`, `lib/db/departments`, `lib/db/teacherAttendance`, `lib/db/attendanceExport`, `lib/seedAccounts` 테스트가 있다). 화면·Server Action에는 자동화 테스트가 없다.
- DB를 다루는 로직은 `supabase start`로 띄운 로컬 Postgres(`supabase db reset`으로 시드 적용)에 대해 실행하며 검증한다. 프로덕션 Supabase 프로젝트에 직접 테스트하지 않는다.
- 마이그레이션·RLS 변경 시에는 시드의 관리자/교사/목사님 계정으로 각각 조회·쓰기가 의도대로 되는지 확인한다(권한은 계정별로 결과가 달라진다). 핵심 정책(부서 생성·수정과 교회 관리자 지정·계정 차단(교회 관리자 전용), 부서별 학생·출석 조회와 `teachers_can_view_all` on/off, 목사님 쓰기, `teachers` 조회, 부서 설정 수정, 사전 등록·배정 대기 연결, 교사 출석 쓰기, 총평 답글 쓰기, 비활성 부서·소속·차단 계정, 마지막 교회 관리자 보호, 관리자 비밀번호 재설정 판정 `can_reset_password`)은 `supabase/tests/rls.test.sql`(pgTAP)에 있고 `supabase db reset` 후 `supabase test db`로 확인한다. 새 정책은 수동으로 확인한 뒤 이 파일에 케이스를 추가한다.
- 화면의 역할별 동작은 개발 서버의 `/login` 테스트 계정 버튼으로 역할을 바꿔 가며 확인한다.
- UI 변경은 로컬 개발 서버(또는 배포 연결 후 Vercel Preview Deployment)에서 반응형(모바일 폭 포함) 동작을 직접 확인한다.

## 데이터 모델 — Supabase Postgres

"학생 1명 × 1일" 행이 쌓이는 세로형(long format) `attendance` 테이블 중심으로 설계하고, FK 제약조건으로 정합성을 DB가 강제하도록 한다.

테이블 생성 SQL, 컬럼별 타입·제약조건, RLS 정책, 반 이동 처리 등 실무 디테일은 **[docs/data-model-guide.md](docs/data-model-guide.md)**에 정리되어 있다. 스키마를 다루는 작업을 할 때는 이 문서를 먼저 확인한다.

| 테이블               | 역할                                                              | 주요 컬럼                                                                                                     |
| -------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `departments`        | 부서 마스터 · 부서별 설정                                         | id, name, sort_order, is_active, age_display, teachers_can_view_all, show_late_button, updated_by, updated_at |
| `classes`            | 반 마스터 (부서 소속)                                             | id, department_id, name, is_active, created_at                                                                |
| `students`           | 학생 마스터                                                       | id, name, class_id, enrolled_date, is_active, birth_date, grade_offset (-3~3), grade (폴백용, `0014`에서 삭제 예정) |
| `attendance`         | 출석 기록 (1행 = 1명×1일)                                         | id, date, class_id, student_id, status, comment, recorded_by, recorded_at, last_modified_by, last_modified_at |
| `student_notes`      | 학생 프로필 메모 (날짜 무관, 지속 특이사항)                       | id, student_id, note, created_by, created_at                                                                  |
| `teachers`           | 로그인 계정 (첫 로그인 때 자동 생성)                              | id (auth.users.id), email, name, is_church_admin, is_active (false = 계정 차단)                               |
| `teacher_departments` | 부서 소속 (부서별 역할, 사전 등록 포함)                          | id, department_id, teacher_id (null = 로그인 전 사전 등록), name, email, role, is_active                       |
| `teacher_classes`    | 교사 ↔ 반 매핑 (다대다)                                           | teacher_id, class_id                                                                                          |
| `teacher_attendance` | 교사 출석 기록 (1행 = 1소속×1일, 학생 `attendance`와 별도 테이블) | id, date, member_id (`teacher_departments.id`), status, comment, recorded_by, recorded_at, last_modified_by, last_modified_at |
| `class_weekly_reviews` | 반별 주간 총평 (반·주당 1건, 공동 작성)                         | id, week_start, class_id, body, recorded_by, recorded_at, last_modified_by, last_modified_at                  |
| `class_review_replies` | 총평에 대한 목사님 답글 (시간순 다건)                           | id, review_id, body, created_by, created_at                                                                   |

- **출석 상태**는 출석 / 지각 / 결석 / 공예배 4종으로 고정 (Postgres `check` 제약조건으로 강제).
- **코멘트는 2종을 구분해서 유지**한다: `attendance.comment`(당일 사유, 예: 지각 이유)와 `student_notes`(지속적 특이사항, 예: 알레르기). 이 둘을 하나로 합치지 않는다.
- `c01`/`s014` 같은 커스텀 ID 코드는 쓰지 않는다 — Postgres가 `uuid` 기본키를 자동 생성하므로 수동 채번 로직이 필요 없다.
- `classes.teacher_name` 같은 담당 교사 표시용 중복 컬럼은 두지 않는다 — `teacher_classes` 조인으로 담당 교사를 구하면 되므로, 데이터 중복과 갱신 누락 위험을 원천적으로 없앤다.
- `attendance`는 여전히 자체 `class_id`를 갖는다 — 학생이 반을 옮겨도 과거 출석 기록은 "그 당시 속했던 반" 기준으로 남아야 하기 때문에, `students.class_id`(현재 반)와 별개로 유지한다.
- `attendance`는 10개 컬럼이다 — `last_modified_by`/`last_modified_at`을 반드시 포함한다(아래 권한 모델 항목 참고).

## 권한 모델

- **역할은 부서별이다**: `teacher_departments.role`(관리자·교사·목사님)이 그 부서 안의 권한이고, 한 사람이 여러 부서에 다른 역할로 소속될 수 있다. 비활성 소속·비활성 부서의 소속·사전 등록(`teacher_id` null) 행은 권한을 주지 않는다.
- **교회 관리자** (`teachers.is_church_admin`, 복수 가능): 모든 부서(비활성 부서 포함)에서 관리자 권한, 부서 생성·수정, 계정 차단(`teachers.is_active`)을 한다. 부서 활성 여부와 무관하며, 마지막 활성 교회 관리자는 해제·차단할 수 없다(트리거).
- **부서 관리자** (`role='admin'`): 그 부서의 반·학생·통계 전체, 교사·학생·반 마스터 관리, 모든 기록 수정, 부서 설정(`departments.teachers_can_view_all`, `show_late_button`) 변경.
- **교사**: 그 부서 설정이 기본(`teachers_can_view_all = true`)이면 부서의 모든 반·학생을 조회하고 출석을 입력·수정할 수 있다(학생 전체보기 포함). 부서 관리자가 스위치를 끄면 `teacher_classes`에 매핑된 담당 반만 가능하다. 스위치는 부서 단위 일괄 적용이며 교사별 개별 설정은 없다. 읽기·쓰기 권한은 분리하지 않는다. `student_notes`와 `attendance.comment`도 같은 범위로 공개된다.
- **목사님** (`role='pastor'`): 소속 부서 모든 학생의 출석·코멘트·메모를 조회·수정할 수 있다. 반별 주간 총평 본문은 읽기만 하고, 총평 답글은 목사님만 쓴다.
- **교사 출석**: 관리 대상은 그 부서의 활성 `role='teacher'` 소속(로그인 전 사전 등록 포함, 기록은 소속 id `member_id`로 저장해 첫 로그인 때 이관이 필요 없다)이고, 그 부서의 활성 소속 전원(교사·관리자·목사님)이 어떤 교사의 출석이든 입력·수정·조회할 수 있다(본인 체크인과 대리 입력을 구분하지 않음). 반에 종속되지 않으므로 `teachers_can_view_all`·`can_access_class`와 무관하며, 대상 검증은 RLS(`private.is_attendance_member`)가 한다. 교사 명단은 `list_attendance_teachers(p_department_id)`(security definer)로만 읽는다.
- 로그인은 Google 계정 또는 앱에서 가입한 이메일·비밀번호(`/signup`, 확인 메일 링크를 눌러야 확인된 계정이 된다)다. 로그인에 성공하면 `register_self()`가 `teachers` 계정 행을 만들고 확인된 이메일이 같은 사전 등록 소속을 연결한다. 활성 부서의 활성 소속이 하나도 없으면 배정 대기 화면(`/pending`)만 보이고, 부서 관리자가 추가해야 들어온다. 차단된 계정(`teachers.is_active = false`)은 로그인 즉시 로그아웃된다. Supabase Auth 자체는 누구나 가입·로그인에 성공하므로 애플리케이션 레벨과 RLS 양쪽에서 이 조건을 확인한다.
- **비밀번호 재설정**: 본인은 `/account/password`에서 바꾼다(현재 비밀번호는 묻지 않음). 관리자 임시 비밀번호 재설정은 `can_reset_password(target)`(security definer)이 호출자 세션으로 판정한다 — 교회 관리자는 본인 외 모든 활성 계정, 부서 관리자는 교회 관리자·관리자 소속이 아닌 대상의 활성 소속 전부가 본인이 관리하는 부서일 때만(겸임 교사는 두 부서 모두 관리해야, 배정 대기 계정은 교회 관리자만), 차단 계정은 불가. 통과했을 때만 서버 전용 `lib/supabase/admin.ts`(서비스 키)가 Auth admin API로 비밀번호와 `app_metadata.must_change_password`를 넣고, `getAccess()`는 그 계정을 바꿀 때까지 `/account/password`로 보낸다(DB RLS는 이 표시를 보지 않는다 — 화면 흐름 강제).
- 권한은 애플리케이션 코드뿐 아니라 **Supabase RLS(Row Level Security) 정책으로 DB 레벨에서도 이중으로 강제**한다 — Server Action에서의 권한 체크가 누락되더라도 DB가 잘못된 접근을 막아주는 것이 Postgres 전환의 핵심 이점이다.
- **과거 기록 수정에 잠금이 없다** — 모든 교사가 지난 날짜 기록을 자유롭게 수정할 수 있는 것이 확정된 설계다. 이를 막는 잠금/승인 로직을 임의로 추가하지 않는다. 대신 감사 추적을 위해 `attendance`에 `last_modified_by`/`last_modified_at` 컬럼을 둔다 — 최초 입력 시 `recorded_*`와 동일값, 이후 수정 시에만 갱신.
- 동시 편집(두 교사가 같은 날짜·같은 반을 동시에 저장) 경합은 Postgres의 트랜잭션과 `(date, student_id)` unique 제약조건 + `upsert(on conflict)`로 처리한다. 별도의 수동 락은 두지 않는다 — DB가 원자성을 보장해준다.

## 화면 흐름

로그인(Google 계정) → 출석 입력(반/날짜 선택은 별도 화면 없이 이 화면 상단 컨텍스트 바에서 처리 — 교사는 담당 반만, 관리자는 전체+필터, 날짜 기본값은 이번 주 일요일. 학생 리스트 + 상태 버튼 + 당일 코멘트 + 반 하나 선택 시 하단에 반별 주간 총평. 상단 `학생 | 교사` 탭으로 교사 출석도 같은 화면에서 입력 — [docs/screens/teacher-attendance.md](docs/screens/teacher-attendance.md). 상세 설계: [docs/screens/attendance-input.md](docs/screens/attendance-input.md)) → 학생 상세(출석 이력 + 프로필 메모, 상세 설계: [docs/screens/student-detail.md](docs/screens/student-detail.md))

통계 화면의 기본 탭은 `대시보드`이고([docs/screens/admin-dashboard.md](docs/screens/admin-dashboard.md)), 반별 출석·코멘트·주간 총평 + 목사님 답글을 모아 보는 "주별 모아보기"는 `주별` 서브 탭, 기존 월간 출석률 통계는 "월별" 서브 탭이다 — [docs/screens/weekly-review.md](docs/screens/weekly-review.md), [docs/screens/statistics.md](docs/screens/statistics.md).

엑셀 내보내기는 별도 화면이 아니라 각 조회 화면(출석 입력 목록, 통계)에 "엑셀로 내보내기" 버튼으로 곁들인다 — 서버(Route Handler)에서 `exceljs`로 `.xlsx`를 생성해 다운로드시킨다 (SheetJS `xlsx`는 npm 배포판에 미패치 취약점이 있어 사용하지 않는다).

## 코드 스타일

- 디렉터리는 기능 단위로 나눈다: `app/`(라우트·페이지·Server Actions), `lib/db/`(Supabase 쿼리 헬퍼, 테이블별 파일 분리 — `classes.ts`/`students.ts`/`attendance.ts` 등), `lib/auth.ts`(로그인·권한 판단), `lib/xlsx.ts`(엑셀 생성 헬퍼), `components/`(화면 단위 UI 컴포넌트), `supabase/migrations/`(스키마 SQL).
- DB I/O는 `lib/db/`의 쿼리 헬퍼로만 하고, 페이지/컴포넌트/Server Action에서 Supabase 클라이언트를 직접 호출해 임의 쿼리를 짜지 않는다.
- 클라이언트에서 직접 호출되는 서버 로직은 Next.js Server Actions(`'use server'`)로 작성하고, `app/actions/` 아래 화면 단위 파일로 분리한다(예: `app/actions/attendance.ts`의 `getAttendanceView`, `saveAttendance`). 내부 헬퍼는 `lib/db/`에 두고 export하지 않는 함수로 캡슐화해 클라이언트에서 호출 불가능하게 한다.
- 서버 함수는 화면별로 필요한 최소 데이터만 반환한다(풀 테이블 전송 지양) — 예: 출석 입력 화면 조회 함수는 학생별 `id`/`name`/`status`만 내려주고, `recorded_by` 같은 내부 감사 필드는 노출하지 않는다.
- TypeScript strict 모드를 사용하고, DB 스키마 타입은 Supabase CLI의 `supabase gen types typescript`로 생성해 `lib/database.types.ts`에 두고 수동으로 고치지 않는다(스키마 변경 시 재생성).
- 반응형 UI는 Tailwind CSS로 구현한다 (모바일 우선, PC는 넓은 화면 대응).
- 클라이언트 ↔ 서버 통신은 Server Actions 또는 `fetch`(Route Handler 호출) 어느 쪽이든, 실패 시 사용자에게 에러를 보여주는 처리를 항상 함께 작성한다 — 실패 처리 없이 호출하지 않는다.

## 저장소 규칙

- 커밋 전에 사용자에게 확인한다.
- /feature-commit-merge 스킬을 사용해서 커밋하는 것을 지향한다. 단, `feature-dev` 하네스로 진행한 작업은 하네스의 커밋 계획 규칙을 따른다.
- `docs/data-model-guide.md`와 이 CLAUDE.md는 기능 변경 시 함께 갱신 대상인지 확인하고, 확정된 설계를 코드가 벗어나면 둘 중 하나가 최신화되어야 한다.
- `supabase/migrations/*.sql`은 스키마 변경의 단일 소스다 — Supabase Studio에서 직접 테이블을 고치고 마이그레이션 파일에 반영하지 않는 방식은 지양한다(드리프트 방지).

## 개발 우선순위 (로드맵)

작업 순서나 범위가 불명확할 때 이 우선순위를 따른다.

1. **P1 — 핵심 출석 기능**: 로그인·권한, 반별 출석 입력/저장, 반별 필터, 과거 날짜 수정
2. **P2 — 코멘트 · 학생 상세**: 당일 코멘트, `student_notes`, 학생 상세 화면
3. **P3 — 통계 · 관리 · 내보내기**: 반별/학생별 월간 출석률(상세 설계: [docs/screens/statistics.md](docs/screens/statistics.md)), 교사·학생·반 마스터 관리 화면(상세 설계: [docs/screens/master-management.md](docs/screens/master-management.md)), 엑셀 내보내기(출석 기록 원본 + 통계 리포트) — 엑셀 내보내기는 원래 P1이었으나 P3 화면들과 함께 한 번에 설계하기로 변경. 반 마스터 관리는 원래 로드맵엔 없었으나 교사·학생 마스터 관리 화면에 탭으로 함께 포함하기로 추가.

P3 범위(통계, 마스터 관리 UI)를 P1 작업 중에 먼저 구현하려 하지 말 것 — 순서를 건너뛰어야 할 이유가 있다면 먼저 확인한다.

## 특이사항 · 주의할 점

- Google OAuth를 쓰려면 Google Cloud Console에서 OAuth 클라이언트를 만들고 Supabase Auth 설정(Providers → Google)에 연결해야 한다. 리디렉션 URL은 로컬 개발용과 Vercel 프로덕션용을 모두 등록해야 한다.
- `next`는 `next/og`의 critical RCE 취약점(GHSA-vcvr-r3jv-pc5j, 16.2.0~16.3.5 영향)이 패치된 `16.3.8` 이상으로 고정해 둔다 — 이보다 낮은 버전으로 내리지 않는다.
- Vercel Hobby 플랜은 비상업적 프로젝트 전용이다 — 이 프로젝트는 교회 내부용 비상업적 도구이므로 문제 없지만, 향후 유료 서비스화 등으로 성격이 바뀌면 재검토가 필요하다.
- Supabase 무료 프로젝트는 장기간(약 1주일+) 미사용 시 일시정지된다는 점을 감안해, 방학 등 장기간 앱을 안 쓰는 기간이 생기면 첫 접속이 느릴 수 있음을 인지하고 있을 것.
- RLS 정책을 잘못 설정하면 "테이블은 있는데 아무것도 안 보이는" 문제가 흔하다 — 정책 추가/변경 시 반드시 교사 계정과 관리자 계정 양쪽으로 실제 조회/쓰기를 확인한다.
- 학부모 알림(문자/카카오) 도입 여부 — 대부분 유료 API라 "운영비 0원" 원칙과 직접 충돌하는 결정이므로 별도 승인 없이 구현하지 않는다.
- 학기/연도 단위로 데이터를 분리할지(예: `classes`에 학기 컬럼 추가), 단일 테이블에 계속 누적할지 — 미정.
- 교사가 학생·반 마스터 데이터를 직접 등록할 수 있는지, 관리자만 가능한지 — 미정.

## 하네스: 기능 개발

**목표:** 설계 문서 확인 → 마이그레이션·코드 구현 → RLS·테스트·빌드·화면 검증 → 문서 갱신 → 커밋 계획 보고 → 승인 범위까지 커밋을 한 흐름으로 처리한다.

**호출 조건:** 기능 구현·화면 추가·마이그레이션을 포함한 개발 요청과 그 후속 수정·재검증 요청에는 `feature-dev` 스킬을 사용한다. 질문, 한 줄 수정, 문서만 고치는 작업에는 직접 처리해도 된다.

**변경 이력:**
| 날짜 | 변경 내용 | 대상 | 사유 |
| --- | --- | --- | --- |
| 2026-12-17 | Harness v2로 처음 구성 (implementer·verifier + feature-dev) | 전체 | - |
| 2026-12-17 | 커밋 계획 단계 추가, `/feature-commit-merge` 대신 자체 규칙으로 커밋·병합·push(승인 범위까지) | feature-dev, implementer | `/feature-commit-merge`는 모델이 호출할 수 없어 하네스 흐름이 끊김 |
