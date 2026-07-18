begin;

drop policy if exists notification_outbox_no_client_access on public.notification_outbox;
create policy notification_outbox_no_client_access
  on public.notification_outbox
  for select
  to authenticated
  using (false);

commit;
