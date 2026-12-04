begin;

create table private.checkout_rate_windows (
  operator_id uuid not null references public.operators(id) on delete cascade,
  action text not null check (action in ('session', 'hold')),
  network_key text not null,
  expires_at timestamptz not null,
  request_count integer not null,
  primary key (operator_id, action, network_key)
);

create index checkout_rate_windows_expiry on private.checkout_rate_windows (expires_at);
alter table private.checkout_rate_windows enable row level security;

create function private.take_checkout_slot_v1(p_operator uuid, p_action text, p_network_key text)
returns boolean language plpgsql set search_path = '' as $$
declare
  instant timestamptz := clock_timestamp();
  allowed boolean;
begin
  if p_network_key is null or p_network_key !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid checkout network key' using errcode = '22023';
  end if;

  insert into private.checkout_rate_windows as counter
    (operator_id, action, network_key, expires_at, request_count)
    values (p_operator, p_action, p_network_key, instant + interval '10 minutes', 1)
  on conflict (operator_id, action, network_key) do update
    set expires_at = case when counter.expires_at <= instant then excluded.expires_at else counter.expires_at end,
        request_count = case when counter.expires_at <= instant then 1 else counter.request_count + 1 end
    where counter.expires_at <= instant or counter.request_count < case p_action when 'session' then 30 else 12 end
  returning true into allowed;

  return coalesce(allowed, false);
end;
$$;

create function public.throttle_checkout_session_v1(p_operator uuid, p_network_key text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  -- Opportunistic cleanup, bounded per call and independent of hosted schedulers.
  delete from private.checkout_rate_windows
  where (operator_id, action, network_key) in (
    select operator_id, action, network_key from private.checkout_rate_windows
    where expires_at < clock_timestamp() - interval '1 hour'
    order by expires_at limit 24 for update skip locked
  );
  return private.take_checkout_slot_v1(p_operator, 'session', p_network_key);
end;
$$;

create index inventory_holds_active_session
  on public.inventory_holds (operator_id, session_key, expires_at)
  where status = 'active';

create function public.create_public_checkout_hold_v1(
  p_operator_id uuid, p_departure_id uuid, p_session_key text, p_request_id uuid,
  p_quantity integer, p_counts jsonb, p_product uuid, p_network_key text
)
returns public.inventory_holds language plpgsql security definer set search_path = '' as $$
begin
  if p_session_key is null or p_session_key !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid checkout session' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('public-checkout:' || p_operator_id::text || ':' || p_session_key, 0));
  if not exists (
    select 1 from public.inventory_holds
    where operator_id = p_operator_id and request_id = p_request_id and session_key = p_session_key
  ) then
    -- A checkout controls one unexpired party at a time, of any valid party size.
    if exists (
      select 1 from public.inventory_holds
      where operator_id = p_operator_id and session_key = p_session_key
        and status = 'active' and expires_at > clock_timestamp()
    ) then
      raise exception 'Checkout already has an active hold' using errcode = 'PT409';
    end if;

    if not private.take_checkout_slot_v1(p_operator_id, 'hold', p_network_key) then
      raise exception 'Checkout hold limit reached' using errcode = 'PT429';
    end if;
  end if;

  return public.create_product_hold_v1(
    p_operator_id, p_departure_id, p_session_key, p_request_id, p_quantity, p_counts, p_product
  );
end;
$$;

revoke all on function private.take_checkout_slot_v1(uuid, text, text) from public, anon, authenticated;
revoke all on function public.throttle_checkout_session_v1(uuid, text) from public, anon, authenticated;
revoke all on function public.create_public_checkout_hold_v1(uuid, uuid, text, uuid, integer, jsonb, uuid, text)
  from public, anon, authenticated;
grant execute on function public.throttle_checkout_session_v1(uuid, text) to service_role;
grant execute on function public.create_public_checkout_hold_v1(uuid, uuid, text, uuid, integer, jsonb, uuid, text)
  to service_role;

commit;
