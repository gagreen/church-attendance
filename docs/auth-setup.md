# 로그인(Google OAuth · 이메일 비밀번호) 설정 가이드

코드는 구현되어 있고, 아래 **콘솔 설정**을 마쳐야 실제 로그인이 동작한다. (Supabase 프로젝트의 Google 프로바이더는 기본 꺼져 있다.)
로그인 방법은 두 가지다: Google 계정, 또는 앱에서 가입한 이메일·비밀번호. 어느 쪽이든 로그인 뒤 절차(`register_self`·부서 소속·차단 확인)는 같다.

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

/signup  →  이름·이메일·비밀번호(8자 이상)·확인 (Server Action signUp → supabase.auth.signUp, 이름은 user_metadata.name)
        →  확인 메일(Supabase Auth가 SMTP로 발송, 링크 = {{ .SiteURL }}/auth/confirm?token_hash=...&type=email&next=/)
        →  /auth/confirm   (Route Handler, verifyOtp — 가입한 기기가 아니어도 된다)
             ├ register_self() 이하 Google 콜백과 같음 (이름은 가입 때 입력한 이름)
             └ 만료·사용된 링크 → /login?error=link_invalid (확인 메일 다시 보내기 폼 표시)

/login 이메일·비밀번호 폼 (Server Action signInWithPassword → signInWithPassword)
        ├ 성공 → register_self() 이하 같음
        ├ 이메일 미확인 → "확인 메일의 링크를 먼저 눌러 주세요" + 확인 메일 다시 보내기(auth.resend)
        └ 이메일 없음·비밀번호 틀림 → 구분하지 않고 같은 문구
