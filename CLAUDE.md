# CLAUDE.md

@AGENTS.md

## 하네스: 기능 개발

**목표:** 설계 문서 확인 → 마이그레이션·코드 구현 → RLS·테스트·빌드·화면 검증 → 문서 갱신 → 커밋 계획 보고 → 승인 범위까지 커밋을 한 흐름으로 처리한다.

**호출 조건:** 기능 구현·화면 추가·마이그레이션을 포함한 개발 요청과 그 후속 수정·재검증 요청에는 `feature-dev` 스킬을 사용한다. 질문, 한 줄 수정, 문서만 고치는 작업에는 직접 처리해도 된다.

**변경 이력:**
| 날짜 | 변경 내용 | 대상 | 사유 |
| --- | --- | --- | --- |
| 2026-12-17 | Harness v2로 처음 구성 (implementer·verifier + feature-dev) | 전체 | - |
| 2026-12-17 | 커밋 계획 단계 추가, `/feature-commit-merge` 대신 자체 규칙으로 커밋·병합·push(승인 범위까지) | feature-dev, implementer | `/feature-commit-merge`는 모델이 호출할 수 없어 하네스 흐름이 끊김 |
| 2026-12-25 | 프로젝트 사양을 AGENTS.md로, 구현 현황을 docs/status.md로 이동 | CLAUDE.md, feature-dev, implementer | Claude·Codex가 같은 사양을 보게 함 |
| 2026-12-25 | AGENTS.md의 상세 절을 docs/permissions.md·development.md 등으로 분리 | feature-dev, implementer | 항상 읽는 지침의 분량을 줄임 |
| 2026-12-25 | `pkill`·`killall` 차단 훅(`.claude/settings.json`)과 프로세스 종료 규칙 추가 | settings, implementer, verifier | 테스트 서버 정리 중 `pkill -f "next-server" -n`이 무관한 프로세스를 종료시킴 |
