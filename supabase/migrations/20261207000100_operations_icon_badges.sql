begin;
set local lock_timeout = '5s';

alter table public.operations_devices
  add column badge_sequence bigint check (badge_sequence >= 0),
  add column badge_unread integer check (badge_unread >= 0);

-- The device reports the unread count for its last activity snapshot.
-- Count newer visible journal entries once each, regardless of push retries.
create function public.operations_read_push_badges(p_tokens text[])
returns table(token text, badge integer)
language sql stable set search_path = '' as $$
  select device.token, least(2147483647, device.badge_unread::bigint + (
    select count(*)
    from public.operations_booking_events event
    join public.booking_record_registry registry
      on registry.operator_id = event.operator_id and registry.id = event.booking_id
    where event.operator_id = device.operator_id and event.sequence > device.badge_sequence
      and registry.deleted_at is null
  ))::integer
  from public.operations_devices device
  where device.token = any(p_tokens) and device.enabled
    and device.badge_sequence is not null and device.badge_unread is not null;
$$;

revoke all on function public.operations_read_push_badges(text[]) from public, anon, authenticated;
grant execute on function public.operations_read_push_badges(text[]) to service_role;

commit;
