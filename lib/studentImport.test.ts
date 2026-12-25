import path from 'node:path';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  candidateFromClient,
  listNewClasses,
  parseStudentSheet,
  planImport,
  validateImportRows,
  type ExistingStudent,
  type ImportDepartment,
} from '@/lib/studentImport';

const TODAY = '2026-12-25';
const DEPARTMENTS: ImportDepartment[] = [
  { id: 'd1', name: '초등부', ageDisplay: 'grade', classes: [
    { id: 'c1', name: '사랑반', isActive: true },
    { id: 'c2', name: 'Joy반', isActive: true },
    { id: 'c4', name: 'Old반', isActive: false },
  ] },
  { id: 'd2', name: '청소년부', ageDisplay: 'age', classes: [{ id: 'c3', name: '1반', isActive: true }] },
];
const TEMPLATE = path.resolve(__dirname, '../docs/templates/학생-일괄등록-양식.xlsx');

async function loadTemplate() {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(TEMPLATE);
  return { workbook, sheet: workbook.getWorksheet('학생 명단')! };
}

const ROW = { '부서*': '초등부', '반*': '사랑반', '이름*': '홍길동', '생년월일*': '2015-10-11' };

function makeBook(rows: Record<string, ExcelJS.CellValue>[], headers = [...new Set(rows.flatMap(Object.keys))]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('학생 명단');
  sheet.addRow(headers);
  for (const row of rows) sheet.addRow(headers.map((h) => row[h] ?? null));
  return workbook;
}

function check(...rows: Record<string, ExcelJS.CellValue>[]) {
  return checkWith(false, rows);
}

function checkWith(createClasses: boolean, rows: Record<string, ExcelJS.CellValue>[]) {
  const parsed = parseStudentSheet(makeBook(rows), DEPARTMENTS);
  if (!parsed.ok) throw new Error(parsed.error);
  return validateImportRows(parsed.candidates, DEPARTMENTS, TODAY, createClasses);
}

describe('양식 파일', () => {
  it('예시 행만 있는 원본은 등록할 학생이 없다고 알린다', async () => {
    const { workbook } = await loadTemplate();
    expect(parseStudentSheet(workbook, DEPARTMENTS)).toMatchObject({ ok: false, error: expect.stringContaining('입력된 학생이 없습니다') });
  });

  it('모든 열 제목을 찾아 값을 읽는다', async () => {
    const { workbook, sheet } = await loadTemplate();
    sheet.getCell('C2').value = '홍길동';
    const parsed = parseStudentSheet(workbook, DEPARTMENTS);
    if (!parsed.ok) throw new Error(parsed.error);
    const [checked, ...rest] = validateImportRows(parsed.candidates, DEPARTMENTS, TODAY, false);

    expect(rest).toEqual([]);
    expect(checked.errors).toEqual([]);
    expect(checked.row).toEqual({
      rowNumber: 2,
      name: '홍길동',
      classId: 'c1',
      newClass: null,
      birthDate: '2015-10-11',
      gradeOffset: 1,
      enrolledDate: '2025-11-21',
      note: '땅콩 알레르기 (예시)',
      school: '신당초등학교',
      phone: '010-1234-1234',
      guardianName: '홍상직',
      guardianRelation: '아버지',
      guardianPhone: '010-1234-1234',
      infantBaptism: true,
      catechumen: false,
      baptism: false,
    });
  });

  it('드롭다운의 학년 조정·O/X 값을 전부 받아들인다', async () => {
    const { sheet } = await loadTemplate();
    const options = (cell: string) =>
      String(sheet.getCell(cell).dataValidation.formulae[0]).replaceAll('"', '').split(',');

    const offsets = options('E3');
    const rows = check(...offsets.map((o, i) => ({ ...ROW, '이름*': `학생${i}`, '학년 조정(빠른/유급)': o })));
    expect(rows.map((r) => r.row?.gradeOffset)).toEqual(offsets.map((o) => Number(o.match(/\((.+)\)/)![1])));

    const flags = options('M3');
    expect(flags).toEqual(['O', 'X']);
    expect(check({ ...ROW, 유아세례: flags[0], 학습: flags[1] })[0].row).toMatchObject({
      infantBaptism: true,
      catechumen: false,
      baptism: null,
    });
  });
});

