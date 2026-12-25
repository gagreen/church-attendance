# 교사 출석 통계 · 엑셀 · 이력 화면 계획 (#10)

상태: **검토 대기** — 승인 전에는 소스코드를 만들거나 고치지 않는다.

## 1. 범위

- 통계(`/statistics`)에 교사 월간 출석률 탭
- 교사 통계 엑셀 내보내기
- 교사별 출석 이력 화면
- 모두 **현재 부서**로 한정

범위 밖: 연속 결석 강조, 대시보드의 교사 추세, 교사 출석 원본 엑셀, 주별 모아보기 연동.

## 2. 결정이 필요한 것

각 항목의 1번이 추천안이다.

### A. 이력 화면 구성

1. **(추천) 별도 화면 `/teachers/[memberId]`, 읽기 전용.** 교사 통계 탭에서 이름을 눌러 들어간다. 연도 선택, 연간 합계, 날짜 내림차순의 날짜·상태·코멘트를 보여준다. 학생 상세와 같은 흐름이고, 수정은 지금처럼 출석 입력 `교사` 탭에서 날짜를 골라서 한다.
2. 별도 화면, 수정 가능. 학생 상세처럼 상태·코멘트를 바로 고친다. 편하지만 저장 Action과 낙관적 UI·롤백 코드가 추가된다.
3. 화면 없이 통계 탭에서 행을 펼쳐 표시. 라우트는 없지만 연간 기록이 길어지면 보기 어렵고 링크 공유가 안 된다.

출석 입력 `교사` 탭의 이름은 지금처럼 눌러도 이동하지 않는다.

### B. 통계 위치

1. **(추천) 통계에 `교사` 서브 탭 추가** (`대시보드 | 주별 | 월별 | 교사`, `?view=teacher`).
2. `월별` 탭 아래에 교사 섹션 추가. 반 선택기와 섞여 헷갈린다.

### C. 엑셀

1. **(추천) `교사` 탭의 버튼으로 교사 전용 파일** (선택한 월, `교사 통계` 시트 1개). 학생 엑셀 코드를 고치지 않아 #9·#11과 충돌이 적다.
2. 월별 통계 엑셀에 교사 시트 추가 (반 선택이 `전체`일 때).

### D. 열람 권한

1. **(추천) 그 부서 활성 소속 전원** (교사·관리자·목사님). 이미 `교사` 입력 탭에서 코멘트까지 볼 수 있고 RLS도 그렇게 되어 있다.
2. 관리자·목사님만. 화면·Action·RLS를 따로 제한해야 한다.

## 3. 집계 기준 (추천안대로 진행)

- 출석률은 학생과 동일: (출석+지각+공예배) / 저장된 기록 수. 기록이 0건이면 `기록 없음`(엑셀 `-`).
- 대상은 입력 화면과 같은 **현재 활성 교사 소속**(사전 등록 포함). 비활성화·역할 변경된 사람의 과거 기록은 통계·엑셀·이력에 나오지 않는다(DB에는 남는다). 학생별 통계가 활성 학생만 보여주는 것과 같다.
- 요약 한 줄: 부서 전체 출석률과 `기록 N/M` (M = 교사 수 × 그 달 일요일 수).

## 4. 구현

### DB — `supabase/migrations/0015_teacher_statistics.sql`

`teacher_month_stats(p_month date, p_department_id uuid)` 함수 1개만 추가한다. 테이블·정책 변경은 없다.

- `security invoker` — 기존 `teacher_attendance` RLS를 그대로 적용
- `private.member_dept(member_id) = p_department_id`, `private.is_attendance_member(member_id)`로 부서·대상 한정
- 교사별 행 + 부서 합계 행(`member_id` null, `grouping sets`) 반환. 출석률은 DB에서 계산
- 이름·담당 반은 기존 `list_attendance_teachers`로 가져와 앱에서 합친다 (기록 없는 교사도 표시)
- 이력은 기존 테이블 조회로 충분해 함수가 필요 없다
- `anon` 실행 권한 회수

### 앱

| 파일 | 내용 |
| --- | --- |
| `lib/db/teacherStatistics.ts` (신규) + `.test.ts` | 월 통계 조회, 명단 병합(순수 함수), 연도별 이력 조회 |
| `app/actions/teacherStatistics.ts` (신규) | 월·연도·id 검증, 현재 부서 한정. 명단에 없는 id는 404 |
| `components/statistics/TeacherStatisticsScreen.tsx` (신규) | 월 이동, 요약, 교사 목록, 엑셀 버튼 |
| `components/statistics/StatisticsScreen.tsx`, `app/statistics/page.tsx` | `교사` 탭 연결 |
| `app/teachers/[id]/page.tsx`, `components/teacher-detail/TeacherDetailScreen.tsx` (신규) | 이력 화면 |
| `app/statistics/export/teachers/route.ts` (신규) | 엑셀 다운로드 |
| `lib/xlsx.ts`, `lib/xlsx.test.ts` | `buildTeacherStatisticsWorkbook`과 테스트를 **끝에 추가만** |
| `lib/date.ts`, `lib/date.test.ts` | 그 달 일요일 수 함수 |
| `lib/database.types.ts` | 로컬 DB에서 재생성 |
| `supabase/tests/rls.test.sql` | 끝에 케이스 추가, `plan(178)` 숫자 갱신 |

### 문서

`docs/screens/teacher-attendance.md`, `statistics.md`, `docs/data-model-guide.md`는 함께 갱신한다. `CLAUDE.md`는 구현 현황 줄만 최소로 추가·수정한다.

## 5. 검증

- `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`
  - `build`는 `.env.production`을 읽는데 복사하지 않으므로, 로컬 값으로 도는지 확인하고 안 되면 "확인하지 못함"으로 보고한다.
- 개발 서버 `npm run dev -- -p 3002`. `.env.development`만 기본 체크아웃에서 복사한다.
- 관리자·교사·목사님·다른 부서 계정으로 조회 범위, 엑셀, 이력, 모바일 폭 확인
- 구글 로그인이 아닌 개발용 테스트 계정 버튼을 사용한다.

## 6. 공유 로컬 DB 주의

**확인됨**: 모든 worktree의 `project_id`가 `drive_attendance_1`이고 Docker 컨테이너도 한 벌이라 로컬 DB를 공유한다. 현재 `0001`~`0013`이 적용되어 있다.

- `0015` 적용은 `supabase migration up --local`(미적용분만, 데이터 유지). 공유 DB를 바꾸므로 **실행 전에 확인받는다.** 적용 후 다른 worktree에서 같은 명령을 쓰면 "로컬에 없는 마이그레이션" 오류가 날 수 있다(추측).
- `supabase db reset`, `supabase test db`도 실행 전에 확인받는다. 이 worktree에서 reset하면 다른 worktree가 적용한 마이그레이션이 사라진다.
- 타입 재생성 시 다른 작업의 객체가 섞이면 해당 부분은 넣지 않고 알린다.

## 7. 배포 시 (이 작업에서는 하지 않음)

프로덕션에는 `0012`·`0013`에 이어 `0015`도 적용해야 한다(#15).
