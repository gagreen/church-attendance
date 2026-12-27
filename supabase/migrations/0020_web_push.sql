-- 출석 미입력 리마인드(웹 푸시): 부서별 총평 포함 설정, 기기별 구독, 발송 기록.

-- 1) 부서 설정. 수정 권한은 기존 departments_update 정책(그 부서 admin)을 그대로 쓴다.
alter table departments add column reminder_include_review boolean not null default true;
grant update (reminder_include_review) on departments to authenticated;

-- 2) 기기(브라우저)별 구독
create table push_subscriptions (
  -- 서버가 이 주소로 POST하므로 알려진 푸시 서비스의 https 주소만 받는다(내부망 요청 방지).
  -- 앱의 lib/notifications/subscription.ts와 같은 규칙이다.
  endpoint text primary key check (
    char_length(endpoint) <= 2048
    and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com))/[!-~]+$'
  ),
  teacher_id uuid not null references teachers(id) on delete cascade,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'), -- P-256 공개키 65바이트(base64url)
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'), -- 16바이트(base64url)
  created_at timestamptz not null default now()
);
create index push_subscriptions_teacher_idx on push_subscriptions (teacher_id);

-- 3) 발송 기록. 먼저 insert한 호출만 발송해서 cron이 두 번 와도 한 번만 보낸다.
create table notification_log (
  dedupe_key text not null,
  teacher_id uuid not null references teachers(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (dedupe_key, teacher_id)
);

alter table push_subscriptions enable row level security;
alter table notification_log enable row level security;

create policy push_subscriptions_select on push_subscriptions for select
  using (teacher_id = auth.uid() and private.is_account_active());
create policy push_subscriptions_delete on push_subscriptions for delete
  using (teacher_id = auth.uid() and private.is_account_active());

revoke all on push_subscriptions, notification_log from anon, authenticated, service_role;
grant select, delete on push_subscriptions to authenticated, service_role;
grant select, insert, delete on notification_log to service_role;

-- 발송 대상 계산은 로그인 사용자가 없는 cron이 service_role로 한다. 읽기만 준다.
grant select on
  departments, teacher_departments, teachers, classes, teacher_classes, students, attendance, class_weekly_reviews
to service_role;

-- 4) 구독 저장. 같은 기기에서 다른 계정이 켜면 소유자를 바꿔야 하는데, 남의 행은 RLS로 update할 수 없어 함수로 한다.
create function save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.is_account_active() then
    raise exception 'account_not_active' using errcode = '42501';
  end if;

  insert into push_subscriptions (endpoint, teacher_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set teacher_id = excluded.teacher_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end;
$$;

revoke execute on function save_push_subscription(text, text, text) from public, anon;
grant execute on function save_push_subscription(text, text, text) to authenticated;
