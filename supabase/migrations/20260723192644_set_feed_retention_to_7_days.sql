alter table public.user_settings
  alter column feed_retention_days set default 7;

create table if not exists public.item_tombstones (
  provider text not null,
  market char(2) not null,
  external_id text not null,
  forgotten_at timestamptz not null default now(),
  primary key (provider, market, external_id)
);

alter table public.item_tombstones enable row level security;
revoke all on table public.item_tombstones from anon, authenticated;

update public.user_settings
set feed_retention_days = 7,
    updated_at = now()
where feed_retention_days = 90;
