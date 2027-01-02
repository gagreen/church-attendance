import { describe, expect, it } from 'vitest';
import { contactBatches, sortStudents } from './students';

describe('sortStudents', () => {
  it('ageRank 내림차순(높은 학년이 위)으로 정렬한다', () => {
    const result = sortStudents([
      { name: 'A', ageRank: 7 },
      { name: 'B', ageRank: 12 },
      { name: 'C', ageRank: 9 },
    ]);
    expect(result.map((s) => s.ageRank)).toEqual([12, 9, 7]);
  });

  it('같은 rank 안에서는 이름 가나다순', () => {
    const result = sortStudents([
      { name: '박지훈', ageRank: 7 },
      { name: '김민수', ageRank: 7 },
    ]);
    expect(result.map((s) => s.name)).toEqual(['김민수', '박지훈']);
  });

  it('rank가 null인 학생(미지정)은 맨 아래, 미취학(0 이하)보다도 아래', () => {
    const result = sortStudents([
      { name: '최하은', ageRank: null },
      { name: '이서연', ageRank: 11 },
      { name: '박유아', ageRank: -1 },
    ]);
    expect(result.map((s) => s.name)).toEqual(['이서연', '박유아', '최하은']);
  });

  it('원본 배열을 변경하지 않는다', () => {
    const input = [
      { name: 'B', ageRank: 7 },
      { name: 'A', ageRank: 12 },
    ];
    const copy = [...input];
    sortStudents(input);
    expect(input).toEqual(copy);
  });
});

describe('contactBatches', () => {
  const contacts = [
    { studentId: 'a', phone: '010', guardianPhone: null },
    { studentId: 'b', phone: null, guardianPhone: null },
    { studentId: 'c', phone: '011', guardianPhone: '012' },
  ];

  it('keepBlank면 값이 있는 컬럼만 보낸다', () => {
    expect(contactBatches(contacts, true)).toEqual([
      [
        { student_id: 'a', phone: '010' },
        { student_id: 'c', phone: '011' },
      ],
      [{ student_id: 'c', guardian_phone: '012' }],
    ]);
    expect(contactBatches([contacts[1]], true)).toEqual([]);
  });

  it('keepBlank가 아니면 빈 값도 null로 보낸다', () => {
    expect(contactBatches([contacts[0]], false)).toEqual([[{ student_id: 'a', phone: '010', guardian_phone: null }]]);
  });
});
