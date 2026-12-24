import type { RouteStatus } from './route-status';
import {parseJourney} from './journey-contract';
import { routeEta, routeLivePositionMs, type RouteStop } from './route-itinerary';

export const gpsStream = process.env.NEXT_PUBLIC_GPS_RELAY_URL?.trim();

export function streamStatus(version: RouteStatus['mapVersion'], event: Record<string, unknown>, now = Date.now(), stops: readonly RouteStop[] = []): RouteStatus {
  const { lat, lng, recorded, until } = event;
  const current = typeof recorded === 'number' && recorded <= now && now - recorded <= 86400000 &&
    typeof until === 'number' && until > now && until <= now + 6000;
  const delayed = current && event.state === 'delayed' && now - recorded >= routeLivePositionMs;
  const valid = current && event.state === 'live' && now - recorded < routeLivePositionMs &&
    typeof lat === 'number' && Math.abs(lat) <= 90 && typeof lng === 'number' && Math.abs(lng) <= 180;
  const position = valid ? { vehicleId: 'public-van', lat, lng, updatedAt: new Date(recorded).toISOString() } : null;
  const selected = version ?? event.defaultVersion;
  // A delayed observation can identify a published stop, but never a live fix.
  const parked = event.parkedStops;
  const stopId = delayed && version != null && now - recorded < 7_200_000 &&
    parked && typeof parked === 'object' && !Array.isArray(parked) && Object.hasOwn(parked, String(version))
    ? (parked as Record<string, unknown>)[String(version)] : null;
  const stop = typeof stopId === 'string' && stopId ? stops.find(stop => stop.id === stopId) : undefined;
  const routes = event.lastRoutes;
  const fallback = delayed && now - recorded < 7_200_000 && version != null &&
    routes && typeof routes === 'object' && !Array.isArray(routes) && Object.hasOwn(routes, String(version))
    ? (routes as Record<string, unknown>)[String(version)] : null;
  const coordinate = stop?.coordinate ?? (Array.isArray(fallback) && fallback.length === 2 &&
    fallback.every(Number.isFinite) && Math.abs(fallback[0]) <= 90 && Math.abs(fallback[1]) <= 180
    ? fallback as [number, number] : null);
  const lastKnown = coordinate && delayed ? {
    vehicleId: 'public-van', lat: coordinate[0], lng: coordinate[1], updatedAt: new Date(recorded).toISOString(),
  } : null;
  const journeys = event.journeys;
  const candidate = position && selected != null && journeys && typeof journeys === 'object'
    ? parseJourney((journeys as Record<string,unknown>)[String(selected)]) : null;
  const journey = candidate && !candidate.unavailable && candidate.lastObservationAt === position?.updatedAt &&
    candidate.confidence?.position === 'live' && Date.parse(candidate.statusValidUntil ?? '') > now ? candidate : null;
  return { mapVersion: version, position, closed: event.state === 'closed', lastKnown,
    // The relay checks hours on each report and caps its lease at closing time.
    ...(valid || delayed ? { trackingHoursOpen: true as const } : {}),
    ...(lastKnown && stop ? { parkedStopId: stop.id } : {}),
    observedAt: delayed ? new Date(recorded).toISOString() : position?.updatedAt ?? null,
    stopped: (!!lastKnown && !!stop) || journey?.phase === 'PARKED', movement: journey?.movement ?? null, eta: routeEta(journey), journey };
}

export function subscribeGps(version: RouteStatus['mapVersion'], update: (status: RouteStatus, failed: boolean) => void, stops: readonly RouteStop[] = []) {
  let source: EventSource | undefined;
  let timer: ReturnType<typeof setTimeout>;
  function clear() {
    clearTimeout(timer);
    update(streamStatus(version, {}), true);
  }
  function stop() {
    source?.close();
    source = undefined;
    clearTimeout(timer);
  }
  function connect() {
    stop();
    clear();
    if (!gpsStream || document.hidden || !navigator.onLine) return;
    try {
      const url = new URL(gpsStream, window.location.origin);
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) return;
      if (url.username || url.password || url.search || url.hash) return;
      const channel = new EventSource(url);
      source = channel;
      channel.onerror = () => {
        if (source !== channel) return;
        clear();
        if (channel.readyState === EventSource.CLOSED) timer = setTimeout(connect, 5000);
      };
      channel.onmessage = ({ data }) => {
        if (source !== channel) return;
        clearTimeout(timer);
        try {
          const event = JSON.parse(data);
          const status = streamStatus(version, event, Date.now(), stops);
          update(status, !status.closed && !status.observedAt);
          if (!status.position && status.observedAt) timer = setTimeout(clear, Math.max(0, event.until - Date.now()));
          if (status.position) timer = setTimeout(clear, Math.max(0, Math.min(event.until, event.recorded + routeLivePositionMs) - Date.now()));
        } catch { clear(); }
      };
    } catch { clear(); }
  }
  const events = ['online', 'offline', 'pageshow', 'pagehide'] as const;
  function resume(event: Event) {
    if (event.type === 'pagehide') stop();
    else connect();
  }
  document.addEventListener('visibilitychange', connect);
  for (const name of events) window.addEventListener(name, resume);
  connect();
  return { refresh: connect, dispose() {
    stop();
    document.removeEventListener('visibilitychange', connect);
    for (const name of events) window.removeEventListener(name, resume);
  } };
}

