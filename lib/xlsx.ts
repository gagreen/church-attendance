import ExcelJS from 'exceljs';
import { formatMonthLabel } from '@/lib/date';
import type { AttendanceExportRow } from '@/lib/db/attendanceExport';
import type { ClassStatisticsResult } from '@/lib/db/statistics';
import type { TeacherStat, TeacherStatisticsResult } from '@/lib/db/teacherStatistics';
import type { Terms } from '@/lib/terms';

// 엑셀 산출물 생성 공통 헬퍼. 화면 조회 결과를 그대로 시트로 옮기기만 하고 집계는 다시 계산하지 않는다.
// SheetJS(xlsx)는 npm 배포판에 미패치 취약점이 있어 쓰지 않는다(AGENTS.md).

// 시트 이름 제약: 31자 이하, [ ] : * ? / \ 사용 불가.
function sheetName(raw: string): string {
  return raw.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31);
}

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.alignment = { horizontal: 'center', vertical: 'middle' };
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F4F5' } };
    cell.border = { bottom: { style: 'thin' } };
  });
}

const RATE_HEADER = '출석률(%)';
const NO_RECORD = '-'; // 기록이 0건이라 출석률을 정의할 수 없음

export type StatisticsWorkbookOptions = {
  month: string; // YYYY-MM
  selectedClassName: string | null; // 학생별 시트에 쓸 반 이름 (전체면 null)
  ageHeader: string; // 학생별 시트의 학년/나이/개월 수/기수 열 이름(부서 표시 설정)
  terms: Terms;
};

export async function buildStatisticsWorkbook(
  result: ClassStatisticsResult,
  options: StatisticsWorkbookOptions
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();

  const summary = workbook.addWorksheet(sheetName(`${options.terms.class}별 요약 ${formatMonthLabel(options.month)}`));
  summary.columns = [
    { header: options.terms.class, key: 'className', width: 14 },
    { header: RATE_HEADER, key: 'rate', width: 11 },
    { header: '출석', key: 'present', width: 8 },
    { header: '지각', key: 'late', width: 8 },
    { header: '결석', key: 'absent', width: 8 },
    { header: '공예배', key: 'worship', width: 8 },
    { header: '기록 수', key: 'recorded', width: 10 },
    { header: '예상 슬롯', key: 'expected', width: 10 },
  ];
  styleHeader(summary.getRow(1));
  for (const c of result.classes) {
    summary.addRow({
      className: c.className,
      rate: c.presentRate ?? NO_RECORD,
      present: c.counts.출석,
      late: c.counts.지각,
      absent: c.counts.결석,
      worship: c.counts.공예배,
      recorded: c.recordedCount,
      expected: c.expectedSlots,
    });
  }

  if (result.students) {
    const label = options.selectedClassName ?? `선택 ${options.terms.class}`;
    const detail = workbook.addWorksheet(sheetName(`${options.terms.student}별 ${label}`));
    detail.columns = [
      { header: '이름', key: 'name', width: 14 },
      { header: options.ageHeader, key: 'age', width: 10 },
      { header: RATE_HEADER, key: 'rate', width: 11 },
      { header: '출석', key: 'present', width: 8 },
      { header: '지각', key: 'late', width: 8 },
      { header: '결석', key: 'absent', width: 8 },
      { header: '공예배', key: 'worship', width: 8 },
      { header: '기록 수', key: 'recorded', width: 10 },
    ];
    styleHeader(detail.getRow(1));
    for (const s of result.students) {
      detail.addRow({
        name: s.studentName,
        age: s.gradeLabel ?? '미지정',
        rate: s.presentRate ?? NO_RECORD,
        present: s.counts.출석,
        late: s.counts.지각,
        absent: s.counts.결석,
        worship: s.counts.공예배,
        recorded: s.recordedCount,
      });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return buffer as ArrayBuffer;
}

const KST_DATE_TIME = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'short',
  timeStyle: 'short',
}); // 'YYYY-MM-DD HH:mm'

// 출석 기록 원본. 기록이 없으면 헤더만 있는 시트가 된다.
export async function buildAttendanceWorkbook(rows: AttendanceExportRow[], terms: Terms): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('출석 기록');
  sheet.columns = [
    { header: '날짜', key: 'date', width: 12 },
    { header: terms.class, key: 'className', width: 14 },
    { header: terms.student, key: 'studentName', width: 14 },
    { header: '상태', key: 'status', width: 8 },
    { header: '코멘트', key: 'comment', width: 40 },
    { header: '최종수정시각', key: 'lastModifiedAt', width: 18 },
  ];
  styleHeader(sheet.getRow(1));
  for (const r of rows) {
    sheet.addRow({
      ...r,
      studentName: r.studentName ?? '알 수 없음',
      lastModifiedAt: KST_DATE_TIME.format(new Date(r.lastModifiedAt)),
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return buffer as ArrayBuffer;
}

export async function buildTeacherStatisticsWorkbook(
  result: TeacherStatisticsResult,
  terms: Terms
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(`${terms.teacher} 통계`);
  sheet.columns = [
    { header: '이름', key: 'name', width: 14 },
    { header: `담당 ${terms.class}`, key: 'classes', width: 20 },
    { header: RATE_HEADER, key: 'rate', width: 11 },
    { header: '출석', key: 'present', width: 8 },
    { header: '지각', key: 'late', width: 8 },
    { header: '결석', key: 'absent', width: 8 },
    { header: '공예배', key: 'worship', width: 8 },
    { header: '기록 수', key: 'recorded', width: 10 },
  ];
  styleHeader(sheet.getRow(1));

  const addStatRow = (name: string, classes: string, stat: TeacherStat) =>
    sheet.addRow({
      name,
      classes,
      rate: stat.presentRate ?? NO_RECORD,
      present: stat.counts.출석,
      late: stat.counts.지각,
      absent: stat.counts.결석,
      worship: stat.counts.공예배,
      recorded: stat.recordedCount,
    });
  for (const t of result.teachers) addStatRow(t.teacherName, t.classNames.join(', '), t);
  addStatRow('부서 전체', '', result.summary).font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();
  return buffer as ArrayBuffer;
}
