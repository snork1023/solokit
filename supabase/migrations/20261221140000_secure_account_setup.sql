alter table public.profiles add column if not exists terms_version text;
alter table public.profiles add column if not exists terms_accepted_at timestamptz;

revoke update (account_setup_completed) on public.profiles from public, anon, authenticated;

grant update (display_name, avatar_url, updated_at) on public.profiles to authenticated;
grant select, update on public.profiles to service_role;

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

update storage.buckets
set file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'avatars';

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
