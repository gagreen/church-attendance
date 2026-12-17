# 로그인(Google OAuth) 설정 가이드

코드는 구현되어 있고, 아래 **콘솔 설정**을 마쳐야 실제 로그인이 동작한다. (Supabase 프로젝트의 Google 프로바이더는 기본 꺼져 있다.)

## 로그인 흐름

```
/login  →  "Google 계정으로 로그인" (Server Action signInWithGoogle)
        →  Supabase Auth  →  Google 계정 선택/동의
        →  /auth/callback?code=...&next=...   (Route Handler)
             ├ code → 세션 교환 (exchangeCodeForSession)
             ├ register_self(): teachers에 본인 행이 없으면 생성(is_church_admin/is_active는 기본값 고정),
             │                  본인 이메일로 사전 등록된 부서 소속을 본인에게 연결
             ├ 계정 차단(teachers.is_active = false) → 세션 폐기 후 /login?error=blocked
             ├ 그 외 → next(기본 "/")로 이동
             │    ├ 활성 부서 소속 있음(또는 교회 관리자) → 앱 진입
             │    └ 소속 없음 → requireTeacher()가 /pending(배정 대기 화면)으로 보낸다
             └ 오류/취소 → /login?error=auth_failed | cancelled
```

- 초대·화이트리스트는 없다. Google 계정이면 누구나 로그인되고 사용자 행이 생기지만, 권한은 부서 소속(`teacher_departments`)이 있어야 생긴다. 대기 화면은 데이터·메뉴 없이 "담당 관리자에게 이 이메일을 알려 주세요" + 로그인 이메일 + 로그아웃만 보여준다. 부서 관리자가 설정 > 교사 탭의 "배정 대기" 목록에서 부서에 추가하면 다음 요청부터 앱에 들어간다.
- 관리자가 이름·이메일로 미리 등록해 둔(사전 등록) 교사는 첫 로그인 때 이메일로 소속이 자동 연결되어 대기 화면 없이 바로 들어간다.
- 현재 부서는 활성 소속 중 첫 부서(부서 `sort_order` → 이름 순)다. 소속이 없는 교회 관리자는 첫 부서에 관리자로 들어간다. 부서 선택 UI는 아직 없다.

- `proxy.ts`: 세션 쿠키가 없으면 `/login?next=<원래 경로>`로 보낸다(낙관적 체크). 실제 권한 판단은 각 페이지/Server Action 진입부의 `requireTeacher()`([lib/auth.ts](../lib/auth.ts))가 한다.
- `next` 파라미터는 `safeNextPath()`([lib/redirect.ts](../lib/redirect.ts))로 사이트 내부 경로만 허용한다.

## 1. Google Cloud Console

