# 화면 설계 — 알림 (출석 미입력 리마인드)

- 목적: 주일에 담당 반의 출석이나 주간 총평을 아직 입력하지 않은 교사에게 웹 푸시로 알린다. 운영비 0원(Web Push + Vercel Cron).
- 상태: **구현 완료** — 마이그레이션 `0020`(프로덕션 미적용)과 환경변수 4개([development.md](../development.md#웹-푸시-로컬-실행))가 필요하다.
- 하지 않는 것: 학부모 알림, 연속 결석 학생 알림, 오프라인 캐시.

## 화면 (`/account/notifications`)

헤더 계정 메뉴의 `알림 설정`으로 들어간다. 로그인한 모든 역할이 열 수 있지만 알림은 아래 대상에게만 간다.

`이 기기에서 알림 받기` 토글 하나. 구독은 기기(브라우저)마다 따로다.

| 상태 | 표시 |
| --- | --- |
| iOS·iPadOS인데 홈 화면 앱이 아님 | 토글 대신 홈 화면에 추가하는 방법 |
| 미지원 브라우저 / 권한 차단 | 토글 비활성 + 안내 문구 |
| 꺼짐 / 켜짐 | 토글. 실패하면 토스트로 알리고 이전 상태 유지 |

- 켜짐은 "이 브라우저의 구독이 서버에 저장된 내 구독과 같다"는 뜻이다. 다른 계정이 켜 둔 기기이거나 만료돼 서버에서 지워졌으면 꺼짐으로 보인다.
- 켤 때는 권한 요청을 가장 먼저 한다(iOS는 버튼을 누른 직후에만 허용). 남아 있던 브라우저 구독은 해제하고 새로 만든다.
- 끌 때는 서버 행을 먼저 지운다. 발송은 서버 행을 기준으로 하므로 이것만 성공하면 더 오지 않는다.
- **로그아웃하면 이 기기의 구독을 지운다**(공용 기기에 이전 사용자의 알림이 가지 않게). 서비스 워커가 없거나 브라우저가 2초 안에 답하지 않거나 삭제가 실패해도 로그아웃은 진행된다. 세션이 만료돼 로그아웃 버튼을 누르지 않은 기기에는 계속 온다.
- 서비스 워커(`public/sw.js`)는 알림 표시만 한다. 알림을 누르면 이미 열린 출석 화면으로 가고, 없으면 `/`를 연다.

## 받는 사람과 판정 (`lib/notifications/reminder.ts`)

- **주**: KST 오늘이 속한 일~토.
- **받는 사람**: 활성 부서의 활성 `teacher` 소속이고, 로그인한 계정이 차단되지 않았고, 그 부서에 담당 반(`teacher_classes`)이 있는 사람. 담당 반이 없으면 `teachers_can_view_all`이 켜져 있어도 보내지 않는다. 관리자·목사님 역할에는 보내지 않는다.
- **미입력 반**: 활성 반에서 활성 학생(등록일이 그 주 일요일 이하) 중 그 주 출석 기록이 없는 학생이 **한 명이라도** 있으면 미입력이다. 기록은 학생 id로만 찾는다(다른 부서에서 옮겨 온 학생의 기존 기록도 인정). 대상 학생이 없는 반은 뺀다.
- **총평**: 부서 설정 `리마인드에 주간 총평 포함`(`departments.reminder_include_review`, 기본 켜짐)이 켜져 있으면 총평이 없거나 공백뿐인 반도 미입력이다.
- **문구**: 제목 `출석 입력이 남았어요`, 본문 `1반 출석·총평, 2반 출석`. 부서별 1건으로 합치고, 겸임 교사는 부서마다 한 건을 받는다.

## 발송

```
Vercel Cron(vercel.json, 0 3 * * 0 = 일요일 12:00~12:59 KST)
  → GET /api/cron/attendance-reminder (Authorization: Bearer CRON_SECRET, 아니면 401)
  → service_role로 조회 → 대상 계산 → notification_log 선점 → 기기별 발송
```

- Vercel Hobby cron은 하루 1회까지이고, 지정한 시(時) 안의 임의 시점에 실행되며, 실패해도 재시도하지 않고, 두 번 호출될 수 있다. Production 배포에서만 돈다.
- **중복 방지**: `notification_log`에 `부서 id:주 시작일` + 교사로 먼저 insert하고, 새로 들어간 경우만 보낸다. 구독이 없는 사람은 기록하지 않는다. 그 사람의 모든 기기가 실패하면 기록을 지워 다시 호출할 때 보낼 수 있다.
- 푸시 서비스가 404/410을 주면 그 구독을 지운다. 푸시 서비스는 꺼진 기기의 알림을 하루까지만 보관한다.
- 응답은 사람(부서별 1건) 수다: `sent`, `skipped`(이미 보냄), `failed`.
- **허용 호스트**: 서버가 사용자가 보낸 주소로 POST하므로 알려진 푸시 서비스만 받는다. 앱(`lib/notifications/subscription.ts`)과 DB 제약조건이 같은 규칙을 쓴다.

| 브라우저 | 호스트 | 근거 |
| --- | --- | --- |
| Safari(iOS·macOS) | `*.push.apple.com` | [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| Chrome·Android | `fcm.googleapis.com` | [Chrome](https://developer.chrome.com/blog/web-push-interop-wins), 실제 구독값 |
| Firefox | `*.push.services.mozilla.com` | [Autopush](https://github.com/mozilla-services/autopush-rs/blob/master/docs/src/http.md) |
| Edge(Windows) | `*.notify.windows.com` | [WNS](https://learn.microsoft.com/en-us/windows/apps/develop/notifications/push-notifications/wns-overview) |

## 프로덕션에 켜기 전에

1. `0012`·`0013`·`0015`·`0016`과 함께 `0020` 적용. **코드 배포보다 먼저** 한다 — 모든 화면이 부서 정보와 함께 `reminder_include_review`를 읽으므로, 컬럼이 없으면 앱이 열리지 않는다.
2. VAPID 키를 만들고 Vercel Production에 `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`(앱 URL), `CRON_SECRET` 등록 후 재배포. 공개키는 빌드 때 들어가므로 재배포해야 반영된다. 키를 바꾸면 기존 구독이 모두 무효가 된다.
3. 교사별 담당 반 입력. 비어 있으면 받는 사람이 없다.
4. iOS·Android 실기기 수신, iOS 홈 화면 앱 안의 Google 로그인은 HTTPS 배포 뒤 확인해야 한다(아직 확인하지 못함).
