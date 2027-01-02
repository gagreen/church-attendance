import { describe, expect, it } from 'vitest';
import { parseAttendanceFlushBody } from './attendanceFlushBody';

describe('parseAttendanceFlushBody', () => {
  it('학생 본문을 그대로 파싱한다', () => {
    const body = {
      kind: 'student',
      mode: 'hidden',
      requestId: 'r1',
      date: '2026-09-27',
      entries: [{ studentId: 's1', classId: 'c1', status: '출석', comment: null, version: '2026-09-27T01:02:03.456789+00:00', predecessors: ['r0'] }],
    };
    expect(parseAttendanceFlushBody(body)).toEqual(body);
  });

  it('교사 본문을 파싱한다', () => {
    const body = {
      kind: 'teacher',
      date: '2026-09-27',
      entries: [{ memberId: 'm1', status: '결석', comment: '감기' }],
    };
    // 배포 전에 열어 둔 화면의 본문(mode·version 없음)도 받는다.
    expect(parseAttendanceFlushBody(body)).toEqual({
      kind: 'teacher',
      mode: 'final',
      requestId: expect.any(String),
      date: '2026-09-27',
      entries: [{ memberId: 'm1', status: '결석', comment: '감기', version: null, predecessors: [] }],
    });
  });

  it('요청 id의 모양이 틀리면 null', () => {
    const entry = { memberId: 'm1', status: '출석', comment: null };
    for (const predecessors of ['r0', [null], [''], [1]]) {
      expect(parseAttendanceFlushBody({ kind: 'teacher', date: '2026-09-27', entries: [{ ...entry, predecessors }] })).toBeNull();
    }
    expect(parseAttendanceFlushBody({ kind: 'teacher', requestId: 1, date: '2026-09-27', entries: [entry] })).toBeNull();
  });

  it('알 수 없는 mode나 시각 형식이 아닌 version이면 null', () => {
    const entry = { memberId: 'm1', status: '출석', comment: null };
    const body = { kind: 'teacher', date: '2026-09-27', entries: [entry] };
    expect(parseAttendanceFlushBody({ ...body, mode: 'strict' })).toBeNull();
    expect(parseAttendanceFlushBody({ ...body, entries: [{ ...entry, version: '2026-09-27"),date.gt."' }] })).toBeNull();
  });

  it('교사 엔트리에 memberId가 없거나 비었으면 null', () => {
    const missing = { kind: 'teacher', date: '2026-09-27', entries: [{ status: '출석', comment: null }] };
    const empty = { kind: 'teacher', date: '2026-09-27', entries: [{ memberId: '', status: '출석', comment: null }] };
    expect(parseAttendanceFlushBody(missing)).toBeNull();
    expect(parseAttendanceFlushBody(empty)).toBeNull();
  });

  it('entries가 빈 배열이어도 허용한다', () => {
    expect(parseAttendanceFlushBody({ kind: 'student', date: '2026-09-27', entries: [] })).toEqual({
      kind: 'student',
      mode: 'final',
      requestId: expect.any(String),
      date: '2026-09-27',
      entries: [],
    });
  });

  it('kind가 없거나 알 수 없으면 null', () => {
    expect(parseAttendanceFlushBody({ date: '2026-09-27', entries: [] })).toBeNull();
    expect(parseAttendanceFlushBody({ kind: 'admin', date: '2026-09-27', entries: [] })).toBeNull();
  });

  it('date가 없거나 빈 문자열이면 null', () => {
    expect(parseAttendanceFlushBody({ kind: 'student', entries: [] })).toBeNull();
    expect(parseAttendanceFlushBody({ kind: 'student', date: '', entries: [] })).toBeNull();
  });

  it('entries가 배열이 아니면 null', () => {
    expect(parseAttendanceFlushBody({ kind: 'student', date: '2026-09-27', entries: 'x' })).toBeNull();
  });

  it('학생 엔트리에 classId가 없으면 null', () => {
    const body = {
      kind: 'student',
      date: '2026-09-27',
      entries: [{ studentId: 's1', status: '출석', comment: null }],
    };
    expect(parseAttendanceFlushBody(body)).toBeNull();
  });

  it('허용되지 않은 status면 null', () => {
    const body = {
      kind: 'teacher',
      date: '2026-09-27',
      entries: [{ memberId: 'm1', status: '조퇴', comment: null }],
    };
    expect(parseAttendanceFlushBody(body)).toBeNull();
  });

  it('comment가 undefined(필드 누락)면 null — null 또는 문자열만 허용', () => {
    const body = {
      kind: 'teacher',
      date: '2026-09-27',
      entries: [{ memberId: 'm1', status: '출석' }],
    };
    expect(parseAttendanceFlushBody(body)).toBeNull();
  });

  it('body가 null/배열/원시값이면 null', () => {
    expect(parseAttendanceFlushBody(null)).toBeNull();
    expect(parseAttendanceFlushBody([])).toBeNull();
    expect(parseAttendanceFlushBody('x')).toBeNull();
    expect(parseAttendanceFlushBody(undefined)).toBeNull();
  });
});
