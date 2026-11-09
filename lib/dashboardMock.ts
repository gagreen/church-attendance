// shortcut: 화면 먼저 그리기용 가짜 추세 데이터. 0011 attendance_trend가 생기면 lib/db/dashboard.ts 조회로 바꾸고 이 파일을 지운다.
import type { ClassStatRow } from '@/lib/db/statistics';
import { recentMonths, recentSundays, type DashboardData, type TrendPoint } from '@/lib/dashboard';

// 결정적인 값(같은 입력 → 같은 그림)이라 새로고침해도 그래프가 흔들리지 않는다.
function fake(bucket: string, i: number, students: number): TrendPoint {
  if (i === 3) return { bucket, presentPeople: 0, activeStudents: students, recordedCount: 0, presentRate: null }; // "기록 없음" 칸 예시
  const recorded = students - (i % 4 === 0 ? 2 : 0);
  const present = Math.max(0, recorded - ((i * 7) % 5));
  return {
    bucket,
    presentPeople: present,
    activeStudents: students,
    recordedCount: recorded,
    presentRate: Math.round((100 * present) / recorded),
  };
}

export function buildMockDashboardData(today: string, month: string, classes: ClassStatRow[]): DashboardData {
  const students = 20;
  const weekly = recentSundays(today).map((b, i) => fake(b, i, students));
  return {
    asOf: weekly.at(-1)!.bucket,
    weekly,
    monthly: recentMonths(month).map((b, i) => ({ ...fake(b, i + 1, students * 4), bucket: b })),
    thisWeekByClass: classes.map((c, i) => ({
      classId: c.classId,
      className: c.className,
      recordedCount: i === classes.length - 1 ? 0 : 3,
      activeStudents: 3,
    })),
    classes, // 반별 비교는 이미 조회한 실제 월간 통계(class_month_stats)를 그대로 쓴다.
  };
}
