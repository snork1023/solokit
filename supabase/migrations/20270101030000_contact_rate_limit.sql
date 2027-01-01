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
