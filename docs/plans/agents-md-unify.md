# AGENTS.md 통합 계획

## 지시문
- **목표**: 공통 지침을 `AGENTS.md`에 두고 Claude Code와 Codex가 같은 사양을 보게 한다.
- **산출물**: `AGENTS.md`(공통 사양), `CLAUDE.md`(`@AGENTS.md` + Claude 전용), 참조 경로 갱신.
- **제약**: 이 계획을 검토받기 전에는 위 파일을 고치지 않는다. 커밋은 별도 승인.

## 현재 상태 (2026-12-25 확인)
- `AGENTS.md` 678바이트: Next.js 자동 생성 블록만 있다.
- `CLAUDE.md` 31,885바이트: 사양 전체. `AGENTS.md`를 `@import`하지 않는다.
- `.codex/agents/implementer.toml`과 `.agents/skills/feature-dev`는 `AGENTS.md`를 확정 사양으로 가리키는데, 거기에는 사양이 없다.

## 바꿀 구조

`AGENTS.md`
1. Next.js 자동 생성 블록: 마커째 그대로 둔다. `next dev`는 블록이 `AGENTS.md`에 있으면 `CLAUDE.md`를 건드리지 않는다.
2. `CLAUDE.md`의 프로젝트 개요부터 개발 우선순위·특이사항까지 옮긴다. 머리말의 "Claude Code에게"는 "코딩 에이전트에게"로 바꾼다.

`CLAUDE.md`
1. `@AGENTS.md`
2. `## 하네스: 기능 개발` 절(변경 이력 포함)

## 참조 갱신
- `.claude/agents/implementer.md`, `.claude/skills/feature-dev/SKILL.md`: 사양 파일명 `CLAUDE.md` → `AGENTS.md`
- `.claude`·`.agents`의 `commit-plan.md`, `.claude/agents/implementer.md`의 문서 갱신 대상: `AGENTS.md`
- `docs/data-model-guide.md`, `docs/screens/*.md`의 `CLAUDE.md` 링크와 언급: `AGENTS.md`
- `docs/plans/`의 과거 계획은 기록이므로 두고 간다.

## 결정할 것: 분량
통합하면 `AGENTS.md`가 약 32,500바이트가 된다. Codex의 프로젝트 문서 읽기 상한(`project_doc_max_bytes`)은 기본 32KiB(32,768바이트)로 알고 있다(**이 환경에서 확인하지 못함**). 맞다면 여유가 200바이트 남짓이라 문서가 조금만 늘어도 뒷부분이 잘린다.

1. **(추천)** "프로젝트 개요"의 구현 현황 목록(해당 절 약 6.5KB)을 `docs/status.md`로 옮기고 `AGENTS.md`에는 요약 몇 줄과 링크를 둔다. 프로덕션 미적용 마이그레이션처럼 주의할 사실은 `AGENTS.md`에 남긴다.
2. 내용은 그대로 옮기고 Codex 설정에서 상한을 올린다. 사용자 PC마다 설정해야 한다.
3. 내용은 그대로 옮기고 지금은 둔다.

## 확인 방법
- 옮기기 전후 `CLAUDE.md` 본문 줄이 `AGENTS.md`·`CLAUDE.md`·`docs/status.md`에 빠짐없이 있는지 diff로 대조한다.
- `grep -rn "CLAUDE.md"`로 남은 참조를 확인한다.
- 새 Claude·Codex 세션에서 사양 끝부분 내용을 물어 로드되는지 확인한다(Codex는 사용자가 확인).
- 문서만 바꾸므로 빌드·테스트는 돌리지 않는다.
