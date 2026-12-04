import { requirePermission } from '@/modules/identity/require-permission';
import { trackingAdminSession } from '@/modules/tracking/admin-server';
import { readPublicMap, listSeasonRoutes } from '@/modules/tracking/public-map-server';
import { publishRouteDraft, saveRouteDraft } from '../../../route-draft-actions';

type Context = { params: Promise<{ operatorId: string; version: string }> };
const headers = { 'Cache-Control': 'private, no-store' };
const maxDraftBytes = 4_000_000;

async function readDraftBody(request: Request) {
  if (Number(request.headers.get('content-length')) > maxDraftBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxDraftBytes) {
        void reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

async function allowedRoute(request: Request, context: Context) {
  if (request.headers.get('x-live-map-workspace') !== '1' ||
      ![null, 'same-origin'].includes(request.headers.get('sec-fetch-site'))) return null;
  const { operatorId, version } = await context.params;
  const owner = await requirePermission(operatorId, 'operator.manage').catch(() => null);
  if (owner?.role !== 'owner') return null;
  const session = await trackingAdminSession(operatorId).catch(() => null);
  if (!session) return null;
  const routes = await listSeasonRoutes(operatorId).catch(() => []);
  const selected = routes.find(route => String(route.id) === version);
  return selected ? { operatorId, version: selected.id, session } : null;
}

export async function GET(request: Request, context: Context) {
  const access = await allowedRoute(request, context);
  if (!access) return Response.json({ error: 'Route access is unavailable.' }, { status: 403, headers });
  const { version, session } = access;
  const [published, shared] = await Promise.all([
    readPublicMap(undefined, false, version, false, true),
    session.client.rpc('read_tracking_route_draft', { p_project: session.projectId, p_base: version }),
  ]);
  if (published?.mapVersion !== version || published.map.state !== 'ready') {
    return Response.json({ error: 'The selected map could not be loaded.' }, { status: 404, headers });
  }
  return Response.json({ source: published.source, shared: shared.data, sharedAvailable: !shared.error }, { headers });
}

export async function POST(request: Request, context: Context) {
  const access = await allowedRoute(request, context);
  if (!access) return Response.json({ error: 'Route access is unavailable.' }, { status: 403, headers });
  let text;
  try { text = await readDraftBody(request); } catch {
    return Response.json({ error: 'Could not read the route request.' }, { status: 400, headers });
  }
  if (text === null) return Response.json({ error: 'This draft is too large.' }, { status: 413, headers });
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!data || !['draft', 'published'].includes(data.status)) {
    return Response.json({ error: 'Invalid route request.' }, { status: 400, headers });
  }
  const { operatorId, version } = access;
  const result = data.status === 'draft'
    ? await saveRouteDraft(operatorId, version, data.revision, data.map)
    : await publishRouteDraft(operatorId, version, data.revision);
  return Response.json(result, { headers });
}
