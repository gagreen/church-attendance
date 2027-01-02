// 로컬 시드(supabase/seed.sql) 테스트 계정. 개발 모드 /login의 역할 버튼과 Server Action의 허용 목록이 함께 쓴다.
// 비밀번호는 클라이언트 번들에 들어가지 않도록 여기 두지 않고 lib/auth/index.ts(서버 전용)에 둔다.
export const SEED_ACCOUNTS = [
  { email: 'admin@example.com', label: '관리자 (교회 관리자 · 청소년부)' },
  { email: 'teacher1@example.com', label: '김교사 (청소년부 1·2반 + 초등부 겸임)' },
  { email: 'teacher2@example.com', label: '이교사 (청소년부 3·4반)' },
  { email: 'teacher3@example.com', label: '박교사 (청소년부 5·6반)' },
  { email: 'pastor@example.com', label: '최목사 (청소년부 교역자)' },
  { email: 'admin2@example.com', label: '정부장 (초등부 관리자)' },
  { email: 'newbie@example.com', label: '신규 (배정 대기)' },
  { email: 'pending@example.com', label: '한교사 (사전 등록 · 첫 로그인)' },
] as const;

export function isSeedAccountEmail(value: unknown): value is string {
  return SEED_ACCOUNTS.some((a) => a.email === value);
}
