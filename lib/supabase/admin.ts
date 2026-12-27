import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

// 서비스 키는 RLS를 우회하므로 브라우저 번들에 들어오면 즉시 실패시킨다(server-only 패키지 대신).
if (typeof window !== 'undefined') {
  throw new Error('lib/supabase/admin.ts는 서버에서만 import할 수 있습니다.');
}

// 쓰는 곳은 둘뿐이다: Auth admin API(호출 전에 사용자 세션의 can_reset_password 등으로 권한 판정)와
// 리마인드 발송(로그인 사용자가 없는 cron. 호출 전에 CRON_SECRET 확인).
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다.');

  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