describe('parseStudentSheet', () => {
  it('열 순서가 바뀌어도 제목으로 찾는다', () => {
    const parsed = parseStudentSheet(makeBook([ROW], ['생년월일*', '이름*', '반*', '부서*']), DEPARTMENTS);
    expect(parsed).toMatchObject({ ok: true, candidates: [{ values: { name: '홍길동', classId: 'c1' } }] });
  });

  it('시트나 필수 열이 없으면 파일 오류', () => {
    expect(parseStudentSheet(new ExcelJS.Workbook(), DEPARTMENTS)).toMatchObject({ ok: false });
    expect(parseStudentSheet(makeBook([ROW], ['부서*', '반*', '이름*']), DEPARTMENTS)).toMatchObject({
      ok: false,
      error: expect.stringContaining('생년월일*'),
    });
  });

  it('빈 행·예시 행은 건너뛰고 엑셀 행 번호를 유지한다', () => {
    const rows = check({ ...ROW, '이름*': '김 (예시)' }, { '학년(자동)': '초1' }, { '이름*': '  ' }, ROW);
    expect(rows.map((r) => r.rowNumber)).toEqual([5]);
  });

  it('201명이면 파일 오류', () => {
    const rows = Array.from({ length: 201 }, (_, i) => ({ ...ROW, '이름*': `학생${i}` }));
    expect(parseStudentSheet(makeBook(rows.slice(1)), DEPARTMENTS).ok).toBe(true);
    expect(parseStudentSheet(makeBook(rows), DEPARTMENTS)).toMatchObject({ ok: false });
  });

  it('숫자·서식 있는 글자·수식 결과를 문자열로 읽는다', () => {
    const [{ row }] = check({
      ...ROW,
      '이름*': { richText: [{ text: ' 홍' }, { text: '길동 ' }] },
      학교: { formula: 'A1', result: '서울초' },
      '학생 전화번호': 1012345678,
    });
    expect(row).toMatchObject({ name: '홍길동', school: '서울초', phone: '1012345678' });
  });
});

describe('validateImportRows', () => {
  it('생년월일: 날짜 셀·문자열은 통과, 잘못된 날짜·미래·빈 값은 오류', () => {
    const ok = [new Date('2015-10-11T00:00:00Z'), new Date('2015-10-11T15:00:00Z'), '2015-10-11', TODAY];
    for (const value of ok) expect(check({ ...ROW, '생년월일*': value })[0].errors).toEqual([]);
    expect(check({ ...ROW, '생년월일*': ok[1] })[0].row?.birthDate).toBe('2015-10-11');

    for (const value of ['2015-02-30', '2015.10.11', 20151011, '2026-12-26', null]) {
      expect(check({ ...ROW, '생년월일*': value })[0]).toMatchObject({ row: null, errors: [expect.stringContaining('생년월일')] });
    }
  });

  it('반 이름은 공백·대소문자를 무시하고 그 부서 안에서만 찾는다', () => {
    expect(check({ ...ROW, '반*': ' joy반 ' })[0].row?.classId).toBe('c2');
    expect(check({ ...ROW, '반*': '1반' })[0].errors).toEqual(['없는 반 "1반"']);
    expect(check({ ...ROW, '부서*': '유치부' })[0].errors).toEqual(['없거나 관리 권한이 없는 부서 "유치부"']);
  });

  it('잘못된 학년 조정·O/X·이름 길이·등록일을 한 행에 모두 보고한다', () => {
    const [{ row, errors }] = check({
      ...ROW,
      '이름*': '가'.repeat(51),
      '학년 조정(빠른/유급)': '+1',
      유아세례: '예',
      등록일: '어제',
    });
    expect(row).toBeNull();
    expect(errors).toHaveLength(4);
  });

  it('선택 항목이 비면 null', () => {
    expect(check(ROW)[0].row).toMatchObject({ gradeOffset: null, enrolledDate: null, note: null, school: null, baptism: null });
  });

  it('파일 안 중복은 다른 오류가 있는 행까지 포함해 모두 오류', () => {
    const rows = check(ROW, { ...ROW, '반*': '없는반' }, { ...ROW, '생년월일*': '2015-10-12' });
    expect(rows.map((r) => r.row === null)).toEqual([true, true, false]);
  });

  it('확정 요청의 행도 같은 규칙으로 검증한다', () => {
    const [{ row }] = check(ROW);
    const recheck = (value: unknown) => validateImportRows([candidateFromClient(value)], DEPARTMENTS, TODAY, true)[0].row;
    expect(recheck(row)).toEqual(row);

    const tampered = [
      { ...row, classId: 'other' },
      { ...row, classId: 'c4' },
      { ...row, classId: null },
      { ...row, newClass: { departmentId: 'other', name: '새반' } },
      { ...row, newClass: { departmentId: 'd1', name: ' ' } },
      { ...row, newClass: { departmentId: 'd1', name: '가'.repeat(51) } },
      { ...row, newClass: { departmentId: 'd1', name: 1 } },
      { ...row, newClass: 'x' },
      { ...row, gradeOffset: 4 },
      { ...row, gradeOffset: undefined },
      { ...row, birthDate: null },
      { ...row, phone: 1 },
      { ...row, note: {} },
      { ...row, enrolledDate: undefined },
      null,
    ];
    for (const value of tampered) expect(recheck(value)).toBeNull();
  });
});

