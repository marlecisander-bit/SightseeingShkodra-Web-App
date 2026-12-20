import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { matchesPublicMapProject, publicMapBinding } from '@/modules/tracking/public-map-binding';
import { projectNativeJourney, projectSharedStopProgress } from '@/modules/tracking/native-journey';
import { projectMapVersion, projectPublishedMap } from '@/modules/tracking/published-map';
import type { Position } from '@/modules/tracking/positions';

function publicPosition(value: unknown, vehicleId: string): Position | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const { latitude, longitude, source_recorded_at: observedAt } = row;
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
      typeof observedAt !== 'string' || !Number.isFinite(Date.parse(observedAt)) ||
      row.ui_observation_valid === false ||
      (row.accuracy_m != null && (typeof row.accuracy_m !== 'number' || !Number.isFinite(row.accuracy_m) ||
        row.accuracy_m < 0 || row.accuracy_m > 50))) return null;
  return { vehicleId, lat: latitude, lng: longitude, updatedAt: observedAt };
}

async function readPublishedGeometry(url: string, key: string, projectId: string, version: number) {
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, next: { revalidate: 600 } }) },
  });
  const { data, error } = await client.from('map_versions').select('map_data')
    .eq('project_id', projectId).eq('status', 'published').eq('id', version)
    .abortSignal(AbortSignal.timeout(8000)).single();
  if (error || !data) throw new Error('Published geometry unavailable');
  return data.map_data as unknown;
}

export async function readPublicMap(requestSignal?: AbortSignal, includeServiceHours = false, version?: number, includeTracking = true, includeSource = false, adminFeed = false) {
  const { LIVE_MAP_SUPABASE_URL, LIVE_MAP_PUBLISHABLE_KEY } = process.env;
  if (!matchesPublicMapProject(process.env.LIVE_MAP_PROJECT_SLUG) ||
      !LIVE_MAP_SUPABASE_URL || !LIVE_MAP_PUBLISHABLE_KEY) return null;
  try {
    const signal = AbortSignal.any([...(requestSignal ? [requestSignal] : []), AbortSignal.timeout(8000)]);
    const client = createClient(LIVE_MAP_SUPABASE_URL, LIVE_MAP_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
    });
    const { data: project, error } = await client.from('projects').select('id,default_vehicle_id')
      .eq('slug', publicMapBinding.project).eq('is_public', true).abortSignal(signal).single();
    if (error || !project) return null;
    const published = client.from('map_versions').select(includeSource ? 'id,map_data' : 'id').eq('project_id', project.id).eq('status', 'published');
    if (version !== undefined && (!Number.isSafeInteger(version) || version <= 0)) return null;
    const selection = version === undefined
      ? published.order('published_at', { ascending: false, nullsFirst: false }).limit(1)
      : published.eq('id',version);
    const [map, tracking, hours] = await Promise.all([
      (async () => {
        const result = await selection.abortSignal(signal).maybeSingle()
          .overrideTypes<{ id: number; map_data?: unknown }, { merge: false }>();
        // Check publication on every read, including explicit season and departure pins.
        const geometry = result.data && !includeSource
          ? await readPublishedGeometry(LIVE_MAP_SUPABASE_URL, LIVE_MAP_PUBLISHABLE_KEY, project.id, result.data.id)
          : result.data?.map_data;
        return { ...result, geometry };
      })(),
      includeTracking && project.default_vehicle_id
        ? client.from('tracking_live_snapshots').select('snapshot').eq('vehicle_id', project.default_vehicle_id)
          .abortSignal(signal).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      includeTracking && includeServiceHours && project.default_vehicle_id
        ? client.from('vehicle_service_hours').select('enabled,time_zone,week').eq('vehicle_id',project.default_vehicle_id)
          .abortSignal(signal).maybeSingle()
        : Promise.resolve({data:null,error:null}),
    ]);
    if (map.error || (version !== undefined && Number(map.data?.id) !== version)) return null;
    const position = publicPosition(tracking.data?.snapshot?.position, project.default_vehicle_id);
    const state = tracking.data?.snapshot?.position;
    if (adminFeed && position) {
      position.tracking = {
        source_recorded_at: position.updatedAt,
        movement_state: typeof state?.movement_state === 'string' ? state.movement_state : undefined,
        delayed_seconds: typeof state?.delayed_seconds === 'number' ? state.delayed_seconds : undefined,
        offline_seconds: typeof state?.offline_seconds === 'number' ? state.offline_seconds : undefined,
      };
    }
    const motion = tracking.data?.snapshot?.position?.movement_state;
    const stopped = motion === 'STATIONARY' || motion === 'PARKED_AT_STOP';
    const snapshot = {
      state: tracking.error ? 'unavailable' : position ? 'ready' : 'empty',
      positions: position ? [position] : [],
    };
    const mapVersion = map.data?.id ?? null;
    const reportedVersion: unknown = tracking.data?.snapshot?.stop?.map_version_id;
    const snapshotMapVersion = typeof reportedVersion === 'string' || typeof reportedVersion === 'number' ? reportedVersion : null;
    const publishedMap = version === undefined ? projectPublishedMap(map.geometry)
      : projectMapVersion(map.geometry, version);
    const journey = position ? projectNativeJourney(
      tracking.data?.snapshot, publishedMap, mapVersion, project.id, project.default_vehicle_id,
    ) : null;
    let sharedProgress = null;
    const trackedVersion = Number(snapshotMapVersion);
    if (!journey && position && includeServiceHours && version !== undefined &&
        trackedVersion !== mapVersion && Number.isSafeInteger(trackedVersion) && trackedVersion > 0 &&
        Date.now() - Date.parse(position.updatedAt) < 90_000) {
      // The companion can track the full loop while the website displays a seasonal subset.
      const sourceGeometry = await readPublishedGeometry(LIVE_MAP_SUPABASE_URL, LIVE_MAP_PUBLISHABLE_KEY,
        project.id, trackedVersion).catch(() => null);
      const sourceMap = sourceGeometry == null ? null : projectMapVersion(sourceGeometry, trackedVersion);
      const sourceJourney = sourceMap && projectNativeJourney(
        tracking.data?.snapshot, sourceMap, trackedVersion, project.id, project.default_vehicle_id,
      );
      if (sourceMap && sourceJourney) sharedProgress = projectSharedStopProgress(sourceJourney, sourceMap, publishedMap);
    }
    return { ...(includeSource ? { source: map.geometry as unknown } : {}), mapVersion, snapshotMapVersion, map: publishedMap, snapshot, stopped, journey, sharedProgress, trackingVehicleConfigured: !!project.default_vehicle_id, ...(includeServiceHours ? {serviceHours:hours.error?null:hours.data} : {}) };
  } catch {
    return null;
  }
}

