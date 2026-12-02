begin;

alter table public.bookings
  add column checked_in_driver_user_id uuid references auth.users(id),
  drop constraint booking_check_in_shape,
  add constraint booking_check_in_shape check (
    (checked_in_at is null and checked_in_by is null and checked_in_driver_user_id is null)
    or (checked_in_at is not null and qr_token is not null
      and ((checked_in_by is null) <> (checked_in_driver_user_id is null)))
  );

create function public.guard_driver_check_in_actor_v1()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.checked_in_at is not null
     and new.checked_in_driver_user_id is distinct from old.checked_in_driver_user_id then
    raise exception 'Check-in actor is immutable' using errcode='23514';
  end if;
  return new;
end $$;
create trigger driver_check_in_actor_guard before update on public.bookings
  for each row execute function public.guard_driver_check_in_actor_v1();
revoke all on function public.guard_driver_check_in_actor_v1() from public,anon,authenticated;

create table public.departure_operations (
  operator_id uuid not null,
  departure_id uuid not null,
  driver_user_id uuid not null references auth.users(id),
  state text not null default 'scheduled' check (state in ('scheduled','boarding','underway','completed')),
  created_at timestamptz not null default clock_timestamp(),
  started_at timestamptz,
  completed_at timestamptz,
  primary key (operator_id,departure_id),
  foreign key (operator_id,departure_id) references public.departures(operator_id,id)
);
create index departure_operations_driver_idx on public.departure_operations(driver_user_id,operator_id);
alter table public.departure_operations enable row level security;
revoke all on public.departure_operations from public,anon,authenticated;
grant select on public.departure_operations to service_role;

create function public.assign_departure_driver_v1(p_operator uuid,p_departure uuid,p_driver uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from public.staff_profiles where operator_id=p_operator
    and auth_user_id=auth.uid() and is_active and role='owner') then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  insert into public.departure_operations(operator_id,departure_id,driver_user_id)
  select p_operator,d.id,p_driver from public.departures d where d.operator_id=p_operator
    and d.id=p_departure and d.vehicle_id is not null and d.status='scheduled'
  on conflict (operator_id,departure_id) do update set driver_user_id=excluded.driver_user_id
    where departure_operations.state='scheduled';
  if not found then raise exception 'Departure cannot be assigned' using errcode='PT409'; end if;
end $$;

create function public.read_assigned_departures_v1(p_operator uuid)
returns jsonb language sql volatile security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'date', d.service_date, 'time', d.start_time, 'vehicle', v.name,
    'state', case when d.status='cancelled' then 'cancelled' else x.state end,
    'capacity',d.capacity,'remaining',greatest(0,d.capacity-usage.committed-usage.held),'manifest',coalesce((
      select jsonb_agg(jsonb_build_object('reference',b.booking_reference,'name',c.name,
        'passengers',i.quantity,'seats',i.occupied_seats,'checkedIn',b.checked_in_at is not null)
        order by b.booking_reference)
      from public.booking_items i
      join public.bookings b on b.operator_id=i.operator_id and b.order_id=i.order_id and b.status='confirmed'
      join public.orders o on o.operator_id=i.operator_id and o.id=i.order_id
      join public.customers c on c.operator_id=o.operator_id and c.id=o.customer_id
      where i.operator_id=d.operator_id and i.departure_id=d.id and i.status='confirmed'
    ),'[]'::jsonb)
  ) order by (x.state in ('boarding','underway')) desc,d.service_date,d.start_time),'[]'::jsonb)
  from public.departure_operations x
  join public.departures d on d.operator_id=x.operator_id and d.id=x.departure_id
  join public.operators op on op.id=x.operator_id
  cross join lateral public.seat_usage_v1(d.operator_id,
    public.reservation_window_v1(d.product_id,d.id,'{"mode":"selected_departure"}')) usage
  left join public.vehicles v on v.operator_id=d.operator_id and v.id=d.vehicle_id
  where x.operator_id=p_operator and x.driver_user_id=auth.uid()
    and (d.service_date between (clock_timestamp() at time zone op.timezone)::date
      and (clock_timestamp() at time zone op.timezone)::date + 1
      or x.state in ('boarding','underway'));