describe('planImport', () => {
  const same: ExistingStudent = {
    id: 's1',
    name: '홍길동',
    birthDate: '2015-10-11',
    gradeOffset: 1,
    classId: 'c1',
    departmentId: 'd1',
    isActive: true,
    notes: ['땅콩 알레르기'],
  };
  const plan = (existing: ExistingStudent[], extra = {}) => planImport(check({ ...ROW, ...extra }), existing, TODAY)[0];

  it('일치하는 학생이 없으면 신규(다른 부서의 같은 학생은 무시)', () => {
    expect(plan([])).toMatchObject({ action: 'create', result: { gradeLabel: '초5' } });
    expect(plan([{ ...same, departmentId: 'd2' }]).action).toBe('create');
  });

  it('1명이면 갱신, 반 이동과 재활성화를 알린다', () => {
    expect(plan([same])).toMatchObject({ action: 'update', studentId: 's1', result: { changes: [] } });
    expect(plan([{ ...same, classId: 'c2', isActive: false }]).result.changes).toEqual(['반 이동', '재활성화']);
  });

  it('2명 이상이면 오류', () => {
    expect(plan([same, { ...same, id: 's2' }]).action).toBe('error');
  });

  it('생년월일 없는 동명 학생이 있으면 신규를 막되, 정확히 일치하는 학생이 있으면 갱신한다', () => {
    const noBirth = { ...same, id: 's2', birthDate: null };
    expect(plan([noBirth]).action).toBe('error');
    expect(plan([noBirth, same])).toMatchObject({ action: 'update', studentId: 's1' });
  });

  it('학년 조정이 비면 신규는 0, 갱신은 기존 값이고, 적힌 값(0 포함)은 기존 값보다 우선한다', () => {
    expect(plan([]).result.gradeLabel).toBe('초5');
    expect(plan([same])).toMatchObject({ row: { gradeOffset: null }, result: { gradeLabel: '초6' } });
    const explicit = plan([same], { '학년 조정(빠른/유급)': '기본(0)' });
    expect(explicit).toMatchObject({ row: { gradeOffset: 0 }, result: { gradeLabel: '초5' } });
  });

  it('같은 메모는 다시 추가하지 않는다', () => {
    expect(plan([same], { 특이사항: ' 땅콩 알레르기 ' })).toMatchObject({ note: null });
    expect(plan([same], { 특이사항: '새 메모' })).toMatchObject({ note: '새 메모' });
  });
});

