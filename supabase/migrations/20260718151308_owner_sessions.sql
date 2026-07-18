create table if not exists public.owner_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint owner_sessions_valid_expiry check (expires_at > created_at)
);

create index if not exists owner_sessions_owner_active_idx
  on public.owner_sessions(owner_id, expires_at desc)
  where revoked_at is null;

create index if not exists owner_sessions_expiry_idx on public.owner_sessions(expires_at);

alter table public.owner_sessions enable row level security;

revoke all on table public.owner_sessions from anon, authenticated;
grant select, insert, update, delete on table public.owner_sessions to service_role;

comment on table public.owner_sessions is 'Sessions propriétaire opaques ; seuls les hashes sont persistés et le service backend y accède.';
