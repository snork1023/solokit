alter table public.profiles
  add column if not exists personalization_enabled boolean not null default false,
  add column if not exists analytics_cookies_allowed boolean not null default false;

grant update (personalization_enabled, analytics_cookies_allowed) on public.profiles to authenticated;
