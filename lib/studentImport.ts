// 학생 엑셀 일괄 등록의 파싱·검증·신규/갱신 판단. DB와 무관한 순수 함수만 둔다.
// 클라이언트 컴포넌트가 상수를 import하므로 exceljs는 타입만 가져온다(번들에 넣지 않기 위함).
import type { CellValue, Workbook } from 'exceljs';
import { isGradeOffset, isValidEnrolledDate, normalizeName, parseBirthDate } from '@/lib/masterValidation';
import { studentAge, type AgeDisplay } from '@/lib/studentAge';
import {
  PERSONAL_BOOLEAN_FIELDS,
  PERSONAL_TEXT_FIELDS,
  parsePersonalInfo,
  type StudentPersonalInfo,
} from '@/lib/studentPersonalInfo';

export const IMPORT_MAX_BYTES = 1024 * 1024;
export const IMPORT_MAX_ROWS = 200;
export const IMPORT_SHEET_NAME = '학생 명단';

const REQUIRED_HEADERS = ['부서*', '반*', '이름*', '생년월일*'] as const;
const READ_HEADERS = [
  ...REQUIRED_HEADERS,
  '학년 조정(빠른/유급)',
  '등록일',
  '특이사항',
  ...PERSONAL_TEXT_FIELDS.map((f) => f.label),
  ...PERSONAL_BOOLEAN_FIELDS.map((f) => f.label),
] as const;
type Header = (typeof READ_HEADERS)[number];

const EXAMPLE_MARK = '(예시)';
const GRADE_OFFSETS = new Map<string, number | null>([
  ['', null],
  ['기본(0)', 0],
  ['한 학년 위(+1)', 1],
  ['한 학년 아래(-1)', -1],
  ['두 학년 위(+2)', 2],
  ['두 학년 아래(-2)', -2],
  ['세 학년 위(+3)', 3],
  ['세 학년 아래(-3)', -3],
]);
const FLAGS = new Map<string, boolean | null>([
  ['', null],
  ['O', true],
  ['X', false],
]);

// 아직 쓸 수 없는 반(없거나 비활성). 새로 만들지 다시 활성화할지는 저장 직전에 판단한다.
export type NewClassRef = { departmentId: string; name: string };
type ImportRowClass = { classId: string; newClass: null } | { classId: null; newClass: NewClassRef };

// 확정 단계로 넘기는 정규화 행
export type ImportRow = StudentPersonalInfo & ImportRowClass & {
  rowNumber: number;
  name: string;
  birthDate: string; // YYYY-MM-DD
  gradeOffset: number | null; // null = 빈 칸(신규는 0, 갱신은 기존 값 유지)
  enrolledDate: string | null;
  note: string | null;
};

export type ImportRowResult = {
  rowNumber: number; // 엑셀 행 번호
  name: string;
  departmentName: string;
  className: string;
  gradeLabel: string | null;
  action: 'create' | 'update' | 'error';
  changes: string[]; // 눈에 띄는 변경(반 생성·반 다시 활성화, 갱신이면 반 이동·재활성화도)
  errors: string[];
};

// 등록할 때 만들거나 다시 활성화할 반
export type ImportNewClass = NewClassRef & {
  departmentName: string;
  inactiveClassId: string | null; // 있으면 그 반을 다시 활성화하고, null이면 새로 만든다
  studentCount: number;
};

// 업로드한 사람이 관리자인 부서와 그 반(비활성 포함)
export type ImportDepartment = {
  id: string;
  name: string;
  ageDisplay: AgeDisplay;
  classes: { id: string; name: string; isActive: boolean }[];
};

export type ExistingStudent = {
  id: string;
  name: string;
  birthDate: string | null;
  gradeOffset: number;
  classId: string;
  departmentId: string;
  isActive: boolean;
  notes: string[];
};

// 검증 전 행. fieldErrors는 엑셀 문자열을 값으로 바꾸다 생긴 오류로, 그 필드의 검증 메시지를 대신한다.
export type ImportCandidate = {
  rowNumber: number;
  departmentName: string;
  className: string;
  values: Record<string, unknown>;
  fieldErrors: { classId?: string; gradeOffset?: string; flags?: string };
};

export type CheckedRow = {
  rowNumber: number;
  name: string;
  departmentName: string;
  className: string;
  department: ImportDepartment | null;
  row: ImportRow | null; // 오류가 있으면 null
  errors: string[];
};

