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

  const { role } = await requirePermission(operatorId, 'tracking.manage');
  const root = `/admin/${encodeURIComponent(operatorId)}`;
  const routes = role === 'owner' ? await listSeasonRoutes(operatorId).catch(() => null) : [];
  const routeTools = role === 'owner' ? `<section class="published-route-tools" aria-label="Published routes">
    <div class="section-title">Published routes</div>
    ${routes?.length ? `<ul>${routes.map(route => `<li>
      <strong>${escapeHtml(route.name)}</strong><span>Version ${route.id}</span>
      <div class="published-route-actions">
        <a target="_top" href="${root}/live-map?mapVersion=${route.id}">Preview</a>
        <a target="_top" href="${root}/live-map?mapVersion=${route.id}&amp;editDraft=1">Edit &amp; publish</a>
        <a target="_top" href="${root}/seasons?route=${route.id}">Season activation</a>
      </div>
    </li>`).join('')}</ul>` : `<p>${routes === null ? 'Published routes are temporarily unavailable.' : 'No published routes are available.'}</p>`}
  </section>` : '';

  const nonce = randomBytes(24).toString('base64');
  const configuration = {
    initialPage: new URL(request.url).searchParams.get('view') === 'routes' ? 'routes' : 'map',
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
