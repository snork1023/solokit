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