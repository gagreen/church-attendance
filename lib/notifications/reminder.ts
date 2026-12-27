// 출석 미입력 리마인드 대상 계산. 조회 결과(전체 행)를 받아 활성·역할 조건까지 여기서 모두 판정한다.

export type ReminderData = {
  departments: { id: string; is_active: boolean; reminder_include_review: boolean }[];
  members: {
    department_id: string;
    teacher_id: string | null; // null = 로그인 전 사전 등록
    role: string;
    is_active: boolean;
    teachers: { is_active: boolean } | null; // false = 차단된 계정
  }[];
  classes: { id: string; name: string; department_id: string; is_active: boolean }[];
  teacherClasses: { teacher_id: string; class_id: string }[];
  students: { id: string; class_id: string; enrolled_date: string; is_active: boolean }[];
  attendance: { student_id: string }[]; // 그 주(일~토) 기록. 기록 당시 반·부서는 따지지 않는다
  reviews: { class_id: string; body: string }[]; // 그 주 총평
};

export type Reminder = { teacherId: string; dedupeKey: string; body: string };

// 한 사람에게 부서별 1건. weekStart는 그 주 일요일.
export function buildReminders(data: ReminderData, weekStart: string): Reminder[] {
  const missingByClass = findMissing(data, weekStart);

  return data.departments
    .filter((department) => department.is_active)
    .flatMap((department) => {
      const classes = data.classes
        .filter((c) => c.department_id === department.id && missingByClass.has(c.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));

      return data.members
        .filter((m) => m.department_id === department.id && m.role === 'teacher' && m.is_active && m.teachers?.is_active)
        .flatMap(({ teacher_id: teacherId }) => {
          const mine = classes.filter((c) =>
            data.teacherClasses.some((tc) => tc.teacher_id === teacherId && tc.class_id === c.id)
          );
          if (!teacherId || mine.length === 0) return [];

          return {
            teacherId,
            dedupeKey: `${department.id}:${weekStart}`,
            body: mine.map((c) => `${c.name} ${missingByClass.get(c.id)}`).join(', '),
          };
        });
    });
}

// 입력이 남은 활성 반 → 남은 항목('출석', '총평', '출석·총평'). 대상 학생이 없는 반은 뺀다.
function findMissing(data: ReminderData, weekStart: string): Map<string, string> {
  const recorded = new Set(data.attendance.map((a) => a.student_id));
  const reviewed = new Set(data.reviews.filter((r) => r.body.trim() !== '').map((r) => r.class_id));
  const includeReview = new Set(data.departments.filter((d) => d.reminder_include_review).map((d) => d.id));

  const missing = new Map<string, string>();
  for (const c of data.classes) {
    const students = data.students.filter((s) => s.class_id === c.id && s.is_active && s.enrolled_date <= weekStart);
    if (!c.is_active || students.length === 0) continue;

    const items = [];
    if (students.some((s) => !recorded.has(s.id))) items.push('출석');
    if (includeReview.has(c.department_id) && !reviewed.has(c.id)) items.push('총평');
    if (items.length > 0) missing.set(c.id, items.join('·'));
  }
  return missing;
}
