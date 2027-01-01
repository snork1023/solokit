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

  select users.encrypted_password into encrypted_password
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
