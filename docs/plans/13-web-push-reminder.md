# 계획: 웹 푸시 알림/리마인드 (#13)

작성 2026-12-26. 상태: **결정 반영 완료, 구현 지시 대기**. 결정 내용은 10장에 있다.

## 1. 요구사항·수용 기준

### 요구사항 (이슈 #13)

- 교사에게 웹 푸시(PWA, Web Push + Service Worker)로 알림을 보낸다. 운영비 0원.
- **출석 미입력 리마인드**: 주일에 담당 반 출석이나 주간 총평을 아직 입력하지 않은 교사에게.
- iOS는 홈 화면에 추가한 PWA에서만 받을 수 있으므로 안내 문구를 둔다.
- 검토 항목: 스케줄러, 구독 테이블·RLS, 알림 시각, 부서별 대상 범위.
- 범위 밖: 학부모 알림(문자·카카오).
- 범위 밖: 연속 결석 학생 알림.

### 수용 기준 (이슈에 없어 이 계획에서 제안)

- [ ] 사용자가 알림 화면에서 이 기기의 알림을 켜고 끌 수 있다. 권한 거부·미지원 브라우저·저장 실패는 화면에 알려 준다.
- [ ] iOS에서 홈 화면에 추가하지 않은 상태면 추가 방법을 안내한다.
- [ ] 담당 반에 그 주 출석이 빈 학생이 한 명이라도 있거나, 총평 포함이 켜진 부서에서 총평이 없는 교사만 리마인드를 받는다.
- [ ] 부서 관리자가 설정에서 총평 포함 여부를 바꿀 수 있고, 교사는 바꿀 수 없다.
- [ ] 같은 알림이 같은 사람에게 두 번 가지 않는다(cron 중복 호출 포함).
- [ ] 차단 계정·비활성 소속·비활성 부서에는 보내지 않는다.
- [ ] 로그아웃한 기기에는 더 이상 오지 않는다.
- [ ] 알림을 누르면 앱이 열린다.
- [ ] `CRON_SECRET` 없이 발송 경로를 호출하면 401이다.

## 2. 스케줄러 비교

| 항목 | A. Vercel Cron → Next Route Handler | B. Supabase pg_cron → Edge Function | C. pg_cron + pg_net → Next Route Handler |
| --- | --- | --- | --- |
| 비용 | 0원 | 0원 (아래 확인 범위) | 0원 |
| 빈도·정밀도 | 하루 1회까지, 지정한 UTC **시(時) 안의 임의 시점** | 분 단위 | 분 단위 |
| 코드 | 기존 TypeScript·`lib/db` 그대로 | Deno 런타임에 조회·발송 코드를 따로 작성 | 기존 코드 그대로 |
| 배포·비밀 | Vercel 환경변수만 | 함수 별도 배포 + Supabase secrets + Vault | URL·비밀을 Vault에 저장 + 확장 2개 |
| 재시도 | 없음 | pg_cron 자체 재시도는 확인하지 못함 | 없음(추측) |

**추천: A.** 알림이 주 1회라 하루 1회 제한에 걸리지 않고, 배포 대상이 늘지 않는다. 시각 오차(최대 59분)가 문제면 C로 옮기면 되고 Route Handler는 그대로 쓴다.

### 무료 티어 한도 (공식 문서 조회 2026-12-26)

