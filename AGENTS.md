<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# 프로젝트 지침

이 파일은 이 저장소에서 작업하는 코딩 에이전트에게 프로젝트 맥락을 제공한다.

## 작업 전에 읽을 문서

| 작업 | 문서 |
| --- | --- |
| 스키마·마이그레이션·RLS | [docs/data-model-guide.md](docs/data-model-guide.md), [docs/permissions.md](docs/permissions.md) |
| 로그인·권한 판단 | [docs/permissions.md](docs/permissions.md), [docs/auth-setup.md](docs/auth-setup.md) |
| 화면 추가·수정 | [docs/status.md](docs/status.md), 해당 `docs/screens/*.md` |
| 알림·cron | [docs/screens/notifications.md](docs/screens/notifications.md) |
| 환경 설정·테스트·검증 | [docs/development.md](docs/development.md) |

## 프로젝트 개요

교회 주일학교용 출석 관리 웹앱. 반 6개 · 학생 20명 · 교사 6~8명 규모, 비상업적(교회 내부용) 운영.
**운영비 0원**이 설계의 최우선 제약이며, Next.js(App Router, TypeScript) + Supabase(Postgres, Auth) + Vercel 조합으로 각 서비스의 무료 티어만으로 구축한다.

현재 상태: Next.js + Supabase + Vercel, 앱 대부분이 구현되어 있고 운영 배포까지 완료되었다. Supabase 프로젝트(리전 `ap-northeast-2`)는 생성·연결되어 있고 GitHub(`gagreen/church-attendance`) 저장소로 관리하며, Vercel 프로젝트가 이 저장소에 연결되어 `main` 브랜치 push 시 자동 배포된다(Vercel 기본 도메인 사용 중). Vercel Analytics(`@vercel/analytics`)가 연결되어 있다.

구현 현황(화면별 기능, 필요한 마이그레이션, 설계 문서)은 [docs/status.md](docs/status.md)에 있다. 기능을 바꾸면 그 문서를 갱신한다.

- **프로덕션 적용 상태**: `0001`~`0011`은 적용 완료. `0012`·`0013`·`0015`·`0016`·`0018`·`0019`·`0020`·`0021`은 **프로덕션 미적용**(로컬에만 적용). `0021`을 적용하기 전에 코드를 배포하면 모든 접속이 실패한다.
- **아직 안 된 것**: `grade` 삭제(운영 생년월일 입력 후, 번호는 삭제 시점의 다음 번호).

이 문서와 `docs/data-model-guide.md`, `docs/permissions.md`, `docs/development.md`, `docs/screens/*.md`가 앞으로 작성될 모든 코드가 따라야 할 확정 사양이다.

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

Vercel Cron (일요일 12시대 KST, CRON_SECRET)
  → Route Handler /api/cron/attendance-reminder → 출석 미입력 교사에게 웹 푸시(VAPID)