```

- 이미 가입된 이메일(Google 계정 포함)로 다시 가입해도 화면은 "확인 메일을 보냈습니다"로 같다(계정 존재 여부를 드러내지 않는다). Supabase는 기존 계정을 바꾸지 않고 메일도 보내지 않는다(로컬에서 확인: 응답 `user_already_exists`, 비밀번호·이름 그대로).
- Google로만 쓰던 사람은 로그인 뒤 헤더 계정 메뉴의 **비밀번호 변경**(`/account/password`)에서 비밀번호를 만들면 같은 이메일로 비밀번호 로그인도 된다. 현재 비밀번호는 묻지 않는다(로그인 세션으로 충분 — 공용 기기에서는 로그아웃을 습관화).
- **관리자 임시 비밀번호 재설정**: 관리 > 교사 탭(부서 관리자)·`교회 관리` 탭 계정 목록(교회 관리자)의 "비밀번호 재설정". 서버가 10자 임시 비밀번호(헷갈리는 0/O/1/l/I 제외)를 만들어 화면에 한 번만 보여주고, 그 계정은 새 비밀번호로 바꿀 때까지 `/account/password`만 쓸 수 있다(`app_metadata.must_change_password`, 변경 성공 시 서버가 해제). 누가 누구를 재설정할 수 있는지는 DB 함수 `can_reset_password(target)`이 호출자 세션으로 판정하고, 통과했을 때만 서버 전용 admin 클라이언트(`lib/supabase/admin.ts`, `SUPABASE_SERVICE_ROLE_KEY`)가 Auth admin API를 부른다.
  - 교회 관리자: 본인을 뺀 모든 활성 계정(다른 교회 관리자 포함).
  - 부서 관리자: 대상이 교회 관리자가 아니고, 관리자 소속이 없으며, 활성 소속이 1개 이상이고 그 전부가 본인이 관리하는 부서일 때만(겸임 교사는 두 부서 모두의 관리자나 교회 관리자만). 배정 대기 계정은 교회 관리자만.
  - 차단된 계정·본인은 불가. 재설정 기록은 서버 로그(`console.info`, 대상·실행자 id)만 남는다.

- 초대·화이트리스트는 없다. Google 계정이면 누구나 로그인되고 사용자 행이 생기지만, 권한은 부서 소속(`teacher_departments`)이 있어야 생긴다. 대기 화면은 데이터·메뉴 없이 "담당 관리자에게 이 이메일을 알려 주세요" + 로그인 이메일 + 로그아웃만 보여준다. 부서 관리자가 관리 > 교사 탭의 "배정 대기" 목록에서 부서에 추가하면 다음 요청부터 앱에 들어간다.
- 관리자가 이름·이메일로 미리 등록해 둔(사전 등록) 교사는 첫 로그인 때 이메일로 소속이 자동 연결되어 대기 화면 없이 바로 들어간다.
- 현재 부서는 활성 소속 중 첫 부서(부서 `sort_order` → 이름 순)다. 소속이 없는 교회 관리자는 첫 부서에 관리자로 들어간다. 부서 선택 UI는 아직 없다.

- `proxy.ts`: 세션 쿠키가 없으면 `/login?next=<원래 경로>`로 보낸다(낙관적 체크). 실제 권한 판단은 각 페이지/Server Action 진입부의 `requireTeacher()`([lib/auth/index.ts](../lib/auth/index.ts))가 한다.
- `next` 파라미터는 `safeNextPath()`([lib/auth/redirect.ts](../lib/auth/redirect.ts))로 사이트 내부 경로만 허용한다.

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
2. **Authentication → Providers → Email**
   - [ ] Email provider **켬**, **Confirm email 켬(필수)**. 확인 없이 가입이 열리면 남의 이메일로 가입해 그 이메일의 사전 등록을 가로챌 수 있다 — 확인된 이메일만 연결하는 `register_self`가 마지막 방어선이다.
   - [ ] 비밀번호 최소 길이 **8**(같은 화면 또는 Authentication → Policies). 앱 검증(`lib/auth/passwordRules.ts`의 `PASSWORD_MIN_LENGTH`)과 같게 둔다.
   - Secure password change는 꺼 둔 기본값을 쓴다(켜면 비밀번호 변경에 최근 로그인 재인증이 필요해 앱 변경 화면이 실패할 수 있다 — 미확인).
   - 로컬(`supabase/config.toml`)은 같은 값(`enable_confirmations = true`, `minimum_password_length = 8`)이다. CLI에서 `[auth.email] enable_signup = false`는 이메일 로그인까지 막는다.
3. **Authentication → Emails → Templates → Confirm signup**: 링크를 token_hash 방식으로 바꾼다(기본 링크는 PKCE라 가입한 브라우저에서만 열린다). 본문은 [supabase/templates/confirmation.html](../supabase/templates/confirmation.html)과 같게, 제목은 "교회 출석 관리 가입 확인".
   ```html
   <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/">가입 확인하고 로그인</a>
   ```
   `{{ .SiteURL }}`은 아래 Site URL(프로덕션 도메인)이다. 프리뷰 배포에서 가입해도 링크는 프로덕션으로 간다.
4. **무료 SMTP 연결(Gmail 앱 비밀번호, 도메인 불필요)** — Supabase 기본 메일 서버는 팀 멤버 주소로만, 시간당 몇 통만 보내므로 운영에는 SMTP가 필요하다.
   1. 발신용 Gmail 계정을 정한다(교회 공용 계정 권장 — 개인 계정이면 그 주소가 발신자로 보인다).
   2. 그 Google 계정의 **2단계 인증**을 켠다(앱 비밀번호의 전제 조건).
   3. Google 계정 → 보안 → **앱 비밀번호**에서 새로 만든다(16자). 이 값은 한 번만 보이므로 바로 다음 단계에 넣는다.
   4. Supabase **Authentication → SMTP Settings**(Enable custom SMTP): Host `smtp.gmail.com`, Port `465`, Username = Gmail 주소 전체, Password = 앱 비밀번호, Sender email = 같은 Gmail 주소, Sender name = `교회 출석 관리`.
   5. **Authentication → Rate Limits**에서 시간당 메일 수를 확인한다(custom SMTP를 켜면 조정할 수 있다).
   - Gmail 비밀번호를 바꾸면 앱 비밀번호가 무효가 되므로 그때 다시 발급해 넣는다.
   - Gmail 일일 발송 한도(개인 계정 약 500통으로 알려짐, 미확인)는 이 규모에서 여유롭다. 확인 메일이 스팸함으로 갈 수 있어 가입 완료 화면에 안내한다.
5. **서비스 키**: Vercel 프로젝트 환경변수(Production)에 `SUPABASE_SERVICE_ROLE_KEY`가 있는지 확인한다(관리자 비밀번호 재설정과 출석 리마인드 발송에 필요, 없으면 재설정이 "실패" 토스트로 끝난다).

값 저장 위치:

| 값 | 로컬 | 프로덕션 |
| --- | --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.development`(`supabase status`의 service_role) | Vercel 환경변수(Production), 로컬 prod 빌드용 `.env.production` |
| SMTP host·port·user·pass·sender | 없음(로컬 메일은 Mailpit `http://127.0.0.1:54324`) | Supabase 대시보드 → Authentication → SMTP Settings |

앱 코드·Vercel·`.env`에는 SMTP 값을 두지 않는다(메일은 Supabase Auth가 보낸다).

