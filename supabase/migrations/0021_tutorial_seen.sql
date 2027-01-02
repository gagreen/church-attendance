-- 첫 접속 튜토리얼을 본 시각(계정당 하나). null이면 아직 안 봤다. 기본값과 백필이 없으므로 기존 사용자도 한 번 본다.
alter table teachers add column tutorial_seen_at timestamptz;

-- 본인 기록만 남긴다. teachers의 update는 교회 관리자에게만 열려 있어, 본인 행 update 정책 대신 이 함수만 연다.
create function mark_tutorial_seen() returns void
language sql security definer set search_path = public as $$
  update teachers set tutorial_seen_at = now() where id = auth.uid() and tutorial_seen_at is null;
$$;

revoke execute on function mark_tutorial_seen() from public, anon;
grant execute on function mark_tutorial_seen() to authenticated;