Vercel Hobby — [cron 요금·한도](https://vercel.com/docs/cron-jobs/usage-and-pricing), [cron 관리](https://vercel.com/docs/cron-jobs/manage-cron-jobs), [limits](https://vercel.com/docs/limits)

- 프로젝트당 cron 100개, 각 **하루 1회**. 더 잦은 표현식은 배포가 실패한다.
- UTC 기준, 지정한 시 안에서 실행. 정시 실행을 보장하지 않는다.
- best effort: 실패해도 재시도하지 않고, 같은 실행이 **두 번 올 수 있다**.
- **Production 배포에서만** 실행된다. 함수 최대 300초.
- `CRON_SECRET`을 설정하면 `Authorization: Bearer`로 보내 준다.
- 확인하지 못함: Git 자동 배포를 끈 상태(Ignored Build Step)에서의 cron 동작. **추측**: 마지막 프로덕션 배포에 든 cron만 돈다.

Supabase Free — [Cron](https://supabase.com/docs/guides/cron), [함수 예약](https://supabase.com/docs/guides/functions/schedule-functions), [Edge Function 한도](https://supabase.com/docs/guides/functions/limits), [요금](https://supabase.com/pricing), [일시정지](https://supabase.com/docs/guides/platform/free-project-pausing), [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net)

- Edge Function 호출 월 50만(기간 표기는 요금표의 해당 행에 없음), 실행 150초, CPU 2초, 메모리 256MB.
- 동시 작업 8개 이하·작업당 10분 이하는 권장치다. pg_net 기본 타임아웃 2초(호출별 조정), pg_net은 beta.
- 7일간 활동이 적으면 프로젝트가 일시정지된다.
- 확인하지 못함: pg_cron·pg_net의 Free 제공 여부를 명시한 문장(유료 전용이라는 문장도 없음), DB 내부 cron 실행이 "활동"으로 인정되는지.
- **추측**: A의 cron은 REST API로 DB를 조회하므로 활동으로 집계될 것이다. Edge Function(Deno)에서 `web-push`가 그대로 동작하는지도 확인하지 않았다.

iOS — [WebKit 공지](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/): iOS/iPadOS 16.4 이상, 홈 화면에 추가, manifest `display: standalone|fullscreen`, 권한 요청은 버튼 탭 같은 직접 조작에서만.

## 3. 설계

### 흐름

```
/account/notifications 에서 "알림 켜기"
  → public/sw.js 등록 → pushManager.subscribe(VAPID 공개키)
  → Server Action → rpc save_push_subscription

Vercel Cron (CRON_SECRET)
  → GET /api/cron/attendance-reminder   일요일
      → service_role 클라이언트로 조회 (lib/db/push.ts)
      → 대상 계산 (lib/notifications/*.ts, 순수 함수)
      → notification_log 선점 → web-push 발송 → 404/410 구독 삭제
```

### 시각 (`vercel.json`, UTC)

| 알림 | cron | KST |
| --- | --- | --- |
| 미입력 리마인드 | `0 3 * * 0` | 일요일 12:00~12:59 |

### 판정 규칙

- **주**: KST 오늘이 속한 일~토(`sundayOfWeek(todayInKST())`, `lib/date.ts:19-27`).
- **미입력 대상 교사**: 활성 부서의 활성 `role='teacher'` 소속이고 로그인한 계정(`teacher_id` 있음, 차단 아님)이며 `teacher_classes`에 그 부서의 활성 반이 있는 사람.
- **미입력 반**: 활성 학생(`enrolled_date`가 그 주 일요일 이하) 중 그 주 `attendance` 행이 없는 학생이 한 명이라도 있음. 기록은 `student_id`로 찾는다(다른 부서에서 옮겨 온 학생의 기존 기록도 입력된 것으로 본다). 부서의 `reminder_include_review`가 켜져 있으면 총평 행이 없거나 `body`가 공백인 반도 포함한다. 활성 학생이 없는 반은 제외한다.
- **중복 방지 키**: `부서 id:주 시작일`.
- 한 사람이 받을 내용은 부서별 1건으로 합친다.

`notification_log`에 먼저 insert(`on conflict do nothing`)하고 새로 들어간 경우만 발송한다. 구독이 없는 사람은 선점하지 않는다. 모든 기기 발송이 실패하면 선점을 지워 수동 재호출로 다시 보낼 수 있게 한다.

### 문구

- 리마인드: `출석 입력이 남았어요` / `1반 출석·총평`(총평을 안 보는 부서는 `1반 출석`) → `/`

## 4. 변경 파일

### 신규

| 파일 | 내용 |
| --- | --- |
| `app/manifest.ts` | 이름, `start_url: '/'`, `display: 'standalone'`, 아이콘 |
| `public/sw.js` | `push` → `showNotification`, `notificationclick` → 같은 출처 경로 열기. 캐시·오프라인 없음 |
| `public/icon-192.png`, `public/icon-512.png`, `app/apple-icon.png` | 앱 아이콘(현재 `app/favicon.ico`만 있음) |
| `app/account/notifications/page.tsx` | `requireTeacher()` + 헤더 + 토글 |
| `components/account/PushToggle.tsx` | 지원 여부·권한·구독 상태, iOS 홈 화면 안내, 실패 메시지 |
| `app/actions/push.ts` | `subscribePush`, `unsubscribePush` (입력 검증, `SaveResult` 반환) |
| `lib/db/push.ts` | 구독 저장·삭제(사용자 세션), 발송용 조회·로그(service_role). 1,000행 초과는 `range`로 나눠 읽기(`lib/db/attendanceExport.ts:39`와 같은 방식) |
| `lib/notifications/reminder.ts`, `subscription.ts` (+ `*.test.ts`) | 대상 계산, endpoint 검증 |
| `lib/notifications/send.ts` | `web-push` 호출, 404/410 처리 |
| `app/api/cron/attendance-reminder/route.ts` | `Authorization` 검사(비밀 미설정이면 거부) 후 발송. 개발 모드에서만 `?date=` 허용 |
| `vercel.json` | cron 1개 |
| `supabase/migrations/0020_web_push.sql` | 5장 |
| `docs/screens/notifications.md` | 화면·판정·발송 설계 |

### 수정

| 위치 | 변경 |
| --- | --- |
| `lib/supabase/middleware.ts:6-8` | `isPublicPath`에 `/api/cron/`, `/sw.js`, `/manifest.webmanifest` 추가. 빠뜨리면 cron과 서비스 워커 요청이 `/login`으로 리다이렉트된다(`proxy.ts:8-11`의 matcher는 png 등만 제외) |
| `components/layout/AppHeader.tsx:30-32` | `비밀번호 변경` 옆에 `알림` 링크 |
| `components/auth/SignOutButton.tsx:3-17`, `app/actions/auth.ts`의 `signOut` | 로그아웃 때 이 기기 구독 해제(공용 기기에 이전 사용자의 알림이 가는 것 방지). 해제 실패가 로그아웃을 막지 않게 한다 |
| `next.config.ts:3` | `/sw.js`에 `Cache-Control: no-cache` 헤더(로컬 Next 가이드 `progressive-web-apps.md` 8절) |
| `lib/db/settings.ts:6-19` | `DepartmentSettings`에 `reminderIncludeReview` 추가 |
| `lib/db/teachers.ts:11-40` | `Department` 타입, `DEPARTMENT_COLUMNS`, `toDepartment`에 `reminder_include_review` 추가 |
| `app/actions/teachers.ts:185-222` 부근 | `setReminderIncludeReview`. 기존 `setShowLateButton`과 같은 형태 |
| `app/actions/settings.ts:63-67` | `settings`에 값 추가 |
| `components/settings/GlobalSettings.tsx:72-92` | `리마인드에 주간 총평 포함` 토글 |
| `package.json` | `web-push` 추가(VAPID 서명·본문 암호화를 직접 구현하지 않기 위해). 타입은 `@types/web-push` |
| `.env.example` | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` |
| `lib/database.types.ts` | `supabase gen types`로 재생성 |

`app/layout.tsx`, `AttendanceScreen`은 바꾸지 않는다.

`web-push` 최신은 4.0.0(`npm view`, Node ≥16)이고 `@types/web-push`는 3.6.4다. **4.0.0의 API와 3.x 타입이 맞는지는 확인하지 않았으므로** 설치할 때 먼저 확인한다.

## 5. 마이그레이션·RLS (`0020_web_push.sql`)

```sql
alter table departments
  add column reminder_include_review boolean not null default true;
grant update (reminder_include_review) on departments to authenticated;

push_subscriptions(
  endpoint   text primary key check (/* https + 알려진 푸시 서비스 호스트 */),
  teacher_id uuid not null references teachers(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
)

notification_log(
  dedupe_key text not null,
  teacher_id uuid not null references teachers(id) on delete cascade,
  sent_at    timestamptz not null default now(),
  primary key (dedupe_key, teacher_id)
)
```

| 테이블 | authenticated | service_role |
| --- | --- | --- |
| `push_subscriptions` | 본인 행 select·delete (`teacher_id = auth.uid() and private.is_account_active()`). insert·update 없음 | select, delete |
| `notification_log` | 없음(RLS 켜고 정책·GRANT 없음) | select, insert, delete |

- 새 부서 설정의 수정 권한은 기존 `departments_update` 정책(부서 관리자)을 그대로 쓴다.
- 저장은 `save_push_subscription(endpoint, p256dh, auth)`(security definer)로만 한다. 같은 기기에서 다른 계정이 켜면 `on conflict (endpoint)`로 소유자를 바꿔야 하는데 RLS로는 남의 행을 update할 수 없기 때문이다. `auth.uid()`와 활성 계정을 확인하고, `public`·`anon`의 execute는 회수한다.
- 테이블 권한은 `0012`와 같이 `revoke all` 후 필요한 것만 grant한다.
- **service_role GRANT가 필요하다.** 로컬에서 `service_role`은 `attendance`·`teacher_classes`에 select 권한이 없다(2026-12-26 확인). `departments`, `teacher_departments`, `teachers`, `classes`, `teacher_classes`, `students`, `attendance`, `class_weekly_reviews`에 `grant select ... to service_role`.
- endpoint는 서버가 POST하는 사용자 입력 URL이라 호스트를 제한한다(SSRF 방지). 허용 후보: `*.push.apple.com`(WebKit 문서 확인), `fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`(**뒤의 셋은 추측**, 실제 브라우저 구독값으로 확인).
- service_role 사용이 비밀번호 재설정 밖으로 넓어진다. 사용처는 cron Route Handler 1개뿐이며 `CRON_SECRET` 검사가 그 앞에 온다.

## 6. 테스트

- **Vitest**: 미입력 판정(일부 학생만 입력/총평 포함 켬·끔/공백 총평/그 주 이후 등록 학생/타 부서 기록/학생 0명/비활성 반), 수신자 범위(담당 교사만, 관리자·목사님·타 부서·차단·비활성·사전 등록 제외), KST 주 경계, endpoint 검증, cron 인증(비밀 없음·틀림).
- **pgTAP** (`supabase/tests/rls.test.sql`, 현재 `plan(188)`): 본인 구독만 보임·삭제, 타인 행 삭제 불가, 직접 insert 불가, 함수로 저장·소유자 이전, 차단 계정·anon 거부, 허용 밖 호스트 거부, `notification_log` 접근 불가, 새 부서 설정은 부서 관리자만 수정(교사·목사님·타 부서 관리자 불가).
- `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`, `supabase db reset && supabase test db`.
- **수동(로컬)**: 시드 교사·관리자·목사님으로 토글(모바일 폭 포함), `curl`로 cron 호출 → 데스크톱 브라우저에서 수신, 재호출 시 중복 없음, 로그아웃 후 미수신.
- **수동(실기기)**: iOS·Android는 HTTPS가 필요해 배포 전에는 확인하지 못할 수 있다. 결과에 "확인하지 못함"으로 적는다.

## 7. 문서 갱신

- `docs/screens/notifications.md`(신규)
- `docs/data-model-guide.md`: 두 테이블, `departments` 새 컬럼, RLS·GRANT, `save_push_subscription`
- `docs/screens/master-management.md`: 부서 설정 항목 1개
- `docs/permissions.md`: 구독 권한, 알림 수신 범위, service_role 사용처 추가(13행 부근)
- `docs/development.md`: VAPID 키 생성, 환경변수, 로컬 cron 호출, 테스트 목록
- `docs/status.md`: 구현 현황, `0020` 적용 상태
- `AGENTS.md`: 아키텍처에 cron·웹 푸시, 프로덕션 미적용 목록

## 8. 선행 작업·위험

### 프로덕션 반영 전 선행 작업

1. #15: 남은 초대의 role 확인 → `0012`·`0013`·`0015`·`0016` 적용 → Auth 대시보드 설정 → Vercel Ignored Build Step 해제 → 재배포. **지금은 자동 배포가 꺼져 있어 cron이 등록되지 않는다.**
2. `0020` 적용.
3. VAPID 키 생성, Vercel Production에 환경변수 4개 등록. `VAPID_SUBJECT`는 개인 이메일 대신 앱 URL을 쓴다.
4. 담당 반(`teacher_classes`) 입력. `teachers_can_view_all`이 켜진 부서는 비어 있어도 앱이 동작하므로, 비어 있으면 **리마인드를 받는 사람이 없다**. 운영 데이터 상태는 확인하지 못했다.

### 위험

- 알림 시각이 최대 59분 흔들리고, 실패하면 그 주는 건너뛴다.
- 리마인드가 12시대에 가므로, 그 뒤에 출석을 입력하는 반의 교사는 매주 받는다. 총평까지 포함한 부서는 더 그렇다(부서 설정에서 총평은 끌 수 있다).
- 한 명만 비어 있어도 알린다. 장기 결석 학생을 비워 두는 반은 `출석 종료`를 누르기 전까지 미입력이다.
- iOS 홈 화면 앱은 Safari와 로그인 상태가 따로일 수 있고, 그 안에서의 Google 로그인 동작은 확인하지 않았다(**추측**).
- VAPID 키를 바꾸면 기존 구독이 모두 무효가 된다.

### 병렬 이슈와 겹치는 지점

| 상대 | 지점 | 대응 |
| --- | --- | --- |
| #14·#18 공통 | `supabase/tests/rls.test.sql`의 `plan(N)`, `lib/database.types.ts`, `docs/status.md`·`permissions.md`·`data-model-guide.md`, `AGENTS.md` | 나중에 병합하는 쪽이 `plan` 수를 합산하고 타입을 재생성 |
| #14 청년부 | `departments` 컬럼, `lib/db/teachers.ts`의 `DEPARTMENT_COLUMNS`·`Department`, `lib/db/settings.ts`, `GlobalSettings.tsx`, `app/actions/teachers.ts`를 함께 고칠 가능성이 높다(`age_display` 기수 모드) | 병합 때 컬럼 목록을 합친다 |
| #14 청년부 | 새 역할(임원단)이 생기면 수신자 조건(`teacher`)에서 빠진다. 조 재편성 직후에는 담당 교사가 바뀐다 | #14 확정 후 수신자 규칙 재검토 |
| #14 청년부 | `AppHeader.tsx` 용어 변경 가능성 | 링크 한 줄이라 충돌 해결이 쉽다 |
| #18 새가족 | `새가족` 반에 담당 교사가 없으면 리마인드 대상이 아니다. 그 반에는 총평을 안 쓸 가능성이 높다 | 담당을 매핑해도 총평 리마인드가 가지 않게 할지 #18 병합 때 확인 |
| 마이그레이션 번호 | `0020`을 프로덕션에 먼저 적용하면 뒤에 오는 `0017`~`0019`는 `supabase db push --include-all`이 필요할 수 있다(**추측**, 적용 전 확인) | 병합 순서를 정하고 적용 |

## 9. 구현 순서

1. `0020` + pgTAP, 부서 설정 화면 1항목
2. `lib/notifications` 순수 함수 + Vitest
3. manifest·아이콘·`sw.js`·`proxy` 예외·알림 화면·로그아웃 해제
4. 발송·cron Route Handler·`vercel.json`
5. 문서 갱신, 전체 검증

## 10. 결정 사항

| # | 항목 | 결정 |
| --- | --- | --- |
| 1 | 스케줄러 | Vercel Cron |
| 2 | 알림 시각(KST) | 일요일 12시대 |
| 6 | 출석 미입력 기준 | 한 명이라도 비어 있으면 미입력 |
| 7 | 총평 미입력 알림 | 부서별 설정 컬럼. 기본 포함 |
| 8 | 담당 반 없는 교사 | 보내지 않는다 |
| - | 연속 결석 알림(3·4·5·9·10) | 이번 범위에서 제외 |
