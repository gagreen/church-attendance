# 로컬 테스트 환경 구성 계획 (GitHub #4)

목표: 관리자·교사·목사님 역할별 동작과 RLS를 로컬에서 Google OAuth 없이 빠르게 확인한다.

## 현재 상태

- `supabase db reset` → `seed.sql`이 계정 5개(관리자 1·교사 3·목사님 1)를 `auth.users`에 넣는다. 하지만 비밀번호와 `auth.identities`가 없어 **로그인할 수 없다**. 화면 확인은 실제 Google 계정을 `teachers`에 등록해야만 가능하다.
- RLS 수동 확인 절차는 `.claude/skills/feature-dev/references/rls-check.md`에 있다(psql + `set local role` + `request.jwt.claims`). 하네스 안에만 있고 스크립트는 없다.

## 범위

### A. 시드 계정 로컬 로그인 (Google OAuth 없이)

1. `seed.sql`: 계정 5개에 공통 비밀번호(`password123`)를 `crypt()`로 넣고, 이메일 로그인용 `auth.identities` 행을 추가한다. `raw_app_meta_data`의 provider를 `email`로 바꾼다.
2. `/login`: **개발 모드에서만**(`process.env.NODE_ENV === 'development'`) "테스트 계정으로 로그인" 영역을 보인다. 역할별 버튼 5개(관리자·김교사·이교사·박교사·최목사)를 누르면 바로 로그인된다.
3. Server Action `signInAsSeedUser(email)`: `NODE_ENV !== 'development'`면 즉시 거부하고, 시드 이메일 목록에 있는 것만 받아 `signInWithPassword`를 호출한다. 로그인 뒤에는 기존 화이트리스트 확인(`teachers.is_active`)을 그대로 거친다.

안전장치: 프로덕션 빌드에서는 버튼도 액션도 동작하지 않는다. 프로덕션 사용자는 비밀번호가 없어 설령 호출돼도 실패한다(이중 방어).

### B. 역할별 RLS 확인 스크립트

1. `supabase/tests/rls.test.sql`: Supabase CLI 내장 pgTAP(`supabase test db`, 새 의존성 없음)로 역할별 조회·쓰기 기대값을 검증한다. 처음엔 핵심만:
   - `students`/`attendance`: 관리자·목사님 전체, 교사는 `teachers_can_view_all` on=전체 / off=담당 반만
   - `teachers`: 본인·관리자만 조회
   - `app_settings` 수정: 관리자만
   - `teacher_attendance`: 로그인한 활성 사용자 전원 쓰기 가능
   - `class_review_replies` 쓰기: 목사님만(정책 확인 후 확정)
2. `rls-check.md`는 이 스크립트를 먼저 돌리고, 새 정책은 수동 절차로 확인한 뒤 스크립트에 추가하라고 고친다.

### C. 문서

- CLAUDE.md "개발 환경 설정"·"테스트 방법"에 테스트 계정 로그인과 `supabase test db`를 추가한다.
- `seed.sql` 머리 주석(현재 "실제 로그인과 무관")을 고친다.

## 범위 밖

- E2E(Playwright 등) 자동화: 의존성이 늘어난다. 필요하면 별도 이슈.
- 실제 Google OAuth 로컬 검증: 지금처럼 `docs/auth-setup.md`를 따른다.

## 결정 필요

1. 로그인 방식
   - 1-1. **(추천)** `/login`에 개발 모드 전용 역할 버튼 5개 — 클릭 한 번
   - 1-2. 개발 모드 전용 이메일·비밀번호 입력 폼 — 범용이지만 매번 입력
2. RLS 확인
   - 2-1. **(추천)** pgTAP 테스트(`supabase test db`) — 한 명령으로 통과/실패
   - 2-2. 기존 수동 절차(`rls-check.md`)를 docs로 옮기고 예시 SQL만 보강 — 코드 최소
3. 비밀번호: `password123` 공통으로 괜찮은지

## 검증 계획

- `supabase db reset` 후 역할 버튼 5개로 각각 로그인 → 메뉴·접근 범위가 역할대로인지 확인(관리자만 "설정")
- `NODE_ENV=production` 빌드(`npm run build && npm start`)에서 버튼이 안 보이는지 확인
- `supabase test db` 통과, `npm test`·`npx tsc --noEmit`·`npm run lint`·`npm run build`
