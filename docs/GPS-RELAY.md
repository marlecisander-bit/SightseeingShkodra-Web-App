# GPS relay operations

## Hosting and credentials

The existing website serves /api/public/gps when NEXT_PUBLIC_GPS_RELAY_URL is set to that same relative path at build time. It forwards the existing Live Map publishable key to the gps-stream function on the existing Live Map Supabase project. The browser never receives the provider URL, token or vehicle binding. With the variable unset the website uses its former snapshot implementation.

The companion source is under supabase/functions/gps-stream and runtime on the companion gps/shared-feed branch. Its dependency graph includes the existing service-hours utility and GPS worker planner. The edge entry point authenticates the gateway API key itself to support publishable keys. Keep the DB connection, Realtime topic secret, ScorpionTrack token and tracker ID in the existing server environment. Use direct PostgreSQL on 5432, never transaction pooling. No schema migration, recurring job, new account or separate server is needed.

## Runtime

- A visible subscriber starts an event stream. Edge isolates elect one provider poller using a PostgreSQL session advisory lock. Other isolates subscribe through Supabase Realtime. Session closure releases ownership. The owner waits 1.1 seconds before starting and permits only one request in flight. Rate limits, errors and slow responses delay polling.
- The owner reads the shared vehicle binding, old job status and existing hours at startup and every 30 seconds. A configuration older than 35 seconds fails closed. There are also coordination and geometry reads at startup and handoff. There are no per-fix database calls or writes. Functions, database sessions, broadcast messages and bandwidth consume existing platform quotas.
- In the website admin, Live Map operating hours control the feed in Europe/Tirane. Disabled, invalid or missing hours suppress tracking. Changes propagate on the next check. Scheduled closing clears the marker with no grace period. A disabled schedule does not mean 24-hour service.
- Provider timestamps expire at 90 seconds. Older readings show a delayed timestamp without coordinates. The browser lease is at most four seconds. An interrupted connection clears the marker. The stream renews after 110 seconds to fit within function limits. A handoff can briefly interrupt the marker and restart in-memory stop history.
- Only matching published versions may show estimated arrivals. The standard five-stop loop and Winter Panorama four-stop terminal route use separate geometry. No estimate is shown when parked, off route, stale, ambiguous or missing the matching version. Estimates are based on route distance and recent speed. The existing planner starts at 18 km/h before enough moving samples arrive.
- The replacement serves the website and its two GPS admin views. It does not maintain legacy snapshot history or control the physical tracker. Independent readers of legacy snapshots must be migrated before they are used again.

## Release safeguards

Keep the old GPS schedule active until the standby response and the website build are verified. While the existing GPS worker is scheduled, the new function cannot start provider traffic. Change only the verified GPS schedule, never the separate pruning job. Test one active stream before the website switch. For rollback disconnect the replacement first, wait for sessions to drain, then restore the old job and the previous website build. Never start two provider collectors together.

## Verification

The isolated optimized build passed lint and type checks. Chrome 151 desktop and phone tests used two simulated isolates, local PostgreSQL, synthetic routes, simulated cross-instance messaging and simulated GPS. Both showed a two-minute estimate. Six provider requests in six seconds produced zero additional website data reads. Both markers cleared when the schedule closed and returned after reopening. The admin editor cleared and recovered on disconnect. The database test verified mutual exclusion, takeover, configuration reads and the old job guard. The deployed function returned standby while the existing collector remained enabled. The live provider was independently verified to return one vehicle, including delayed and fresh stationary readings. Moving-vehicle field accuracy is unverified.
