'use server';

import { revalidatePath } from 'next/cache';
import { DEPARTMENT_ADMIN_ERROR, requireDepartmentAdmin } from '@/lib/auth';
import { toFailure, type SaveResult } from '@/lib/actionResult';
import { insertClass, reorganizeClassRows, updateClassRow, type ReorganizeGroup } from '@/lib/db/classes';
import { isUuid, normalizeClassIds, normalizeName } from '@/lib/masterValidation';
import { assertClassesInCurrentDepartment } from '@/lib/auth/permissions';
import { TERMS } from '@/lib/terms';

export type { SaveResult } from '@/lib/actionResult';

export type CreateClassParams = { departmentId: string; name: string };

export async function createClass(params: CreateClassParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  const terms = TERMS[admin.department.termPreset];
  const name = normalizeName(params.name);
  if (!name) return { ok: false, error: `${terms.class} 이름을 입력해 주세요. (50자 이내)` };

  try {
    await insertClass(name, admin.department.id, terms);
    revalidatePath('/settings');
    return { ok: true };
  } catch (e) {
    return toFailure('반 등록 실패', e, '등록에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type UpdateClassParams = { departmentId: string; classId: string; name?: string; isActive?: boolean };

// 비활성화(soft delete)는 배정된 학생·출석 기록을 그대로 두고 반 선택 드롭다운에서만 숨긴다.
export async function updateClass(params: UpdateClassParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  const terms = TERMS[admin.department.termPreset];
  if (!isUuid(params.classId)) return { ok: false, error: '잘못된 요청입니다.' };
  if (params.isActive !== undefined && typeof params.isActive !== 'boolean') {
    return { ok: false, error: '잘못된 요청입니다.' };
  }
  let name: string | undefined;
  if (params.name !== undefined) {
    const normalized = normalizeName(params.name);
    if (!normalized) return { ok: false, error: `${terms.class} 이름을 입력해 주세요. (50자 이내)` };
    name = normalized;
  }

  try {
    await assertClassesInCurrentDepartment(admin, [params.classId]);
    await updateClassRow({ classId: params.classId, name, isActive: params.isActive }, terms);
    revalidatePath('/settings');
    return { ok: true };
  } catch (e) {
    return toFailure('반 수정 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

export type ReorganizeClassesParams = { departmentId: string; groups: ReorganizeGroup[] };

// 재편성: 새 반을 만들어 활성 학생을 모두 옮기고 옛 반을 비활성화한다(과거 출석은 당시 반에 남는다).
// 빠진 학생·중복 배정·이름 중복은 DB 함수가 확인하고, 하나라도 어긋나면 전체를 취소한다.
export async function reorganizeClasses(params: ReorganizeClassesParams): Promise<SaveResult> {
  const admin = await requireDepartmentAdmin(params.departmentId);
  if (!admin) return DEPARTMENT_ADMIN_ERROR;
  const terms = TERMS[admin.department.termPreset];

  if (!Array.isArray(params.groups) || params.groups.length === 0) {
    return { ok: false, error: `새 ${terms.class}을 하나 이상 입력해 주세요.` };
  }
  const groups: ReorganizeGroup[] = [];
  for (const group of params.groups) {
    const name = normalizeName(group?.name);
    if (!name) return { ok: false, error: `${terms.class} 이름을 입력해 주세요. (50자 이내)` };
    const studentIds = normalizeClassIds(group.studentIds); // uuid 배열 검증
    if (!studentIds) return { ok: false, error: '잘못된 요청입니다.' };
    groups.push({ name, studentIds });
  }

  try {
    await reorganizeClassRows(admin.department.id, groups, terms);
    revalidatePath('/settings');
    revalidatePath('/');
    revalidatePath('/statistics');
    return { ok: true };
  } catch (e) {
    return toFailure('반 재편성 실패', e, '재편성에 실패했습니다. 바뀐 내용은 없습니다. 다시 시도해 주세요.');
  }
}
