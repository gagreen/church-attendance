'use server';

import { revalidatePath } from 'next/cache';
import { DEPARTMENT_ADMIN_ERROR, requireDepartmentAdmin } from '@/lib/auth';
import { toFailure, type SaveResult } from '@/lib/actionResult';
import {
  addDepartmentMember,
  assignUnassignedUser,
  deletePendingMember,
  linkPendingMember,
  updateMemberRow,
  updatePendingMemberRow,
  type TeacherRole,
} from '@/lib/db/teachers';
import { updateDepartmentSettings } from '@/lib/db/settings';
import { assertClassesInCurrentDepartment, assertStudentInCurrentDepartment } from '@/lib/auth/permissions';
import {
  isTeacherRole,
  isUuid,
  isValidEmail,
  normalizeClassIds,
  normalizeEmail,
  normalizeName,
} from '@/lib/masterValidation';
import { isAgeDisplay, type AgeDisplay } from '@/lib/studentAge';
import { TERMS, isTermPreset, type TermPreset } from '@/lib/terms';

export type { SaveResult } from '@/lib/actionResult';

const SETTINGS_PATH = '/settings';

// 빈 문자열이면 null(이메일 없음), 형식이 틀리면 false.
function parseOptionalEmail(value: unknown): string | null | false {
  const email = normalizeEmail(String(value ?? ''));
  if (email === '') return null;
  return isValidEmail(email) ? email : false;
}

export type AddMemberParams = { departmentId: string; name: string; email: string; role: TeacherRole };
export type AddMemberResult = { ok: true; linked: boolean } | { ok: false; error: string };

