'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { CHURCH_ADMIN_ERROR, requireChurchAdmin } from '@/lib/auth';
import { toFailure, type SaveResult } from '@/lib/actionResult';
import {
  insertDepartment,
  listDepartmentsForChurchAdmin,
  moveDepartmentRow,
  updateDepartmentRow,
  type DepartmentAdminRow,
} from '@/lib/db/departments';
import { listAccountsForChurchAdmin, updateAccountRow, type AccountAdminRow } from '@/lib/db/teachers';
import { isUuid, normalizeName } from '@/lib/masterValidation';

export type { DepartmentAdminRow } from '@/lib/db/departments';
export type { AccountAdminRow } from '@/lib/db/teachers';

export type ChurchAdminData = {
  currentTeacherId: string;
  departments: DepartmentAdminRow[];
  accounts: AccountAdminRow[];
};

const INVALID = { ok: false, error: '잘못된 요청입니다.' } as const;
const NAME_ERROR = { ok: false, error: '부서 이름을 입력해 주세요. (50자 이내)' } as const;

// 부서 탭 데이터. 교회 관리자가 아니면 홈으로 보낸다.
export async function getChurchAdminData(): Promise<ChurchAdminData> {
  const admin = await requireChurchAdmin();
  if (!admin) redirect('/');

  const [departments, accounts] = await Promise.all([listDepartmentsForChurchAdmin(), listAccountsForChurchAdmin()]);
  return { currentTeacherId: admin.id, departments, accounts };
}

// 부서 상태가 바뀌면 헤더 부서 목록·현재 부서도 달라지므로 모든 화면을 다시 그린다.
function revalidateAll() {
  revalidatePath('/', 'layout');
}

export async function createDepartment(params: { name: string }): Promise<SaveResult> {
  const admin = await requireChurchAdmin();
  if (!admin) return CHURCH_ADMIN_ERROR;
  const name = normalizeName(params.name);
  if (!name) return NAME_ERROR;

  try {
    await insertDepartment(name);
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return toFailure('부서 추가 실패', e, '추가에 실패했습니다. 다시 시도해 주세요.');
  }
}

// 이름 변경·비활성화·재활성화. 비활성 부서는 헤더·일상 업무에서 빠지지만 소속·반·출석 기록은 그대로 남는다.
export async function updateDepartment(params: {
  departmentId: string;
  name?: string;
  isActive?: boolean;
}): Promise<SaveResult> {
  const admin = await requireChurchAdmin();
  if (!admin) return CHURCH_ADMIN_ERROR;
  if (!isUuid(params.departmentId)) return INVALID;
  if (params.isActive !== undefined && typeof params.isActive !== 'boolean') return INVALID;
  let name: string | undefined;
  if (params.name !== undefined) {
    const normalized = normalizeName(params.name);
    if (!normalized) return NAME_ERROR;
    name = normalized;
  }

  try {
    await updateDepartmentRow(params.departmentId, { name, isActive: params.isActive }, admin.id);
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return toFailure('부서 수정 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

// 한 칸 위/아래. 현재 순서 기준 이동은 DB 함수가 원자적으로 한다.
export async function moveDepartment(params: { departmentId: string; direction: 'up' | 'down' }): Promise<SaveResult> {
  const admin = await requireChurchAdmin();
  if (!admin) return CHURCH_ADMIN_ERROR;
  if (!isUuid(params.departmentId) || (params.direction !== 'up' && params.direction !== 'down')) return INVALID;

  try {
    await moveDepartmentRow(params.departmentId, params.direction);
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return toFailure('부서 순서 변경 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}

// 교회 관리자 지정·해제와 계정 차단·해제. 마지막 활성 교회 관리자를 잃게 하는 변경은 DB 트리거가 거부한다.
export async function updateAccount(params: {
  teacherId: string;
  isChurchAdmin?: boolean;
  isActive?: boolean;
}): Promise<SaveResult> {
  const admin = await requireChurchAdmin();
  if (!admin) return CHURCH_ADMIN_ERROR;
  if (!isUuid(params.teacherId)) return INVALID;
  if (params.isChurchAdmin !== undefined && typeof params.isChurchAdmin !== 'boolean') return INVALID;
  if (params.isActive !== undefined && typeof params.isActive !== 'boolean') return INVALID;
  // 본인 차단은 즉시 접근을 잃어 스스로 되돌릴 수 없으므로 막는다(DB 트리거도 같은 검사를 한다).
  if (params.isActive === false && params.teacherId === admin.id) {
    return { ok: false, error: '본인 계정은 차단할 수 없습니다.' };
  }

  try {
    await updateAccountRow(params.teacherId, { isChurchAdmin: params.isChurchAdmin, isActive: params.isActive });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return toFailure('계정 수정 실패', e, '저장에 실패했습니다. 다시 시도해 주세요.');
  }
}
