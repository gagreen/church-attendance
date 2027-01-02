import type { EmailOtpType } from '@supabase/supabase-js';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { MUST_CHANGE_PASSWORD, clearMustChangePassword } from '@/lib/db/authUsers';
import {
  type Account,
  findAccountById,
  listActiveDepartments,
  listMyMemberships,
  registerSelf,
  type Department,
  type Membership,
  type TeacherRole,
} from '@/lib/db/teachers';
import { DEPARTMENT_COOKIE, pickCurrentDepartment } from '@/lib/auth/departmentSelection';

export type { Department, Membership, TeacherRole };

// 현재 요청의 사용자와 현재 부서. role은 현재 부서에서의 역할(교회 관리자는 모든 부서에서 admin).
// memberships: 이용 가능한 부서와 역할(헤더 부서 선택 목록). 교회 관리자는 모든 활성 부서에 admin.
export type Teacher = {
  id: string;
  email: string;
  name: string;
  isChurchAdmin: boolean;
  tutorialSeen: boolean; // 첫 접속 튜토리얼을 봤는지(계정당 하나)
  department: Department;
  role: TeacherRole;
  memberships: Membership[];
};

export type Access =
  | { status: 'unauthenticated' }
  // 교회 관리자가 막은 계정(teachers.is_active = false)
  | { status: 'blocked'; email: string | undefined }
  // 관리자가 임시 비밀번호로 재설정한 계정. 본인이 새 비밀번호로 바꿀 때까지 비밀번호 변경 화면만 연다.
  | { status: 'mustChangePassword'; email: string | undefined }
  // 로그인은 됐지만 활성 부서 소속이 없음(배정 대기)
  | { status: 'pending'; email: string | undefined }
  // 교회 관리자인데 활성 부서가 하나도 없음. 부서를 만들거나 다시 켤 수 있도록 관리의 교회 관리 탭만 연다.
  | { status: 'noDepartment'; account: Account }
  | { status: 'ok'; teacher: Teacher };

// 현재 요청의 접근 상태. Supabase Auth는 Google 계정이면 누구나 로그인에 성공시키므로, 실제 허용 여부는
// 부서 소속으로 판단한다. 요청당 한 번만 계산한다(cache).
// 현재 부서는 쿠키로 고른 부서가 이용 가능한 부서면 그 부서, 아니면 목록의 첫 부서다.
export const getAccess = cache(async (): Promise<Access> => {
  const supabase = await createClient();
  // getSession()은 쿠키를 검증 없이 신뢰하므로 서버에서는 getUser()로 토큰을 확인한다.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: 'unauthenticated' };

  const account = await findAccountById(user.id);
  if (!account) return { status: 'pending', email: user.email };
  if (!account.isActive) return { status: 'blocked', email: account.email };
  // getUser()는 Auth 서버의 최신 사용자 정보라 플래그 변경이 JWT 갱신을 기다리지 않고 바로 반영된다.
  if (user.app_metadata?.[MUST_CHANGE_PASSWORD] === true) return { status: 'mustChangePassword', email: account.email };

  const memberships: Membership[] = account.isChurchAdmin
    ? (await listActiveDepartments()).map((department) => ({ department, role: 'admin' }))
    : await listMyMemberships(account.id);
  const current = pickCurrentDepartment(memberships, (await cookies()).get(DEPARTMENT_COOKIE)?.value);
  if (!current) return account.isChurchAdmin ? { status: 'noDepartment', account } : { status: 'pending', email: account.email };

  return {
    status: 'ok',
    teacher: {
      id: account.id,
      email: account.email,
      name: account.name,
      isChurchAdmin: account.isChurchAdmin,
      tutorialSeen: account.tutorialSeen,
      department: current.department,
      role: current.role,
      memberships,
    },
  };
});

// 보호된 페이지/Server Action 진입부에서 호출한다. 배정 대기면 대기 화면, 차단이면 로그인 화면으로 보낸다.
export async function requireTeacher(): Promise<Teacher> {
  const access = await getAccess();
  if (access.status === 'ok') return access.teacher;
  if (access.status === 'pending') redirect('/pending');
  if (access.status === 'noDepartment') redirect('/settings');
  if (access.status === 'mustChangePassword') redirect('/account/password');
  redirect(access.status === 'blocked' ? '/login?error=blocked' : '/login');
}

// 마스터 관리 화면·액션 전용 가드. 현재 부서 관리자가 아니면 홈으로 보낸다.
// DB 쪽 RLS(dept_role)가 같은 조건을 한 번 더 강제하지만, 화면은 애초에 열리지 않게 한다.
export async function requireAdmin(): Promise<Teacher> {
  const teacher = await requireTeacher();
  if (teacher.role !== 'admin') redirect('/');
  return teacher;
}

