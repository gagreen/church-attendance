import { describe, expect, it } from 'vitest';
import { mergeTeacherAttendance, type AttendanceTeacher } from './teacherAttendance';

const teachers: AttendanceTeacher[] = [
  { memberId: 'm1', name: '김선생', classNames: ['중등부', '초등2부'], isPending: false },
  { memberId: 'm2', name: '로그인전', classNames: [], isPending: true },
  { memberId: 'm3', name: '박선생', classNames: [], isPending: false },
];

describe('mergeTeacherAttendance', () => {
  it('기록이 있는 교사는 상태·코멘트를 붙이고 없으면 미체크(null)로 둔다', () => {
    const rows = mergeTeacherAttendance(teachers, [{ memberId: 'm1', status: '지각', comment: '차가 막힘', version: 'v1' }]);
    expect(rows[0]).toEqual({
      memberId: 'm1',
      teacherName: '김선생',
      classNames: ['중등부', '초등2부'],
      isPending: false,
      status: '지각',
      comment: '차가 막힘',
      version: 'v1',
    });
    expect(rows[2].status).toBeNull();
  });

  it('로그인 전 교사도 같은 방식으로 병합되고 isPending이 true다', () => {
    const rows = mergeTeacherAttendance(teachers, [{ memberId: 'm2', status: '출석', comment: null, version: 'v1' }]);
    expect(rows[1]).toMatchObject({ memberId: 'm2', isPending: true, status: '출석' });
  });

  it('명단 순서를 유지하고 명단에 없는 대상의 기록은 무시한다', () => {
    const rows = mergeTeacherAttendance(teachers, [
      { memberId: 'gone', status: '출석', comment: null, version: 'v1' },
      { memberId: 'm3', status: '결석', comment: null, version: 'v1' },
    ]);
    expect(rows.map((r) => r.memberId)).toEqual(['m1', 'm2', 'm3']);
    expect(rows[2].status).toBe('결석');
  });
});