export type PlannedRow = { result: ImportRowResult } & (
  | { action: 'error' }
  // note: 새로 추가할 메모(없거나 이미 있으면 null)
  | { action: 'create'; row: ImportRow; note: string | null }
  | { action: 'update'; row: ImportRow; note: string | null; studentId: string }
);

// 날짜 셀은 exceljs가 셀에 적힌 날짜를 UTC 시각으로 주므로, 시간대 변환 없이 날짜 부분만 쓴다(변환하면 하루 밀릴 수 있다).
function cellText(value: CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '(잘못된 날짜)' : value.toISOString().slice(0, 10);
  if (typeof value !== 'object') return String(value).trim();
  if ('richText' in value) return value.richText.map((r) => r.text).join('').trim();
  if ('hyperlink' in value) return cellText(value.text);
  if ('error' in value) return value.error;
  return cellText(value.result);
}

// 반 이름 유일 규칙(lower(btrim(name)))과 같은 비교
function classKey(name: string): string {
  return name.trim().toLowerCase();
}

function findByName(department: ImportDepartment, className: string) {
  return department.classes.find((c) => classKey(c.name) === classKey(className));
}

export function newClassKey({ departmentId, name }: NewClassRef): string {
  return JSON.stringify([departmentId, classKey(name)]);
}

function findClass(
  departments: ImportDepartment[],
  departmentName: string,
  className: string
): ImportRowClass | { error: string } {
  if (departmentName === '') return { error: '부서가 비어 있습니다.' };
  const department = departments.find((d) => d.name === departmentName);
  if (!department) return { error: `없거나 관리 권한이 없는 부서 "${departmentName}"` };

  if (className === '') return { error: '반이 비어 있습니다.' };
  const klass = findByName(department, className);
  return klass?.isActive
    ? { classId: klass.id, newClass: null }
    : { classId: null, newClass: { departmentId: department.id, name: className } };
}

// 행의 반을 정한다. 클라이언트가 보낸 값일 수 있으므로 부서·이름을 다시 확인한다.
// newClass라도 그사이 같은 이름의 활성 반이 생겼으면 그 반을 쓴다.
function resolveClass(
  values: Record<string, unknown>,
  departments: ImportDepartment[],
  createClasses: boolean
): { department: ImportDepartment; className: string; ref: ImportRowClass } | { error: string } {
  const notFound = { error: '없거나 관리 권한이 없는 반입니다.' };

  if (!values.newClass) {
    for (const department of departments) {
      const klass = department.classes.find((c) => c.isActive && c.id === values.classId);
      if (klass) return { department, className: klass.name, ref: { classId: klass.id, newClass: null } };
    }
    return notFound;
  }

  const { departmentId, name } = values.newClass as Record<string, unknown>;
  const department = departments.find((d) => d.id === departmentId);
  if (!department || typeof name !== 'string') return notFound;
  const existing = findByName(department, name);
  if (existing?.isActive) {
    return { department, className: existing.name, ref: { classId: existing.id, newClass: null } };
  }
  if (!createClasses) return { error: `없는 반 "${name}"` };
  const className = existing?.name ?? normalizeName(name);
  if (!className) return { error: '반 이름은 1~50자로 입력해 주세요.' };
  return { department, className, ref: { classId: null, newClass: { departmentId: department.id, name: className } } };
}