// 부서 단위 쓰기 액션 전용. 쿠키의 현재 부서가 아니라 화면을 렌더할 때 쓴 부서(departmentId)를 대상으로 하고,
// 그 부서의 관리자인지 확인한다. 다른 탭에서 부서를 바꿔도 이전 탭의 요청은 그 탭이 보여 준 부서에만 반영된다.
// 반환값의 department·role은 그 부서 기준이다. 권한이 없으면 null.
export async function requireDepartmentAdmin(departmentId: unknown): Promise<Teacher | null> {
  const teacher = await requireTeacher();
  const membership = teacher.memberships.find((m) => m.department.id === departmentId);
  if (membership?.role !== 'admin') return null;
  return { ...teacher, department: membership.department, role: 'admin' };
}

// 교회 관리자 전용(부서 생성·수정, 교회 관리자 지정, 계정 차단) 액션의 가드. 활성 부서가 없어도 통과한다.
// 배정 대기·차단·미로그인은 requireTeacher처럼 다른 화면으로 보내고, 그 외 교회 관리자가 아니면 null.
export async function requireChurchAdmin(): Promise<Account | null> {
  const access = await getAccess();
  if (access.status === 'noDepartment') return access.account;
  const teacher = await requireTeacher();
  if (!teacher.isChurchAdmin) return null;
  const { id, email, name, tutorialSeen } = teacher;
  return { id, email, name, isActive: true, isChurchAdmin: true, tutorialSeen };
}

export const CHURCH_ADMIN_ERROR = { ok: false, error: '교회 관리자만 할 수 있습니다. 새로고침해 주세요.' } as const;

export const DEPARTMENT_ADMIN_ERROR = { ok: false, error: '이 부서의 관리 권한이 없습니다. 새로고침해 주세요.' } as const;

// OAuth 콜백 URL의 기준이 되는 현재 사이트 origin. 로컬·Vercel(프로덕션/프리뷰)에서 코드 변경 없이 동작하도록
// 요청 헤더에서 구한다. 이 값은 Supabase Auth의 Redirect URLs 허용 목록에 등록되어 있어야 한다.
async function getOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host ?? '') ? 'http' : 'https');
  if (!host) throw new Error('요청 host를 확인할 수 없습니다.');
  return `${proto}://${host}`;
}

// Google 로그인 시작: Supabase가 만들어준 Google 인증 URL을 반환한다(PKCE verifier는 쿠키에 저장됨).
export async function startGoogleSignIn(
  next: string
): Promise<{ ok: true; url: string } | { ok: false }> {
  const supabase = await createClient();
  const redirectTo = `${await getOrigin()}/auth/callback?next=${encodeURIComponent(next)}`;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      // 교회 공용 기기에서 다른 계정으로 바꿔 로그인할 수 있도록 매번 계정 선택 화면을 띄운다.
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error || !data.url) {
    console.error('Google 로그인 시작 실패:', error?.message);
    return { ok: false };
  }
  return { ok: true, url: data.url };
}

export type SignInFailure = 'auth_failed' | 'blocked';
export type PasswordSignInFailure = SignInFailure | 'invalid_credentials' | 'email_not_confirmed';

// 로컬 시드 계정 공통 비밀번호(supabase/seed.sql). 프로덕션에는 이 비밀번호의 계정이 없다.
const SEED_PASSWORD = 'password123';

// 이메일·비밀번호 로그인. 로그인 뒤에는 Google 로그인과 같은 절차(계정 등록·사전 등록 연결·차단 확인)를 거친다.
// 이메일이 없는 것과 비밀번호가 틀린 것은 구분하지 않는다(계정 존재 여부 노출 방지).
export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<{ ok: true } | { ok: false; reason: PasswordSignInFailure }> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code === 'invalid_credentials') return { ok: false, reason: 'invalid_credentials' };
    if (error.code === 'email_not_confirmed') return { ok: false, reason: 'email_not_confirmed' };
    console.error('비밀번호 로그인 실패:', error.code, error.message);
    return { ok: false, reason: 'auth_failed' };
  }
  return finishSignIn();
}

// 개발 모드 테스트 계정 로그인. 호출 측(Server Action)이 개발 모드·시드 이메일 여부를 먼저 확인한다.
export async function signInWithSeedPassword(email: string) {
  return signInWithEmailPassword(email, SEED_PASSWORD);
}

export type SignUpFailure = 'weak_password' | 'rate_limited' | 'failed';

