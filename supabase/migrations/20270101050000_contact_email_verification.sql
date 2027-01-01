create table if not exists public.contact_verification_email_limits (
  email_key text primary key,
  window_started_at timestamptz not null default now(),
  last_sent_at timestamptz not null default now(),
  attempt_count integer not null default 1
);

create table if not exists public.contact_verifications (
  id uuid primary key,
  email_key text not null,
  code_hash text not null,
  message_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0
);

create index if not exists contact_verifications_expiry_idx on public.contact_verifications (expires_at);
create index if not exists contact_verification_email_limits_window_idx on public.contact_verification_email_limits (window_started_at);
alter table public.contact_verification_email_limits enable row level security;
alter table public.contact_verifications enable row level security;
revoke all on public.contact_verification_email_limits, public.contact_verifications from public, anon, authenticated;

create or replace function public.issue_contact_verification(
  challenge_id uuid, target_email_key text, target_code_hash text, target_message_hash text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  issued boolean;
begin
  if challenge_id is null or target_email_key !~ '^[0-9a-f]{64}$'
     or target_code_hash !~ '^[0-9a-f]{64}$' or target_message_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  delete from public.contact_verifications where expires_at <= now();
  delete from public.contact_verification_email_limits where window_started_at <= now() - interval '1 hour';

  insert into public.contact_verification_email_limits as limits (email_key)
  values (target_email_key)
  on conflict (email_key) do update
  set last_sent_at = now(), attempt_count = limits.attempt_count + 1
  where limits.last_sent_at <= now() - interval '1 minute'
    and limits.attempt_count < 3
  returning true into issued;

  if issued is distinct from true then return false; end if;

  delete from public.contact_verifications where email_key = target_email_key;
  insert into public.contact_verifications (id, email_key, code_hash, message_hash, expires_at)
  values (challenge_id, target_email_key, target_code_hash, target_message_hash, now() + interval '10 minutes');
  return true;
end;
$$;

create or replace function public.consume_contact_verification(
  challenge_id uuid, candidate_code_hash text, candidate_message_hash text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  challenge public.contact_verifications%rowtype;
begin
  select * into challenge from public.contact_verifications where id = challenge_id for update;
  if not found then return false; end if;
  if challenge.expires_at <= now() then
    delete from public.contact_verifications where id = challenge_id;
    return false;
  end if;
  if challenge.code_hash = candidate_code_hash and challenge.message_hash = candidate_message_hash then
    delete from public.contact_verifications where id = challenge_id;
    return true;
  end if;
  update public.contact_verifications set attempts = attempts + 1 where id = challenge_id;
  delete from public.contact_verifications where id = challenge_id and attempts >= 5;
  return false;
end;
$$;

revoke all on function public.issue_contact_verification(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.consume_contact_verification(uuid, text, text) from public, anon, authenticated;
grant execute on function public.issue_contact_verification(uuid, text, text, text) to service_role;
grant execute on function public.consume_contact_verification(uuid, text, text) to service_role;
