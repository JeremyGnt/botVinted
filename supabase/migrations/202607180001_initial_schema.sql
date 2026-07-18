begin;

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  is_owner boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null default 'mock',
  name text not null check (char_length(name) between 2 and 80),
  query text not null default '',
  include_terms text[] not null default '{}',
  include_mode text not null default 'all' check (include_mode in ('all', 'any')),
  exclude_terms text[] not null default '{}',
  market char(2) not null default 'FR',
  enabled boolean not null default true,
  archived boolean not null default false,
  color text not null default '#54D6B7' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  filters jsonb not null default '{"brands":[],"sizes":[],"conditions":[],"colors":[],"materials":[],"currency":"EUR","providerSpecific":{}}'::jsonb,
  baseline_at timestamptz,
  last_polled_at timestamptz,
  next_poll_at timestamptz not null default now(),
  lease_until timestamptz,
  last_error text,
  failure_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists saved_searches_due_idx on public.saved_searches(next_poll_at)
  where enabled and not archived;
create index if not exists saved_searches_owner_idx on public.saved_searches(owner_id);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  external_id text not null,
  market char(2) not null,
  title text not null,
  description text not null default '',
  price numeric(12,2) not null check (price >= 0),
  currency char(3) not null default 'EUR',
  url text not null check (url ~ '^https://'),
  images jsonb not null default '[]'::jsonb,
  brand text,
  size text,
  condition text,
  color text,
  seller_name text,
  seller_country char(2),
  published_at timestamptz not null,
  first_seen_at timestamptz not null default now(),
  media_cache_allowed boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  unique(provider, market, external_id)
);

create index if not exists items_published_idx on public.items(published_at desc);
create index if not exists items_first_seen_idx on public.items(first_seen_at desc);

create table if not exists public.search_matches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  search_id uuid not null references public.saved_searches(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  first_seen_at timestamptz not null default now(),
  is_new boolean not null default false,
  is_read boolean not null default false,
  is_baseline boolean not null default false,
  unique(search_id, item_id)
);

create index if not exists search_matches_owner_feed_idx on public.search_matches(owner_id, first_seen_at desc);
create index if not exists search_matches_item_idx on public.search_matches(item_id);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  expiration_time bigint,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists push_subscriptions_owner_idx on public.push_subscriptions(owner_id);

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  dedupe_key text not null unique,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create index if not exists notification_outbox_due_idx on public.notification_outbox(next_attempt_at)
  where status = 'pending';
create index if not exists notification_outbox_owner_idx on public.notification_outbox(owner_id);

create table if not exists public.poll_runs (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  search_id uuid not null references public.saved_searches(id) on delete cascade,
  started_at timestamptz not null,
  completed_at timestamptz not null,
  success boolean not null,
  item_count integer not null default 0,
  new_count integer not null default 0,
  latency_ms integer not null,
  error text
);

create index if not exists poll_runs_search_idx on public.poll_runs(search_id, completed_at desc);
create index if not exists poll_runs_owner_idx on public.poll_runs(owner_id);

create table if not exists public.user_settings (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  push_destination text not null default 'guardian' check (push_destination in ('guardian', 'vinted')),
  burst_detail_limit integer not null default 3 check (burst_detail_limit between 0 and 3),
  feed_retention_days integer not null default 90 check (feed_retention_days between 7 and 365),
  offline_item_limit integer not null default 500 check (offline_item_limit between 50 and 1000),
  locale text not null default 'fr-FR',
  timezone text not null default 'Europe/Paris',
  updated_at timestamptz not null default now()
);

create table if not exists public.provider_filter_cache (
  provider text not null,
  market char(2) not null,
  definitions jsonb not null,
  fetched_at timestamptz not null default now(),
  primary key(provider, market)
);

alter table public.profiles enable row level security;
alter table public.saved_searches enable row level security;
alter table public.items enable row level security;
alter table public.search_matches enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.poll_runs enable row level security;
alter table public.user_settings enable row level security;
alter table public.provider_filter_cache enable row level security;

drop policy if exists profiles_owner on public.profiles;
create policy profiles_owner on public.profiles for select to authenticated using (id = (select auth.uid()) and is_owner);

drop policy if exists searches_owner on public.saved_searches;
create policy searches_owner on public.saved_searches for select to authenticated using (owner_id = (select auth.uid()));

drop policy if exists items_owner_read on public.items;
create policy items_owner_read on public.items for select to authenticated using (
  exists (select 1 from public.search_matches m where m.item_id = items.id and m.owner_id = (select auth.uid()))
);

drop policy if exists matches_owner on public.search_matches;
create policy matches_owner on public.search_matches for select to authenticated using (owner_id = (select auth.uid()));

drop policy if exists subscriptions_owner on public.push_subscriptions;
create policy subscriptions_owner on public.push_subscriptions for select to authenticated using (owner_id = (select auth.uid()));

drop policy if exists poll_runs_owner_read on public.poll_runs;
create policy poll_runs_owner_read on public.poll_runs for select to authenticated using (owner_id = (select auth.uid()));

drop policy if exists settings_owner on public.user_settings;
create policy settings_owner on public.user_settings for select to authenticated using (owner_id = (select auth.uid()));

drop policy if exists filters_authenticated_read on public.provider_filter_cache;
create policy filters_authenticated_read on public.provider_filter_cache for select to authenticated using (true);

create or replace function public.claim_due_searches(claim_limit integer default 10, lease_seconds integer default 60)
returns setof public.saved_searches
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  return query
  with due as (
    select id from public.saved_searches
    where enabled and not archived and next_poll_at <= pg_catalog.now() and (lease_until is null or lease_until < pg_catalog.now())
    order by next_poll_at asc
    for update skip locked
    limit claim_limit
  )
  update public.saved_searches s
  set lease_until = pg_catalog.now() + pg_catalog.make_interval(secs => greatest(lease_seconds, 1)),
      next_poll_at = pg_catalog.now() + pg_catalog.make_interval(secs => greatest(lease_seconds, 1))
  from due where s.id = due.id
  returning s.*;
end;
$$;

create or replace function public.claim_notification_jobs(claim_limit integer default 20)
returns setof public.notification_outbox
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  return query
  with due as (
    select id from public.notification_outbox
    where status = 'pending' and next_attempt_at <= pg_catalog.now() and (lease_until is null or lease_until < pg_catalog.now())
    order by created_at asc
    for update skip locked
    limit claim_limit
  )
  update public.notification_outbox o
  set status = 'sending', attempts = attempts + 1, lease_until = pg_catalog.now() + interval '2 minutes'
  from due where o.id = due.id
  returning o.*;
end;
$$;

revoke all on function public.claim_due_searches(integer, integer) from public, anon, authenticated;
revoke all on function public.claim_notification_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_due_searches(integer, integer) to service_role;
grant execute on function public.claim_notification_jobs(integer) to service_role;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.search_matches to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'search_matches'
  ) then
    alter publication supabase_realtime add table public.search_matches;
  end if;
end;
$$;

commit;
