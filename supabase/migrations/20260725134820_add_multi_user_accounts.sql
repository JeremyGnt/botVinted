begin;

-- "Owner" now means the owner of a row, not the single application owner.
-- Keep the existing ownership columns so the migration is small and safe, but
-- use explicit account/admin names for identities and sessions.
alter table public.profiles rename column is_owner to is_admin;
alter table public.owner_sessions rename to account_sessions;
alter index if exists owner_sessions_owner_active_idx rename to account_sessions_owner_active_idx;
alter index if exists owner_sessions_expiry_idx rename to account_sessions_expiry_idx;

comment on table public.account_sessions is
  'Opaque HttpOnly application sessions. Only a SHA-256 token digest is persisted.';

-- There must be a single administrator. create-owner.ts already marks that
-- profile, and this guard prevents an ambiguous production data migration.
do $$
declare
  admin_id uuid;
  admin_count integer;
begin
  select count(*)
  into admin_count
  from public.profiles
  where is_admin;

  select id
  into admin_id
  from public.profiles
  where is_admin
  limit 1;

  if admin_count = 0 and not exists (select 1 from public.saved_searches) then
    -- A fresh project is allowed to create its administrator after db push.
    return;
  end if;

  if admin_count <> 1 then
    raise exception 'Expected exactly one administrator profile, found %', admin_count;
  end if;

  -- All searches that predate multi-account support, and every derived row,
  -- belong to the administrator requested by the product migration.
  update public.saved_searches set owner_id = admin_id where owner_id <> admin_id;
  update public.search_matches set owner_id = admin_id where owner_id <> admin_id;
  update public.poll_runs set owner_id = admin_id where owner_id <> admin_id;
  update public.notification_outbox set owner_id = admin_id where owner_id <> admin_id;
end;
$$;

create unique index if not exists profiles_single_admin_idx
  on public.profiles ((is_admin))
  where is_admin;

-- Enforce ownership consistency in Postgres as defense in depth: even the
-- service role cannot attach another user's match or poll run to a search.
alter table public.saved_searches
  add constraint saved_searches_id_owner_key unique (id, owner_id);

alter table public.search_matches
  add constraint search_matches_search_owner_fkey
  foreign key (search_id, owner_id)
  references public.saved_searches (id, owner_id)
  on update cascade
  on delete cascade;

alter table public.poll_runs
  add constraint poll_runs_search_owner_fkey
  foreign key (search_id, owner_id)
  references public.saved_searches (id, owner_id)
  on update cascade
  on delete cascade;

-- New Supabase Auth users get only an identity profile and default settings.
-- No search, match, notification, or subscription row is copied or created.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.create_account_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null then
    raise exception 'VintBot accounts require an email address';
  end if;

  insert into public.profiles (id, email, is_admin)
  values (new.id, lower(new.email), false)
  on conflict (id) do update
    set email = excluded.email;

  insert into public.user_settings (owner_id)
  values (new.id)
  on conflict (owner_id) do nothing;

  return new;
end;
$$;

revoke all on function private.create_account_profile() from public, anon, authenticated;

drop trigger if exists create_vintbot_account_profile on auth.users;
create trigger create_vintbot_account_profile
  after insert or update of email on auth.users
  for each row execute function private.create_account_profile();

-- Keep browser Data API access read-only and correctly scoped even though the
-- application normally uses the backend-for-frontend with a secret key.
drop policy if exists profiles_owner on public.profiles;
create policy profiles_account_read
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists searches_owner on public.saved_searches;
create policy searches_account_read
  on public.saved_searches
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists items_owner_read on public.items;
create policy items_account_read
  on public.items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.search_matches match
      where match.item_id = items.id
        and match.owner_id = (select auth.uid())
    )
  );

drop policy if exists matches_owner on public.search_matches;
create policy matches_account_read
  on public.search_matches
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists subscriptions_owner on public.push_subscriptions;
create policy subscriptions_account_read
  on public.push_subscriptions
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists poll_runs_owner_read on public.poll_runs;
create policy poll_runs_account_read
  on public.poll_runs
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists settings_owner on public.user_settings;
create policy settings_account_read
  on public.user_settings
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

alter table public.account_sessions enable row level security;
revoke all on table public.account_sessions from anon, authenticated;
grant select, insert, update, delete on table public.account_sessions to service_role;

commit;
