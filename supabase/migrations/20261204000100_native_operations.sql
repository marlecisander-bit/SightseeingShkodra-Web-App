begin;
set local lock_timeout = '5s';

create table public.operations_booking_events (
 id uuid primary key default gen_random_uuid(),
 sequence bigint generated always as identity unique,
 operator_id uuid not null,
 booking_id uuid not null,
 kind text not null check (kind in ('confirmed','modified','cancelled')),
 occurred_at timestamptz not null default clock_timestamp(),
 created_at timestamptz not null default clock_timestamp(),
 changes jsonb not null,
 unique(operator_id,id),
 foreign key (operator_id, booking_id) references public.booking_record_registry(operator_id,id)
);
create index operations_activity_feed on public.operations_booking_events(operator_id,sequence desc);

create table public.operations_devices (
 id uuid primary key default gen_random_uuid(),
 operator_id uuid not null,
 staff_id uuid not null,
 token text not null unique check (length(token) between 32 and 256 and token ~ '^[0-9a-f]+$'),
 enabled boolean not null default true,
 created_at timestamptz not null default clock_timestamp(),
 unique(operator_id,id),
 foreign key (operator_id,staff_id) references public.staff_profiles(operator_id,id)
);
create table public.operations_push_jobs (
 id uuid primary key default gen_random_uuid(),
 operator_id uuid not null,
 event_id uuid not null,
 device_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 status text not null default 'pending' check (status in ('pending','sending','sent','failed','uncertain')),
 due_at timestamptz not null default clock_timestamp(),
 attempts integer not null default 0,
 lease uuid,
 unique(event_id,device_id),
 foreign key (operator_id,event_id) references public.operations_booking_events(operator_id,id),
 foreign key (operator_id,device_id) references public.operations_devices(operator_id,id)
);
create index operations_push_pending on public.operations_push_jobs(due_at) where status in ('pending','sending');
alter table public.operations_booking_events enable row level security;
alter table public.operations_devices enable row level security;
alter table public.operations_push_jobs enable row level security;
revoke all on public.operations_booking_events,public.operations_devices,public.operations_push_jobs from public,anon,authenticated,service_role;
grant select on public.operations_booking_events to service_role;
grant select,insert,update on public.operations_devices to service_role;

create function public.operations_item_snapshot(i public.booking_items) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('seats',i.occupied_seats,'counts',i.passenger_snapshot->'counts','product',p.title,'date',d.service_date,'time',d.start_time)
 from public.products p left join public.departures d on d.operator_id=i.operator_id and d.id=i.departure_id
 where p.operator_id=i.operator_id and p.id=i.product_id;
$$;

create function public.operations_capture_booking() returns trigger
language plpgsql security definer set search_path='' as $$
declare b public.bookings; event_kind text; event_id uuid; details jsonb;
begin
 if tg_table_name='bookings' then
  b:=new;
  if tg_op='UPDATE' and old.status=new.status then return new; end if;
  if new.status='confirmed' then event_kind:='confirmed';
  elsif new.status='cancelled' and tg_op='UPDATE' and old.status='confirmed' then event_kind:='cancelled';
  else return new; end if;
  select jsonb_build_object('items',coalesce(jsonb_agg(public.operations_item_snapshot(i) order by i.id),'[]'::jsonb))
  into details from public.booking_items i where i.operator_id=b.operator_id and i.order_id=b.order_id;
 elsif tg_table_name='booking_items' then
  if row(old.departure_id,old.product_id,old.quantity,old.occupied_seats,old.passenger_snapshot->'counts')
   is not distinct from row(new.departure_id,new.product_id,new.quantity,new.occupied_seats,new.passenger_snapshot->'counts') then return new; end if;
  select * into b from public.bookings where operator_id=new.operator_id and order_id=new.order_id and status='confirmed';
  if not found then return new; end if;
  event_kind:='modified';
  details:=jsonb_build_object('before',public.operations_item_snapshot(old),'after',public.operations_item_snapshot(new));
 else
  if row(old.name,old.email,old.phone) is not distinct from row(new.name,new.email,new.phone) then return new; end if;
  -- Keep contact values out of both the operations feed and the push queue.
  with events as (
   insert into public.operations_booking_events(operator_id,booking_id,kind,changes)
   select bk.operator_id,bk.id,'modified',jsonb_build_object('contactUpdated',true)
   from public.bookings bk join public.orders o on o.operator_id=bk.operator_id and o.id=bk.order_id
   where o.operator_id=new.operator_id and o.customer_id=new.id and bk.status='confirmed'
   returning id,operator_id
  )
  insert into public.operations_push_jobs(operator_id,event_id,device_id)
  select e.operator_id,e.id,d.id from events e join public.operations_devices d on d.operator_id=e.operator_id and d.enabled;
  return new;
 end if;
 insert into public.operations_booking_events(operator_id,booking_id,kind,changes)
 values(b.operator_id,b.id,event_kind,details) returning id into event_id;
 insert into public.operations_push_jobs(operator_id,event_id,device_id)
 select b.operator_id,event_id,d.id from public.operations_devices d where d.operator_id=b.operator_id and d.enabled;
 return new;
