'use server';

import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { toFailure, type SaveResult } from '@/lib/actionResult';
import { changeOwnPassword, getAccess, requireTeacher } from '@/lib/auth';
import { setTemporaryPassword } from '@/lib/db/authUsers';
import { canResetPassword, markTutorialSeen as markTutorialSeenRow } from '@/lib/db/teachers';
import { isUuid } from '@/lib/masterValidation';
import { checkNewPassword, generateTemporaryPassword } from '@/lib/auth/passwordRules';

export type ChangePasswordState = { error?: string };

// 본인 비밀번호 변경. 성공하면 홈으로 보내고, 홈이 소속 상태(배정 대기 등)에 맞는 화면으로 다시 보낸다.
export async function changePassword(_prev: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const password = formData.get('password');
  const check = checkNewPassword(password, formData.get('passwordConfirm'));
  if (!check.ok) return { error: check.error };

  let result: Awaited<ReturnType<typeof changeOwnPassword>>;
  try {
    result = await changeOwnPassword(password as string);
  } catch (e) {
    console.error('비밀번호 변경 중 예외:', e);
    result = { ok: false, reason: 'failed' };
  }
  if (!result.ok) {
    if (result.reason === 'unauthenticated') redirect('/login');
    return {
      error:
        result.reason === 'same_password'
          ? '지금 비밀번호와 다른 비밀번호를 입력해 주세요.'
          : result.reason === 'weak_password'
            ? '더 안전한 비밀번호를 입력해 주세요.'
            : '비밀번호를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.',
    };
  }
  redirect('/');
}

export type ResetPasswordResult = { ok: true; password: string } | { ok: false; error: string };

// 관리자 임시 비밀번호 재설정. 권한은 호출자 세션으로 can_reset_password가 판정하고, 통과했을 때만
// 서비스 키(admin API)로 비밀번호와 "다음 로그인 때 변경" 표시를 넣는다. 임시 비밀번호는 응답으로 한 번만 보여준다.
export async function resetPassword(params: { teacherId: string }): Promise<ResetPasswordResult> {
  const access = await getAccess();
  if (access.status !== 'ok' && access.status !== 'noDepartment') {
    return { ok: false, error: '권한이 없습니다. 새로고침해 주세요.' };
  }
  if (!isUuid(params.teacherId)) return { ok: false, error: '잘못된 요청입니다.' };
  const actorId = access.status === 'ok' ? access.teacher.id : access.account.id;

  try {
    if (!(await canResetPassword(params.teacherId))) {
      return { ok: false, error: '이 계정의 비밀번호를 재설정할 권한이 없습니다.' };
    }
    const password = generateTemporaryPassword(randomInt);
    await setTemporaryPassword(params.teacherId, password);
    console.info('임시 비밀번호 재설정:', { target: params.teacherId, actor: actorId });
    return { ok: true, password };
  } catch (e) {
    console.error('임시 비밀번호 재설정 실패:', e);
    return { ok: false, error: '재설정에 실패했습니다. 다시 시도해 주세요.' };
  }
}

// 첫 접속 튜토리얼을 완료하거나 건너뛴 본인 기록.
export async function markTutorialSeen(): Promise<SaveResult> {
  await requireTeacher();

  try {
    await markTutorialSeenRow();
    revalidatePath('/');
    return { ok: true };
  } catch (e) {
    return toFailure('튜토리얼 기록 저장 실패', e, '튜토리얼 기록을 저장하지 못했습니다. 다음에 접속하면 다시 보입니다.');
  }
}
