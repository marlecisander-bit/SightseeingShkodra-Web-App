begin;

create table public.season_plans (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id),
  name text not null check (length(btrim(name)) between 1 and 120),
  activates_at timestamptz not null check (isfinite(activates_at)),
  route_version bigint not null check (route_version > 0 and route_version <= 9007199254740991),
  offers jsonb not null check (jsonb_typeof(offers)='object' and offers <> '{}'::jsonb),
  created_at timestamptz not null default clock_timestamp(),
  activated_at timestamptz,
  retired_at timestamptz,
  unique(operator_id,id)
);
create unique index one_effective_season on public.season_plans(operator_id)
  where activated_at is not null and retired_at is null;
alter table public.season_plans enable row level security;
revoke all on public.season_plans from public,anon,authenticated;
grant select on public.season_plans to service_role;

create function public.save_season_draft_v1(p_operator uuid,p_actor uuid,p_name text,
  p_local_start timestamp,p_route bigint,p_offers jsonb)
returns uuid language plpgsql set search_path='' as $$
declare saved uuid;
begin
  if not exists (select 1 from public.staff_profiles where operator_id=p_operator and id=p_actor
    and role='owner' and is_active) then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_local_start is null or (p_local_start at time zone 'Europe/Tirane') at time zone 'Europe/Tirane' <> p_local_start then
    raise exception 'Use a valid Tirane local time' using errcode='22023';
  end if;
  insert into public.season_plans(operator_id,name,activates_at,route_version,offers)
  values(p_operator,btrim(p_name),p_local_start at time zone 'Europe/Tirane',p_route,p_offers)
  returning id into saved;
  return saved;
end $$;

create function public.activate_season_plan_v1(p_operator uuid,p_actor uuid,p_plan uuid,p_verified_route bigint)
returns void language plpgsql set search_path='' as $$
declare plan public.season_plans; instant timestamptz; entry record; schedule public.service_schedules;
begin
  if not exists (select 1 from public.staff_profiles where operator_id=p_operator and id=p_actor
    and role='owner' and is_active) then raise exception 'Owner access required' using errcode='42501'; end if;
  perform public.lock_seat_inventory_v1(p_operator);
  select * into strict plan from public.season_plans where operator_id=p_operator and id=p_plan for update;
  if plan.activated_at is not null and plan.retired_at is null then return; end if;
  instant := clock_timestamp();
  if plan.retired_at is not null or plan.activates_at > instant or plan.route_version is distinct from p_verified_route then
    raise exception 'Plan is not ready for activation' using errcode='PT409';
  end if;
  if (select count(*) from jsonb_each_text(plan.offers)) > 30 then
    raise exception 'Choose at most 30 offers' using errcode='22023';
  end if;
  for entry in select key::uuid product_id,value::uuid schedule_id from jsonb_each_text(plan.offers) loop
    select s.* into schedule from public.service_schedules s join public.products p
      on p.operator_id=s.operator_id and coalesce(p.inventory_product_id,p.id)=s.product_id
      join public.products inventory on inventory.id=s.product_id and inventory.operator_id=s.operator_id
      where s.operator_id=p_operator and s.id=entry.schedule_id and p.id=entry.product_id
      and p.type='van_tour' and p.status='published' and inventory.status='published'
      and p.capacity_rules='{"version":1,"model":"departure_seats"}'
      and inventory.capacity_rules='{"version":1,"model":"departure_seats"}'
      and p.passenger_pricing is not null and s.status='active' for share of s,p,inventory;
    if not found or not exists (
      select 1 from generate_series(greatest(schedule.start_date,(instant at time zone 'Europe/Tirane')::date)::timestamp,
        schedule.end_date::timestamp,interval '1 day') dt
      cross join lateral public.effective_schedule_times_v1(schedule.id,dt::date) slot
      where slot.capacity>0 and public.booking_cutoff_v1(dt::date,slot.start_time)>instant
    ) then raise exception 'An offer has no eligible upcoming slots' using errcode='PT409'; end if;
  end loop;

  if exists (select 1 from public.inventory_holds h where h.operator_id=p_operator and h.status='active'
      and h.expires_at>instant and not (plan.offers ? h.product_id::text)) then
    raise exception 'Wait for checkout holds on outgoing offers to finish' using errcode='PT409';
  end if;

  update public.products p
    set active=plan.offers ? p.id::text
    where p.operator_id=p_operator and p.type='van_tour' and p.status='published'
      and p.active is distinct from (plan.offers ? p.id::text);
  update public.season_plans set retired_at=instant
    where operator_id=p_operator and activated_at is not null and retired_at is null;
  update public.season_plans set activated_at=instant where id=plan.id;
end $$;

create function public.effective_season_v1(p_operator uuid)
returns public.season_plans language sql stable set search_path='' as $$
  select p from public.season_plans p where p.operator_id=p_operator
    and p.activated_at is not null and p.retired_at is null
$$;

