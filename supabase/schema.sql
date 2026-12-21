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
  avatar_url text,
  onboarding_completed boolean not null default false,
  terms_version text,
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists terms_version text;
alter table public.profiles add column if not exists terms_accepted_at timestamptz;
alter table public.profiles add column if not exists account_setup_completed boolean;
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
grant insert (id, display_name, avatar_url) on public.profiles to authenticated;
grant update (display_name, avatar_url, updated_at) on public.profiles to authenticated;
grant select, update on public.profiles to service_role;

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

create or replace function public.complete_account_setup(target_user_id uuid, accepted_terms_version text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  has_email_identity boolean;
  encrypted_password text;
begin
  if accepted_terms_version is null or length(trim(accepted_terms_version)) = 0 or length(accepted_terms_version) > 50 then
    return 'invalid_terms';
  end if;

  select exists (
    select 1
    from auth.identities
    where user_id = target_user_id and provider = 'email'
  ), users.encrypted_password
  into has_email_identity, encrypted_password
  from auth.users as users
  where users.id = target_user_id;

  if not found then return 'unavailable'; end if;
  if has_email_identity and coalesce(encrypted_password, '') = '' then return 'password_required'; end if;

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

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars_public_select" on storage.objects;
create policy "avatars_public_select"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'avatars');

drop policy if exists "avatars_user_insert" on storage.objects;
create policy "avatars_user_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and name ~ ('^' || (select auth.uid()::text) || '/avatar[.](jpg|png|webp)$')
  );

drop policy if exists "avatars_user_update" on storage.objects;
create policy "avatars_user_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and name ~ ('^' || (select auth.uid()::text) || '/avatar[.](jpg|png|webp)$')
  )
  with check (
    bucket_id = 'avatars'
    and name ~ ('^' || (select auth.uid()::text) || '/avatar[.](jpg|png|webp)$')
  );

drop policy if exists "avatars_user_delete" on storage.objects;
create policy "avatars_user_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and name ~ ('^' || (select auth.uid()::text) || '/avatar[.](jpg|png|webp)$')
  );
