begin;

alter table public.saved_searches
  alter column provider set default 'vinted-playwright';

update public.saved_searches
set provider = 'vinted-playwright',
    baseline_at = null,
    last_polled_at = null,
    next_poll_at = now(),
    lease_until = null,
    last_error = null,
    failure_count = 0,
    updated_at = now()
where provider = 'mock';

delete from public.items where provider = 'mock';
delete from public.provider_filter_cache where provider = 'mock';

commit;
