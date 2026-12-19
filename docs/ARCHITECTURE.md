# Sightseeing Shkodra web application

The public site runs on www.sightseeingshkodra.com. The same Next.js deployment serves customer and staff routes. See [deployment guidance](../DEPLOYMENT.md) and [recovery](RECOVERY.md).

## Code ownership

- App Router pages and API handlers in src/app compose views and enforce request boundaries. Public pages use server-generated head tags, including descriptions and canonical URLs in the initial HTML.
- src/modules/content owns published website data, SEO and the locale dictionaries. The server and language switcher share metadata-copy.ts. The switcher preserves browser state for in-progress booking and map selection. The public layout loads ordered CSS through public.css. Keep import order intact when changing a feature.
- src/components/public/public-header.tsx owns navigation and booking links. booking.tsx preserves its existing exports for callers and manages booking UI. route-basemap.tsx paints initial tiles and hands off to route-explorer-map.tsx. route-explorer.tsx coordinates service information, location, stop details and schedules. The independent Live Map project retains its own data and deployment lifecycle.
- src/modules/booking owns server-side pricing, availability, holds and lifecycle transitions. Database transactions serialize competing allocations and retries. A browser selection never constitutes payment evidence. Reconcile provider events before replaying any interrupted operation.
- src/modules/identity verifies the authenticated user, active operator membership and permission. Keep authorization at the protected handler or action. Database policies and grants are a separate layer. Privileged keys stay server-side.
- Provider events use signature checks and durable recording. External delivery, scheduled workers and the independent map are separate operational dependencies. Verify their actual settings before changing a release or recovering data.

## Environments and release

Use Node 24 and npm ci. Use synthetic data and a disposable database for tests. Preview must use isolated credentials and disable communications and indexing. Never point preview or tests at production. The deployment environment script checks required settings and preview restrictions. Keep credentials out of client bundles, fixtures and logs.

GitHub main publishes to Vercel production. Verify the source revision, branch behavior and authority to publish before pushing. Check both the GitHub workflow result and the Vercel production alias. They finish independently. If an application rollout fails, identify the last healthy compatible deployment, check schema compatibility and use the authorized Vercel rollback procedure. Reconcile Git with the active revision before another release. An application rollback leaves database writes intact.

## Verification

Run npm run check, npm test and npm run audit:all. The project tests include component, identity, integration, disposable database, PostgreSQL and CMS verification suites. The audit command checks production at low severity and all dependencies at high severity. Investigate reported advisories before updating the lockfile.

For browser checks start an isolated instance and run CHROME_PATH=/path/to/chromium npm run test:browser. The default origin is http://localhost:3000. Set PUBLIC_TEST_ORIGIN to an authorized public deployment for read-only smoke checks. Tests cover mobile and desktop language selection against direct visits, keyboard map controls, booking date persistence and FAQ expansion. They do not submit orders or payments. Run npm run test:restore separately with PostgreSQL 17 utilities on PATH.
