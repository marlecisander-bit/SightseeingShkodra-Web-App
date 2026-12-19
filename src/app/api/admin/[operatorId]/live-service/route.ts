import {gpsStream} from '@/modules/tracking/gps-stream';
import { requirePermission } from '@/modules/identity/require-permission';
import { matchesPublicMapProject } from '@/modules/tracking/public-map-binding';
import { readPublicMap } from '@/modules/tracking/public-map-server';

export async function GET(request: Request, { params }: { params: Promise<{ operatorId: string }> }) {
  const { operatorId } = await params;
  const headers = { 'Cache-Control': 'private, no-store' };
  const context = await requirePermission(operatorId, 'tracking.manage').catch(() => null);
  if (!context) return new Response(null, { status: 403, headers });
  const upstream = process.env.LIVE_MAP_SUPABASE_URL;
  const url = upstream && URL.parse(upstream);
  const invalidHostedSource = process.env.VERCEL_ENV &&
    (!url || url.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname)
      || url.port || url.username || url.password);
  if (invalidHostedSource || context.operatorId !== process.env.PUBLIC_OPERATOR_ID ||
      !process.env.LIVE_MAP_SUPABASE_URL || !process.env.LIVE_MAP_PUBLISHABLE_KEY ||
      !matchesPublicMapProject(process.env.LIVE_MAP_PROJECT_SLUG)) {
    return Response.json({ state: 'unconfigured' }, { headers });
  }
  const data = await readPublicMap(request.signal, false, undefined, !gpsStream, false, true);
  return data
    ? Response.json({ state: 'ready', map: data.map, mapVersion: data.mapVersion, snapshot: data.snapshot, trackingVehicleConfigured: data.trackingVehicleConfigured }, { headers })
    : new Response(null, { status: 503, headers });
}
