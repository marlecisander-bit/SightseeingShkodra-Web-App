-- Preserve calendar authorization, live seat usage, pricing and date exceptions.
CREATE OR REPLACE FUNCTION public.read_operations_calendar_v1(p_operator uuid, p_actor uuid, p_schedule uuid, p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s public.service_schedules;dt date;days jsonb:='[]';slots jsonb;t record;d public.departures;committed bigint;held bigint;q jsonb;
 zone_name text; duration_minutes integer; has_sales boolean; slot_start timestamptz;
begin
 if not exists(select 1 from public.staff_profiles where operator_id=p_operator and id=p_actor and is_active and role in ('owner','admin','operations')) then raise exception 'Permission required' using errcode='42501';end if;
 select * into strict s from public.service_schedules where operator_id=p_operator and id=p_schedule;
 if p_month is null or not isfinite(p_month) then raise exception 'Invalid month';end if;
 p_month:=date_trunc('month',p_month)::date;
 select timezone into zone_name from public.operators where id=p_operator;
 select reservation_minutes into duration_minutes from public.products where id=s.product_id;
 select exists(select 1 from public.products p where p.operator_id=p_operator and coalesce(p.inventory_product_id,p.id)=s.product_id and p.active and p.status='published') into has_sales;
 for dt in select generate_series(p_month,p_month+interval '1 month'-interval '1 day',interval '1 day')::date loop
  slots:='[]';
  if not has_sales and not exists (
    select 1 from public.departures d0 join public.booking_items i on i.departure_id=d0.id and i.operator_id=p_operator
    where d0.schedule_id=s.id and d0.service_date=dt and i.status='confirmed'
  ) then
   days:=days||jsonb_build_array(jsonb_build_object('date',dt,'slots','[]'::jsonb,'range',null,'exception',null));continue;
  end if;
  for t in with times_for_day as materialized (select * from public.effective_schedule_times_v1(s.id,dt))
   select x.start_time,x.capacity,x.vehicle_id,true as open from times_for_day x union all select x.start_time,x.capacity,x.vehicle_id,false from public.departures x where x.schedule_id=s.id and x.service_date=dt and not exists(select 1 from times_for_day z where z.start_time=x.start_time) and (exists(select 1 from public.booking_items i where i.departure_id=x.id and i.status='confirmed') or exists(select 1 from public.inventory_holds h where h.departure_id=x.id and h.status='active' and h.expires_at>clock_timestamp())) order by start_time loop
   select id,status into d.id,d.status from public.departures where schedule_id=s.id and service_date=dt and start_time=t.start_time;
   slot_start:=(dt+t.start_time) at time zone zone_name;
   select u.committed,u.held into committed,held from public.seat_usage_v1(p_operator,jsonb_build_object('resource',coalesce(t.vehicle_id,d.id),'start',slot_start,'end',slot_start+make_interval(mins=>duration_minutes))) u;
   
   begin q:=public.passenger_quote_v1(s.product_id,dt,t.start_time,'{"adult":1,"child":0,"infant":0}');exception when sqlstate '22023' then q:=null;end;
   slots:=slots||jsonb_build_array(jsonb_build_object('id',d.id,'status',d.status,'time',to_char(t.start_time,'HH24:MI'),'capacity',t.capacity,'open',t.open,'booked',committed,'held',held,'remaining',greatest(0,t.capacity-committed-held),'quote',q));
  end loop;
  days:=days||jsonb_build_array(jsonb_build_object('date',dt,'slots',slots,'range',public.calendar_range_v1(s.id,dt),'exception',(select to_jsonb(e) from public.schedule_exceptions e where e.schedule_id=s.id and e.service_date=dt)));
 end loop;
 return jsonb_build_object('days',days,'categories',public.passenger_categories_v1(s.product_id));
end $function$;

-- Invoker rights, operator filter and service-only execution, like the individual RPCs.
create function public.admin_product_setup_batch_v1(p_operator uuid,p_ids uuid[],p_check boolean,p_prices boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_object_agg(p.id,jsonb_build_object(
   'blockers',case when p_check then public.product_publish_blockers_v1(p_operator,p.id) end,
   'categories',case when p_prices then public.passenger_categories_v1(p.id) end
 )), '{}'::jsonb)
 from public.products p
 where p.operator_id=p_operator and p.id=any(p_ids) and cardinality(p_ids)<=100;
$$;
revoke all on function public.admin_product_setup_batch_v1(uuid,uuid[],boolean,boolean) from public,anon,authenticated;
grant execute on function public.admin_product_setup_batch_v1(uuid,uuid[],boolean,boolean) to service_role;
