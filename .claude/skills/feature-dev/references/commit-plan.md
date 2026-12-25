# 커밋 계획 규칙

feature-dev는 `/feature-commit-merge`를 쓰지 않고 이 규칙으로 직접 커밋한다. 메인(오케스트레이터)이 `git status`·`git diff`를 보고 계획을 세우고, 사용자 승인 범위까지만 실행한다.

## 1. 계획 작성 → `_workspace/<작업>/03_commit_plan.md`

```markdown
브랜치: feat/<짧은-영문-요약>
## 커밋 1: feat: <한국어 한 줄 요약>
- 파일 목록
## 제외
- <파일> — <이유>
## 배포 후 할 일
- 새 마이그레이션 00NN → 프로덕션 `supabase db push` 필요 (사용자 직접)
```

## 2. 묶는 규칙
- **기능 1개 = 커밋 1개가 기본이다.** 마이그레이션, `lib/database.types.ts`, `lib/db`, `app/actions`, 화면, 테스트, 그 기능 때문에 고친 문서(`CLAUDE.md`·`docs/`)를 한 커밋에 넣는다. 이렇게 해야 한 커밋만 되돌려도 스키마·타입·코드가 어긋나지 않는다.
- 이번 기능과 목적이 다른 변경만 분리한다: 작업 중 고친 별개 버그(`fix:`), 기능과 무관한 문서 정리(`docs:`), 설정·의존성(`chore:`).
- 메시지: Conventional Commits 접두사(`feat:` `fix:` `refactor:` `docs:` `chore:` `test:`) + 한국어 한 줄 요약. 필요하면 본문에 이유를 쓴다. 마지막 줄에 세션이 지정한 Co-Authored-By를 붙인다.
- **항상 제외:** `.env*`(`.env.example` 제외), `supabase/.temp`, `_workspace*`, `supabase/snippets/`, `.claude/launch.json`, 작업 시작 전부터 있던 무관한 변경(implementer 요약의 "범위 밖 변경" 참고). 키·비밀값이 보이면 커밋하지 말고 보고한다.

## 3. 승인 범위
보고 끝에 실행 범위를 묻는다. 사용자가 고른 단계까지만 실행한다.
1. **커밋까지** — 작업 브랜치에 커밋
2. **main 병합까지** — 1 + main에 병합
3. **push까지** — 2 + `git push origin main` (Vercel 자동 배포가 시작됨을 함께 알린다)

## 4. 실행
1. 사전 점검: 병합·리베이스 진행 중, 충돌, detached HEAD면 멈추고 보고한다.
2. `main`에 있으면 `git switch -c <브랜치>`. 이미 작업 브랜치면 그대로 쓴다.
3. 그룹마다 `git add <경로들>` → `git commit`. `git add -A`·`git add .`는 쓰지 않는다(제외 파일이 섞이는 것을 막기 위해).
4. 병합: `git switch main` → (원격이 있으면) `git pull --ff-only origin main` → `git merge --ff-only <브랜치>` → 성공하면 `git branch -d <브랜치>`. fast-forward가 안 되면 멈추고 보고한다. 커밋은 작업 브랜치에 남는다.
5. push: `git push origin main`. 거부되면 재시도·우회하지 말고 오류를 그대로 보고한다.
6. `--force`, `reset`, `rebase`는 사용자가 명시적으로 요청할 때만 한다.

## 5. 결과 보고
`git log --oneline -n <커밋 수+1>`, 병합·push 여부, 남은 미커밋 파일, 배포 후 할 일.