```

- 별도 Node/Express 서버, 별도 인프라, 외부 유료 API 키 관리가 필요한 구조는 이 프로젝트의 설계 원칙과 충돌한다. Next.js의 Server Actions/Route Handler로 서버 로직을 대체하고, DB·인증은 Supabase가 관리형으로 제공하는 것만 사용한다.
- Vercel Hobby(무료) 플랜은 비상업적 프로젝트로 한정되는데, 이 프로젝트는 교회 내부용 비상업적 도구이므로 조건에 부합한다.
- Supabase 무료 프로젝트는 약 1주일 이상 요청이 없으면 일시정지(pause)되고 다음 요청 시 자동으로 깨어난다(첫 응답만 수 초 지연). 매일 쓰이는 앱 특성상 실사용에서 체감될 가능성은 낮지만, 오래 방치되는 방학 기간 등에는 첫 접속이 느릴 수 있다는 점을 인지하고 있을 것.
- Supabase 무료 티어(500MB DB, 월 5만 MAU 등)는 이 프로젝트 규모(반 6·학생 20·교사 6~8)에 압도적으로 여유롭다. 쿼터를 크게 소모하는 설계를 걱정할 규모가 아니다.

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

- 프로덕션 Supabase에 직접 테스트하거나 `supabase/seed.sql`을 실행하지 않는다.
- `.env*`(`.env.example` 제외)와 `supabase/.temp`는 커밋하지 않는다.

## 데이터 모델 — 지켜야 할 규칙

상세: [docs/data-model-guide.md](docs/data-model-guide.md).

- 출석 상태는 출석 / 지각 / 결석 / 공예배 4종으로 고정한다(`check` 제약조건).
- 당일 사유(`attendance.comment`)와 지속 특이사항(`student_notes`)을 하나로 합치지 않는다.
- `attendance.class_id`는 그 당시 반이다. 학생이 반을 옮겨도 바꾸지 않는다.
- 기본키는 `uuid`다. `c01`/`s014` 같은 커스텀 ID 코드를 만들지 않는다.

## 권한 모델 — 지켜야 할 규칙

상세: [docs/permissions.md](docs/permissions.md).

- 역할(관리자·교사·목사님)은 부서별이다. 교회 관리자는 모든 부서의 관리자다.
- 권한은 앱 코드와 Supabase RLS에서 이중으로 강제한다.
- 과거 기록 수정에는 잠금이 없다. 잠금·승인 로직을 임의로 추가하지 않는다.

## 코드 스타일

- 디렉터리는 기능 단위로 나눈다: `app/`(라우트·페이지·Server Actions), `lib/db/`(Supabase 쿼리 헬퍼, 테이블별 파일 분리 — `classes.ts`/`students.ts`/`attendance.ts` 등), `lib/auth/index.ts`(로그인·권한 판단), `lib/xlsx.ts`(엑셀 생성 헬퍼), `components/`(화면 단위 UI 컴포넌트, 여러 화면이 쓰는 것은 `shared/`), `supabase/migrations/`(스키마 SQL).
- DB I/O는 `lib/db/`의 쿼리 헬퍼로만 하고, 페이지/컴포넌트/Server Action에서 Supabase 클라이언트를 직접 호출해 임의 쿼리를 짜지 않는다.
- 클라이언트에서 직접 호출되는 서버 로직은 Next.js Server Actions(`'use server'`)로 작성하고, `app/actions/` 아래 화면 단위 파일로 분리한다(예: `app/actions/attendance.ts`의 `getAttendanceView`, `saveAttendance`). 내부 헬퍼는 `lib/db/`에 두고 export하지 않는 함수로 캡슐화해 클라이언트에서 호출 불가능하게 한다.
- 서버 함수는 화면별로 필요한 최소 데이터만 반환한다(풀 테이블 전송 지양) — 예: 출석 입력 화면 조회 함수는 학생별 `id`/`name`/`status`만 내려주고, `recorded_by` 같은 내부 감사 필드는 노출하지 않는다.
- TypeScript strict 모드를 사용하고, DB 스키마 타입은 Supabase CLI의 `supabase gen types typescript`로 생성해 `lib/database.types.ts`에 두고 수동으로 고치지 않는다(스키마 변경 시 재생성).
- 반응형 UI는 Tailwind CSS로 구현한다 (모바일 우선, PC는 넓은 화면 대응).
- 클라이언트 ↔ 서버 통신은 Server Actions 또는 `fetch`(Route Handler 호출) 어느 쪽이든, 실패 시 사용자에게 에러를 보여주는 처리를 항상 함께 작성한다 — 실패 처리 없이 호출하지 않는다.

## 저장소 규칙

- 커밋 전에 사용자에게 확인한다.
- /feature-commit-merge 스킬을 사용해서 커밋하는 것을 지향한다. 단, `feature-dev` 하네스로 진행한 작업은 하네스의 커밋 계획 규칙을 따른다.
- `docs/data-model-guide.md`, `docs/permissions.md`, `docs/development.md`, `docs/status.md`와 이 AGENTS.md는 기능 변경 시 함께 갱신 대상인지 확인하고, 확정된 설계를 코드가 벗어나면 해당 문서가 최신화되어야 한다.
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
- 교사·목사님은 출석 입력 화면의 새가족 추가(`add_newcomer`)로만 학생을 등록한다. 그 밖의 학생·반 마스터 등록·수정은 관리자만 한다.
