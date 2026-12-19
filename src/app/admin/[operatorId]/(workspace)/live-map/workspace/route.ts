import {gpsStream} from '@/modules/tracking/gps-stream';
import { randomBytes } from 'node:crypto';
import { requirePermission } from '@/modules/identity/require-permission';
import { listSeasonRoutes } from '@/modules/tracking/public-map-server';
import { trackingAdminSession } from '@/modules/tracking/admin-server';
import stopDesignDefaults from '@/modules/tracking/stop-design-defaults.json';
import { workspaceHtml } from '@/modules/tracking/workspace-template';

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export async function GET(request: Request, { params }: { params: Promise<{ operatorId: string }> }) {
  const { operatorId } = await params;
  const session = await trackingAdminSession(operatorId).catch(() => null);
  const headers = {
    'Cache-Control': 'private, no-store',
    'Content-Type': 'text/html; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin',
  };
  if (!session) return new Response('<p>Reconnect your tracking account in the website admin to open the editing workspace.</p>', { status: 401, headers });

  const { role, userId } = await requirePermission(operatorId, 'tracking.manage');
  const root = `/admin/${encodeURIComponent(operatorId)}`;
  const routes = role === 'owner' ? await listSeasonRoutes(operatorId).catch(() => null) : [];
  const query = new URL(request.url).searchParams;
  const selected = routes?.find(route => String(route.id) === query.get('route'));
  if (query.has('route') && !selected) return new Response('<p>This route is unavailable in the workspace.</p>', { status: 404, headers });
  const routeTools = role === 'owner' ? `<div class="native-route-picker">
    <label for="native-route-select">Route to edit</label>
    <select id="native-route-select">
      <option value="">Current project draft</option>
      ${routes?.map(route => `<option value="${route.id}"${selected?.id === route.id ? ' selected' : ''}>${escapeHtml(route.name)} · v${route.id}</option>`).join('') ?? ''}
    </select>
    ${!routes?.length ? '<p>Published routes are unavailable.</p>' : ''}
    ${selected ? `<a id="native-season-route" href="${root}/seasons?route=${selected.id}" target="_top">Season activation</a>` : ''}
  </div>` : '';

  const nonce = randomBytes(24).toString('base64');
  const configuration = {
    streamGps: gpsStream === '/api/public/gps',
    initialPage: selected || query.get('view') === 'routes' ? 'routes' : 'map',
    routeVersion: selected?.id,
    editorUserId: selected ? userId : undefined,
    scopeDraftPath: selected ? `${root}/live-map/workspace/version/${selected.id}` : undefined,
    workspaceProjectId: session.projectId,
    workspaceDataPath: `/admin/${encodeURIComponent(operatorId)}/live-map/workspace/data/`,
  };
  const defaults = JSON.stringify(stopDesignDefaults).replace(/</g, '\\u003c');
  const bootstrap = `<script nonce="${nonce}">window.liveMapWorkspace = ${JSON.stringify(configuration).replace(/</g, '\\u003c')};window.stopDesignDefaults = ${defaults};</script>`;
  return new Response(workspaceHtml.replace('<!-- PUBLISHED_ROUTE_TOOLS -->', () => routeTools).replace('<!-- WORKSPACE_CONFIG -->', bootstrap), {
    headers: {
      ...headers,
      'Content-Security-Policy': [
        "default-src 'none'",
        `script-src 'self' 'nonce-${nonce}'`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' https: data: blob:",
        "font-src 'self' data:",
        "connect-src 'self' https://router.project-osrm.org",
        "sandbox allow-same-origin allow-scripts allow-forms allow-downloads allow-modals allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation",
        "frame-ancestors 'self'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; '),
    },
  });
}
