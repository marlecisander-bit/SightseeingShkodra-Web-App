'use client';

import { gpsStream, subscribeGps } from '@/modules/tracking/gps-stream';
import { PublicAnchor, PublicText, usePublicCopy, usePublicLocale } from '@/components/public/public-locale';
import { preconnect } from 'react-dom';
import Image from 'next/image';
import { Component, lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { BookButton, useBooking } from './booking';
import { RouteControlIcon } from './route-control-icon';
import { ProductBookingLink } from './product-booking-link';
import { plannerClock, type DayPlannerData } from '@/modules/content/day-planner';
import type { StopPhotos } from '@/modules/content/stop-photos';
import { nearbyBoardingAccuracy, routeBoarding, routeItinerary, walkingBoarding, walkingToNearestStop, type RoutePlace } from '@/modules/tracking/route-itinerary';
import { expireRouteStatus, routeStatusDeadline, type RouteStatus } from '@/modules/tracking/route-status';
import { bookYourDay, safeWebsiteImage, sectionVisible, type WebsiteContent } from '@/modules/content/website-schema';
import type { MeetingPoint } from '@/modules/booking/meeting-point';
import { mapForPublicOffer, type Coordinate, type PublishedMap } from '@/modules/tracking/published-map';
import type { BookableProduct } from '@/modules/booking/products';
import { currentService, departureSummary, routeProgress, type Schedule, type Operation } from '@/modules/tracking/route-service';
import styles from './route-explorer.module.css';

const emptyRoutes: PublishedMap['routes'] = [];

type MapProps = ComponentProps<typeof import('./route-explorer-map').default>;

// A static script can paint the visible basemap while the React bundle loads.
// Route values are numeric data attributes only. Shadow DOM keeps the temporary
// images separate from React's hydration tree. Client navigation skips this step.
const denseMapMedia = '(min-resolution: 1.5dppx) and (max-width: 768px) and (max-height: 1024px)';

const paintMap = `(() => {
    const host = document.currentScript.parentElement.querySelector('[data-bounds]');
    if (!host || host.nextElementSibling || !host.dataset.bounds) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (w <= 88 || h <= 78) return;
    const [south, west, north, east] = host.dataset.bounds.split(',').map(Number);
    const x = lng => (lng + 180) / 360;
    const y = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
    const dx = x(east) - x(west), dy = y(south) - y(north);
    // Match fitBounds padding [44,30], [44,48], zoomSnap .25 and maxZoom 15.
    const fit = Math.log2(Math.min((w-88)/dx, (h-78)/dy) / 256);
    const zoom = Math.max(3, Math.min(15, Math.floor(Math.round(fit*400)/100)/4));
    const z = Math.round(zoom), scale = 2 ** (zoom-z), world = 256 * 2 ** z;
    // Keep the projection in CSS pixels. Each dense tile covers half the usual span.
    const dense = matchMedia('${denseMapMedia}').matches;
    const step = dense ? 128 : 256, level = dense ? z+1 : z;
    const cx = (x(west)+x(east))*world/2, cy = (y(south)+y(north))*world/2 + 9/scale;
    const left = Math.floor((Math.floor(cx)-w/(2*scale))/step);
    const top = Math.floor((Math.floor(cy)-h/(2*scale))/step);
    const right = Math.ceil((Math.floor(cx)+w/(2*scale))/step);
    const bottom = Math.ceil((Math.floor(cy)+h/(2*scale))/step);
    if (!(left >= 0 && top >= 0 && right <= 2**level && bottom <= 2**level)) return;
    const root = host.attachShadow({mode:'open'});
    const layer = document.createElement('div');
    layer.dataset.view = [w,h,zoom,cx,cy].join(',');
    layer.style.cssText = 'position:absolute;inset:0;transform-origin:0 0;transform:scale('+scale+')';
    root.append(layer);
    for (let i=left; i<right; i++) for (let j=top; j<bottom; j++) {
      const name = 'tile-'+level+'-'+i+'-'+j;
      const source = host.querySelector('picture[slot="'+name+'"] source');
      const position = 'position:absolute;max-width:none;left:'+(i*step-cx+w/(2*scale))+'px;top:'+(j*step-cy+h/(2*scale))+'px';
      if (source && matchMedia(source.media).matches) {
        const slot = document.createElement('slot');
        slot.name = name;
        slot.style.cssText = 'display:block;width:256px;height:256px;'+position;
        layer.append(slot);
        continue;
      }
      const tile = new Image(step,step);
      tile.alt = '';
      tile.fetchPriority = Math.abs((i+.5)*step-cx)<256 && Math.abs((j+.5)*step-cy)<256 ? 'high' : 'low';
      tile.referrerPolicy = 'strict-origin';
      tile.style.cssText = position;
      tile.src = 'https://tile.openstreetmap.org/'+level+'/'+i+'/'+j+'.png';
      layer.append(tile);
    }
    const credit = document.createElement('a');
    credit.href = 'https://www.openstreetmap.org/copyright';
    credit.textContent = '© OpenStreetMap contributors';
    credit.style.cssText = 'pointer-events:auto;position:absolute;bottom:5px;left:8px;background:white;font:12px sans-serif;padding:2px 7px;border-radius:10px';
    root.append(credit);
})();`;

// Expose only tiles guaranteed to be in the center of a portrait phone's
// fitted map. The browser can discover these before CSS establishes the grid.
function phoneCenter(south: number, west: number, north: number, east: number) {
  const dx = (east - west) / 360;
  if (!(dx > 0 && north > south)) return null;
  const mercator = (lat: number) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
  const z = Math.round(Math.log2((390 - 88) / (256 * dx)));
  if (z < 3 || z > 15) return null;
  const world = 256 * 2 ** z;
  const minWidth = Math.max(320, Math.ceil(dx * world / Math.SQRT2 + 89));
  const maxWidth = Math.min(520, Math.floor(dx * world * Math.SQRT2 + 86));
  // Allow 360px for navigation, safe areas, service notices and the controls.
  const minHeight = Math.max(680, Math.ceil((mercator(south) - mercator(north)) * world / Math.SQRT2 + 440));
  const media = `(min-width: ${minWidth}px) and (max-width: ${maxWidth}px) and (min-height: ${minHeight}px)`;
  const cx = ((west + east) / 2 + 180) / 360 * world;
  const cy = (mercator(south) + mercator(north)) * world / 2;
  const radius = Math.floor(Math.min(minWidth / 2, (minHeight - 360) / 2 - 9) / 2 ** 0.25) - 2;
  const tiles = [];
  for (const step of [256, 128]) {
    const dense = step === 128;
    const level = dense ? z + 1 : z;
    const query = media + (dense ? ' and ' + denseMapMedia : ' and ((resolution < 1.5dppx) or (height > 1024px))');
    for (let x = Math.floor((cx-radius)/step); x <= Math.floor((cx+radius)/step); x++) {
      for (let y = Math.floor((cy-radius)/step); y <= Math.floor((cy+radius)/step); y++) {
        const name = `tile-${level}-${x}-${y}`;
        tiles.push(<picture key={name} slot={name}>
          <source media={query} srcSet={`https://tile.openstreetmap.org/${level}/${x}/${y}.png`} />
          {/* Leaflet reuses these exact image elements on pan and zoom. */}
          <img width={step} height={step} alt="" fetchPriority="high" referrerPolicy="strict-origin"
            style={{display:'block',maxWidth:'none'}} src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" />
        </picture>);
      }
    }
  }
  return tiles;
}

function InitialMap({routes, stops, pois, boarding}: MapProps) {
  let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
  function include([lat, lng]: Coordinate) {
    south = Math.min(south, lat); north = Math.max(north, lat);
    west = Math.min(west, lng); east = Math.max(east, lng);
  }
  for (const route of routes) for (const line of route.lines) line.forEach(include);
  for (const stop of stops) if (stop.coordinate) include(stop.coordinate);
  for (const poi of pois) include(poi.coordinate);
  if (boarding?.coordinate) include(boarding.coordinate);
  const bounds = [south, west, north, east];
  return <div data-bounds={bounds.every(Number.isFinite) ? bounds.join(',') : undefined}
    style={{position:'absolute', inset:0, overflow:'hidden', pointerEvents:'none'}}>
    <p className={styles.loading} style={{height:"100%"}} role="status"><PublicText text={"Loading map…"}/></p>
    {phoneCenter(south, west, north, east)}
  </div>;
}

// The initial basemap stays visible while the browser fetches Leaflet.
const InteractiveMap = lazy(() => import('./route-explorer-map'));

function Map(props: MapProps) {
  const [ready, setReady] = useState(false);
  const [adopted, setAdopted] = useState(false);
  useEffect(() => {
    const task = setTimeout(() => setReady(true), 0);
    return () => clearTimeout(task);
  }, []);
  return <>
    {!adopted && <InitialMap {...props} />}
    {ready && <Suspense fallback={null}><InteractiveMap {...props} denseMapMedia={denseMapMedia} onTilesAdopted={setAdopted} /></Suspense>}
  </>;
}

class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p className={styles.loading} style={{height:"100%"}} role="status"><PublicText text={"The map is temporarily unavailable. Stops and departures are still available below."}/></p> : this.props.children;
  }
}

