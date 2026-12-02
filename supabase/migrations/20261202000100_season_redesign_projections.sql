begin;

-- Add persisted departure progress to the existing operator-scoped calendar.
do $$
declare
  definition text := pg_get_functiondef('public.read_operations_calendar_v1(uuid,uuid,uuid,date)'::regprocedure);
  slot_field text := '''id'',d.id,''time''';
  active_filter text := 'and p.active and p.status=''published'') then';
begin
  if position(slot_field in definition) = 0 or position(active_filter in definition) = 0 then
    raise exception 'Operations calendar projection has changed';
  end if;
  definition := replace(definition, slot_field, '''id'',d.id,''status'',d.status,''time''');
  -- A paused offer can still have passengers. Keep those days in the manifest.
  definition := replace(definition, active_filter, $source$and p.active and p.status='published') and not exists (
    select 1 from public.departures d0 join public.booking_items i on i.departure_id=d0.id and i.operator_id=p_operator
    where d0.schedule_id=s.id and d0.service_date=dt and i.status='confirmed'
  ) then$source$);
  execute definition;
end $$;

-- Keep the standalone homepage card fallback on the same reservation contract.
do $$
declare
  definition text := pg_get_functiondef('public.read_public_homepage_v1(uuid,text)'::regprocedure);
  product_field text := '''active'', p.active,';
begin
  if position(product_field in definition) = 0 then
    raise exception 'Homepage product projection has changed';
  end if;
  execute replace(definition, product_field,
    '''active'', p.active, ''reservation_mode'', p.seat_reservation_mode, ''reservation_minutes'', p.reservation_minutes,');
end $$;

commit;