// 이메일 가입. 확인 메일의 링크(/auth/confirm)를 눌러야 확인된 계정이 되고 로그인할 수 있다.
// 이미 가입된 이메일이어도 Supabase는 같은 성공 응답을 준다(계정 존재 여부 노출 방지) — 호출 측도 구분하지 않는다.
// 이름은 raw_user_meta_data.name으로 넘기면 register_self가 계정 이름으로 쓴다.
export async function signUpWithEmailPassword(params: {
  name: string;
  email: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; reason: SignUpFailure }> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: params.email,
    password: params.password,
    options: { data: { name: params.name } },
  });
  // 확인된 계정이 이미 있으면 설정에 따라 오류로 알려 주기도 한다. 화면은 성공과 같게 보여 존재 여부를 숨긴다.
  if (error?.code === 'user_already_exists' || error?.code === 'email_exists') return { ok: true };
  if (error) return { ok: false, reason: toEmailFailure(error) };
  return { ok: true };
}

// 가입 확인 메일 다시 보내기. 결과는 이메일 존재 여부와 무관하게 같게 다룬다.
export async function resendSignUpConfirmation(email: string): Promise<{ ok: true } | { ok: false; reason: SignUpFailure }> {
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: 'signup', email });
  if (error) return { ok: false, reason: toEmailFailure(error) };
  return { ok: true };
}

function toEmailFailure(error: { code?: string; message: string }): SignUpFailure {
  if (error.code === 'weak_password') return 'weak_password';
  if (error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') return 'rate_limited';
  console.error('이메일 인증 요청 실패:', error.code, error.message);
  return 'failed';
}

// 확인 메일 링크(token_hash 방식)를 검증해 세션을 만든다. 코드 교환과 달리 가입한 브라우저가 아니어도 된다.
export async function completeEmailConfirmation(
  tokenHash: string,
  type: EmailOtpType
): Promise<{ ok: true } | { ok: false; reason: SignInFailure | 'link_invalid' }> {
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) {
    console.error('확인 링크 검증 실패:', error.code, error.message);
    return { ok: false, reason: 'link_invalid' };
  }
  return finishSignIn();
}

export type PasswordChangeFailure = 'unauthenticated' | 'same_password' | 'weak_password' | 'failed';

// 본인 비밀번호 변경(현재 비밀번호는 받지 않는다 — 로그인 세션으로 충분). Google로만 쓰던 계정은 이걸로 비밀번호가 생긴다.
// 관리자 재설정 표시가 있으면 변경 성공 뒤 서버에서 내린다(app_metadata는 본인이 못 바꾼다).
export async function changeOwnPassword(password: string): Promise<{ ok: true } | { ok: false; reason: PasswordChangeFailure }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: 'unauthenticated' };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === 'same_password') return { ok: false, reason: 'same_password' };
    if (error.code === 'weak_password') return { ok: false, reason: 'weak_password' };
    console.error('비밀번호 변경 실패:', error.code, error.message);
    return { ok: false, reason: 'failed' };
  }

  if (user.app_metadata?.[MUST_CHANGE_PASSWORD] === true) await clearMustChangePassword(user.id);
  return { ok: true };
}

// OAuth 콜백에서 받은 code를 세션으로 교환한 뒤 로그인 후속 절차를 밟는다.
export async function completeSignIn(code: string): Promise<{ ok: true } | { ok: false; reason: SignInFailure }> {
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error('세션 교환 실패:', error.message);
    return { ok: false, reason: 'auth_failed' };
  }
  return finishSignIn();
}

// 계정 등록(register_self) 후 차단 계정이면 세션을 폐기한다. 소속이 없는 사용자는 성공으로 돌려보내고,
// 이동한 페이지의 requireTeacher()가 대기 화면으로 보낸다.
async function finishSignIn(): Promise<{ ok: true } | { ok: false; reason: SignInFailure }> {
  const supabase = await createClient();
  try {
    await registerSelf();
  } catch (e) {
    console.error('계정 등록 실패:', e);
    await supabase.auth.signOut({ scope: 'local' });
    return { ok: false, reason: 'auth_failed' };
  }

  const access = await getAccess();
  if (access.status === 'blocked') {
    await supabase.auth.signOut({ scope: 'local' });
    return { ok: false, reason: 'blocked' };
  }
  if (access.status === 'unauthenticated') return { ok: false, reason: 'auth_failed' };
  return { ok: true };
}

export async function signOutCurrentUser(): Promise<void> {
  const supabase = await createClient();
  // 'local': 이 기기의 세션만 종료한다 — 다른 기기(예: 교사의 휴대폰) 로그인은 유지된다.
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) console.error('로그아웃 실패:', error.message);
}