type VisitorLocation = { coordinate: Coordinate; accuracy: number };

type Panel = 'stops' | 'departures' | 'stop' | 'boarding' | 'tracking' | 'location' | null;

export function RouteExplorer({ demo, planner, initialMap, initialStatus, places, stopPhotos, fallbackStops, meeting, content, preview = false, previewPanel = 'stops', staticMap = false, departure, routeVersion, routeProductSlug, requireAssignedRoute = false }: {
  demo?: {product: BookableProduct; schedule: Schedule | null; operation: Operation};
  planner: DayPlannerData; initialMap?: PublishedMap; initialStatus: RouteStatus;
  places: RoutePlace[]; stopPhotos?: StopPhotos; fallbackStops: DayPlannerData['stops']; meeting: MeetingPoint | null;
  content: WebsiteContent; staticMap?: boolean; departure?: string; routeVersion?: number; routeProductSlug?: string; requireAssignedRoute?: boolean; preview?: boolean; previewPanel?: 'stops' | 'departures';
}) {
  if (!preview) preconnect('https://tile.openstreetmap.org');
  const publicT = usePublicCopy();
  const locale = usePublicLocale();
  const [data, setData] = useState({ map: initialMap, status: initialStatus });
  const [trackingError, setTrackingError] = useState(initialStatus.mapVersion === null);
  const refreshTracking = useRef<(() => void) | null>(null);
  const live = data.status;
  const map = useMemo(() => mapForPublicOffer(data.map, routeProductSlug??planner.product?.slug, requireAssignedRoute),
    [data.map, planner.product?.slug, routeProductSlug, requireAssignedRoute]);
  const { stops, pois } = useMemo(() => routeItinerary(fallbackStops, map, places, stopPhotos), [fallbackStops, map, places, stopPhotos]);
  const boarding = useMemo(() => routeBoarding(meeting, map), [meeting, map]);
  const routes = map?.routes ?? emptyRoutes;
  const movement = live.movement?.match(/^(At stop|Heading to): (.+)$/);
  const movementLabel = movement
    ? publicT(movement[1] + ': {stop}', { stop: publicT(movement[2]) })
    : live.movement ? publicT(live.movement) : null;
  const showDepartures = sectionVisible(content, 'departures');
  const { products } = useBooking();
  const activeProduct = demo?.product ?? products.find(product => product.active !== false && product.slug === planner.product?.slug);
  const [requestedPanel, setPanel] = useState<Panel>(preview ? previewPanel : null);
  const [selection, select] = useState<string | null>(null);
  const [inspectedStopId, setInspectedStopId] = useState<string | null>(null);
  const [reset, setReset] = useState(0);
  const panelElement = useRef<HTMLElement>(null);
  const panelClose = useRef<HTMLButtonElement>(null);
  const previousControl = useRef<HTMLElement | null>(null);
  const [findVehicle, setFindVehicle] = useState(0);
  const [followingVan, setFollowingVan] = useState(false);
  const [visitor, setVisitor] = useState<VisitorLocation | null>(null);
  const [locationMessage, setLocationMessage] = useState('');
  const locationRequest = useRef(0);
  const [schedule, setSchedule] = useState<Schedule | null>(demo?.schedule ?? null);
  const times = preview || staticMap ? planner.times : schedule?.slots.map(slot => slot.time);
  const {next, message} = departureSummary(schedule);
  const [checkedAt, setCheckedAt] = useState(0);
  const service = useMemo(() => !departure && schedule?.slug === planner.product?.slug
    ? currentService(schedule,live,checkedAt) : undefined, [departure, schedule, planner.product?.slug, live, checkedAt]);
  const operation = demo?.operation ?? service?.operation ?? 'unknown';
  const noServiceToday = showDepartures && schedule?.slots.length===0 && operation==='unknown';
  const operationLabel = noServiceToday ? 'No service today' : {active:'Tour in progress',inactive:'Off service',completed:'Tour completed',unknown:'Service unconfirmed'}[operation];
  const [scheduleLoaded, setScheduleLoaded] = useState(!!demo || planner.times !== null);
  const observedAt = live.observedAt;
  const selectedIndex = stops.findIndex(stop => stop.id === selection);
  const selected = stops[selectedIndex];
  const selectedPoi = pois.find(poi => poi.id === selection);
  const panel = requestedPanel === 'stop' && !selected && !selectedPoi ? null : requestedPanel;
  const scheduleProduct = planner.product?.slug;
  const nearest = walkingToNearestStop(stops, visitor);
  const pickup = walkingBoarding(planner.product?.mode, boarding, stops, visitor);
  const locationTarget = nearest?.coordinate ?? pickup?.coordinate;
  const showFixedPickup = nearest && planner.product?.mode === 'selected_departure' && boarding &&
    (boarding.stopId ? nearest.stop.id !== boarding.stopId :
      nearest.coordinate[0] !== boarding.coordinate?.[0] || nearest.coordinate[1] !== boarding.coordinate?.[1]);
  const stopLabels = { boarding: 'Boarding', photo_stop: 'Photo stop', pass_by: 'Pass by' };
  const selectedPhoto = selected?.photo?.url ?? selected?.place?.image ?? selected?.design?.photoUrl;
  const canTrack = routes.length > 0 && live.mapVersion !== null;
  const vehicle = canTrack ? live.position : null;
  const lastKnownVehicle = canTrack && !vehicle ? live.lastKnown : null;
  const {progress:stopProgress, eta} = useMemo(() => routeProgress(stops, routes.map(r=>r.stopSequence ?? []),
    live, operation, departure ? null : schedule, boarding?.stopId),
    [stops,routes,live,operation,departure,schedule,boarding?.stopId]);
  const nextStop = stopProgress.find(stop => stop.state === 'next');
  const currentStop = vehicle ? stopProgress.find(stop => stop.state === 'current') : undefined;
  const featuredStop = vehicle ? currentStop ?? nextStop : undefined;
  const infoIndex = stops.findIndex(stop => stop.id === (inspectedStopId ?? featuredStop?.id));
  const infoStop = stops[infoIndex < 0 ? 0 : infoIndex];
  const infoIsBoarding = !!boarding && boarding.stopId === infoStop?.id;
  const infoPhoto = infoStop?.photo?.url ?? infoStop?.place?.image ?? infoStop?.design?.photoUrl;
  const infoTitle = infoIsBoarding ? boarding.name : infoStop?.place?.name ?? infoStop?.name;
  const infoName = publicT(infoTitle ?? infoStop?.name ?? '');
  const infoKind = infoIsBoarding ? publicT('Boarding point') : infoStop?.stopType ? publicT(stopLabels[infoStop.stopType]) : '';
  const infoText = [infoIsBoarding ? boarding.directions : undefined, infoStop?.place?.text, infoStop?.description]
    .map(text => text && publicT(text))
    .find(text => text && ![infoName, infoKind, infoStop?.name].some(label =>
      label && label.trim().localeCompare(text.trim(), locale, {sensitivity:'base', ignorePunctuation:true}) === 0));
  const showKind = infoKind && ![infoName, infoText].some(text =>
    text?.trim().toLocaleLowerCase(locale).startsWith(infoKind.toLocaleLowerCase(locale)));
  const infoDirections = infoIsBoarding ? boarding.url : infoStop?.coordinate ?
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(infoStop.coordinate.join(','))}` : null;
  const infoProgress = stopProgress.find(stop => stop.id === infoStop?.id && (stop.state==='current'||stop.state==='next'));
  const infoEta = infoProgress?.state === 'next' ? eta : null;
  const canvasSelection = panel === 'stop' || panel === 'boarding' ? selection :
    !panel && infoStop?.id === inspectedStopId ? infoIsBoarding && boarding.coordinate ? 'boarding' : inspectedStopId : null;

  const vanStatus = live.closed ? 'Tracking is outside scheduled operating hours.' :
    vehicle ? live.stopped ? 'Van stopped' : operation==='active' && movementLabel ? movementLabel : live.journey?.phase==='EN_ROUTE' ? 'Vehicle moving' : 'Van location live' :
    lastKnownVehicle ? live.stopped ? 'Last known position · Van was stopped' : 'Last known position · GPS delayed' :
    observedAt ? 'GPS update delayed' : 'Live location unavailable';
  const gpsLabel = vehicle?'Live GPS':lastKnownVehicle?'Last known position':observedAt?'GPS update delayed':live.closed?'GPS off':'GPS unavailable';
  const lastKnownTime = useMemo(() => observedAt ? new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second:'2-digit', hourCycle:'h23', timeZone: 'Europe/Tirane',
  }).format(new Date(observedAt)) : null, [locale, observedAt]);


  useEffect(() => {
    if (preview || staticMap || demo) return;
    if (gpsStream) {
      if (departure || initialStatus.mapVersion == null) return;
      const stream = subscribeGps(initialStatus.mapVersion, (status, failed) => {
        setData(current => ({ ...current, status }));
        setTrackingError(failed);
      });
      refreshTracking.current = stream.refresh;
      return () => { refreshTracking.current = null; stream.dispose(); };
    }
    let version = initialStatus.mapVersion;
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const query = new URLSearchParams({geometry:String(version??'')});
        if (departure) query.set('departure',departure);
        else if (routeVersion) query.set('routeVersion',String(routeVersion));
        const reply = await fetch('/api/public/route-tracking?' + query, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]), cache: 'no-store',
        });
        if (reply.status === 409 && !controller.signal.aborted) {
          window.location.reload();
          return;
        }
        if (!reply.ok) throw Error('Tracking unavailable');
        const { map: nextMap, ...status }: RouteStatus & { map?: PublishedMap } = await reply.json();
        if (controller.signal.aborted) return;
        if (status.mapVersion == null) throw Error('Tracking unavailable');
        if (version != null && Number(status.mapVersion) < Number(version)) return;
        const changed = String(status.mapVersion) !== String(version);
        if (changed && !nextMap) throw Error('Map version unavailable');
        version = status.mapVersion;
        setData(current => ({
          map: changed ? nextMap : current.map,
          status: !changed && !status.closed && !status.observedAt && current.status.observedAt
            ? expireRouteStatus(current.status, Date.now(), true)
            : expireRouteStatus(status),
        }));
        setTrackingError(false);
      } catch {
        if (!controller.signal.aborted) {
          setTrackingError(true);
          setData(current => ({ ...current, status: expireRouteStatus(current.status, Date.now(), true) }));
        }
      } finally { busy = false; }
    }
    refreshTracking.current = refresh;
    void refresh();
    const timer = setInterval(refresh, 10_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      refreshTracking.current = null;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [demo, initialStatus.mapVersion, preview, staticMap, departure, routeVersion]);

  useEffect(() => {
    if (staticMap || (gpsStream && !demo)) return;
    const deadline = routeStatusDeadline(live);
    if (deadline === null) return;
    const timer = setTimeout(() => setData(current => current.status === live
      ? { ...current, status: expireRouteStatus(live) } : current), Math.max(0, deadline - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [demo, live, staticMap]);

  useEffect(() => {
    function syncTimetable() {
      if (window.location.hash === '#journey-departures' && showDepartures) setPanel('departures');
    }
    syncTimetable();
    window.addEventListener('hashchange', syncTimetable);
    return () => window.removeEventListener('hashchange', syncTimetable);
  }, [showDepartures]);

  useEffect(() => {
    if (demo || preview || staticMap || !scheduleProduct || (!showDepartures && (!routeVersion || departure))) return;
    const controller = new AbortController();
    let busy = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      let serviceEnded = false;
      try {
        const response = await fetch('/api/public/route-schedule', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]), cache: 'no-store',
        });
        if (!response.ok) throw Error();
        const result: Schedule | null = await response.json();
        serviceEnded = !!result && !result.service && result.slots.every(slot => slot.state === 'Departed');
        if (!controller.signal.aborted) {
          setCheckedAt(Date.now());
          setSchedule(result?.date === plannerClock().date && result.slug === scheduleProduct ? result : null);
        }
      } catch { if (!controller.signal.aborted) setSchedule(null); }
      finally {
        busy = false;
        if (!controller.signal.aborted) {
          setScheduleLoaded(true);
          clearTimeout(timer);
          // The final trip may still be on the road. Back off only without service evidence.
          const interval = serviceEnded ? 900000 : 60000;
          timer = setTimeout(refresh, interval + 50 - Date.now() % interval);
        }
      }
    }
    void refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online',refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online',refresh);
    };
  }, [demo, preview, scheduleProduct, staticMap, showDepartures, routeVersion, departure]);

  function show(next: Exclude<Panel, null>, id: string | null = null) {
    if (next !== 'location') locationRequest.current += 1;
    if (next === 'boarding') setFollowingVan(false);
    const active = document.activeElement;
    if (active instanceof HTMLElement && !active.closest('#route-panel')) previousControl.current = active;
    select(id);
    setPanel(next);
  }
  function choose(id: string) {
    const boardingId = id === 'boarding' || (boarding?.coordinate && id === boarding.stopId);
    const stopId = boardingId ? boarding?.stopId : id;
    setFollowingVan(false);
    if (!preview && stopId && stops.some(stop => stop.id === stopId)) {
      close(false);
      setInspectedStopId(stopId);
      return;
    }
    show(boardingId ? 'boarding' : 'stop', boardingId ? 'boarding' : id);
  }
  function close(restoreFocus = true) {
    locationRequest.current += 1;
    setPanel(null);
    select(null);
    if (restoreFocus) requestAnimationFrame(() => previousControl.current?.focus({ preventScroll: true }));
  }
  function findMe() {
    setFollowingVan(false);
    show('location');
    setVisitor(null);
    if (!navigator.geolocation) {
      setLocationMessage('Your browser does not provide location access.');
      return;
    }
    setLocationMessage('Finding your location…');
    const request = ++locationRequest.current;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== locationRequest.current) return;
      const { latitude, longitude, accuracy } = coords;
      if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
          !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
          !Number.isFinite(accuracy) || accuracy < 0) {
        setLocationMessage('Could not get a usable location. Try again.');
        return;
      }
      setVisitor({ coordinate: [latitude, longitude], accuracy });
      setLocationMessage(accuracy > nearbyBoardingAccuracy
        ? 'Your location is too approximate to choose a nearby stop.' : '');
    }, error => {
      if (request !== locationRequest.current) return;
      setLocationMessage(error.code === 1
        ? 'Location access is off. Allow location in your browser to use Find me.'
        : 'Could not find your location. Try again.');
    }, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 5_000 });
  }

  const dismissPanelOutside = useEffectEvent((event: MouseEvent) => {
    if (!(event.target instanceof Element) || panelElement.current?.contains(event.target) ||
        event.target.closest('[aria-controls="route-panel"]')) return;
    close(false);
  });
  useEffect(() => {
    if (!panel || preview) return;
    const onClick = (event: MouseEvent) => dismissPanelOutside(event);
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [panel, preview]);

  useEffect(() => () => { locationRequest.current += 1; }, []);
  useEffect(() => {
    if (panel) panelClose.current?.focus({ preventScroll: true });
  }, [panel]);

  const stopDetail = infoStop && inspectedStopId && (
    <section className={styles.detail} tabIndex={-1} aria-labelledby="stop-heading">
      {infoPhoto && <Image className={styles.stopInfoPhoto} unoptimized={!safeWebsiteImage(infoPhoto)} src={infoPhoto}
        alt={infoStop.photo?.alt ?? infoStop.place?.alt ?? ''} width={80} height={68}
        sizes="80px" quality={85} />}
      <h2 id="stop-heading"><b>{infoIndex + 1}</b>{infoName}</h2>
      {showKind && <small>{infoKind}</small>}
      {(infoEta || infoProgress?.state==='current') && <strong>{infoEta ? publicT('Estimated van arrival')+' · '+publicT(infoEta) : publicT('Van here')}</strong>}
      {infoText && <p>{infoText}</p>}
    </section>
  );
  const popupOpen = !panel && !!canvasSelection && !!stopDetail;

  return <main id="main-content" data-route-explorer={preview ? undefined : true} className={preview ? `${styles.page} ${styles.preview}` : styles.page}
    onKeyDown={event => {
    if (event.key !== 'Escape') return;
    if (panel) close();
  }}>
    <h1 className={preview ? undefined : styles.visuallyHidden}><PublicText text={(requireAssignedRoute && planner.title) || content['routePage.title'] || map?.routes[0]?.name || 'Tour route'}/></h1>
    <div className={styles.workspace}>
      {!preview && <header className={styles.overview}>
        {demo && <div className={styles.title}><small>{publicT('Demo')}</small></div>}
        <div className={styles.summary}>
          <button type="button" disabled={!showDepartures} onClick={() => show('departures')}
            title={publicT('Today, Shkodra time')} aria-expanded={panel==='departures'}>
            <span>{publicT(!showDepartures ? 'Timetable unavailable' : !scheduleLoaded ? 'Loading the timetable…' :
              next || schedule?.nextDay ? 'Next departure' : noServiceToday ? 'Departures' : message)} {showDepartures && '›'}</span>
            {showDepartures && next && <b>{next.time} <small>{publicT(next.state)}</small></b>}
            {showDepartures && !next && schedule?.nextDay && <b><time dateTime={schedule.nextDay.date}>{new Intl.DateTimeFormat(locale==='en'?'en-GB':locale,{day:'numeric',month:'short',timeZone:'Europe/Tirane'}).format(new Date(schedule.nextDay.date+'T12:00Z'))} · {schedule.nextDay.time}</time></b>}
          </button>
          <button type="button" onClick={() => show('boarding','boarding')} aria-expanded={panel==='boarding'}>
            <span><RouteControlIcon name="stops"/>{publicT('Boarding point')} ›</span>
            <strong>{publicT(boarding?.name ?? 'Boarding details unavailable')}</strong>
          </button>
        </div>
        <span className={styles.visuallyHidden} role="status">{publicT(gpsLabel)}</span>
        <button className={styles.signal} aria-expanded={panel==='tracking'} type="button" onClick={() => show('tracking')} data-live={!!vehicle}>
          <span>{publicT(gpsLabel)} {!vehicle && lastKnownTime && <time dateTime={observedAt ?? undefined}>{lastKnownTime}</time>}</span>
          <span>{publicT(operationLabel)} ›</span>
        </button>
      </header>}
      <div className={styles.map}>
        {preview ? <p className={styles.loading}>Map and live tracking are disabled in this saved draft preview.</p> : <MapBoundary><Map numberedStops progress={stopProgress} parkedAt={vehicle && (live.stopped || currentStop) ? [vehicle.lat, vehicle.lng] : undefined} showRouteDirection routes={routes} stops={stops} pois={pois} boarding={boarding} vehicle={vehicle} lastKnownVehicle={lastKnownVehicle} findVehicle={findVehicle} followingVan={followingVan} onManualView={() => setFollowingVan(false)}
          selected={canvasSelection} visitor={visitor} centerVisitor={panel === 'location'} locationTarget={locationTarget} reset={reset} onSelect={choose}
          onDismissStop={() => setInspectedStopId(null)}
          stopPopup={popupOpen && <>
            {stopDetail}
            <div className={styles.popupLinks}>
              {infoDirections && <a href={infoDirections} target="_blank" rel="noopener noreferrer">{publicT('Get directions')}</a>}
              {infoStop?.place?.link?.startsWith('/explore/') && <PublicAnchor className={styles.guideLink} href={infoStop.place.link}>{publicT('Visitor guide')}</PublicAnchor>}
            </div>
          </>} /></MapBoundary>}
      </div>
      {panel && <section ref={panelElement} className={styles.panel} id="route-panel" aria-label={publicT(panel==='stop'?selected?.name ?? selectedPoi?.name ?? 'Stop':{location:'Boarding point',tracking:'Tracking details',departures:'Departures',boarding:'Boarding point',stops:'Stops'}[panel])} data-map-obstacle>
        <button ref={panelClose} className={styles.close} type="button" aria-label={publicT("Close panel")} onClick={() => close()}>×</button>
        <div className={styles.panelBody} data-panel-scroll>
          {panel === 'stop' && selected && <>
            <div className={styles.stopDetail}>
              {selectedPhoto && <Image unoptimized={!safeWebsiteImage(selectedPhoto)} src={selectedPhoto} alt={selected.photo?.alt ?? selected.place?.alt ?? ''} width={88} height={68} sizes="88px" quality={85} />}
              <div><p className={styles.kicker}>{selected.stopType ? publicT(stopLabels[selected.stopType]) : publicT("Stop {number} of {total}", {number: selectedIndex + 1, total: stops.length})}</p><h2><PublicText text={selected.place?.name ?? selected.name}/></h2>
                {(selected.place?.text || selected.description) && <p><PublicText text={selected.place?.text || selected.description}/></p>}
              </div>
            </div>
            {selected.place?.link?.startsWith('/explore/') && <div className={styles.panelActions}>
              <PublicAnchor className={styles.guideLink} href={selected.place.link}><PublicText text="Visitor guide"/></PublicAnchor>
            </div>}
          </>}
          {panel === 'boarding' && <><p className={styles.kicker}><PublicText text={"Start here"}/></p><h2><PublicText text={boarding?.name ?? 'Boarding point'}/></h2>
            <p>{planner.product?.mode==='whole_day' ? publicT('Full-day ticket') :
              planner.product ? publicT('Seat reserved · {minutes} min',{minutes:new Intl.NumberFormat(locale).format(planner.product.minutes)}) : publicT('Duration unavailable')}</p>
            {boarding?.directions && <p><PublicText text={boarding.directions}/></p>}
            {boarding ? <div className={styles.panelActions}>
              <a className={styles.directions} href={boarding.url} target="_blank" rel="noopener noreferrer"><PublicText text={"Get directions"}/></a>
            </div> : <p><PublicText text={"Boarding details are currently unavailable."}/></p>}
          </>}
          {panel === 'stop' && selectedPoi && <><p className={styles.kicker}><PublicText text={"Place of interest"}/></p><h2><PublicText text={selectedPoi.name}/></h2>
            {selectedPoi.description && <p><PublicText text={selectedPoi.description}/></p>}</>}
          {preview && panel === 'stops' && <><p className={styles.kicker}><PublicText text={content['routePage.eyebrow']}/></p><h2>{requireAssignedRoute ? `${planner.title} itinerary` : content['routePage.stops'] || 'Stops'}</h2>
            {requireAssignedRoute ? <p><PublicText text={"Meet at the boarding point for your reserved departure."}/></p> :
              content['routePage.text'] && <p><PublicText text={content['routePage.text']}/></p>}
            {stops.length ? <ol className={styles.stops}>{stops.map((stop, index) => <li key={stop.id}>
              <button type="button" onClick={() => choose(stop.id)}><b>{index + 1}</b> <PublicText text={boarding?.stopId === stop.id ? 'Start here' : stop.place?.name ?? stop.name}/>{stop.stopType && ` · ${stopLabels[stop.stopType]}`}</button>
            </li>)}</ol> : <p><PublicText text={"The itinerary is currently unavailable."}/></p>}
            {boarding && !stops.some(stop => stop.id === boarding.stopId) &&
              <button type="button" onClick={() => show('boarding','boarding')}><PublicText text={"Boarding point"}/></button>}
            {pois.length > 0 && <><h3><PublicText text={"Places of interest"}/></h3><ul className={styles.stops}>{pois.map(poi => <li key={poi.id}>
              <button type="button" onClick={() => choose(poi.id)}>{poi.name}</button>
            </li>)}</ul></>}
            {showDepartures && <button type="button" onClick={() => show('departures')}><PublicText text={"View departures"}/></button>}
          </>}
          {panel === 'location' && <>
            <p className={styles.kicker}><PublicText text={nearest ? 'Nearest stop' : 'Boarding point'}/></p>
            <h2><PublicText text={nearest?.stop.place?.name ?? nearest?.stop.name ?? pickup?.name ?? "Boarding details unavailable"}/></h2>
            {!nearest && pickup?.directions && <p><PublicText text={pickup.directions}/></p>}
            {showFixedPickup && <p><PublicText text={"For scheduled tours, meet at "}/><a href={pickup?.url ?? boarding.url} target="_blank" rel="noopener noreferrer"><PublicText text={boarding.name}/></a>.</p>}
            {visitor && visitor.accuracy <= nearbyBoardingAccuracy && !nearest &&
              <p role="status"><PublicText text={"No mapped stops are available for this route."}/></p>}
            {locationMessage && <p className={styles.locationStatus} role="status"><PublicText text={locationMessage}/></p>}
            <div className={styles.panelActions}>
              {(nearest?.url ?? pickup?.url) && <a className={styles.directions} href={nearest?.url ?? pickup?.url} target="_blank" rel="noopener noreferrer">
                <PublicText text={nearest || pickup?.walking ? 'Walking directions in Google Maps' : 'Get directions'}/>
              </a>}
              {locationMessage && locationMessage !== 'Finding your location…' &&
                <button type="button" onClick={findMe}><PublicText text={"Try again"}/></button>}
            </div>
          </>}
          {panel === 'tracking' && <><h2><PublicText text={"Tracking details"}/></h2>
            <p role="status"><PublicText text={vanStatus}/></p>
            <p>{publicT(operationLabel)}{!demo && ' · AB429XB'}</p>

            {trackingError && !staticMap && !demo && <button type="button" onClick={()=>refreshTracking.current?.()}>{publicT('Retry tracking')}</button>}
            {lastKnownTime && <p className={styles.trackingTime}><PublicText text={"Last GPS update at "}/>{lastKnownTime}<PublicText text={", Shkodra time."}/></p>}
            {vehicle && eta && <p>{publicT('Estimated van arrival')} · {publicT(nextStop?.name ?? 'Next stop')} · {publicT(eta)}</p>}
          </>}
          {panel === 'departures' && showDepartures && <>
            <h2 id="journey-departures"><PublicText text={content['routePage.departures'] || 'Departures'}/></h2>
            <p className={styles.departuresMeta}>
              {planner.product && <><strong><PublicText text={planner.title}/></strong><span aria-hidden="true"> · </span></>}<PublicText text={"Today, Shkodra time"}/></p>
            {schedule && !next && schedule.slots.length>0 && <p>{publicT(message)}</p>}
            <div className={styles.departuresRow}>
              {times?.length ? <ul className={styles.times} aria-label={publicT("Departure times")}>
                {times.map((time,i) => <li key={time}><time dateTime={time}>{time}</time>{schedule && ' · '+publicT(schedule.slots[i].state)}</li>)}
              </ul> : <p><PublicText text={times ? 'No service scheduled today.' : scheduleLoaded ? 'The timetable is currently unavailable.' : 'Loading the timetable…'}/></p>}
              {activeProduct ? <ProductBookingLink prefetch={false} className="p-button p-button-booking" product={activeProduct}><PublicText text={bookYourDay}/></ProductBookingLink>
                : <BookButton />}
            </div>
          </>}
        </div>
      </section>}
      <nav className={styles.controls} aria-label={publicT('Map controls')}>
        <button type="button" disabled={preview} title={publicT('Find me')} aria-label={publicT('Find me')} onClick={findMe}><RouteControlIcon name="me"/><span>{publicT('Find me')}</span></button>
        <button type="button" disabled={preview} title={publicT('Find van')} aria-label={publicT('Find van')} aria-pressed={followingVan} onClick={() => {
          if (!vehicle && !lastKnownVehicle) { show('tracking'); return; }
          close(false);
          setInspectedStopId(null);
          setFollowingVan(!followingVan);
          setFindVehicle(value => value + 1);
        }}><RouteControlIcon name="van"/><span>{publicT('Find van')}</span></button>
        <button type="button" disabled={preview} title={publicT('Fit full route')} aria-label={publicT('Fit full route')} onClick={() => {
          close(false);
          setVisitor(null);
          setInspectedStopId(null);
          setFollowingVan(false);
          setReset(value => value + 1);
        }}><RouteControlIcon name="route"/><span>{publicT('Fit full route')}</span></button>
      </nav>
      {!preview && <script dangerouslySetInnerHTML={{__html: paintMap}} />}
    </div>
  </main>;
}