$$;

create function public.advance_assigned_departure_v1(p_operator uuid,p_departure uuid,p_state text)
returns void language plpgsql security definer set search_path='' as $$
declare current_state text; departure_status text; cutoff timestamptz; vehicle uuid; service_date date; local_date date;
begin
  perform public.lock_seat_inventory_v1(p_operator);
  select x.state,d.status,public.booking_cutoff_v1(d.service_date,d.start_time),
    d.vehicle_id,d.service_date,(clock_timestamp() at time zone op.timezone)::date
    into current_state,departure_status,cutoff,vehicle,service_date,local_date
  from public.departure_operations x join public.departures d on d.operator_id=x.operator_id and d.id=x.departure_id
  join public.operators op on op.id=x.operator_id
  where x.operator_id=p_operator and x.departure_id=p_departure and x.driver_user_id=auth.uid()
  for update of x,d;
  if not found then raise exception 'Assigned departure required' using errcode='42501'; end if;
  if current_state=p_state then return; end if;
  if departure_status <> 'scheduled' or (p_state='boarding' and service_date<>local_date)
    or (p_state='underway' and (clock_timestamp()<cutoff or vehicle is null or exists (
      select 1 from public.departure_operations other
      join public.departures d on d.operator_id=other.operator_id and d.id=other.departure_id
      where other.operator_id=p_operator and other.departure_id<>p_departure
        and other.state='underway' and d.status='scheduled'
        and (d.vehicle_id=vehicle or other.driver_user_id=auth.uid())
    ))) or not coalesce(
    (current_state='scheduled' and p_state='boarding') or
    (current_state='boarding' and p_state='underway') or
    (current_state='underway' and p_state='completed'),false
  ) then raise exception 'Departure changed. Refresh your assignment.' using errcode='PT409'; end if;
  update public.departure_operations set state=p_state,
    started_at=case when p_state='underway' then clock_timestamp() else started_at end,
    completed_at=case when p_state='completed' then clock_timestamp() else completed_at end
    where operator_id=p_operator and departure_id=p_departure;
end $$;

create function public.scan_assigned_departure_pass_v1(p_operator uuid,p_departure uuid,p_token text)
returns text language plpgsql security definer set search_path='' as $$
declare booking public.bookings;
begin
  perform public.lock_seat_inventory_v1(p_operator);
  perform 1 from public.departure_operations x
    join public.departures d on d.operator_id=x.operator_id and d.id=x.departure_id
    where x.operator_id=p_operator and x.departure_id=p_departure and x.driver_user_id=auth.uid()
      and x.state in ('boarding','underway') and d.status='scheduled'
    for update of x,d;
  if not found then raise exception 'Assigned boarding departure required' using errcode='42501'; end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return 'INVALID'; end if;
  select b.* into booking from public.bookings b
    where b.operator_id=p_operator and b.qr_token=p_token and b.status='confirmed'
      and exists (select 1 from public.booking_items i where i.operator_id=p_operator and i.order_id=b.order_id
        and i.departure_id=p_departure and i.status='confirmed') for update;
  if not found then return 'INVALID'; end if;
  if booking.checked_in_at is not null then return 'ALREADY_CHECKED_IN'; end if;
  update public.bookings set checked_in_at=clock_timestamp(),checked_in_driver_user_id=auth.uid() where id=booking.id and operator_id=p_operator;
  perform public.record_domain_activity(
    p_operator,null,'booking-check-in:'||booking.id::text,'booking',booking.id,'booking.checked_in',
    jsonb_build_object('bookingId',booking.id),'booking.checked_in',
    jsonb_build_object('bookingId',booking.id,'driverUserId',auth.uid(),'departureId',p_departure)
  );
  return 'CHECKED_IN';