// 명단 시트를 읽는다. 열은 제목 행 텍스트로 찾고, 빈 행과 예시 행은 건너뛴다.
export function parseStudentSheet(
  workbook: Workbook,
  departments: ImportDepartment[]
): { ok: true; candidates: ImportCandidate[] } | { ok: false; error: string } {
  const sheet = workbook.getWorksheet(IMPORT_SHEET_NAME);
  if (!sheet) return { ok: false, error: `"${IMPORT_SHEET_NAME}" 시트가 없습니다. 양식 파일에 작성해 주세요.` };

  const columns = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, column) => {
    const header = cellText(cell.value);
    if (!columns.has(header)) columns.set(header, column);
  });
  const missing = REQUIRED_HEADERS.filter((h) => !columns.has(h));
  if (missing.length > 0) {
    return { ok: false, error: `제목 행에 필수 열이 없습니다: ${missing.join(', ')}. 양식 파일에 작성해 주세요.` };
  }

  const candidates: ImportCandidate[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const text = (header: Header) => {
      const column = columns.get(header);
      return column === undefined ? '' : cellText(row.getCell(column).value);
    };
    if (READ_HEADERS.every((h) => text(h) === '') || text('이름*').includes(EXAMPLE_MARK)) return;

    const klass = findClass(departments, text('부서*'), text('반*'));
    const gradeOffset = GRADE_OFFSETS.get(text('학년 조정(빠른/유급)'));
    const badFlags = PERSONAL_BOOLEAN_FIELDS.filter((f) => !FLAGS.has(text(f.label)));
    candidates.push({
      rowNumber,
      departmentName: text('부서*'),
      className: text('반*'),
      values: {
        name: text('이름*'),
        ...('error' in klass ? { classId: null, newClass: null } : klass),
        birthDate: text('생년월일*'),
        gradeOffset: gradeOffset ?? null,
        enrolledDate: text('등록일') || null,
        note: text('특이사항'),
        ...Object.fromEntries(PERSONAL_TEXT_FIELDS.map((f) => [f.key, text(f.label)])),
        ...Object.fromEntries(PERSONAL_BOOLEAN_FIELDS.map((f) => [f.key, FLAGS.get(text(f.label)) ?? null])),
      },
      fieldErrors: {
        classId: 'error' in klass ? klass.error : undefined,
        gradeOffset: gradeOffset === undefined ? '학년 조정은 목록에 있는 값만 쓸 수 있습니다.' : undefined,
        flags:
          badFlags.length > 0 ? `${badFlags.map((f) => f.label).join(', ')}: O 또는 X만 쓸 수 있습니다.` : undefined,
      },
    });
  });

  if (candidates.length === 0) return { ok: false, error: '입력된 학생이 없습니다. (예시 행은 등록하지 않습니다)' };
  if (candidates.length > IMPORT_MAX_ROWS) {
    return { ok: false, error: `한 번에 ${IMPORT_MAX_ROWS}명까지 등록할 수 있습니다. 파일을 나눠 주세요.` };
  }
  return { ok: true, candidates };
}

// 확정 요청으로 돌아온 행. 클라이언트 값이므로 형식을 믿지 않고 validateImportRows로 다시 검증한다.
export function candidateFromClient(value: unknown): ImportCandidate {
  const values = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  return {
    rowNumber: Number.isInteger(values.rowNumber) ? (values.rowNumber as number) : 0,
    departmentName: '',
    className: '',
    values,
    fieldErrors: {},
  };
}

// 미리보기와 확정이 같이 쓰는 검증. createClasses가 꺼져 있으면 없는 반(비활성 포함)은 오류다. 파일 안 중복은 오류가 있는 행까지 포함해 판단한다.
export function validateImportRows(
  candidates: ImportCandidate[],
  departments: ImportDepartment[],
  today: string,
  createClasses: boolean
): CheckedRow[] {
  const newClasses = new Map<string, NewClassRef>(); // 대소문자만 다른 이름은 처음 나온 표기로 통일
  const seen = new Map<string, number>();

  const checked = candidates.map((candidate) => {
    const { values, fieldErrors } = candidate;
    const errors: string[] = [];

    const resolved = resolveClass(values, departments, createClasses);
    const klass = 'error' in resolved ? null : resolved;
    if ('error' in resolved) errors.push(fieldErrors.classId ?? resolved.error);
    let classRef = klass?.ref;
    if (classRef?.newClass) {
      const classNameKey = newClassKey(classRef.newClass);
      const first = newClasses.get(classNameKey) ?? classRef.newClass;
      newClasses.set(classNameKey, first);
      classRef = { classId: null, newClass: first };
    }
    const name = normalizeName(values.name);
    if (!name) errors.push('이름은 1~50자로 입력해 주세요.');
    const parsedBirthDate = parseBirthDate(values.birthDate, today);
    const birthDate = parsedBirthDate.ok ? parsedBirthDate.birthDate : null;
    if (!parsedBirthDate.ok) errors.push('생년월일이 올바르지 않습니다. (YYYY-MM-DD, 오늘 이전 날짜)');
    else if (!birthDate) errors.push('생년월일이 비어 있습니다.');
    const { gradeOffset, enrolledDate, note } = values;
    if (fieldErrors.gradeOffset || (gradeOffset !== null && !isGradeOffset(gradeOffset))) {
      errors.push(fieldErrors.gradeOffset ?? '학년 조정 값이 올바르지 않습니다.');
    }
    if (enrolledDate !== null && !isValidEnrolledDate(enrolledDate)) {
      errors.push('등록일이 올바르지 않습니다. (YYYY-MM-DD)');
    }
    if (note !== null && typeof note !== 'string') errors.push('특이사항 값이 올바르지 않습니다.');
    const personalInfo = parsePersonalInfo(values);
    if (fieldErrors.flags || !personalInfo) errors.push(fieldErrors.flags ?? '추가 정보 값이 올바르지 않습니다.');

    const key = name && birthDate ? JSON.stringify([name, birthDate]) : null;
    if (key) seen.set(key, (seen.get(key) ?? 0) + 1);

    const row =
      errors.length === 0
        ? {
            ...personalInfo!,
            ...classRef!,
            rowNumber: candidate.rowNumber,
            name: name!,
            birthDate: birthDate!,
            gradeOffset: gradeOffset as number | null,
            enrolledDate: enrolledDate as string | null,
            note: (note as string | null)?.trim() || null,
          }
        : null;
    return {
      key,
      rowNumber: candidate.rowNumber,
      name: name ?? (typeof values.name === 'string' ? values.name : ''),
      departmentName: klass?.department.name ?? candidate.departmentName,
      className: classRef?.newClass?.name ?? klass?.className ?? candidate.className,
      department: klass?.department ?? null,
      row,
      errors,
    };
  });

  return checked.map(({ key, ...row }) =>
    key && seen.get(key)! > 1
      ? { ...row, row: null, errors: [...row.errors, '파일 안에 같은 이름·생년월일이 여러 번 있습니다.'] }
      : row
  );
}

