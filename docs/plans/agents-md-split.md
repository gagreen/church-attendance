# AGENTS.md 분할 계획

## 지시문
- **목표**: `AGENTS.md`에는 모든 작업에 필요한 규칙만 두고, 작업별 상세는 `docs/`에서 필요할 때 읽는다.
- **제약**: 검토받기 전에는 아래 파일을 고치지 않는다. 내용은 옮기기만 하고 규칙은 바꾸지 않는다. 커밋은 별도 승인.

## 현재 상태 (2026-12-25 확인)
`AGENTS.md`는 172줄, 26,730바이트다. 큰 절은 권한 모델(4.8KB), 데이터 모델(4.5KB), 개발 환경 설정(3.6KB), 테스트 방법(2.0KB)이고, 데이터 모델과 RLS 설명은 `docs/data-model-guide.md`와 많이 겹친다.

## 바꿀 구조

| 현재 절 | 옮길 곳 | `AGENTS.md`에 남길 것 |
| --- | --- | --- |
| Next.js 자동 생성 블록 | 그대로 | 마커째 전부 |
| 프로젝트 개요, 아키텍처 | 그대로 | 전부 |
| 개발 환경 설정, 테스트 방법 | `docs/development.md` (신규) | "프로덕션 DB에 직접 테스트하지 않는다", "프로덕션에 seed 실행 금지", `.env*` 커밋 금지 |
| 자주 쓰는 명령어 | 그대로 | 전부 |
| 데이터 모델 | `docs/data-model-guide.md`에 없는 내용만 합침 | 출석 상태 4종, 코멘트 2종 분리, `attendance.class_id` 유지, 커스텀 ID 금지 |
| 권한 모델 | `docs/permissions.md` (신규) | 역할은 부서별, 앱과 RLS 이중 강제, 과거 기록 잠금 금지 |
| 화면 흐름 | `docs/status.md` | 없음 |
| 코드 스타일, 저장소 규칙, 로드맵, 특이사항 | 그대로 | 전부 |

`AGENTS.md`에 "작업 전에 읽을 문서" 표를 추가한다.

| 작업 | 문서 |
| --- | --- |
| 스키마·마이그레이션·RLS | `docs/data-model-guide.md`, `docs/permissions.md` |
| 로그인·권한 판단 | `docs/permissions.md`, `docs/auth-setup.md` |
| 화면 추가·수정 | `docs/status.md`, 해당 `docs/screens/*.md` |
| 환경 설정·테스트·검증 | `docs/development.md` |

예상 크기는 약 13KB다(절 크기로 계산한 추정치).

링크는 `@import`가 아니라 일반 마크다운 링크로 쓴다. `@import`는 Claude가 시작할 때 전부 읽어 분할 효과가 없고, Codex는 지원하지 않는 것으로 알고 있다(확인하지 못함).

## 함께 고칠 참조
- "AGENTS.md 권한 모델"·"테스트 방법"을 가리키는 곳: `docs/screens/`의 `student-detail.md`, `teacher-attendance.md`, `admin-dashboard.md`, `multi-department.md`
- `docs/data-model-guide.md` 머리말의 "`AGENTS.md`의 데이터 모델 요약"
- 사양 파일 목록과 문서 갱신 대상: `.claude/agents/implementer.md`, `.codex/agents/implementer.toml`, `.claude/skills/feature-dev/SKILL.md`, `references/commit-plan.md`
- `AGENTS.md` "저장소 규칙"의 함께 갱신할 문서 목록
- `docs/plans/`의 과거 계획은 기록이므로 두고 간다.

## 발견한 문서 충돌
`docs/screens/teacher-attendance.md:19`는 "목사님 = 조회 전용"이 `AGENTS.md`의 규칙이라고 쓰지만, 현재 `AGENTS.md`는 목사님이 학생 출석·코멘트·메모를 수정할 수 있다고 한다.
1. **(추천)** `AGENTS.md`를 따라 화면 문서의 해당 문장을 고친다. 실제 RLS·화면 동작을 먼저 확인한다.
2. 이번 분할에서는 두고 별도로 처리한다.

## 결정할 것: 분할 범위
1. **(추천)** 위 표대로 `docs/`로 분할한다.
2. 데이터 모델·권한 모델의 중복만 걷어낸다. 변경은 작지만 약 19KB가 남는다.
3. `supabase/AGENTS.md`처럼 디렉터리별로 나눈다. Claude와 Codex의 하위 파일 로드 방식이 달라 권하지 않는다(확인하지 못함).

## 확인 방법
- 옮기기 전 `AGENTS.md`의 각 줄이 새 `AGENTS.md`나 `docs/`에 있는지 대조하고, 중복이라 버린 줄은 목록으로 보고한다.
- `grep -rn "AGENTS.md"`와 새 링크 경로로 남은 참조를 확인한다.
- 문서만 바꾸므로 빌드·테스트는 돌리지 않는다.

## 작업 위치
기본 체크아웃은 main에 두므로, 구현할 때는 새 worktree(`--no-parent`)에서 브랜치를 만든다. 생성 전에 승인받는다. 이 계획 파일은 커밋되지 않아 따라가지 않으므로 인계 내용에 포함한다.
