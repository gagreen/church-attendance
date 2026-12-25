---
name: feature-dev
description: 교회 출석 앱의 기능 개발 오케스트레이터. 설계 문서 확인 → 마이그레이션·코드 구현(implementer) → RLS·테스트·빌드·화면 검증(verifier) → 문서 갱신 → 커밋 계획 보고 → 승인 범위까지 커밋·병합·push를 한 흐름으로 진행한다. "기능 구현해줘", "○○ 화면 만들어줘", "아직 안 된 것 중 ○○ 진행", "마이그레이션 추가하고 화면까지" 같은 기능 개발 요청과, "검증만 다시", "verifier 다시 실행", "지적된 부분 수정", "이전 결과 보완", "계획대로 커밋" 같은 후속 요청에 사용한다. 한 줄 수정·질문·문서만 고치는 작업이나, 하네스와 무관한 변경을 커밋만 하는 요청에는 사용하지 않는다.
---

# feature-dev 오케스트레이터

**실행 모드:** 서브에이전트 위임. 구현 → 검증 → (수정 → 재검증) 순서가 고정이고, 수정 단계는 같은 implementer에게 `SendMessage`로 이어 보내 맥락을 유지한다. 처리 목록이 미리 정해지는 작업이 아니므로 Workflow는 쓰지 않는다.

| 에이전트 | 역할 | 모델 |
| --- | --- | --- |
| `implementer` | 설계 문서 기반 구현 + 문서 갱신 | opus |
| `verifier` | 정적 검사 · RLS 역할별 확인 · 화면 확인, 보고만 | sonnet |

## 0단계: 맥락 확인
- `_workspace/`는 모든 worktree가 함께 쓰므로 산출물은 작업별 폴더 `_workspace/<작업>/`에 둔다. `<작업>`은 `git branch --show-current`의 `/`를 `-`로 바꾼 이름이다.
- `_workspace/<작업>/`이 없으면 처음부터 실행한다.
- `_workspace/<작업>/`이 있고 "검증만 다시", "지적된 부분 수정"처럼 일부 재실행 요청이면 해당 단계만 실행한다.
- `_workspace/<작업>/`이 있고 새 기능 요청이면 `_workspace/archive/<작업>-YYYYMMDD-HHMM/`으로 옮긴 뒤(`_workspace/` 자체는 링크일 수 있어 옮기지 않는다) 새로 시작한다.
- 작업 트리에 커밋되지 않은 무관한 변경이 있으면 시작 전에 사용자에게 알린다.

## 1단계: 범위 확정 (메인이 직접)
1. `AGENTS.md`, 관련 `docs/screens/*.md`, `docs/data-model-guide.md`, `docs/permissions.md`를 읽고 요청이 어느 설계에 해당하는지 찾는다.
2. 설계 문서가 없거나 권한·데이터 삭제처럼 되돌리기 어려운 결정이 비어 있으면 구현 전에 사용자에게 묻는다. 로드맵 우선순위(P1→P3)를 건너뛰는 요청이면 먼저 확인한다.
3. implementer에게 넘길 요청문을 만든다: 기능 설명, 설계 문서 경로, 범위 밖 항목.

## 2단계: 구현
`Agent(subagent_type: "implementer", name: "implementer", prompt: 요청문)` → `_workspace/<작업>/01_implementer_summary.md`.
요약에 "결정 필요"가 있으면 3단계로 가지 말고 사용자에게 묻는다.

## 3단계: 검증
`Agent(subagent_type: "verifier", prompt: "_workspace/<작업>/01_implementer_summary.md를 기준으로 검증하라")` → `_workspace/<작업>/02_verifier_report.md`.

## 4단계: 수정 반복 (최대 2회)
보고서가 `결과: 실패`면 `SendMessage({to: "implementer"}, 보고서 경로 + 실패 항목)`으로 수정시키고 3단계를 다시 실행한다. 2회 뒤에도 실패가 남으면 멈추고 남은 실패를 그대로 보고한다.

## 5단계: 커밋 전 보고 (여기서 멈춘다)
사용자에게 다음을 보고한다.
- 변경 파일 요약, 새 마이그레이션 번호(프로덕션 `supabase db push`는 사용자가 직접 해야 함을 명시)
- 검증 결과: 통과 항목 / 실패 항목 / 수동 확인 필요 항목
- 문서 갱신 내역
- 커밋 계획: `references/commit-plan.md`대로 `_workspace/<작업>/03_commit_plan.md`를 작성해 함께 보여 준다.
- 마지막 질문: 실행 범위(커밋까지 / main 병합까지 / push까지)

## 6단계: 커밋 (승인 범위까지만)
사용자가 고른 범위까지 `references/commit-plan.md`의 실행 절차를 따른다. 승인 없이 커밋·병합·push하지 않는다. `/feature-commit-merge`는 쓰지 않는다.

## 오류 처리
- 에이전트 호출이 실패하면 한 번 재시도한다. 다시 실패하면 그 단계를 누락으로 보고서에 적고 진행 가능한 단계만 진행한다.
- Docker 미설치, 권한 거부, 사용량 한도처럼 재시도해도 같은 실패는 재시도하지 않고 바로 보고한다.
- implementer가 응답하지 않으면 `SendMessage`로 상태를 묻고, 그래도 안 되면 새 implementer를 띄워 요약 파일과 실패 보고를 프롬프트로 넘긴다.
- verifier가 실행하지 못한 검사를 메인이 추측으로 "통과" 처리하지 않는다.

## 데이터 전달
| 파일 | 작성자 | 읽는 쪽 |
| --- | --- | --- |
| `_workspace/<작업>/01_implementer_summary.md` | implementer | verifier, 메인 |
| `_workspace/<작업>/02_verifier_report.md` | verifier | implementer(수정 시), 메인 |
| `_workspace/<작업>/03_commit_plan.md` | 메인 | 사용자(승인), 메인(6단계 실행) |

RLS 확인 방법: `references/rls-check.md`. 커밋 규칙: `references/commit-plan.md`.

## 테스트 시나리오
- **정상 흐름:** "주별 모아보기 엑셀 내보내기 구현해줘" → 1단계에서 `docs/screens/weekly-review.md` 확인 → implementer가 Route Handler·`lib/xlsx` 함수·테스트 작성(마이그레이션 없음) → verifier가 정적 검사 통과, RLS "해당 없음", 화면은 로그인 때문에 "수동 확인 필요" → 5단계에서 커밋 계획(`feat:` 1개, 브랜치 `feat/weekly-overview-export`)과 실행 범위 질문 → "main 병합까지" 선택 시 커밋 후 ff 병합, push는 하지 않음.
- **오류 흐름:** 마이그레이션을 추가했는데 교사 계정으로 조회가 0건 → verifier `결과: 실패 1건`(기대 n건 vs 실제 0건) → implementer에 SendMessage로 정책 수정 → 재검증 통과 → 보고. 2회 후에도 실패면 실패 내역과 함께 멈춘다.
- **환경 오류:** Docker가 꺼져 `supabase start` 실패 → RLS 검사 "실행 불가"로 보고, 정적 검사·나머지는 계속, 최종 보고에 누락 명시.
