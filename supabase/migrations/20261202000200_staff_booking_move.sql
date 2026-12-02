begin;

-- Staff moves keep passenger counts and the agreed price. The existing booking
-- transaction owns quote validation, shared occupancy, the pass and event updates.
create function public.move_staff_booking_v1(
  p_operator uuid, p_actor uuid, p_booking uuid, p_departure uuid,
  p_version integer, p_expected_total bigint, p_request uuid
) returns void language plpgsql set search_path = '' as $$
declare
  booking public.bookings;
  item public.booking_items;
  target public.departures;
begin
  if not exists (
    select 1 from public.staff_profiles where operator_id=p_operator and id=p_actor
      and is_active and role in ('owner','admin','operations')
  ) then
    raise exception 'Permission required' using errcode='42501';
  end if;

  perform public.lock_seat_inventory_v1(p_operator);
  select * into strict booking from public.bookings
    where operator_id=p_operator and id=p_booking;
  select * into strict item from public.booking_items
    where operator_id=p_operator and order_id=booking.order_id;
  select * into strict target from public.departures
    where operator_id=p_operator and id=p_departure;
  if not exists (
    select 1 from public.products where operator_id=p_operator and id=item.product_id
      and status='published' and active
  ) or (target.schedule_id is not null and not exists (
    select 1 from public.effective_schedule_times_v1(target.schedule_id,target.service_date) s
      where s.start_time=target.start_time
  )) then
    raise exception 'Target not offered' using errcode='PT410';
  end if;

  perform public.modify_customer_booking_v1(
    booking.management_token,p_version,p_departure,item.passenger_snapshot->'counts',p_expected_total,p_request
  );
  perform public.record_domain_activity(
    p_operator,p_actor,'staff-booking-move:'||p_booking::text||':'||p_request::text,
    'booking',p_booking,'booking.staff_move_applied',jsonb_build_object('departureId',p_departure),
    'booking.staff_moved',jsonb_build_object('departureId',p_departure)
  );
end $$;

revoke all on function public.move_staff_booking_v1(uuid,uuid,uuid,uuid,integer,bigint,uuid) from public,anon,authenticated;
grant execute on function public.move_staff_booking_v1(uuid,uuid,uuid,uuid,integer,bigint,uuid) to service_role;

-- Check membership and mark the pass in one transaction with staff and customer moves.
create function public.check_in_departure_pass_v1(
  p_operator uuid, p_actor uuid, p_departure uuid, p_booking uuid, p_token text
) returns jsonb language plpgsql set search_path = '' as $$
declare token text;
begin
  if not exists (
    select 1 from public.staff_profiles where operator_id=p_operator and id=p_actor
      and is_active and role in ('owner','admin','operations')
  ) then
    raise exception 'Permission required' using errcode='42501';
  end if;
  perform public.lock_seat_inventory_v1(p_operator);
  select b.qr_token into token from public.bookings b
    where b.operator_id=p_operator and b.status='confirmed'
      and case when p_booking is not null then b.id=p_booking else b.qr_token=p_token end
      and exists (
        select 1 from public.booking_items i where i.operator_id=p_operator
          and i.order_id=b.order_id and i.departure_id=p_departure and i.status='confirmed'
      );
  return public.resolve_booking_pass_v1(p_operator,p_actor,token,true);
end $$;

revoke all on function public.check_in_departure_pass_v1(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.check_in_departure_pass_v1(uuid,uuid,uuid,uuid,text) to service_role;

commit;
