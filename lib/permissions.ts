import type { Teacher, TeacherRole } from '@/lib/auth';
import { listAssignedClassIds, listClassDepartments } from '@/lib/db/classes';
import { UserFacingError } from '@/lib/db/errors';
import { listStudentDepartments } from '@/lib/db/students';
import { listAttendanceTeachers } from '@/lib/db/teacherAttendance';
import { findReplyAuthor, findReviewDepartment } from '@/lib/db/weeklyReview';

// 쓰기 Server Action이 DB에 보내기 전에 대상의 부서·반을 서버에서 해석해 권한을 확인한다.
// RLS가 같은 조건을 다시 강제하지만, 요청 값(반 id 등)을 그대로 믿지 않기 위해 앞에서 한 번 더 거른다.

const FORBIDDEN_MESSAGE = '권한이 없는 대상입니다.';

// 그 부서에서의 역할. 교회 관리자는 모든 부서에서 admin, 소속이 없으면 null.
export function roleInDepartment(teacher: Teacher, departmentId: string): TeacherRole | null {
  if (teacher.isChurchAdmin) return 'admin';
  return teacher.memberships.find((m) => m.department.id === departmentId)?.role ?? null;
}

function assertRole(teacher: Teacher, departmentId: string | null | undefined, allowed: readonly TeacherRole[]): void {
  const role = departmentId ? roleInDepartment(teacher, departmentId) : null;
  if (!role || !allowed.includes(role)) throw new UserFacingError(FORBIDDEN_MESSAGE);
}

// 학생 출석·메모 쓰기(관리자·교사·목사님). 반 단위 범위(전체보기 스위치·담당 반)는 학생 조회 RLS가 이미 걸러서
// 조회되지 않는 학생은 여기서 거부된다.
export async function assertStudentsWritable(teacher: Teacher, studentIds: string[]): Promise<Map<string, string>> {
  const students = await listStudentDepartments(studentIds);
  for (const id of studentIds) assertRole(teacher, students.get(id)?.departmentId, ['admin', 'teacher', 'pastor']);
  return new Map([...students].map(([id, s]) => [id, s.classId]));
}

// 출석 쓰기 대상 확인 + class_id를 요청 값 대신 학생의 현재 반으로 채운다. 이미 있는 행이면 DB 트리거가
// 당시 반을 유지하므로(반 이동 전 기록 편집 포함) 항상 현재 반을 보내도 된다.
export async function withCurrentClasses<T extends { studentId: string; classId: string }>(
  teacher: Teacher,
  entries: T[]
): Promise<T[]> {
  const classOf = await assertStudentsWritable(teacher, entries.map((e) => e.studentId));
  return entries.map((e) => ({ ...e, classId: classOf.get(e.studentId)! }));
}

// 교사 출석 대상은 현재 부서의 출석 대상 명단에 있어야 한다.
export async function assertTeacherAttendanceTargets(teacher: Teacher, memberIds: string[]): Promise<void> {
  if (memberIds.length === 0) return;
  const targets = new Set((await listAttendanceTeachers(teacher.department.id)).map((t) => t.memberId));
  if (memberIds.some((id) => !targets.has(id))) throw new UserFacingError(FORBIDDEN_MESSAGE);
}

// 총평 본문은 관리자·교사만(목사님은 읽기 전용). 교사는 RLS의 can_access_class와 같은 기준으로, 부서 전체보기가
// 꺼져 있으면 담당 반만 쓸 수 있다.
export async function assertCanWriteReview(teacher: Teacher, classId: string): Promise<void> {
  const departmentId = (await listClassDepartments([classId])).get(classId);
  assertRole(teacher, departmentId, ['admin', 'teacher']);
  if (roleInDepartment(teacher, departmentId!) !== 'teacher') return;

  const department = teacher.memberships.find((m) => m.department.id === departmentId)!.department;
  if (department.teachersCanViewAll) return;
  if (!(await listAssignedClassIds(teacher.id, department.id)).includes(classId)) {
    throw new UserFacingError(FORBIDDEN_MESSAGE);
  }
}

// 답글 삭제는 볼 수 있는 총평에 달린 본인 답글만.
export async function assertCanDeleteReply(teacher: Teacher, replyId: string): Promise<void> {
  if ((await findReplyAuthor(replyId)) !== teacher.id) throw new UserFacingError(FORBIDDEN_MESSAGE);
}

// 총평 답글은 그 반 부서의 목사님만.
export async function assertCanReply(teacher: Teacher, reviewId: string): Promise<void> {
  assertRole(teacher, await findReviewDepartment(reviewId), ['pastor']);
}

// 관리 액션의 대상 반은 현재 부서 반이어야 한다(겸임 관리자가 다른 부서 반을 섞지 않게).
export async function assertClassesInCurrentDepartment(teacher: Teacher, classIds: string[]): Promise<void> {
  if (classIds.length === 0) return;
  const departments = await listClassDepartments(classIds);
  if (classIds.some((id) => departments.get(id) !== teacher.department.id)) {
    throw new UserFacingError(FORBIDDEN_MESSAGE);
  }
}

// 관리 액션의 대상 학생은 현재 부서 학생이어야 한다.
export async function assertStudentInCurrentDepartment(teacher: Teacher, studentId: string): Promise<void> {
  const students = await listStudentDepartments([studentId]);
  if (students.get(studentId)?.departmentId !== teacher.department.id) throw new UserFacingError(FORBIDDEN_MESSAGE);
}
