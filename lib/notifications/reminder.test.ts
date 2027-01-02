import { describe, expect, it, vi } from 'vitest';
import { thisWeekSundayInKST } from '@/lib/date';
import { buildReminders, type ReminderData } from '@/lib/notifications/reminder';

const WEEK = '2026-12-20';

// 부서 d: 1반(학생 s1·s2)·2반(s3), 교사 t는 두 반 담당. 출석·총평이 모두 입력된 상태에서 시작한다.
function complete(): ReminderData {
  return {
    departments: [{ id: 'd', is_active: true, reminder_include_review: true }],
    members: [{ department_id: 'd', teacher_id: 't', role: 'teacher', is_active: true, teachers: { is_active: true } }],
    classes: [
      { id: 'c2', name: '2반', department_id: 'd', is_active: true },
      { id: 'c1', name: '1반', department_id: 'd', is_active: true },
    ],
    teacherClasses: [
      { teacher_id: 't', class_id: 'c1' },
      { teacher_id: 't', class_id: 'c2' },
    ],
    students: [
      { id: 's1', class_id: 'c1', enrolled_date: '2026-01-01', is_active: true },
      { id: 's2', class_id: 'c1', enrolled_date: '2026-01-01', is_active: true },
      { id: 's3', class_id: 'c2', enrolled_date: '2026-01-01', is_active: true },
    ],
    attendance: [{ student_id: 's1' }, { student_id: 's2' }, { student_id: 's3' }],
    reviews: [
      { class_id: 'c1', body: '총평' },
      { class_id: 'c2', body: '총평' },
    ],
  };
}

const bodies = (data: ReminderData) => buildReminders(data, WEEK).map((r) => r.body);

describe('미입력 판정', () => {
  it('모두 입력했으면 보내지 않는다', () => {
    expect(bodies(complete())).toEqual([]);
  });

  it('한 명만 비어 있어도 미입력이다', () => {
    const data = complete();
    data.attendance = [{ student_id: 's1' }, { student_id: 's3' }];
    expect(buildReminders(data, WEEK)).toEqual([{ teacherId: 't', dedupeKey: `d:${WEEK}`, body: '1반 출석' }]);
  });

  it('총평 행이 없거나 공백이면 미입력이고, 반 이름순으로 합친다', () => {
    const data = complete();
    data.attendance = [{ student_id: 's3' }];
    data.reviews = [{ class_id: 'c2', body: ' \n ' }];
    expect(bodies(data)).toEqual(['1반 출석·총평, 2반 총평']);
  });

  it('총평 포함을 끈 부서는 출석만 본다', () => {
    const data = complete();
    data.departments[0].reminder_include_review = false;
    data.reviews = [];
    expect(bodies(data)).toEqual([]);

    data.attendance = [];
    expect(bodies(data)).toEqual(['1반 출석, 2반 출석']);
  });

  it('그 주 일요일 뒤에 등록했거나 비활성인 학생은 보지 않는다', () => {
    const data = complete();
    data.students.push(
      { id: 'late', class_id: 'c1', enrolled_date: '2026-12-21', is_active: true },
      { id: 'left', class_id: 'c1', enrolled_date: '2026-01-01', is_active: false }
    );
    expect(bodies(data)).toEqual([]);

    data.students.push({ id: 'new', class_id: 'c1', enrolled_date: WEEK, is_active: true });
    expect(bodies(data)).toEqual(['1반 출석']);
  });

  it('활성 학생이 없는 반과 비활성 반은 총평이 없어도 보지 않는다', () => {
    const data = complete();
    data.reviews = [];
    data.students = data.students.filter((s) => s.class_id !== 'c1');
    data.classes[0].is_active = false;
    expect(bodies(data)).toEqual([]);
  });
});

describe('받는 사람', () => {
  function unfinished(): ReminderData {
    return { ...complete(), attendance: [], reviews: [] };
  }

  it.each([
    ['관리자', { role: 'admin' }],
    ['교역자', { role: 'pastor' }],
    ['비활성 소속', { is_active: false }],
    ['차단 계정', { teachers: { is_active: false } }],
    ['로그인 전 사전 등록', { teacher_id: null, teachers: null }],
    ['다른 부서 소속', { department_id: 'other' }],
  ])('%s은 제외', (_, patch) => {
    const data = unfinished();
    Object.assign(data.members[0], patch);
    expect(buildReminders(data, WEEK)).toEqual([]);
  });

  it('비활성 부서는 제외', () => {
    const data = unfinished();
    data.departments[0].is_active = false;
    expect(buildReminders(data, WEEK)).toEqual([]);
  });

  it('담당 반만 알리고, 담당 반이 없는 교사에게는 보내지 않는다', () => {
    const data = unfinished();
    data.members.push({ ...data.members[0], teacher_id: 'none' });
    data.teacherClasses = [{ teacher_id: 't', class_id: 'c2' }];
    expect(buildReminders(data, WEEK)).toEqual([{ teacherId: 't', dedupeKey: `d:${WEEK}`, body: '2반 출석·총평' }]);
  });

  it('겸임 교사는 부서별로 한 건씩 받는다', () => {
    const data = unfinished();
    data.departments.push({ id: 'e', is_active: true, reminder_include_review: false });
    data.members.push({ ...data.members[0], department_id: 'e' });
    data.classes.push({ id: 'x', name: '사랑반', department_id: 'e', is_active: true });
    data.teacherClasses.push({ teacher_id: 't', class_id: 'x' });
    data.students.push({ id: 's4', class_id: 'x', enrolled_date: '2026-01-01', is_active: true });

    expect(buildReminders(data, WEEK).map((r) => [r.dedupeKey, r.body])).toEqual([
      [`d:${WEEK}`, '1반 출석·총평, 2반 출석·총평'],
      [`e:${WEEK}`, '사랑반 출석'],
    ]);
  });
});

it.each([
  ['발송 시각(일요일 12시 KST)', '2026-12-20T03:00:00Z', WEEK],
  ['토요일 23:59 KST', '2026-12-26T14:59:00Z', WEEK],
  ['다음 일요일 0시 KST(UTC로는 토요일)', '2026-12-26T15:00:00Z', '2026-12-27'],
])('주 경계는 KST 기준: %s', (_, now, expected) => {
  vi.useFakeTimers({ now: new Date(now) });
  expect(thisWeekSundayInKST()).toBe(expected);
  vi.useRealTimers();
});
