// 이메일·비밀번호 가입과 비밀번호 변경의 입력 검증, 임시 비밀번호 생성. 서버 액션이 클라이언트 값을 다시 검사할 때 쓴다.
import { isValidEmail, normalizeEmail, normalizeName } from '@/lib/masterValidation';

// Supabase Auth의 최소 길이 설정(로컬 config.toml·프로덕션 대시보드)과 같은 값이어야 한다.
export const PASSWORD_MIN_LENGTH = 8;
// bcrypt는 72바이트 이후를 무시하므로 그보다 긴 비밀번호는 받지 않는다(한글은 글자당 3바이트).
const PASSWORD_MAX_BYTES = 72;

export type PasswordCheck = { ok: true } | { ok: false; error: string };

export function checkNewPassword(password: unknown, confirm: unknown): PasswordCheck {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: `비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상이어야 합니다.` };
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return { ok: false, error: '비밀번호가 너무 깁니다. (영문 기준 72자 이내)' };
  }
  if (password !== confirm) return { ok: false, error: '비밀번호 확인이 일치하지 않습니다.' };
  return { ok: true };
}

export type SignUpInput =
  | { ok: true; name: string; email: string; password: string }
  | { ok: false; error: string };

export function parseSignUp(form: { name: unknown; email: unknown; password: unknown; passwordConfirm: unknown }): SignUpInput {
  const name = normalizeName(form.name);
  if (!name) return { ok: false, error: '이름을 입력해 주세요. (50자 이내)' };
  const email = normalizeEmail(typeof form.email === 'string' ? form.email : '');
  if (!isValidEmail(email)) return { ok: false, error: '이메일 형식이 올바르지 않습니다.' };
  const password = checkNewPassword(form.password, form.passwordConfirm);
  if (!password.ok) return password;
  return { ok: true, name, email, password: form.password as string };
}

// 0/O, 1/l/I처럼 전달할 때 헷갈리는 글자는 뺀다.
export const TEMPORARY_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
export const TEMPORARY_PASSWORD_LENGTH = 10;

// randomInt는 [0, max) 균등 난수(서버에서는 node:crypto의 randomInt). 테스트에서 주입할 수 있게 인자로 받는다.
export function generateTemporaryPassword(randomInt: (max: number) => number): string {
  let result = '';
  for (let i = 0; i < TEMPORARY_PASSWORD_LENGTH; i++) {
    result += TEMPORARY_PASSWORD_ALPHABET[randomInt(TEMPORARY_PASSWORD_ALPHABET.length)];
  }
  return result;
}
