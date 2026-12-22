import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

// 서비스 키는 RLS를 우회하므로 브라우저 번들에 들어오면 즉시 실패시킨다(server-only 패키지 대신).
if (typeof window !== 'undefined') {
  throw new Error('lib/supabase/admin.ts는 서버에서만 import할 수 있습니다.');
}

// Auth admin API 전용 클라이언트. 권한 판정은 호출 전에 사용자 세션(can_reset_password 등)으로 끝내야 한다.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다.');

  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
