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
      account_setup_completed = true,
      onboarding_completed = true,
      updated_at = now()
  where id = target_user_id and onboarding_completed = false;
  if found then return 'completed'; end if;
  return 'already_complete';
end;
$$;

revoke all on function public.record_onboarding_decision(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.record_onboarding_decision(uuid, boolean, text) to service_role;
