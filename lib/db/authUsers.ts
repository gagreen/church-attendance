import { createAdminClient } from '@/lib/supabase/admin';

// Supabase Auth 사용자(auth.users)를 admin API로 바꾼다. RLS가 적용되지 않으므로 호출 측 Server Action이
// 사용자 세션으로 권한을 먼저 확인해야 한다(관리자 재설정은 can_reset_password, 플래그 해제는 본인만).

// 다음 로그인 때 비밀번호를 바꾸게 하는 표시. app_metadata는 사용자가 직접 바꿀 수 없다.
export const MUST_CHANGE_PASSWORD = 'must_change_password';

export async function setTemporaryPassword(userId: string, password: string): Promise<void> {
  const { error } = await createAdminClient().auth.admin.updateUserById(userId, {
    password,
    app_metadata: { [MUST_CHANGE_PASSWORD]: true },
  });
  if (error) throw new Error(`임시 비밀번호 설정 실패: ${error.message}`);
}

// app_metadata는 키 단위로 병합되므로 이 키만 내린다.
export async function clearMustChangePassword(userId: string): Promise<void> {
  const { error } = await createAdminClient().auth.admin.updateUserById(userId, {
    app_metadata: { [MUST_CHANGE_PASSWORD]: false },
  });
  if (error) throw new Error(`비밀번호 변경 표시 해제 실패: ${error.message}`);
}