-- Put the route and schedule reference in the same snapshot as the public offers.
do $$
declare definition text := pg_get_functiondef('public.read_public_products_v1(uuid)'::regprocedure);
  field text := '''id'',p.id,';
begin
  if position(field in definition)=0 then raise exception 'Public product projection changed'; end if;
  definition := replace(definition,'''active'',p.active,',$active$'active',
    p.active and coalesce((public.effective_season_v1(p.operator_id)).offers ? p.id::text,true),$active$);
  execute replace(definition,field,$fields$'id',p.id,
    'seasonRouteVersion',case when (public.effective_season_v1(p.operator_id)).offers ? p.id::text
      then (public.effective_season_v1(p.operator_id)).route_version end,
    'seasonScheduleId',(public.effective_season_v1(p.operator_id)).offers->>p.id::text,$fields$);
end $$;

-- Quote the same inventory the hold trigger accepts. Manually created legacy
-- departures stay available to existing bookings and outside new seasonal sales.
do $$
declare definition text := pg_get_functiondef('public.read_passenger_availability_v1(uuid,uuid,date,jsonb)'::regprocedure);
  offer_check text := 'if not found then return null;end if;';
  slot_loop text := 'for d in select value from jsonb_array_elements(snapshot->''departures'') loop';
begin
  if position(offer_check in definition)=0 or position(slot_loop in definition)=0 then
    raise exception 'Public availability projection changed';
  end if;
  definition := replace(definition,offer_check,offer_check||$offer$
  if (public.effective_season_v1(p_operator)).id is not null
     and not ((public.effective_season_v1(p_operator)).offers ? p_product::text) then return null; end if;$offer$);
  execute replace(definition,slot_loop,slot_loop||$slot$
    if (public.effective_season_v1(p_operator)).id is not null and not exists (
      select 1 from public.departures slot where slot.operator_id=p_operator
        and slot.id=(d->>'id')::uuid
        and slot.schedule_id::text=(public.effective_season_v1(p_operator)).offers->>p_product::text
    ) then continue; end if;$slot$);
end $$;

-- Keep new holds inside the published selection. Existing holds still confirm
-- through the existing checkout contract, even when their season has changed.
create function public.guard_season_hold_v1() returns trigger language plpgsql set search_path='' as $$
declare season public.season_plans; schedule uuid;
begin
  perform public.lock_seat_inventory_v1(new.operator_id);
  season := public.effective_season_v1(new.operator_id);
  if season.id is not null then
    select d.schedule_id into schedule from public.departures d
      where d.operator_id=new.operator_id and d.id=new.departure_id;
    if schedule is null or schedule::text is distinct from season.offers->>new.product_id::text then
      raise exception 'Departure is outside the active season' using errcode='P0002';
    end if;
  end if;
  return new;
end $$;
create trigger zz_season_hold_guard before insert on public.inventory_holds
  for each row execute function public.guard_season_hold_v1();

alter table public.departure_operations
  add column pinned_route_version bigint,
  add column pinned_route_product text;

create function public.pin_departure_season_route_v1()
returns trigger language plpgsql set search_path='' as $$
declare season public.season_plans; slug text;
begin
  if old.pinned_route_version is not null then
    if (new.pinned_route_version,new.pinned_route_product) is distinct from
        (old.pinned_route_version,old.pinned_route_product) then
      raise exception 'Assigned route is immutable' using errcode='23514';
    end if;
  elsif old.state in ('scheduled','boarding') and new.state in ('boarding','underway') then
    season := public.effective_season_v1(new.operator_id);
    select p.slug into slug from public.departures d
      join public.products p on p.operator_id=d.operator_id
      where d.operator_id=new.operator_id and d.id=new.departure_id
        and season.offers->>p.id::text=d.schedule_id::text
      order by p.display_order,p.id limit 1;
    if slug is not null then
      new.pinned_route_version := season.route_version;
      new.pinned_route_product := slug;
    end if;
  end if;
  return new;
end $$;
create trigger pin_departure_season_route before update on public.departure_operations
  for each row execute function public.pin_departure_season_route_v1();

create function public.read_departure_route_pin_v1(p_operator uuid,p_departure uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('version',pinned_route_version,'slug',pinned_route_product)
  from public.departure_operations where operator_id=p_operator and departure_id=p_departure
    and state in ('boarding','underway','completed') and pinned_route_version is not null
$$;

revoke all on function public.save_season_draft_v1(uuid,uuid,text,timestamp,bigint,jsonb),
  public.activate_season_plan_v1(uuid,uuid,uuid,bigint),public.effective_season_v1(uuid),
  public.guard_season_hold_v1(),public.pin_departure_season_route_v1(),
  public.read_departure_route_pin_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.save_season_draft_v1(uuid,uuid,text,timestamp,bigint,jsonb),
  public.activate_season_plan_v1(uuid,uuid,uuid,bigint),public.effective_season_v1(uuid),
  public.read_departure_route_pin_v1(uuid,uuid) to service_role;

commit;