export async function listSeasonRoutes(operatorId: string) {
  const { LIVE_MAP_SUPABASE_URL, LIVE_MAP_PUBLISHABLE_KEY, LIVE_MAP_PROJECT_SLUG, PUBLIC_OPERATOR_ID } = process.env;
  if (operatorId !== PUBLIC_OPERATOR_ID || !matchesPublicMapProject(LIVE_MAP_PROJECT_SLUG) ||
      !LIVE_MAP_SUPABASE_URL || !LIVE_MAP_PUBLISHABLE_KEY) return [];
  const signal = AbortSignal.timeout(8000);
  const client = createClient(LIVE_MAP_SUPABASE_URL, LIVE_MAP_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { data: project, error } = await client.from('projects').select('id')
    .eq('slug', publicMapBinding.project).eq('is_public', true).abortSignal(signal).single();
  if (error || !project) throw Error('Tracking project unavailable');
  const published = () => client.from('map_versions').select('id,map_data')
    .eq('project_id', project.id).eq('status', 'published');
  const recent = await published().order('id', { ascending: false }).limit(25).abortSignal(signal);
  if (recent.error) throw Error('Published maps unavailable');
  const rows = recent.data;
  const missing = [121, 135].filter(id => !rows.some(row => Number(row.id) === id));
  if (missing.length) {
    const approved = await published().in('id', missing).abortSignal(signal);
    if (approved.error) throw Error('Published maps unavailable');
    rows.push(...approved.data);
  }
  return rows.flatMap(row => {
    const map = projectMapVersion(row.map_data, Number(row.id));
    const slugs = [...new Set(map.routes.flatMap(route => route.productSlug ? [route.productSlug] : []))];
    if (map.state !== 'ready' || !slugs.length || !map.points.some(point => point.kind === 'stop')) return [];
    return [{ id: Number(row.id), name: Number(row.id) === 121 ? 'Sightseeing Shkodra / Hop-on Hop-off' : map.routes[0].name, slugs }];
  });
}
