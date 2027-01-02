# 개발 환경 · 테스트

[AGENTS.md](../AGENTS.md)에서 분리한 문서. 환경 설정, 테스트, 검증 작업 전에 읽는다.

## 개발 환경 설정

- 로컬 개발은 Node.js + Next.js 개발 서버(Next.js 16, React 19, Tailwind 4)를 쓴다. Next.js 16은 기존 지식과 다른 점이 있으므로(예: `middleware.ts` 대신 `proxy.ts`) 코드를 쓰기 전 `AGENTS.md`의 안내대로 `node_modules/next/dist/docs/`를 확인한다.
- 이미 셋업된 저장소를 처음 받았을 때: `npm install` → `.env.example`을 `.env.development`(로컬 Supabase, `supabase status` 값)과 `.env.production`(프로덕션 Supabase 대시보드 Project Settings → API 값)로 각각 복사해 채움 — Next.js가 `npm run dev`에서는 development, `npm run build`/`npm start`에서는 production 파일을 자동으로 로드한다 → `supabase login` → `supabase link --project-ref <project-ref>` → `npm run dev`. 값이 비어 있으면 `proxy.ts`가 모든 요청에서 에러를 낸다(의도된 동작).
- 로그인 동작 확인에는 Google Cloud OAuth 클라이언트 발급과 Supabase의 Google 프로바이더·Redirect URL 등록이 필요하다 — [auth-setup.md](auth-setup.md)를 따른다. 스키마 초기 세팅 순서는 `docs/data-model-guide.md`의 "Supabase 초기 세팅 체크리스트"를 따른다.
- 배포는 완료됨: Vercel 프로젝트에 GitHub 저장소를 연결하고 환경변수(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)를 Production에 등록했다. 웹 푸시용 4개(아래)는 아직 등록하지 않았다. 프로덕션 도메인은 Supabase Redirect URLs에 등록되어 있고, 프로덕션 최초 관리자 계정도 등록되어 있다.
- 로컬 DB는 Supabase CLI의 로컬 환경(`supabase start`, Docker 필요)을 쓴다. `supabase db reset`을 하면 마이그레이션 적용 후 `supabase/seed.sql`이 자동 실행된다 — 부서 2개(청소년부: 반 6개·학생 20명, 초등부: 반 2개·학생 5명)와 테스트 계정 8개(교회 관리자 1·청소년부 교사 3(1명은 초등부 겸임)·교역자 1·초등부 관리자 1·배정 대기 1·사전 등록 후 첫 로그인 전 1), 계정 없는 사전 등록 교사 1명의 **로컬 전용 더미 데이터**이며 프로덕션에는 절대 실행하지 않는다.
- 로컬 테스트 계정 로그인: 시드 계정 8개는 공통 비밀번호 `password123`로 이메일 로그인이 된다(`/login`의 이메일·비밀번호 폼으로도 된다). 이메일 가입의 확인 메일은 Mailpit(`http://127.0.0.1:54324`)에서 열고, 로컬 Site URL이 `http://localhost:3000`이라 앱도 `localhost`로 연다. `npm run dev`(개발 모드)에서만 `/login`에 "테스트 계정으로 로그인" 역할 버튼(관리자·김교사·이교사·박교사·최목사·정부장·신규·한교사)이 보이고, 누르면 Google OAuth 없이 바로 로그인된다(이후 계정·부서 소속 확인은 동일). 계정 목록은 `lib/auth/seedAccounts.ts`, 비밀번호는 `lib/auth/index.ts`(서버 전용)에 있다. 프로덕션 빌드에서는 버튼이 렌더되지 않고 Server Action(`signInAsSeedUser`)도 거부한다.
- Supabase의 `project-ref`, API 키 등 프로젝트별 민감정보는 `.env.development`/`.env.production`에만 두고(`.env.local`은 모든 모드에 로드되므로 쓰지 않는다) `.gitignore`에 포함해 커밋하지 않는다. 대신 `.env.example`을 키 이름만 채운 템플릿으로 커밋해 둔다. `supabase/.temp`(link 캐시)도 커밋하지 않는다.
- 로컬 저장소에는 앱 코드(`app/`, `lib/`, `components/`)와 `supabase/migrations/*.sql`(스키마 버전 관리), `docs/`만 존재한다. 실제 DB 데이터와 Auth 사용자 목록은 Supabase 클라우드 프로젝트에 있다.

