create extension if not exists pgcrypto;

create table if not exists public.guides (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  category text not null,
  content text not null,
  created_at timestamptz default now()
);

create table if not exists public.system_status (
  id text primary key,
  status text not null,
  updated_at timestamptz default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (
    display_name is null
    or (length(trim(display_name)) between 1 and 80)
  ),
  onboarding_completed boolean not null default false,
  terms_version text,
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists terms_version text;
alter table public.profiles add column if not exists terms_accepted_at timestamptz;
alter table public.profiles add column if not exists account_setup_completed boolean;
alter table public.profiles add column if not exists personalization_enabled boolean not null default false;
alter table public.profiles add column if not exists analytics_cookies_allowed boolean not null default false;
update public.profiles set account_setup_completed = true where account_setup_completed is null;
alter table public.profiles alter column account_setup_completed set default false;
alter table public.profiles alter column account_setup_completed set not null;

create or replace function public.enforce_display_name_length()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.display_name is null or char_length(new.display_name) <= 20 then return new; end if;
  if tg_op = 'UPDATE' and new.display_name is not distinct from old.display_name then return new; end if;
  raise exception 'Display name must be 20 characters or fewer.' using errcode = '23514';
end;
$$;

drop trigger if exists profiles_display_name_length on public.profiles;
create trigger profiles_display_name_length
  before insert or update of display_name on public.profiles
  for each row execute function public.enforce_display_name_length();

alter table public.profiles enable row level security;

grant select on public.profiles to authenticated;
revoke insert, update on public.profiles from public, anon, authenticated;
revoke insert (onboarding_completed), update (onboarding_completed) on public.profiles from public, anon, authenticated;
grant insert (id, display_name) on public.profiles to authenticated;
grant update (display_name, updated_at, personalization_enabled, analytics_cookies_allowed) on public.profiles to authenticated;
grant select, update on public.profiles to service_role;

create or replace function public.list_account_sessions()
returns table (
  id uuid,
  created_at timestamptz,
  refreshed_at timestamptz,
  user_agent text,
  is_current boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  current_session_id uuid := (auth.jwt() ->> 'session_id')::uuid;
begin
  if current_user_id is null or current_session_id is null or not exists (
    select 1 from auth.sessions s
    where s.id = current_session_id and s.user_id = current_user_id
  ) then
    raise exception 'Your session is no longer available. Please sign in again.' using errcode = '28000';
  end if;

  return query
    select s.id, s.created_at, s.refreshed_at at time zone 'UTC', s.user_agent, s.id = current_session_id
    from auth.sessions s
    where s.user_id = current_user_id
    order by (s.id = current_session_id) desc, s.created_at desc;
end;
$$;

create or replace function public.revoke_account_session(target_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  current_session_id uuid := (auth.jwt() ->> 'session_id')::uuid;
begin
  if current_user_id is null or current_session_id is null or not exists (
    select 1 from auth.sessions s
    where s.id = current_session_id and s.user_id = current_user_id
  ) then
    raise exception 'Your session is no longer available. Please sign in again.' using errcode = '28000';
  end if;

  if target_session_id is null or target_session_id = current_session_id then
    raise exception 'Use sign out this device to end your current session.' using errcode = '22023';
  end if;

  delete from auth.sessions s
  where s.id = target_session_id and s.user_id = current_user_id;
  return found;
end;
$$;

revoke all on function public.list_account_sessions() from public, anon, authenticated;
revoke all on function public.revoke_account_session(uuid) from public, anon, authenticated;
grant execute on function public.list_account_sessions() to authenticated;
grant execute on function public.revoke_account_session(uuid) to authenticated;

create table if not exists public.onboarding_attempt_limits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 0
);

alter table public.onboarding_attempt_limits add column if not exists underage_reported boolean not null default false;

alter table public.onboarding_attempt_limits enable row level security;
revoke all on public.onboarding_attempt_limits from public, anon, authenticated;

create or replace function public.consume_onboarding_attempt(target_user_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  insert into public.onboarding_attempt_limits as limits (user_id, window_started_at, attempt_count)
  values (target_user_id, now(), 1)
  on conflict (user_id) do update
  set window_started_at = case
        when limits.window_started_at <= now() - interval '1 minute' then now()
        else limits.window_started_at
      end,
      attempt_count = case
        when limits.window_started_at <= now() - interval '1 minute' then 1
        else limits.attempt_count + 1
      end
  returning attempt_count <= 10;
$$;

revoke all on function public.consume_onboarding_attempt(uuid) from public, anon, authenticated;
grant execute on function public.consume_onboarding_attempt(uuid) to service_role;

create table if not exists public.contact_rate_limits (
  client_key text primary key,
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 0
);

alter table public.contact_rate_limits enable row level security;
revoke all on public.contact_rate_limits from public, anon, authenticated;

-- 5 messages per visitor per hour, and 100 per day overall to cap email costs.
create or replace function public.consume_contact_attempt(client_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  visitor_count integer;
  total_count integer;
begin
  delete from public.contact_rate_limits as limits
  where limits.window_started_at <= now() - interval '1 day';

  insert into public.contact_rate_limits as limits (client_key, attempt_count)
  values (consume_contact_attempt.client_key, 1)
  on conflict on constraint contact_rate_limits_pkey do update
  set window_started_at = case
        when limits.window_started_at <= now() - interval '1 hour' then now()
        else limits.window_started_at
      end,
      attempt_count = case
        when limits.window_started_at <= now() - interval '1 hour' then 1
        else limits.attempt_count + 1
      end
  returning attempt_count into visitor_count;

  if visitor_count > 5 then return false; end if;

  insert into public.contact_rate_limits as limits (client_key, attempt_count)
  values ('all', 1)
  on conflict on constraint contact_rate_limits_pkey do update
  set attempt_count = limits.attempt_count + 1
  returning attempt_count into total_count;

  return total_count <= 100;
end;
$$;

revoke all on function public.consume_contact_attempt(text) from public, anon, authenticated;
grant execute on function public.consume_contact_attempt(text) to service_role;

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

create or replace function public.complete_account_setup(target_user_id uuid, accepted_terms_version text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  encrypted_password text;
begin
  if accepted_terms_version is null or length(trim(accepted_terms_version)) = 0 or length(accepted_terms_version) > 50 then
    return 'invalid_terms';
  end if;

  select users.encrypted_password
  into encrypted_password
  from auth.users as users
  where users.id = target_user_id;

  if not found then return 'unavailable'; end if;
  if coalesce(encrypted_password, '') = '' then return 'password_required'; end if;

  update public.profiles
  set account_setup_completed = true,
      terms_version = accepted_terms_version,
      terms_accepted_at = now(),
      updated_at = now()
  where id = target_user_id and onboarding_completed = false;

  if found then return 'completed'; end if;
  return 'already_complete';
end;
$$;

revoke all on function public.complete_account_setup(uuid, text) from public, anon, authenticated;
grant execute on function public.complete_account_setup(uuid, text) to service_role;

create or replace function public.record_onboarding_decision(target_user_id uuid, eligible boolean, target_display_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  requires_deletion boolean;
begin
  select underage_reported into requires_deletion
  from public.onboarding_attempt_limits
  where user_id = target_user_id
  for update;
  if not found then return 'unavailable'; end if;

  if requires_deletion or not eligible then
    update public.onboarding_attempt_limits set underage_reported = true where user_id = target_user_id;
    update public.profiles set onboarding_completed = false where id = target_user_id;
    return 'underage';
  end if;

  update public.profiles
  set display_name = target_display_name,
      onboarding_completed = true,
      updated_at = now()
  where id = target_user_id
    and onboarding_completed = false
    and account_setup_completed = true;
  if found then return 'completed'; end if;
  if exists (
    select 1 from public.profiles
    where id = target_user_id and account_setup_completed = false
  ) then
    return 'setup_required';
  end if;
  return 'already_complete';
end;
$$;

revoke all on function public.record_onboarding_decision(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.record_onboarding_decision(uuid, boolean, text) to service_role;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();

with profiles_to_create as (
  select
    users.id,
    coalesce(
      nullif(trim(users.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(users.raw_user_meta_data ->> 'full_name'), '')
    ) as metadata_name
  from auth.users as users
  where not exists (select 1 from public.profiles where profiles.id = users.id)
)
insert into public.profiles (id, display_name, onboarding_completed, account_setup_completed)
select
  id,
  case when char_length(metadata_name) <= 20 then metadata_name else null end,
  false,
  true
from profiles_to_create
on conflict (id) do nothing;

alter table public.guides enable row level security;
alter table public.system_status enable row level security;

drop policy if exists "guides_public_select" on public.guides;
create policy "guides_public_select"
  on public.guides
  for select
  to anon, authenticated
  using (true);

drop policy if exists "system_status_public_select" on public.system_status;
create policy "system_status_public_select"
  on public.system_status
  for select
  to anon, authenticated
  using (true);