1. [console.cloud.google.com](https://console.cloud.google.com) → 프로젝트 선택/생성 → **APIs & Services → OAuth consent screen**
   - User Type: External. 앱 이름·지원 이메일 입력. 스코프는 기본(`email`, `profile`, `openid`)이면 충분하다.
   - 교사 수가 적으므로 게시 상태는 "Testing"으로 두고 **Test users**에 교사 Google 계정을 추가해도 되지만, 100명 제한·토큰 7일 만료가 있으므로 운영 시에는 "In production"(민감 스코프 없어 검수 불필요)을 권장한다.
2. **Credentials → Create Credentials → OAuth client ID** → Application type: **Web application**
   - **Authorized redirect URIs**: `https://<project-ref>.supabase.co/auth/v1/callback` (로컬 Supabase CLI를 쓴다면 `http://127.0.0.1:54321/auth/v1/callback`도 추가)
   - Authorized JavaScript origins는 비워도 된다(브라우저에서 Google로 직접 가지 않고 Supabase를 거친다).
3. 발급된 **Client ID / Client Secret**을 복사한다.

## 2. Supabase 대시보드

1. **Authentication → Providers → Google**: Enable, 위 Client ID / Secret 입력 후 저장.
   - [ ] **Authentication → Providers → Email**을 끈다(가입 채널은 Google OAuth 하나). 프로덕션에는 비밀번호 계정이 없으므로 끄는 데 문제가 없다. 이메일 가입이 확인 없이 열려 있으면 남의 이메일로 계정을 만들어 그 이메일의 사전 등록에 연결될 수 있다. 끄지 못하는 사정이 있으면 최소한 **Confirm email**을 켠다(`register_self`는 확인된 Auth 이메일만 연결한다).
   - 로컬(`supabase/config.toml`)은 시드 계정의 비밀번호 로그인이 필요해 Email provider를 켜 두고 `[auth.email] enable_confirmations = true`로 확인 메일을 거치게 했다. CLI에서 `[auth.email] enable_signup = false`는 이메일 로그인까지 막는다.
2. **Authentication → URL Configuration**
   - **Site URL**: 프로덕션 도메인 (예: `https://<app>.vercel.app`)
   - **Redirect URLs**에 추가:
     - `http://localhost:3000/auth/callback`
     - `https://<app>.vercel.app/auth/callback`
     - (프리뷰 배포까지 로그인하려면) `https://*-<team>.vercel.app/auth/callback` 같은 와일드카드
   - 앱은 요청 origin으로 `redirectTo`를 만들기 때문에, 여기에 없는 origin에서 로그인하면 Supabase가 Site URL로 되돌려 보낸다.

## 3. 최초 교회 관리자 지정

새 환경에서는 부서를 만들고 사람을 배정할 관리자가 아무도 없으므로, 첫 관리자만 SQL로 지정한다(이후 교사 배정·사전 등록은 앱의 설정 > 교사 탭에서 한다). 본인이 앱에 Google로 한 번 로그인해 `teachers` 행이 생긴 뒤(대기 화면이 보이는 것이 정상) Supabase SQL Editor에서:

```sql
update teachers set is_church_admin = true where email = 'admin@example.com';
```

교회 관리자는 소속이 없어도 첫 부서에 관리자로 들어간다. 부서가 하나도 없으면 대기 화면이 보이므로 먼저 부서를 만든다(부서 관리 화면이 생기기 전에는 SQL: `insert into departments (name) values ('청소년부');`). 프로덕션은 `0012` 이관이 기존 활성 관리자를 교회 관리자로 지정했다.

계정 차단(스팸 계정 숨김 등)은 교회 관리자만 SQL로 한다: `update teachers set is_active = false where email = '...'` — 다음 요청부터 `/login?error=blocked`로 막힌다. 퇴임 등 부서 단위 비활성화는 설정 > 교사 탭의 활성 스위치(소속 비활성화)로 한다.

## 4. 로컬 Supabase에서 Google 로그인

> 역할별 화면 확인만 필요하면 Google 설정 없이 `/login`의 "테스트 계정으로 로그인" 버튼(개발 모드 전용, `supabase/seed.sql` 시드 계정·공통 비밀번호 `password123`)을 쓴다. 아래 절차는 실제 Google 로그인 흐름을 검증할 때만 필요하다.

`npm run dev`는 `.env.development`의 로컬 Supabase(`supabase start`)를 쓰므로, 로컬 Auth에도 Google을 따로 연결해야 한다. `supabase/config.toml`의 `[auth.external.google]`는 이미 켜져 있다.

1. GCP OAuth 클라이언트의 **Authorized redirect URIs**에 `http://127.0.0.1:54321/auth/v1/callback`를 추가한다(프로덕션 URI와 함께 둔다).
2. `supabase/.env`(gitignore됨)에 같은 클라이언트의 값을 넣는다:
   ```
   SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=...
   SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=...
   ```
3. `supabase stop && supabase start`로 재시작한다.
4. 실제 Google 계정으로 한 번 로그인한 뒤(대기 화면이 정상) 로컬 Studio(`http://127.0.0.1:54323`) SQL Editor에서 교회 관리자로 지정하거나, 시드 관리자(`admin@example.com`)로 로그인해 설정 > 교사 탭의 배정 대기 목록에서 부서에 추가한다. `supabase db reset` 후에는 다시 해야 한다.
   ```sql
   update teachers set is_church_admin = true where email = '본인@gmail.com';
   ```
5. 브라우저 주소는 `localhost:3000`과 `127.0.0.1:3000` 중 하나로 통일한다 — 호스트가 다르면 쿠키가 달라 PKCE 교환이 실패한다.

## 5. 로컬 검증 체크리스트

- [ ] 로그아웃 상태로 `/` 접속 → `/login`으로 이동
- [ ] 처음 보는 Google 계정으로 로그인 → `/pending` 배정 대기 화면(이메일 + 로그아웃만)
- [ ] 관리자가 배정 대기 목록에서 부서에 추가 → 새로고침 시 `/` 진입, 이름·역할 표시
- [ ] 사전 등록된 이메일로 첫 로그인 → 대기 화면 없이 `/` 진입
- [ ] 로그아웃 → `/login`
- [ ] 소속 비활성화 후 새로고침 → `/pending`
- [ ] `teachers.is_active = false`(계정 차단) 후 새로고침 → `/login`에 차단 안내 + 로그아웃 버튼