end $$;

revoke all on function public.scan_assigned_departure_pass_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.scan_assigned_departure_pass_v1(uuid,uuid,text) to authenticated;

revoke all on function public.assign_departure_driver_v1(uuid,uuid,uuid),
  public.read_assigned_departures_v1(uuid),public.advance_assigned_departure_v1(uuid,uuid,text)
  from public,anon,authenticated;
grant execute on function public.assign_departure_driver_v1(uuid,uuid,uuid),
  public.read_assigned_departures_v1(uuid),public.advance_assigned_departure_v1(uuid,uuid,text)
  to authenticated;

create function public.read_owner_vehicle_operations_v1(p_operator uuid,p_actor uuid)
returns jsonb language plpgsql set search_path='' as $$
begin
  if not exists (select 1 from public.staff_profiles where operator_id=p_operator
    and id=p_actor and is_active and role='owner') then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'vehicle',v.name,'departureId',d.id,'driver',d.driver_user_id,'date',d.service_date,
    'time',d.start_time,'state',case when d.status='cancelled' then 'Cancelled'
      when d.state is not null then initcap(d.state)
      when d.start_time is not null then 'Scheduled' end,
    'capacity',d.capacity,'reserved',usage.committed,
    'warning',(select event.payload->>'message' from public.domain_events event where event.operator_id=v.operator_id
      and event.aggregate_id=d.id and event.event_type='departure.issue_reported'
      order by event.created_at desc limit 1)
  ) order by v.name),'[]'::jsonb)
  from public.vehicles v
  join public.operators op on op.id=v.operator_id
  left join lateral (
    select dep.*, x.state, x.driver_user_id from public.departures dep
    left join public.departure_operations x on x.operator_id=dep.operator_id and x.departure_id=dep.id
    where dep.operator_id=v.operator_id and dep.vehicle_id=v.id
      and (dep.service_date=(clock_timestamp() at time zone op.timezone)::date or x.state='underway')
    order by (dep.status='scheduled' and x.state='underway') desc nulls last,
      (dep.status='scheduled' and x.state='boarding') desc nulls last,
      (dep.status='scheduled' and dep.start_time>=(clock_timestamp() at time zone op.timezone)::time) desc,
      dep.start_time
    limit 1
  ) d on true
  left join lateral (
    select coalesce(sum(i.occupied_seats),0) as committed
    from public.booking_items i
    where i.operator_id=v.operator_id and i.departure_id=d.id and i.status='confirmed'
    having d.id is not null
  ) usage on true
  where v.operator_id=p_operator);
end $$;

revoke all on function public.read_owner_vehicle_operations_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.read_owner_vehicle_operations_v1(uuid,uuid) to service_role;

create function public.report_assigned_departure_issue_v1(p_operator uuid,p_departure uuid,p_request uuid,p_message text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_request is null or p_message is null or char_length(btrim(p_message)) not between 1 and 250 then
    raise exception 'Provide a brief issue description' using errcode='22023';
  end if;
  perform 1 from public.departure_operations where operator_id=p_operator and departure_id=p_departure
    and driver_user_id=auth.uid() and state in ('boarding','underway') for update;
  if not found then raise exception 'Assigned active departure required' using errcode='42501'; end if;
  perform public.record_domain_activity(
    p_operator,null,'departure-issue:'||p_departure::text||':'||p_request::text,
    'departure',p_departure,'departure.issue_reported',
    jsonb_build_object('message',btrim(p_message)),
    'departure.issue_reported',jsonb_build_object('driverUserId',auth.uid())
  );
end $$;

revoke all on function public.report_assigned_departure_issue_v1(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.report_assigned_departure_issue_v1(uuid,uuid,uuid,text) to authenticated;

commit;
