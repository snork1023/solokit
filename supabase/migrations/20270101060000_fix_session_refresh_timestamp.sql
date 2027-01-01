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