### 웹 푸시 로컬 실행

- 환경변수: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`·`VAPID_PRIVATE_KEY`(`npx web-push generate-vapid-keys`로 만든 한 쌍), `VAPID_SUBJECT`(`https://` 주소. 로컬은 `https://example.com`으로 충분하다), `CRON_SECRET`(무작위 문자열). 프로덕션과 로컬은 다른 값을 쓴다. `web-push`의 의존성이 Node 20 이상을 요구한다.
- `localhost`는 HTTPS 없이도 서비스 워커와 푸시가 된다. 데스크톱 Chrome에서 `/account/notifications`의 토글을 켠 뒤 발송 경로를 직접 부른다. 개발 모드에서만 `?date=`로 다른 주를 고를 수 있다.

  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" "http://localhost:3000/api/cron/attendance-reminder?date=2026-12-27"
  ```

- 시드 학생의 등록일은 `supabase db reset`을 실행한 날이라, 그 전 주를 고르면 대상 학생이 없어 `sent: 0`이다. 같은 주에 다시 받으려면 로컬 DB의 `notification_log` 행을 지운다.

## 테스트 방법

- 순수 로직(날짜 계산, 입력 검증, 엑셀 생성, 파라미터 파싱 등)은 `lib/`에 일반 함수로 분리하고 같은 위치에 `*.test.ts`로 Vitest 유닛 테스트를 둔다(현재 `lib/date`, `lib/navigation`, `lib/attendance/confirm`, `lib/attendance/pendingBuffer`, `lib/db/versionedWrite`, `lib/auth/departmentSelection`, `lib/auth/passwordRules`, `lib/auth/redirect`, `lib/masterValidation`, `lib/studentAge`, `lib/studentImport`, `lib/tutorial`, `lib/statistics/statisticsParams`, `lib/statistics/weeklyReviewParams`, `lib/statistics/weeklyOverview`, `lib/xlsx`, `lib/db/students`, `lib/db/departments`, `lib/db/teacherAttendance`, `lib/db/attendanceExport`, `lib/auth/seedAccounts`, `lib/notifications/*`(리마인드 대상·발송·구독 검증·cron 인증·로그아웃 해제) 테스트가 있다). 화면·Server Action에는 자동화 테스트가 없다.
- DB를 다루는 로직은 `supabase start`로 띄운 로컬 Postgres(`supabase db reset`으로 시드 적용)에 대해 실행하며 검증한다. 프로덕션 Supabase 프로젝트에 직접 테스트하지 않는다.
- 마이그레이션·RLS 변경 시에는 시드의 관리자/교사/교역자 계정으로 각각 조회·쓰기가 의도대로 되는지 확인한다(권한은 계정별로 결과가 달라진다). 핵심 정책(부서 생성·수정과 교회 관리자 지정·계정 차단(교회 관리자 전용), 부서별 학생·출석 조회와 `teachers_can_view_all` on/off, 교역자 쓰기, `teachers` 조회, 부서 설정 수정, 사전 등록·배정 대기 연결, 교사 출석 쓰기, 총평 답글 쓰기, 비활성 부서·소속·차단 계정, 마지막 교회 관리자 보호, 관리자 비밀번호 재설정 판정 `can_reset_password`, 학생 추가 개인정보와 전화번호(`student_contacts`) 조회·쓰기, 새가족 추가 `add_newcomer`와 새가족 반 접근, 푸시 구독·발송 기록·리마인드 설정)은 `supabase/tests/rls.test.sql`(pgTAP)에 있고 `supabase db reset` 후 `supabase test db`로 확인한다. 새 정책은 수동으로 확인한 뒤 이 파일에 케이스를 추가한다.
- 화면의 역할별 동작은 개발 서버의 `/login` 테스트 계정 버튼으로 역할을 바꿔 가며 확인한다.
- UI 변경은 로컬 개발 서버(또는 배포 연결 후 Vercel Preview Deployment)에서 반응형(모바일 폭 포함) 동작을 직접 확인한다.