end $$;
create trigger operations_booking_activity after insert or update of status on public.bookings
 for each row execute function public.operations_capture_booking();
create trigger operations_itinerary_activity after update of departure_id,product_id,quantity,occupied_seats,passenger_snapshot on public.booking_items
 for each row execute function public.operations_capture_booking();
create trigger operations_contact_activity after update of name,email,phone on public.customers
 for each row execute function public.operations_capture_booking();

create function public.operations_claim_push() returns table(id uuid, lease uuid, event_id uuid, token text)
language plpgsql security definer set search_path='' as $$
begin
 update public.operations_push_jobs j set status='uncertain',lease=null where j.status='sending' and j.due_at<clock_timestamp();
 update public.operations_push_jobs j set status='failed' from public.operations_devices d join public.staff_profiles s
 on s.id=d.staff_id and s.operator_id=d.operator_id
 where j.device_id=d.id and j.status='pending' and (not d.enabled or not s.is_active or s.role<>'owner');
 return query
 with ready as (
  select j.id from public.operations_push_jobs j join public.operations_devices d on d.id=j.device_id
  join public.staff_profiles s on s.id=d.staff_id and s.operator_id=d.operator_id
  where j.status='pending' and j.due_at<=clock_timestamp() and d.enabled and s.is_active and s.role='owner'
  and exists (select 1 from public.operations_booking_events e join public.booking_record_registry r
   on r.operator_id=e.operator_id and r.id=e.booking_id
   where e.operator_id=j.operator_id and e.id=j.event_id and r.deleted_at is null)
  order by j.due_at limit 10 for update of j skip locked
 ), claimed as (
  update public.operations_push_jobs j set status='sending',attempts=j.attempts+1,lease=gen_random_uuid(),due_at=clock_timestamp()+interval '45 seconds'
  from ready where j.id=ready.id returning j.id,j.lease,j.event_id,j.device_id
 )
 select c.id,c.lease,c.event_id,d.token from claimed c join public.operations_devices d on d.id=c.device_id;
end $$;

create function public.operations_finish_push(p_id uuid,p_lease uuid,p_result text) returns void
language plpgsql security definer set search_path='' as $$
declare target_device uuid;
begin
 if p_result not in ('sent','retry','invalid','failed','uncertain') then raise exception 'Invalid delivery result'; end if;
 update public.operations_push_jobs j set
  status=case when p_result='retry' and attempts<5 then 'pending'
   when p_result in ('retry','invalid') then 'failed' else p_result end,
  due_at=clock_timestamp()+make_interval(secs=>power(2,attempts)::integer),
  lease=null where j.id=p_id and j.lease=p_lease and status='sending' returning device_id into target_device;
 if p_result='invalid' and target_device is not null then
  update public.operations_devices set enabled=false where id=target_device;
 end if;
end $$;
revoke all on function public.operations_item_snapshot(public.booking_items),public.operations_capture_booking(),public.operations_claim_push(),public.operations_finish_push(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.operations_claim_push(),public.operations_finish_push(uuid,uuid,text) to service_role;
commit;
