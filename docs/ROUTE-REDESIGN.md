# Route and live map review

## Regression baseline

Main f0bf9206, feature/mobile-route-map. All 55 focused integration tests passed before edits. Chrome 151, optimized build, loopback synthetic REST and GPS, OSM tiles. The original view follows GPS on load, repeats the first stop even for open itineraries, and hides the timetable behind the departures control when enabled.

The public layout supplies the CMS, navigation, locales, announcement, booking context and meeting point. Route SSR selects the public product or immutable departure pin, projects the assigned map version, destinations, photos and fallback stops. Leaflet renders published lines, POIs, boarding, direction, vehicle and visitor. The browser uses the configured GPS stream or legacy route-tracking endpoint, geolocation, Google Maps links, published visitor guides and product booking URLs. The CMS saved preview disables live interactions. The day planner also reads homepage fares via availability that can materialize departures. Avoid that path for the route timetable. No schema, route, CMS, tracker, checkout or season settings are part of this change.

## Review build

The responsive grid gives Leaflet its own viewport with control padding. Drag only the sheet handle or use its button, select a stop to inspect it and use Back or Escape to return. Map drag and zoom end explicit vehicle following. Orientation changes refit overview mode. The list and links are rendered separately from Leaflet. The departure panel obeys the CMS visibility setting.

The route schedule handler binds the public offer server-side and projects effective calendar slots, dated inventory, the booking cutoff and next operating date. It never calls the routine that materializes departures. Availability means at least one seat at read time. The booking flow checks party size and price. Missing dated inventory falls back to Check availability. The next operating day is a scheduled service, not guaranteed seats. The handler reads only for the active offer and the browser rejects mismatched products and dates. The client refreshes at minute boundaries while visible, at quarter-hour boundaries after the last slot when there is no service evidence, and on reconnect or return. GPS retains the existing stream or polling transport independently.

## Single-van estimate policy

The owner confirmed a single van and approved vehicle arrival estimates without driver Start. The schedule reader uses the existing tenant-scoped departures read to check the operation and season pin. Only a matching underway operation confirms a passenger tour. A completed trip, boarding state, cancellation, mismatched assignment or ambiguous current service suppresses the estimate. No driver, customer, booking, vehicle ID or tracking credential is included in the schedule response.

Without a driver assignment, a timed slot must have passed on the same Shkodra service day. The GPS fix must be at or after that slot. The current planner must confirm the configured boarding stop was visited, the previous stop was departed and exactly one next stop matches the published stop sequence and version. Only a live, time-matched EN_ROUTE observation with a valid planner estimate can show “Estimated van arrival”. Service remains unconfirmed. A fresh position alone, a mid-route bootstrap without boarding history, a stale fix or a route mismatch cannot produce this estimate. The planner supplies visit history without a boarding timestamp. This cannot prove passenger carriage or exclude a non-tour drive following the same itinerary. Review this rule before adding another vehicle. A cold relay may need a new observed visit to the boarding point. No tracking jobs or per-fix database queries were added.

A season route version and configured boarding point are necessary for automatic estimates. A departure-specific pinned URL retains its prior map-only behavior. Existing CMS visibility still controls the schedule display. When the timetable is hidden, a versioned route can still check service for arrivals. The existing stream withholds stale coordinates. Only the existing snapshot response may provide a last-known marker. Do not infer a public trip from motion, an assigned route or an elapsed scheduled time. Ticket reservation minutes describe a seat window. The published map contract lacks per-stop visit minutes. No duration or boarding rights are inferred from the stop index.

## Isolated validation

Use an isolated build with no service, database, email or payment bindings. Preview fixtures require VERCEL_ENV=preview and VERCEL_GIT_COMMIT_REF=feature/mobile-route-map with no database or Live Map URLs or secret key. The page is marked Demo. The scenario query accepts auto, unverified, active, stale, inactive, none, full, completed, error and summer. Times and locations are fictional. Reload for a fresh GPS example. The normal route ignores these fixtures outside this preview.

Run npm run check and npm test. With a credential-free preview server on loopback port 3123, Playwright for Python and its Chrome for Testing binary, run:

    python scripts/verify-route-preview.py 3123 private/route/suite

The browser check exercises keyboard dismissal, handle dragging, selection, control behavior, geolocation, language switching, links and viewport changes. It does not submit bookings. The integration tests simulate the server read contracts and check the exact allowed database call set. Review actual device behavior and the isolated platform deployment before release. No configuration or migration is required to abandon this branch. After an eventual approved merge, revert that merge and redeploy the previous reviewed website revision if rollback is needed.