6. **Authentication → URL Configuration**
   - **Site URL**: 프로덕션 도메인 (예: `https://<app>.vercel.app`)
   - **Redirect URLs**에 추가:
     - `http://localhost:3000/auth/callback`
     - `https://<app>.vercel.app/auth/callback`
     - (프리뷰 배포까지 로그인하려면) `https://*-<team>.vercel.app/auth/callback` 같은 와일드카드
   - 앱은 요청 origin으로 `redirectTo`를 만들기 때문에, 여기에 없는 origin에서 로그인하면 Supabase가 Site URL로 되돌려 보낸다.

## 3. 최초 교회 관리자 지정

새 환경에서는 부서를 만들고 사람을 배정할 관리자가 아무도 없으므로, 첫 관리자만 SQL로 지정한다(이후 교사 배정·사전 등록은 앱의 관리 > 교사 탭에서 한다). 본인이 앱에 Google로 한 번 로그인해 `teachers` 행이 생긴 뒤(대기 화면이 보이는 것이 정상) Supabase SQL Editor에서:

```sql
update teachers set is_church_admin = true where email = 'admin@example.com';
```

교회 관리자는 소속이 없어도 첫 활성 부서에 관리자로 들어간다. 활성 부서가 하나도 없으면 설정의 `교회 관리` 탭만 열리므로 거기서 첫 부서를 만든다. 프로덕션은 `0012` 이관이 기존 활성 관리자를 교회 관리자로 지정했다.

계정 차단(스팸 계정 숨김 등)과 교회 관리자 추가 지정은 교회 관리자가 관리 > `교회 관리` 탭의 계정 목록에서 한다 — 차단하면 다음 요청부터 `/login?error=blocked`로 막힌다. 퇴임 등 부서 단위 비활성화는 관리 > 교사 탭의 활성 스위치(소속 비활성화)로 한다.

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
4. 실제 Google 계정으로 한 번 로그인한 뒤(대기 화면이 정상) 로컬 Studio(`http://127.0.0.1:54323`) SQL Editor에서 교회 관리자로 지정하거나, 시드 관리자(`admin@example.com`)로 로그인해 관리 > 교사 탭의 배정 대기 목록에서 부서에 추가한다. `supabase db reset` 후에는 다시 해야 한다.
   ```sql
   update teachers set is_church_admin = true where email = '본인@gmail.com';
   ```
5. 브라우저 주소는 `localhost:3000`과 `127.0.0.1:3000` 중 하나로 통일한다 — 호스트가 다르면 쿠키가 달라 PKCE 교환이 실패한다.

## 5. 로컬 검증 체크리스트

- 이메일 가입·비밀번호 확인은 Google 설정 없이 된다. 확인 메일은 Mailpit(`http://127.0.0.1:54324`)에서 열고, 로컬 Site URL은 `http://localhost:3000`이라 앱도 `localhost:3000`으로 연다. `config.toml`의 템플릿·비밀번호 길이를 바꾼 뒤에는 `supabase stop && supabase start`로 재시작해야 반영된다.

- [ ] `/signup`에서 가입 → "확인 메일을 보냈습니다" → Mailpit 링크 → `/pending`(가입 때 이름 표시)
- [ ] 사전 등록된 이메일로 가입·확인 → 대기 화면 없이 `/` 진입
- [ ] 확인 전 비밀번호 로그인 → 확인 안내 + 다시 보내기, 같은 링크 재사용 → `/login?error=link_invalid`
- [ ] 이미 있는 이메일로 가입 → 같은 완료 화면, 기존 비밀번호 로그인은 그대로
- [ ] 관리자 재설정 → 임시 비밀번호로 로그인 → `/account/password`로만 이동 → 새 비밀번호로 바꾸면 `/` 진입
- [ ] 헤더 계정 메뉴의 "비밀번호 변경"으로 본인 변경 후 새 비밀번호로 로그인

- [ ] 로그아웃 상태로 `/` 접속 → `/login`으로 이동
- [ ] 처음 보는 Google 계정으로 로그인 → `/pending` 배정 대기 화면(이메일 + 로그아웃만)
- [ ] 관리자가 배정 대기 목록에서 부서에 추가 → 새로고침 시 `/` 진입, 이름·역할 표시
- [ ] 사전 등록된 이메일로 첫 로그인 → 대기 화면 없이 `/` 진입
- [ ] 로그아웃 → `/login`
- [ ] 소속 비활성화 후 새로고침 → `/pending`
- [ ] `teachers.is_active = false`(계정 차단) 후 새로고침 → `/login`에 차단 안내 + 로그아웃 버튼
