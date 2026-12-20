-- Companion tracking project only. Existing tracking users, grants and RPCs stay independent.
-- Record the web actor separately because IDs in the two auth databases are unrelated.
create table tracking_private.web_map_activity(
 id bigint generated always as identity primary key,
 actor uuid not null, operation text not null, version_id bigint,
 occurred_at timestamptz not null default now()
);
revoke all on tracking_private.web_map_activity from public,anon,authenticated;
create unique index web_map_version_actor on tracking_private.web_map_activity(version_id) where version_id is not null;

CREATE OR REPLACE FUNCTION public.web_publish_tracking_route_draft(p_web_actor uuid, p_project uuid, p_base bigint, p_revision bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare draft tracking_private.route_drafts; published bigint;
begin
  if p_web_actor is null or p_project is distinct from 'd672a29f-231d-4040-98c2-ed4b81a9eb4c'::uuid then
    raise exception 'Map publishing permission denied' using errcode='42501';
  end if;
  perform 1 from public.projects where id=p_project for update;
  select * into draft from tracking_private.route_drafts where project_id=p_project and base_version=p_base;
  if not found or draft.revision is distinct from p_revision then
    raise exception 'Draft changed. Reload the saved draft before retrying.' using errcode='40001';
  end if;
  if draft.published_version is not null then return draft.published_version; end if;
  perform tracking_private.validate_cms_map(draft.map_data);
  if not exists(select 1 from public.map_versions where project_id=p_project and status='published' and published_at is not null) then
    raise exception 'A dated public default is required before staging a route version' using errcode='22023';
  end if;
  insert into public.map_versions(project_id,status,map_data,created_by,published_at)
    values(p_project,'published',draft.map_data,null,null) returning id into published;
  update tracking_private.route_drafts set published_version=published where project_id=p_project and base_version=p_base;
  insert into tracking_private.web_map_activity(actor,operation,version_id) values(p_web_actor,'publish_tracking_route_draft',published);
  return published;
end $function$;
revoke all on function public.web_publish_tracking_route_draft(p_web_actor uuid, p_project uuid, p_base bigint, p_revision bigint) from public,anon,authenticated;
grant execute on function public.web_publish_tracking_route_draft(p_web_actor uuid, p_project uuid, p_base bigint, p_revision bigint) to service_role;

CREATE OR REPLACE FUNCTION public.web_read_tracking_route_draft(p_web_actor uuid, p_project uuid, p_base bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
begin
  if p_web_actor is null or p_project is distinct from 'd672a29f-231d-4040-98c2-ed4b81a9eb4c'::uuid then
    raise exception 'Map editing permission denied' using errcode='42501';
  end if;
  return (select jsonb_build_object('revision', revision, 'map_data', map_data, 'published_version', published_version)
    from tracking_private.route_drafts where project_id=p_project and base_version=p_base);
end $function$;
revoke all on function public.web_read_tracking_route_draft(p_web_actor uuid, p_project uuid, p_base bigint) from public,anon,authenticated;
grant execute on function public.web_read_tracking_route_draft(p_web_actor uuid, p_project uuid, p_base bigint) to service_role;

CREATE OR REPLACE FUNCTION public.web_save_tracking_map(p_web_actor uuid, p_project uuid, p_expected_head bigint, p_expected_published bigint, p_expected_draft bigint, p_status text, p_map jsonb, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE prior public.map_versions;h public.map_versions;pub bigint;draft bigint;r public.map_versions;panorama boolean;
BEGIN
 IF p_web_actor is null or p_project is distinct from 'd672a29f-231d-4040-98c2-ed4b81a9eb4c'::uuid THEN RAISE EXCEPTION 'Map editing permission denied' USING ERRCODE='42501';END IF;
 panorama:=EXISTS (SELECT 1 FROM jsonb_array_elements(
  CASE WHEN jsonb_typeof(p_map->'features')='array' THEN p_map->'features' ELSE '[]'::jsonb END
 ) f WHERE f->'geometry'->>'type'='LineString' AND f->'properties'->'active' IS DISTINCT FROM 'false'::jsonb
  AND f->'properties'->>'productSlug'='sightseeing-tour-loop');
 IF p_request IS NULL OR p_status NOT IN('draft','published') OR p_status IS NULL THEN RAISE EXCEPTION 'Invalid save request' USING ERRCODE='22023';END IF;
 PERFORM 1 FROM public.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO prior FROM public.map_versions WHERE project_id=p_project AND cms_request_id=p_request;
 IF FOUND THEN
  IF NOT EXISTS (select 1 from tracking_private.web_map_activity where version_id=prior.id and actor=p_web_actor) OR prior.status IS DISTINCT FROM p_status OR prior.map_data IS DISTINCT FROM p_map THEN RAISE EXCEPTION 'Request ID reused with different content' USING ERRCODE='22023';END IF;
  RETURN jsonb_build_object('id',prior.id,'status',prior.status,'created_at',prior.created_at,'published_at',prior.published_at,'replayed',true);
 END IF;
 SELECT * INTO h FROM public.map_versions WHERE project_id=p_project ORDER BY id DESC LIMIT 1;
 SELECT id INTO pub FROM public.map_versions WHERE project_id=p_project AND status='published' ORDER BY published_at DESC NULLS LAST,id DESC LIMIT 1;
 SELECT id INTO draft FROM public.map_versions WHERE project_id=p_project AND status='draft' ORDER BY id DESC LIMIT 1;
 IF h.id IS DISTINCT FROM p_expected_head OR pub IS DISTINCT FROM p_expected_published OR draft IS DISTINCT FROM p_expected_draft THEN RAISE EXCEPTION 'Another editor saved a newer version. Reload before saving.' USING ERRCODE='40001';END IF;
 PERFORM tracking_private.validate_cms_map(p_map);
 IF p_status='published' AND (h.status IS DISTINCT FROM 'draft' OR h.map_data IS DISTINCT FROM p_map) THEN RAISE EXCEPTION 'Publish only the latest saved draft' USING ERRCODE='22023';END IF;
 -- The existing default readers put null timestamps last. Keep the staged
 -- immutable version addressable by ID without replacing the dated default.
 IF p_status='published' AND panorama AND NOT EXISTS (
  SELECT 1 FROM public.map_versions WHERE project_id=p_project AND status='published' AND published_at IS NOT NULL
 ) THEN RAISE EXCEPTION 'A dated default map is required before staging Panorama' USING ERRCODE='22023';END IF;
 INSERT INTO public.map_versions(project_id,status,map_data,created_by,published_at,cms_request_id) VALUES(p_project,p_status,p_map,null,CASE WHEN p_status='published' AND NOT panorama THEN clock_timestamp() END,p_request) RETURNING * INTO r;
 insert into tracking_private.web_map_activity(actor,operation,version_id) values(p_web_actor,'save_tracking_map',r.id);
  RETURN jsonb_build_object('id',r.id,'status',r.status,'created_at',r.created_at,'published_at',r.published_at,'replayed',false);
END $function$;
revoke all on function public.web_save_tracking_map(p_web_actor uuid, p_project uuid, p_expected_head bigint, p_expected_published bigint, p_expected_draft bigint, p_status text, p_map jsonb, p_request uuid) from public,anon,authenticated;
grant execute on function public.web_save_tracking_map(p_web_actor uuid, p_project uuid, p_expected_head bigint, p_expected_published bigint, p_expected_draft bigint, p_status text, p_map jsonb, p_request uuid) to service_role;

CREATE OR REPLACE FUNCTION public.web_save_tracking_route_draft(p_web_actor uuid, p_project uuid, p_base bigint, p_revision bigint, p_map jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare base jsonb; source_route jsonb; draft_route jsonb; product text; saved bigint;
begin
  if p_web_actor is null or p_project is distinct from 'd672a29f-231d-4040-98c2-ed4b81a9eb4c'::uuid then
    raise exception 'Map editing permission denied' using errcode='42501';
  end if;
  select map_data into base from public.map_versions
    where id=p_base and project_id=p_project and status='published';
  if not found then raise exception 'Published base version unavailable' using errcode='22023'; end if;
  if p_map->>'type' is distinct from 'FeatureCollection' or jsonb_typeof(p_map->'features') is distinct from 'array'
     or octet_length(p_map::text)>4000000 then
    raise exception 'Invalid or oversized route draft' using errcode='22023';
  end if;

  select f->'properties' into strict source_route from jsonb_array_elements(base->'features') f
    where f->'geometry'->>'type'='LineString' and f->'properties'->'active' is distinct from 'false'::jsonb;
  select f->'properties' into strict draft_route from jsonb_array_elements(p_map->'features') f
    where f->'geometry'->>'type'='LineString' and f->'properties'->'active' is distinct from 'false'::jsonb;
  product := coalesce(source_route->>'productSlug',case when p_base=121 then 'hop-on-hop-off-daily-ticket' end);
  if product is null or draft_route->>'objectId' is distinct from source_route->>'objectId'
     or draft_route->>'productSlug' is distinct from product then
    raise exception 'The draft must retain its original route and product binding' using errcode='22023';
  end if;

  perform 1 from public.projects where id=p_project for update;
  select revision into saved from tracking_private.route_drafts where project_id=p_project and base_version=p_base;
  if saved is distinct from p_revision then
    raise exception 'Draft changed. Reload the saved draft before retrying.' using errcode='40001';
  end if;
  saved := coalesce(saved,0)+1;
  insert into tracking_private.route_drafts(project_id,base_version,revision,map_data)
    values(p_project,p_base,saved,p_map)
    on conflict(project_id,base_version) do update
      set revision=excluded.revision,map_data=excluded.map_data,published_version=null;
  insert into tracking_private.web_map_activity(actor,operation,version_id) values(p_web_actor,'save_tracking_route_draft',null);
  return saved;
end $function$;
revoke all on function public.web_save_tracking_route_draft(p_web_actor uuid, p_project uuid, p_base bigint, p_revision bigint, p_map jsonb) from public,anon,authenticated;
grant execute on function public.web_save_tracking_route_draft(p_web_actor uuid, p_project uuid, p_base bigint, p_revision bigint, p_map jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.web_save_vehicle_service_hours(p_web_actor uuid, target_vehicle text, hours_enabled boolean, hours_week jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'tracking_private'
AS $function$
DECLARE p uuid; r public.vehicle_service_hours;
BEGIN
 SELECT project_id INTO p FROM public.vehicles WHERE external_id=target_vehicle;
 IF p_web_actor is null or p is distinct from 'd672a29f-231d-4040-98c2-ed4b81a9eb4c'::uuid THEN RAISE EXCEPTION 'Tracking administrator required' USING ERRCODE='42501'; END IF;
 IF hours_enabled IS NULL OR NOT tracking_private.valid_service_week(hours_week) THEN RAISE EXCEPTION 'Invalid weekly hours'; END IF;
 INSERT INTO public.vehicle_service_hours(vehicle_id,enabled,week) VALUES(target_vehicle,hours_enabled,hours_week)
 ON CONFLICT(vehicle_id) DO UPDATE SET enabled=excluded.enabled,week=excluded.week,updated_at=clock_timestamp() RETURNING * INTO r;
 insert into tracking_private.web_map_activity(actor,operation,version_id) values(p_web_actor,'save_vehicle_service_hours',null);
  RETURN to_jsonb(r);
END $function$;
revoke all on function public.web_save_vehicle_service_hours(p_web_actor uuid, target_vehicle text, hours_enabled boolean, hours_week jsonb) from public,anon,authenticated;
grant execute on function public.web_save_vehicle_service_hours(p_web_actor uuid, target_vehicle text, hours_enabled boolean, hours_week jsonb) to service_role;
