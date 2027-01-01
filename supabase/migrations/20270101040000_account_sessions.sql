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
    select s.id, s.created_at, s.refreshed_at, s.user_agent, s.id = current_session_id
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