// 같은 부서에서 이름+생년월일이 같은 학생(비활성 포함)이 있으면 갱신, 없으면 신규.
export function planImport(checked: CheckedRow[], existing: ExistingStudent[], today: string): PlannedRow[] {
  return checked.map(({ row, department, rowNumber, name, departmentName, className, errors }): PlannedRow => {
    const base = { rowNumber, name, departmentName, className, gradeLabel: null, changes: [], errors };
    const fail = (reasons: string[]): PlannedRow => ({
      action: 'error',
      result: { ...base, action: 'error', errors: reasons },
    });
    if (!row || !department) return fail(errors);

    const sameName = existing.filter((s) => s.departmentId === department.id && s.name === row.name);
    const matches = sameName.filter((s) => s.birthDate === row.birthDate);
    if (matches.length > 1) return fail(['같은 이름·생년월일 학생이 여럿입니다.']);
    // 생년월일이 없는 동명 학생은 같은 학생인지 알 수 없어, 신규로 만들면 중복이 될 수 있다.
    if (matches.length === 0 && sameName.some((s) => s.birthDate === null)) {
      return fail(['이름이 같고 생년월일이 없는 학생이 있습니다. 기존 학생의 생년월일을 먼저 입력해 주세요.']);
    }

    const inactiveClass = row.newClass && findByName(department, row.newClass.name);
    const classChanges = row.newClass ? [inactiveClass ? '반 다시 활성화' : '반 생성'] : [];
    const target = matches[0];
    const gradeOffset = row.gradeOffset ?? target?.gradeOffset ?? 0;
    const gradeLabel = studentAge(
      { birthDate: row.birthDate, gradeOffset, legacyGrade: null },
      department.ageDisplay,
      today
    ).label;
    if (!target) {
      return {
        action: 'create',
        row,
        note: row.note,
        result: { ...base, gradeLabel, changes: classChanges, action: 'create' },
      };
    }
    const changes = [
      ...classChanges,
      ...(target.classId !== (row.classId ?? inactiveClass?.id) ? ['반 이동'] : []),
      ...(target.isActive ? [] : ['재활성화']),
    ];
    return {
      action: 'update',
      row,
      note: target.notes.some((n) => n.trim() === row.note) ? null : row.note,
      studentId: target.id,
      result: { ...base, gradeLabel, changes, action: 'update' },
    };
  });
}

// 등록할 행이 쓰는 새 반 목록. 오류 행만 있는 반은 들어가지 않는다.
export function listNewClasses(plan: PlannedRow[], departments: ImportDepartment[]): ImportNewClass[] {
  const classes = new Map<string, ImportNewClass>();
  for (const planned of plan) {
    if (planned.action === 'error' || !planned.row.newClass) continue;
    const { newClass } = planned.row;
    const key = newClassKey(newClass);
    const found = classes.get(key);
    if (found) {
      found.studentCount += 1;
      continue;
    }

    const department = departments.find((d) => d.id === newClass.departmentId)!;
    classes.set(key, {
      ...newClass,
      departmentName: department.name,
      inactiveClassId: findByName(department, newClass.name)?.id ?? null,
      studentCount: 1,
    });
  }
  return [...classes.values()];
}
