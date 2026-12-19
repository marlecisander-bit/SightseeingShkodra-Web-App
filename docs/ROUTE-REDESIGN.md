# Route and live map review

## Regression baseline

Main f0bf9206, feature/mobile-route-map. All 55 focused integration tests passed before edits. Chrome 151, optimized build, loopback synthetic REST and GPS, OSM tiles. The original view follows GPS on load, repeats the first stop even for open itineraries, and hides the timetable behind the departures control when enabled.

The public layout supplies the CMS, navigation, locales, announcement, booking context and meeting point. Route SSR selects the public product or immutable departure pin, projects the assigned map version, destinations, photos and fallback stops. Leaflet renders published lines, POIs, boarding, direction, vehicle and visitor. The browser uses the configured GPS stream or legacy route-tracking endpoint, geolocation, Google Maps links, published visitor guides and product booking URLs. The CMS saved preview disables live interactions. The day planner also reads homepage fares via availability that can materialize departures. Avoid that path for the route timetable. No schema, route, CMS, tracker, checkout or season settings are part of this change.

## Review build

The responsive grid gives Leaflet its own viewport with control padding. Drag only the sheet handle or use its button, select a stop to inspect it and use Back or Escape to return. Map drag and zoom end explicit vehicle following. Orientation changes refit overview mode. The list and links are rendered separately from Leaflet. The departure panel obeys the CMS visibility setting.

The route schedule handler binds the public offer server-side and projects effective calendar slots, dated inventory, the booking cutoff and next operating date. It never calls the routine that materializes departures. Availability means at least one seat at read time. The booking flow checks party size and price. Missing dated inventory falls back to Check availability. The next operating day is a scheduled service, not guaranteed seats. The handler reads only for the active offer and the browser rejects mismatched products and dates. The client refreshes at minute boundaries while visible, at quarter-hour boundaries after service, and on reconnect or return. GPS retains the existing stream or polling transport independently.

No public signal in this contract confirms passenger service. Only a verified active operation permits ETA and journey progress. Real GPS can show location, movement and freshness while operation remains unconfirmed. The existing stream withholds stale coordinates. Only the existing snapshot response may provide a last-known marker. Do not infer a public trip from motion, an assigned route or an elapsed scheduled time. Ticket reservation minutes describe a seat window. The published map contract lacks per-stop visit minutes. No duration or boarding rights are inferred from the stop index.

## Isolated validation

Use an isolated build with no service, database, email or payment bindings. Preview fixtures require VERCEL_ENV=preview and VERCEL_GIT_COMMIT_REF=feature/mobile-route-map with no database or Live Map URLs or secret key. The page is marked Demo. The scenario query accepts active, stale, inactive, none, full, completed, error and summer. Times and locations are fictional. Reload for a fresh GPS example. The normal route ignores these fixtures outside this preview.

Run npm run check and npm test. With a credential-free preview server on loopback port 3123, Playwright for Python and its Chrome for Testing binary, run:

    python scripts/verify-route-preview.py 3123 private/route/suite

The browser check exercises keyboard dismissal, handle dragging, selection, control behavior, geolocation, language switching, links and viewport changes. It does not submit bookings. The integration tests simulate the server read contracts and check the exact allowed database call set. Review actual device behavior and the isolated platform deployment before release. No configuration or migration is required to abandon this branch. After an eventual approved merge, revert that merge and redeploy the previous reviewed website revision if rollback is needed.
