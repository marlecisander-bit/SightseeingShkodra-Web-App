# Route and live map review

## Regression baseline

Main f0bf9206, feature/mobile-route-map. All 55 focused integration tests passed before edits. Chrome 151, optimized build, loopback synthetic REST and GPS, OSM tiles. The original view follows GPS on load, repeats the first stop even for open itineraries, and hides the timetable behind the departures control when enabled.

The public layout supplies the CMS, navigation, locales, announcement, booking context and meeting point. Route SSR selects the public product or immutable departure pin, projects the assigned map version, destinations, photos and fallback stops. Leaflet renders published lines, POIs, boarding, direction, vehicle and visitor. The browser uses the configured GPS stream or legacy route-tracking endpoint, geolocation, Google Maps links, published visitor guides and product booking URLs. The CMS saved preview disables live interactions. The day planner also reads homepage fares via availability that can materialize departures. Avoid that path for the route timetable. No schema, route, CMS, tracker, checkout or season settings are part of this change.
