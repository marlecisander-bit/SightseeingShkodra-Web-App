# Native Live Map administration

The web admin is the staff entry point. The map uses the same role and operator controls as the rest of the site. It mounts the existing Leaflet and Geoman editing tools on demand in a React panel. Browser tabs, event listeners, requests and timers belong to the panel lifetime. The editor loads published route choices on entry to Routes. The old workspace URL redirects to the native page.

## Deployment and trust

The tracking project owns GPS, the weekly tracking schedule, map versions and shared drafts. Apply tracking-native-admin.sql only there. The web app database and its migration runner do not own these functions. Keep the companion application's original functions in place. Changes to validation or version handling must be reviewed in both projects.

The companion Edge Function web-map-admin runs tracking-native-admin.mjs. Its index.ts imports handle from ./handler.mjs and calls Deno.serve(request=>handle(request,Deno.env)). The Supabase gateway's project JWT check is disabled for this function because the token is issued by the web project. The handler calls that project's fixed Auth endpoint and checks the active staff profile using user-scoped row-level security before any service access. The embedded web publishable key is public. Never put a service key in the source, client or Vercel map configuration. Keep request bodies and bearer tokens out of logs.

Owner, admin and operations can use map tools. Only the owner can edit a specific published version for seasonal activation. The Next.js server additionally checks tracking.manage. The project binding is fixed at both ends. The tracking functions only accept calls from service_role and log the web actor in tracking_private.web_map_activity. A web user identifier is independent of the tracking project's auth.users IDs.

## Verification

Check login, fresh permissions, map load, draft conflict messages, publish and leave protection, route selector, hours, stop and place editing, GPS visibility and export against isolated data. Do not test writes with tourist-facing routes. If the bridge is unavailable, restore the prior Vercel deployment before disabling the function. Keep the project data and audit trail intact.