// 현재 부서에 사람을 추가한다. 이미 로그인한 이메일이면 바로 소속(linked), 아니면 로그인 전 교사로 사전 등록되어
// 즉시 교사 출석 대상이 되고, 그 이메일로 처음 로그인할 때 소속이 자동 연결된다.
export async function addMember(params: AddMemberParams): Promise<AddMemberResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;

  const name = normalizeName(params.name);
  if (!name) return { ok: false, error: '이름을 입력해 주세요. (50자 이내)' };
  const email = parseOptionalEmail(params.email);
  if (email === false) return { ok: false, error: '이메일 형식이 올바르지 않습니다.' };
  if (!isTeacherRole(params.role)) return { ok: false, error: '역할을 선택해 주세요.' };

  try {
    const result = await addDepartmentMember({
      departmentId: admin.department.id,
      name,
      email,
      role: params.role,
      terms: TERMS[admin.department.termPreset],
    });
    revalidatePath(SETTINGS_PATH);
    return { ok: true, linked: result === 'linked' };
  } catch (e) {
    return toFailure('교사 등록 실패', e, '등록에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type UpdateMemberParams = {
  departmentId: string; // 화면을 렌더할 때의 부서(쿠키의 현재 부서와 다를 수 있다)
  memberId: string;
  isActive?: boolean;
  role?: TeacherRole;
  classIds?: string[];
  studentId?: string | null; // 본인의 학생(청년) 행. 활성 교사면 담당 반이 그 학생의 반이 된다. null = 연결 해제
};

export async function updateMember(params: UpdateMemberParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  const terms = TERMS[admin.department.termPreset];

  if (!isUuid(params.memberId)) return { ok: false, error: '잘못된 요청입니다.' };
  if (params.isActive !== undefined && typeof params.isActive !== 'boolean') {
    return { ok: false, error: '잘못된 요청입니다.' };
  }
  if (params.role !== undefined && !isTeacherRole(params.role)) {
    return { ok: false, error: '역할 값이 올바르지 않습니다.' };
  }
  let classIds: string[] | undefined;
  if (params.classIds !== undefined) {
    const normalized = normalizeClassIds(params.classIds);
    if (!normalized) return { ok: false, error: `담당 ${terms.class} 값이 올바르지 않습니다.` };
    classIds = normalized;
  }
  if (params.studentId !== undefined && params.studentId !== null && !isUuid(params.studentId)) {
    return { ok: false, error: '잘못된 요청입니다.' };
  }

  try {
    if (classIds) await assertClassesInCurrentDepartment(admin, classIds);
    if (params.studentId) await assertStudentInCurrentDepartment(admin, params.studentId);
    await updateMemberRow({
      departmentId: admin.department.id,
      terms,
      memberId: params.memberId,
      isActive: params.isActive,
      role: params.role,
      classIds,
      studentId: params.studentId,
    });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return toFailure('교사 수정 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type UpdatePendingMemberParams = { departmentId: string; memberId: string; name: string; email: string };

// 로그인 전 교사의 이름·이메일 수정(역할은 teacher 고정).
export async function updatePendingMember(params: UpdatePendingMemberParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;

  if (!isUuid(params.memberId)) return { ok: false, error: '잘못된 요청입니다.' };
  const name = normalizeName(params.name);
  if (!name) return { ok: false, error: '이름을 입력해 주세요. (50자 이내)' };
  const email = parseOptionalEmail(params.email);
  if (email === false) return { ok: false, error: '이메일 형식이 올바르지 않습니다.' };

  try {
    await updatePendingMemberRow({
      departmentId: admin.department.id,
      terms: TERMS[admin.department.termPreset],
      memberId: params.memberId,
      name,
      email,
    });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return toFailure('로그인 전 교사 수정 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type DeletePendingMemberParams = { departmentId: string; memberId: string };

// 출석 기록이 없는 로그인 전 교사만 삭제할 수 있다(기록이 있으면 비활성화).
export async function removePendingMember(params: DeletePendingMemberParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (!isUuid(params.memberId)) return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await deletePendingMember(params.memberId, admin.department.id, TERMS[admin.department.termPreset]);
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return toFailure('로그인 전 교사 삭제 실패', e, '삭제에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type AssignUnassignedUserParams = { departmentId: string; userId: string; role: TeacherRole };

// 배정 대기 목록에서 고른 사용자를 현재 부서에 추가한다(이메일이 아니라 사용자 id로).
export async function assignMember(params: AssignUnassignedUserParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (!isUuid(params.userId)) return { ok: false, error: '잘못된 요청입니다.' };
  if (!isTeacherRole(params.role)) return { ok: false, error: '역할을 선택해 주세요.' };

  try {
    await assignUnassignedUser(admin.department.id, params.userId, params.role, TERMS[admin.department.termPreset]);
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return toFailure('배정 대기 사용자 추가 실패', e, '추가에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type LinkPendingMemberParams = { departmentId: string; memberId: string; userId: string };

// 이메일 없이 등록했거나 다른 이메일로 로그인한 경우: 배정 대기 사용자를 로그인 전 교사 소속에 연결한다.
export async function linkMember(params: LinkPendingMemberParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (!isUuid(params.memberId) || !isUuid(params.userId)) return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await linkPendingMember(params.memberId, params.userId, admin.department.id, TERMS[admin.department.termPreset]);
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return toFailure('교사 연결 실패', e, '연결에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type SetTeachersCanViewAllParams = { departmentId: string; value: boolean };

export async function setTeachersCanViewAll(params: SetTeachersCanViewAllParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (typeof params.value !== 'boolean') return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await updateDepartmentSettings(admin.department.id, { teachersCanViewAll: params.value }, admin.id);
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return toFailure('교사 전체보기 설정 실패', e, '설정을 저장하지 못했습니다. 다시 시도해 주세요.');
  }
}

export type SetTeachersCanViewOtherPhonesParams = { departmentId: string; value: boolean };

// 담당 반이 아닌 학생의 전화번호를 교사에게 보일지. 실제 차단은 RLS(can_view_contacts)가 한다.
export async function setTeachersCanViewOtherPhones(params: SetTeachersCanViewOtherPhonesParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (typeof params.value !== 'boolean') return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await updateDepartmentSettings(admin.department.id, { teachersCanViewOtherPhones: params.value }, admin.id);
    revalidatePath(SETTINGS_PATH);
    revalidatePath('/students/[id]', 'page');
    return { ok: true };
  } catch (e) {
    return toFailure('전화번호 보기 설정 실패', e, '설정을 저장하지 못했습니다. 다시 시도해 주세요.');
  }
}

export type SetShowLateButtonParams = { departmentId: string; value: boolean };

// 표시 전용 설정이다 — 출석 저장(saveAttendanceStatus)은 이 값과 무관하게 `지각`을 막지 않는다.
// 출석 입력·학생 상세 화면이 새 값을 읽도록 그 화면들도 함께 무효화한다.
export async function setShowLateButton(params: SetShowLateButtonParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (typeof params.value !== 'boolean') return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await updateDepartmentSettings(admin.department.id, { showLateButton: params.value }, admin.id);
    revalidatePath(SETTINGS_PATH);
    revalidatePath('/');
    revalidatePath('/students/[id]', 'page');
    return { ok: true };
  } catch (e) {
    return toFailure('지각 버튼 설정 실패', e, '설정을 저장하지 못했습니다. 다시 시도해 주세요.');
  }
}

export type SetShowTeacherAttendanceParams = { departmentId: string; value: boolean };

// 표시 전용 설정이다 — 출석 입력·통계 화면의 교사 탭만 숨기고, 기록과 권한은 바꾸지 않는다.
export async function setShowTeacherAttendance(params: SetShowTeacherAttendanceParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (typeof params.value !== 'boolean') return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await updateDepartmentSettings(admin.department.id, { showTeacherAttendance: params.value }, admin.id);
    revalidatePath(SETTINGS_PATH);
    revalidatePath('/');
    revalidatePath('/statistics');
    return { ok: true };
  } catch (e) {
    return toFailure('교사 출석 탭 설정 실패', e, '설정을 저장하지 못했습니다. 다시 시도해 주세요.');
  }
}

export type SetTermPresetParams = { departmentId: string; value: TermPreset };

// 화면 용어(반·교사·학생 / 목장·리더·청년). 모든 화면의 문구가 바뀌므로 레이아웃 전체를 무효화한다.
export async function setTermPreset(params: SetTermPresetParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (!isTermPreset(params.value)) return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await updateDepartmentSettings(admin.department.id, { termPreset: params.value }, admin.id);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) {
    return toFailure('화면 용어 설정 실패', e, '설정을 저장하지 못했습니다. 다시 시도해 주세요.');
  }
}

export type SetAgeDisplayParams = { departmentId: string; value: AgeDisplay };

// 학생 옆 표시(학년/나이/개월 수/기수). 출석·학생 상세·통계가 새 값으로 계산하도록 그 화면들도 무효화한다.
export async function setAgeDisplay(params: SetAgeDisplayParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (!isAgeDisplay(params.value)) return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await updateDepartmentSettings(admin.department.id, { ageDisplay: params.value }, admin.id);
    revalidatePath(SETTINGS_PATH);
    revalidatePath('/');
    revalidatePath('/statistics');
    revalidatePath('/students/[id]', 'page');
    return { ok: true };
  } catch (e) {
    return toFailure('학년·나이 표시 설정 실패', e, '설정을 저장하지 못했습니다. 다시 시도해 주세요.');
  }
}

export type SetReminderIncludeReviewParams = { departmentId: string; value: boolean };

// 켜면 총평이 비어 있는 반도 출석 미입력 리마인드 대상이 된다. 다음 발송부터 적용된다.
export async function setReminderIncludeReview(params: SetReminderIncludeReviewParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  if (typeof params.value !== 'boolean') return { ok: false, error: '잘못된 요청입니다.' };

  try {
    await updateDepartmentSettings(admin.department.id, { reminderIncludeReview: params.value }, admin.id);
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return toFailure('리마인드 총평 포함 설정 실패', e, '설정을 저장하지 못했습니다. 다시 시도해 주세요.');
  }
}
