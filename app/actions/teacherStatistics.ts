'use server';

import { requireTeacher } from '@/lib/auth';
import { isValidMonth, todayInKST } from '@/lib/date';
import type { StatusCounts } from '@/lib/db/statistics';
import { listAttendanceTeachers } from '@/lib/db/teacherAttendance';
import {
  getTeacherStatisticsResult,
  listTeacherAttendanceHistory,
  listTeacherAttendanceYears,
  type TeacherHistoryRow,
  type TeacherStatisticsResult,
} from '@/lib/db/teacherStatistics';
import { isUuid } from '@/lib/masterValidation';
import type { TermPreset } from '@/lib/terms';

export type { TeacherStatisticsResult } from '@/lib/db/teacherStatistics';

// 교사 출석 조회는 현재 부서의 활성 소속 전원(교사·관리자·교역자)에게 열려 있다. RLS도 같은 조건이다.
export async function getTeacherStatistics(params: { month: string }): Promise<TeacherStatisticsResult> {
  const user = await requireTeacher();
  if (typeof params.month !== 'string' || !isValidMonth(params.month)) throw new Error('잘못된 통계 조회 조건입니다.');
  return getTeacherStatisticsResult(params.month, user.department.id);
}

export type TeacherDetailResult = {
  teacher: { name: string; classNames: string[]; isPending: boolean };
  availableYears: number[]; // 기록이 있는 연도(내림차순). 기록이 없으면 올해 하나
  history: TeacherHistoryRow[];
  summary: StatusCounts;
  showLateButton: boolean;
  termPreset: TermPreset;
};

// year 생략 시 최신 기록 연도. 현재 부서의 출석 대상 명단에 없는 id(다른 부서·비활성·역할 변경 포함)는 null이다.
export async function getTeacherDetail(params: { memberId: string; year?: number }): Promise<TeacherDetailResult | null> {
  const user = await requireTeacher();
  if (!isUuid(params.memberId)) return null;
  if (params.year !== undefined && !(Number.isInteger(params.year) && params.year >= 1900 && params.year <= 9999)) {
    throw new Error('잘못된 연도입니다.');
  }

  const memberId = params.memberId.toLowerCase();
  const teacher = (await listAttendanceTeachers(user.department.id)).find((t) => t.memberId === memberId);
  if (!teacher) return null;

  const recordedYears = await listTeacherAttendanceYears(memberId);
  const availableYears = recordedYears.length > 0 ? recordedYears : [Number(todayInKST().slice(0, 4))];
  const history = await listTeacherAttendanceHistory(memberId, params.year ?? availableYears[0]);

  const summary: StatusCounts = { 출석: 0, 지각: 0, 결석: 0, 공예배: 0 };
  for (const row of history) summary[row.status] += 1;

  return {
    teacher: { name: teacher.name, classNames: teacher.classNames, isPending: teacher.isPending },
    availableYears,
    history,
    summary,
    showLateButton: user.department.showLateButton,
    termPreset: user.department.termPreset,
  };
}
