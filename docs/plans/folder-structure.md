# 폴더 구조 정리 계획

동작과 URL은 바꾸지 않는다. 파일 삭제·이동과 그에 따른 import·문서 경로 수정만 한다.

## 1. 삭제

| 파일 | 근거 |
| --- | --- |
| `public/{file,globe,next,vercel,window}.svg` | 저장소 안에서 참조하는 곳이 없음 |
| `lib/supabase/client.ts` | import하는 곳이 없음 |

## 2. components/ 이동

| 대상 폴더 | 파일 |
| --- | --- |
| `components/auth/` | `AuthForms`, `LoginButton`, `DevLoginButtons`, `SignOutButton` |
| `components/layout/` | `AppHeader`, `DepartmentPicker` |
| `components/shared/` | `attendance/Sheet`, `attendance/ClassPicker`, `attendance/AttendanceStatusRow`, `settings/ui` |

`attendance/`, `settings/`, `statistics/`, `student-detail/`, `teacher-detail/`의 나머지 파일은 그대로 둔다.

## 3. lib/ 이동 (테스트 파일도 함께)

| 대상 폴더 | 파일 |
| --- | --- |
| `lib/auth/` | `auth.ts` → `index.ts`, `permissions`, `passwordRules`, `redirect`, `seedAccounts`, `departmentSelection` |
| `lib/statistics/` | `dashboard`, `weeklyOverview`, `statisticsParams`, `weeklyReviewParams` |
| `lib/attendance/` | `attendanceFlushBody`, `attendanceStorage` |

루트에 남기는 것: `actionResult`, `date`, `masterValidation`, `studentAge`, `xlsx`, `database.types`. `db/`, `supabase/`는 유지한다.

파일 이름은 바꾸지 않는다. `@/lib/auth` import는 `index.ts`로 옮겨도 그대로다.

## 4. 경로 수정

- 코드의 `@/...`와 상대 경로 import
- 주석: `lib/seedAccounts.ts`, `supabase/config.toml`
- 문서: `AGENTS.md`(코드 스타일), `docs/auth-setup.md`, `docs/development.md`, `docs/screens/{admin-dashboard,attendance-input,master-management,multi-department,statistics}.md`, `docs/status.md`
- `docs/plans/`의 과거 계획은 기록이므로 고치지 않는다.

## 5. 검증

- `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`
- 옛 경로가 남았는지 `git grep`으로 확인
- 화면·RLS 검증은 하지 않는다(동작 변경 없음)

## 6. 작업 위치와 커밋

- main 체크아웃에서 바로 작업한다(브랜치를 만들지 않음).
- 기존 worktree 3개(`feat/attendance-export`, `feat/student-import`, `feat/teacher-statistics`)에 병합 전 작업이 있으면 경로 이동과 충돌할 수 있다(병합 여부 미확인).
- 커밋 계획: `refactor: 미사용 파일 삭제`, `refactor: components와 lib를 기능별 폴더로 정리`
