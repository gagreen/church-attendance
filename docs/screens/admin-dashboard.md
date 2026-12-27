# 화면 설계 — 통계 대시보드

- as-is: 통계(`/statistics`)는 `주별`(반별 출석·코멘트·총평 모아보기)과 `월별`(반별·학생별 월간 출석률 표) 두 탭이다. 둘 다 "한 시점"의 숫자만 보여주고, 시간에 따른 변화(추세)는 볼 수 없다.
- to-be: 통계 화면에 **`대시보드` 탭을 추가**해 출석률·출석인원의 요약 카드, 주별·월별 추세, 반별 비교를 한 화면에서 본다. 별도 라우트는 만들지 않는다. 기존 `주별`·`월별` 탭의 동작은 바뀌지 않는다.
- 상태: **구현 완료** (2026-12-17). 마이그레이션 `0011_dashboard_functions.sql`.

- 추세와 합계는 활성 반만 집계한다. 목장 재편성 전 기간은 지난 목장이 빠져 사실상 비어 보인다 — [multi-department.md](multi-department.md#청년부).

## 확정된 결정 (2026-11-09)

| 항목 | 결정 |
| --- | --- |
| 위치 | 새 라우트(`/dashboard`)가 아니라 `/statistics`의 서브 탭: `대시보드 \| 주별 \| 월별`. URL은 `/statistics?view=dashboard`. |
| 대상 | 모든 역할(관리자·교사·목사님)이 보고, 모두에게 `대시보드`가 기본 탭이다. 집계 함수가 `security invoker`라 반 범위는 RLS를 따른다 — `teachers_can_view_all`이 꺼진 부서의 교사는 담당 반만 집계된다. |
| 레이아웃 | **PC 우선**으로 설계한다. 넓은 화면의 그리드 배치가 기준이고, 모바일(폭 < 1024px)에서는 같은 블록을 한 열로 쌓는다. 모바일에서도 가로 스크롤 없이 모든 정보가 보여야 한다. |
| 출석률 정의 | [statistics.md](statistics.md#출석률-정의-중요--반드시-이-정의를-그대로-구현할-것)의 정의를 그대로 쓴다. 분자는 출석+지각+공예배, 분모는 실제로 기록된 수이고, 미체크는 제외한다. 기록이 0건이면 `null`("기록 없음")이다. |
| 출석인원 | 그 주일에 `출석`·`지각`·`공예배`로 기록된 학생 수(출석률의 분자와 같음). `attendance`는 `(date, student_id)` unique라 행 수가 곧 사람 수다. |
| 그래프 | 차트 라이브러리를 추가하지 않는다. Tailwind로 막대 높이·너비를 `%`로 그린다. 반 6개, 막대 12개 규모라 충분하고 번들도 늘지 않는다. |
| 기간 | 고정값: 주별은 최근 12주, 월별은 최근 12개월, 기준일은 오늘(KST). 기간 선택 UI는 두지 않는다(범위 밖). |

## 레이아웃

### PC (≥ 1024px, 기준 디자인)

통계 화면 전체(서브 탭·각 탭 본문·헤더)의 컨테이너를 `max-w-3xl`에서 `lg:max-w-6xl`로 넓힌다. `주별`·`월별` 탭은 넓어진 폭에서도 기존 한 열 배치를 그대로 쓰고, 가운데 정렬로 `max-w-3xl`을 유지해도 된다(구현 시 보기 좋은 쪽을 택한다).

```
┌──────────────────────────────────────────────────────────────────────────┐
│ 교회 출석 관리                                       출석  [통계]  설정   │
├──────────────────────────────────────────────────────────────────────────┤
│ [대시보드]  주별  월별                                    기준: 11월 8일  │
├──────────────────────────────────────────────────────────────────────────┤
│ ┌───────────────┐ ┌───────────────┐ ┌───────────────┐ ┌───────────────┐  │
│ │이번 주 출석인원│ │이번 주 출석률  │ │이번 달 출석률  │ │이번 주 입력    │  │
│ │ 17 / 20명     │ │ 85%           │ │ 88%           │ │ 5 / 6반       │  │
│ │ 지난주 대비 +2 │ │ 지난주 대비 +5%p│ │ 지난달 대비 -2%p│ │ 미입력: 고2반  │  │
│ └───────────────┘ └───────────────┘ └───────────────┘ └───────────────┘  │
├──────────────────────────────────────┬───────────────────────────────────┤
│ 주별 추세 (최근 12주)                 │ 월별 추세 (최근 12개월)             │
│  ▆ ▇ ▅ ▇ █ ▆ ▇ ▇ ▅ ▆ ▇ █             │  ▇ ▆ ▇ █ ▇ ▆ ▅ ▇ ▇ █ ▇ ▇           │
│  막대 = 출석인원, 위 숫자 = 출석률     │  막대 = 출석률                      │
│  8/23 ... 11/8                        │  12월 ... 11월                      │
├──────────────────────────────────────┴───────────────────────────────────┤
│ 반별 비교 — 이번 달                                                       │
│ 중1반  ███████████████████░  95%   출석 18 · 지각 1 · 결석 1 · 공예배 0  │
│ 중2반  █████████████████░░░  88%   ...                                    │
│ 고2반  기록 없음                                                          │
└──────────────────────────────────────────────────────────────────────────┘
```

- 요약 카드는 `lg:grid-cols-4`, 추세 두 개는 `lg:grid-cols-2`로 나란히 놓고, 반별 비교는 전체 폭을 쓴다.
- 반별 비교 행을 누르면 `월별` 탭에서 그 반·그 달을 연다(학생별 상세 드릴다운). `월별` 탭이 반·월을 URL로 받지 않으면 탭 전환과 함께 상태를 넘긴다(구현 시 결정).
- 막대에 마우스를 올리면 `title`로 정확한 값(예: `11/8 · 출석인원 17명 · 출석률 85% · 기록 20건`)을 보여준다.

### 모바일 (< 1024px)

```
┌───────────────────────────┐
│ [대시보드]  주별  월별      │
├─────────────┬─────────────┤
│출석인원 17/20│출석률 85%   │  ← 카드 2×2 (grid-cols-2)
│ +2          │ +5%p        │
├─────────────┼─────────────┤
│이번 달 88%   │입력 5/6반   │
├─────────────┴─────────────┤
│ 주별 추세                  │  ← 한 열로 쌓기
│ ▆▇▅▇█▆▇▇▅▆▇█               │
│ 8/23        10/4      11/8│  ← x축 라벨은 처음·가운데·끝만
├───────────────────────────┤
│ 월별 추세                  │
├───────────────────────────┤
│ 반별 비교                  │
│ 중1반 ██████████████ 95%   │
│  출석 18·지각 1·결석 1      │  ← 상태별 건수는 막대 아래 줄로 내림
└───────────────────────────┘
```

- 375px 폭에서 막대 12개(`grid-cols-12`)가 각각 약 24px로 들어간다. 막대 위의 출석률 숫자는 모바일에서 숨기고(`hidden lg:block`), 막대를 탭하면 해당 막대의 값을 차트 아래 한 줄로 보여준다(`title`은 터치에서 동작하지 않으므로).
- 페이지 가로 스크롤 금지. 좌우 여백은 기존 화면과 같은 `px-4`.

## 데이터

### DB 함수 `attendance_trend` (마이그레이션 `0011_dashboard_functions.sql`)

기존 `class_month_stats`처럼 `security invoker`로 만들어 호출자의 RLS가 그대로 적용되고, 반 목록은 `can_access_class(c.id) or is_pastor()`로 거른다. 집계·출석률 계산은 이 함수에서만 하고 앱은 결과를 그리기만 한다(기존 원칙과 동일).

```sql
attendance_trend(p_from date, p_to date, p_unit text)  -- p_unit: 'week' | 'month'
returns table (
  bucket date,            -- week: 그 주의 일요일(date - dow), month: 그 달 1일
  class_id uuid,          -- null이면 접근 가능한 전체 반 합계 행
  class_name text,
  active_students integer,-- 현재 활성 학생 수 (출석인원의 "/20" 분모, 합계 행은 전체 합)
  recorded_count integer,
  present_count integer, late_count integer, absent_count integer, worship_count integer,
  present_people integer, -- 출석 + 지각 + 공예배
  present_rate integer    -- 위 출석률 정의. 기록 0건이면 null
)
```

- `p_from`~`p_to` 사이의 버킷을 `generate_series`로 모두 만든 뒤 left join해, 기록이 없는 주·달도 `recorded_count = 0`, `present_rate = null` 행으로 나온다(추세 그래프에 빈칸이 생기지 않고 "기록 없음"으로 그린다).
- 반별 행과 합계 행을 `group by grouping sets ((bucket), (bucket, class_id))`로 한 번에 돌려준다. 합계 행의 출석률도 DB에서 계산한다(반별 출석률의 평균이 아니라 건수 합으로 계산).
- 집계 기준 반은 `attendance.class_id`(기록 당시 반)이고, `active_students`는 현재 기준이다 — `class_month_stats`의 `expected_slots`와 같은 한계를 가진다.
- 날짜 계산은 세션 시간대와 무관하게 `date` 타입으로만 한다(0006과 같은 이유).
- `revoke ... from public, anon; grant execute ... to authenticated;` — 0006과 동일하게 한다.

### 호출부

- `lib/db/dashboard.ts`: `getDashboardData(today, month)` — `attendance_trend`를 두 번(주 12개, 월 12개) 호출하고(`thisWeekByClass`는 주별 호출의 마지막 주 반별 행에서 뽑는다), 반별 비교는 기존 `listClassStats(이번 달)`을 재사용한다. 세 호출은 `Promise.all`로 묶는다.
- `app/actions/dashboard.ts`: `requireTeacher()` 후 현재 부서 기준으로 `getDashboardData`를 반환한다. 반환 모양(화면에 필요한 값만):

```ts
type TrendPoint = {
  bucket: string;            // YYYY-MM-DD
  presentPeople: number;
  activeStudents: number;
  recordedCount: number;
  presentRate: number | null;
};

type DashboardData = {
  asOf: string;              // 기준일(이번 주 일요일), YYYY-MM-DD
  weekly: TrendPoint[];      // 합계 행, 오래된 순 12개
  monthly: TrendPoint[];     // 합계 행, 오래된 순 12개
  thisWeekByClass: { classId: string; className: string; recordedCount: number; activeStudents: number }[];
  classes: ClassStatRow[];   // 이번 달 반별 비교 (기존 타입 재사용)
};
```

- 요약 카드의 "지난주 대비"·"지난달 대비"는 `weekly`·`monthly`의 마지막 두 점의 차이이고, 한쪽이 `null`이면 표시하지 않는다. "이번 주 입력"은 `thisWeekByClass`에서 `recordedCount > 0`인 반 수다. 이 계산과 12주·12개월 범위 계산(`sundayOfWeek`·`addDays`·`addMonths` 재사용)은 `lib/statistics/dashboard.ts`의 순수 함수로 두고 Vitest를 붙인다.

### 기존 코드 변경

- `app/statistics/page.tsx`: `view`가 `week`·`month`가 아니면 `dashboard`를 연다. 대시보드 데이터는 모든 역할에 대해 서버에서 조회한다.
- `components/statistics/StatisticsScreen.tsx`: `TABS`에 `대시보드`를 추가한다. URL 동기화(`router.replace`)를 3개 탭으로 확장한다.
- `components/statistics/DashboardScreen.tsx`(신규): 카드·추세·반별 비교. 막대 컴포넌트는 이 파일 안에 둔다(다른 화면에서 쓰지 않으면 분리하지 않음).
- `components/layout/AppHeader.tsx`: 통계 화면에서 헤더 폭을 본문과 맞추기 위해 컨테이너 폭을 넓힐 수 있게 한다(예: `wide` prop).
- `lib/database.types.ts`: 0011 적용 후 재생성.

## 검증 ([development.md](../development.md#테스트-방법) 기준)

- `npm test`: `lib/statistics/dashboard.ts`의 범위 계산(연말을 넘는 12개월, 12주), 대비 계산(`null` 포함) 테스트.
- 로컬 `supabase db reset` 후 시드 계정으로 확인:
  - 관리자: 대시보드 탭이 기본으로 열리고, 반별 비교 수치가 `월별` 탭의 같은 달 값과 일치한다.
  - 교사·목사님: 대시보드 탭이 기본으로 열린다. `teachers_can_view_all`을 끈 부서의 교사는 담당 반만 집계된다.
  - 기록이 없는 주가 "기록 없음"으로 그려진다(0%가 아님).
- 브라우저에서 1280px(PC)과 375px(모바일) 두 폭으로 레이아웃과 가로 스크롤 여부를 확인한다. 다크 모드도 확인한다.

## 범위 밖

- 교사 출석 통계(아직 교사 출석의 통계 화면이 없음 — 별도 작업).
- 기간 직접 선택, 학기/연도 단위 집계, 대시보드 엑셀 내보내기.
- 연속 결석 학생 목록 같은 알림성 위젯.

## 멀티 부서 설계와의 관계

[multi-department.md](multi-department.md)가 구현되면 다른 통계 함수와 마찬가지로 `attendance_trend`에도 `p_department_id`를 추가하고 대시보드를 현재 부서로 한정한다. 이 변경은 부서 확대 마이그레이션(`0012_departments.sql`)에 포함한다.