describe('없는 반 만들기', () => {
  const planRows = (rows: Record<string, ExcelJS.CellValue>[], existing: ExistingStudent[] = []) =>
    planImport(checkWith(true, rows), existing, TODAY);

  it('꺼져 있으면 없는 반·비활성 반은 오류이고, 확정 요청의 newClass도 받지 않는다', () => {
    const [off] = check({ ...ROW, '반*': 'old반' });
    expect(off).toMatchObject({ row: null, errors: ['없는 반 "old반"'] });

    const [{ row }] = checkWith(true, [{ ...ROW, '반*': '새반' }]);
    const [recheck] = validateImportRows([candidateFromClient(row)], DEPARTMENTS, TODAY, false);
    expect(recheck).toMatchObject({ row: null, errors: ['없는 반 "새반"'] });
  });

  it('대소문자만 다른 이름은 처음 나온 표기의 한 반으로 묶고, 비활성 반은 다시 활성화로 구분한다', () => {
    const plan = planRows([
      { ...ROW, '반*': 'New반' },
      { ...ROW, '이름*': '김철수', '반*': ' new반 ' },
      { ...ROW, '이름*': '이영희', '반*': 'old반' },
      { ...ROW, '이름*': '박민수' },
    ]);
    expect(plan.map((p) => [p.result.className, p.result.changes])).toEqual([
      ['New반', ['반 생성']],
      ['New반', ['반 생성']],
      ['Old반', ['반 다시 활성화']],
      ['사랑반', []],
    ]);
    expect(listNewClasses(plan, DEPARTMENTS)).toEqual([
      { departmentId: 'd1', departmentName: '초등부', name: 'New반', inactiveClassId: null, studentCount: 2 },
      { departmentId: 'd1', departmentName: '초등부', name: 'Old반', inactiveClassId: 'c4', studentCount: 1 },
    ]);
  });

  it('같은 이름이라도 부서가 다르면 다른 반이다', () => {
    const plan = planRows([
      { ...ROW, '반*': '새반' },
      { ...ROW, '이름*': '김철수', '부서*': '청소년부', '반*': '새반' },
    ]);
    expect(listNewClasses(plan, DEPARTMENTS).map((c) => c.departmentId)).toEqual(['d1', 'd2']);
  });

  it('유효한 행이 없는 반은 만들지 않고, 너무 긴 이름과 없는 부서는 오류', () => {
    const plan = planRows([
      { ...ROW, '반*': '새반', '생년월일*': null },
      { ...ROW, '이름*': '김철수', '반*': '가'.repeat(51) },
      { ...ROW, '이름*': '이영희', '부서*': '유치부', '반*': '새반' },
    ]);
    expect(plan.map((p) => p.action)).toEqual(['error', 'error', 'error']);
    expect(plan[1].result.errors).toEqual(['반 이름은 1~50자로 입력해 주세요.']);
    expect(listNewClasses(plan, DEPARTMENTS)).toEqual([]);
  });

  it('확정 전에 같은 이름의 활성 반이 생겼으면 그 반을 쓴다', () => {
    const [{ row }] = checkWith(true, [{ ...ROW, '반*': '새반' }]);
    const departments = [
      { ...DEPARTMENTS[0], classes: [...DEPARTMENTS[0].classes, { id: 'c9', name: '새반', isActive: true }] },
    ];
    const [recheck] = validateImportRows([candidateFromClient(row)], departments, TODAY, true);
    expect(recheck.row).toMatchObject({ classId: 'c9', newClass: null });
  });

  it('갱신: 새 반으로 가면 반 이동, 원래 있던 비활성 반이면 이동이 아니다', () => {
    const student: ExistingStudent = {
      id: 's1',
      name: '홍길동',
      birthDate: '2015-10-11',
      gradeOffset: 0,
      classId: 'c4',
      departmentId: 'd1',
      isActive: true,
      notes: [],
    };
    expect(planRows([{ ...ROW, '반*': '새반' }], [student])[0].result.changes).toEqual(['반 생성', '반 이동']);
    expect(planRows([{ ...ROW, '반*': 'Old반' }], [student])[0].result.changes).toEqual(['반 다시 활성화']);
  });
});
