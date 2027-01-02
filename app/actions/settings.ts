'use server';

import { requireAdmin } from '@/lib/auth';
import { todayInKST } from '@/lib/date';
import { listAccessibleClasses, listClassesForAdmin, type ClassAdminRow } from '@/lib/db/classes';
import type { DepartmentSettings } from '@/lib/db/settings';
import { listStudentsForAdmin, type StudentAdminRow } from '@/lib/db/students';
import {
  listMembersForAdmin,
  listUnassignedUsers,
  type MemberAdminRow,
  type UnassignedUser,
} from '@/lib/db/teachers';

export type { DepartmentSettings } from '@/lib/db/settings';
export type { ClassAdminRow } from '@/lib/db/classes';
export type { StudentAdminRow } from '@/lib/db/students';
export type { MemberAdminRow, TeacherRole, UnassignedUser } from '@/lib/db/teachers';

export type MasterManagementData = {
  currentTeacherId: string; // 본인 행에 대한 경고(자기 자신 비활성화 등)에 쓴다
  departmentId: string; // 쓰기 액션이 대상 부서로 돌려보낸다
  departmentName: string;
  members: MemberAdminRow[];
  unassigned: UnassignedUser[];
  students: StudentAdminRow[];
  classes: ClassAdminRow[];
  // 학생을 옮길 수 있는 다른 부서의 활성 반(호출자가 관리자인 부서만)
  otherDepartmentClasses: OtherDepartmentClasses[];
  settings: DepartmentSettings;
};

export type OtherDepartmentClasses = { departmentName: string; classes: { id: string; name: string }[] };

// 마스터 관리 화면이 한 번에 쓰는 현재 부서 전체 데이터. 규모가 작아 탭별로 나누지 않고 모두 내려주며,
// 각 등록/수정 액션이 revalidatePath('/settings')로 이 데이터를 다시 받아오게 한다.
export async function getMasterManagementData(): Promise<MasterManagementData> {
  const admin = await requireAdmin();
  const { department } = admin;

  const otherAdminDepartments = admin.memberships
    .filter((m) => m.role === 'admin' && m.department.id !== department.id)
    .map((m) => m.department);
  const [members, unassigned, students, classes, otherClasses] = await Promise.all([
    listMembersForAdmin(department.id),
    listUnassignedUsers(),
    listStudentsForAdmin(department, todayInKST()),
    listClassesForAdmin(department.id),
    Promise.all(otherAdminDepartments.map((d) => listAccessibleClasses(d.id))),
  ]);

  return {
    currentTeacherId: admin.id,
    departmentId: department.id,
    departmentName: department.name,
    members,
    unassigned,
    students,
    classes,
    otherDepartmentClasses: otherAdminDepartments
      .map((d, i) => ({ departmentName: d.name, classes: otherClasses[i].map((c) => ({ id: c.id, name: c.name })) }))
      .filter((d) => d.classes.length > 0),
    settings: {
      teachersCanViewAll: department.teachersCanViewAll,
      teachersCanViewOtherPhones: department.teachersCanViewOtherPhones,
      showLateButton: department.showLateButton,
      showTeacherAttendance: department.showTeacherAttendance,
      ageDisplay: department.ageDisplay,
      termPreset: department.termPreset,
      reminderIncludeReview: department.reminderIncludeReview,
    },
  };
}
