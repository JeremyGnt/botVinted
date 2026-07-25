create index if not exists search_matches_search_owner_idx
  on public.search_matches (search_id, owner_id);

create index if not exists poll_runs_search_owner_idx
  on public.poll_runs (search_id, owner_id);
