'use client';

import { gpsStream, subscribeGps } from '@/modules/tracking/gps-stream';
import { PublicAnchor, PublicText, usePublicCopy, usePublicLocale } from '@/components/public/public-locale';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { Component, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { BookButton, useBooking } from './booking';
import { RouteControlIcon } from './route-control-icon';
import { ProductBookingLink } from './product-booking-link';
import { plannerClock, type DayPlannerData } from '@/modules/content/day-planner';
import type { StopPhotos } from '@/modules/content/stop-photos';
import { nearbyBoardingAccuracy, routeBoarding, routeEta, routeItinerary, routeStopProgress, walkingBoarding, walkingToNearestStop, type RoutePlace } from '@/modules/tracking/route-itinerary';
import { expireRouteStatus, routeStatusDeadline, type RouteStatus } from '@/modules/tracking/route-status';
import { bookYourDay, safeWebsiteImage, sectionVisible, type WebsiteContent } from '@/modules/content/website-schema';
import type { MeetingPoint } from '@/modules/booking/meeting-point';
import { mapForPublicOffer, type Coordinate, type PublishedMap } from '@/modules/tracking/published-map';
import styles from './route-explorer.module.css';

const emptyRoutes: PublishedMap['routes'] = [];

const Map = dynamic(() => import('./route-explorer-map'), {
  ssr: false, loading: () => <p className={styles.loading} role="status"><PublicText text={"Loading map…"}/></p>,
});

class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p className={styles.loading} role="status"><PublicText text={"The map is temporarily unavailable. Stops and departures are still available below."}/></p> : this.props.children;
  }
}

type VisitorLocation = { coordinate: Coordinate; accuracy: number };

type Panel = 'stops' | 'departures' | 'stop' | 'boarding' | 'tracking' | 'location' | null;

export function RouteExplorer({ planner, initialMap, initialStatus, places, stopPhotos, fallbackStops, meeting, content, preview = false, previewPanel = 'stops', staticMap = false, departure, routeVersion, routeProductSlug, requireAssignedRoute = false }: {
  planner: DayPlannerData; initialMap?: PublishedMap; initialStatus: RouteStatus;
  places: RoutePlace[]; stopPhotos?: StopPhotos; fallbackStops: DayPlannerData['stops']; meeting: MeetingPoint | null;
  content: WebsiteContent; staticMap?: boolean; departure?: string; routeVersion?: number; routeProductSlug?: string; requireAssignedRoute?: boolean; preview?: boolean; previewPanel?: 'stops' | 'departures';
}) {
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
  const activeProduct = products.find(product => product.active !== false && product.slug === planner.product?.slug);
  const [requestedPanel, setPanel] = useState<Panel>(preview ? previewPanel : null);
  const [selection, select] = useState<string | null>(null);
  const [stopsExpanded, setStopsExpanded] = useState(false);
  const [mobileStopDetails, setMobileStopDetails] = useState(false);
  const mobileStopList = useRef<HTMLOListElement>(null);
  const mobileListOffset = useRef(0);
  const inspectedControl = useRef<HTMLElement | null>(null);
  const [inspectedStopId, setInspectedStopId] = useState<string | null>(null);
  const stopInfoSection = useRef<HTMLElement>(null);
  const stopsToggle = useRef<HTMLButtonElement>(null);
  const [reset, setReset] = useState(0);
  const panelElement = useRef<HTMLElement>(null);
  const panelClose = useRef<HTMLButtonElement>(null);
  const previousControl = useRef<HTMLElement | null>(null);
  const [findVehicle, setFindVehicle] = useState(0);
  const [followingVan, setFollowingVan] = useState(true);
  const [visitor, setVisitor] = useState<VisitorLocation | null>(null);
  const [locationMessage, setLocationMessage] = useState('');
  const locationRequest = useRef(0);
  const [times, setTimes] = useState(planner.times);
  const [scheduleLoaded, setScheduleLoaded] = useState(planner.times !== null);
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
  const stopProgress = routeStopProgress(stops, live.journey ?? live.sharedProgress ?? null);
  const nextStop = stopProgress.find(stop => stop.state === 'next');
  const eta = vehicle && nextStop ? routeEta(live.journey, nextStop.id) : null;
  const showStopsCard = !preview && stopProgress.length > 0;
  const currentStop = vehicle ? stopProgress.find(stop => stop.state === 'current') : undefined;
  const featuredStop = vehicle ? currentStop ?? nextStop : undefined;
  const infoIndex = stops.findIndex(stop => stop.id === (inspectedStopId ?? featuredStop?.id));
  const infoStop = stops[infoIndex < 0 ? 0 : infoIndex];
  const infoIsBoarding = !!boarding && boarding.stopId === infoStop?.id;
  const infoPhoto = infoStop?.photo?.url ?? infoStop?.place?.image ?? infoStop?.design?.photoUrl;
  const infoTitle = infoIsBoarding ? boarding.name : infoStop?.place?.name ?? infoStop?.name;
  const infoText = (infoIsBoarding ? boarding.directions : undefined) || infoStop?.place?.text || infoStop?.description;
  const infoDirections = infoIsBoarding ? boarding.url : infoStop?.coordinate ?
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(infoStop.coordinate.join(','))}` : null;
  const infoProgress = stopProgress.find(stop => stop.id === infoStop?.id && stop.state);
  const infoEta = infoProgress?.state === 'next' ? eta : null;
  const canvasSelection = panel === 'stop' || panel === 'boarding' ? selection :
    !panel && infoStop?.id === inspectedStopId ? infoIsBoarding ? 'boarding' : inspectedStopId : null;

  const vanStatus = live.closed ? 'Tracking is outside scheduled operating hours.' :
    vehicle ? live.stopped ? 'Van stopped' : movementLabel ?? 'Van location live' :
    lastKnownVehicle ? live.stopped ? 'Last known position · Van was stopped' : 'Last known position · GPS delayed' :
    gpsStream && observedAt ? 'GPS update delayed' : 'Live location unavailable';
  const lastKnownTime = observedAt ? new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Tirane',
  }).format(new Date(observedAt)) : null;


  useEffect(() => {
    if (preview || staticMap) return;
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
  }, [initialStatus.mapVersion, preview, staticMap, departure, routeVersion]);

  useEffect(() => {
    if (staticMap || gpsStream) return;
    const deadline = routeStatusDeadline(live);
    if (deadline === null) return;
    const timer = setTimeout(() => setData(current => current.status === live
      ? { ...current, status: expireRouteStatus(live) } : current), Math.max(0, deadline - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [live, staticMap]);

  useEffect(() => {
    function syncTimetable() {
      if (window.location.hash === '#journey-departures' && showDepartures) setPanel('departures');
    }
    syncTimetable();
    window.addEventListener('hashchange', syncTimetable);
    return () => window.removeEventListener('hashchange', syncTimetable);
  }, [showDepartures]);

  useEffect(() => {
    if (preview || staticMap || !showDepartures || panel !== 'departures') return;
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const response = await fetch('/api/public/day-planner', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw Error('Schedule unavailable');
        const next: DayPlannerData = await response.json();
        if (!controller.signal.aborted) setTimes(next.date === plannerClock().date && next.product?.slug === scheduleProduct ? next.times : null);
      } catch { if (!controller.signal.aborted) setTimes(null); }
      finally {
        busy = false;
        if (!controller.signal.aborted) setScheduleLoaded(true);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [panel, preview, scheduleProduct, showDepartures, staticMap]);

  function show(next: Exclude<Panel, null>, id: string | null = null) {
    if (next !== 'location') locationRequest.current += 1;
    const active = document.activeElement;
    if (active instanceof HTMLElement && !active.closest('#route-panel')) previousControl.current = active;
    select(id);
    setPanel(next);
  }
  function choose(id: string) {
    const boardingId = id === 'boarding' || (boarding?.coordinate && id === boarding.stopId);
    const stopId = boardingId ? boarding?.stopId : id;
    if (stopId && stops.some(stop => stop.id === stopId)) {
      if (showStopsCard && isMobileMap()) { inspectStop(stopId); return; }
      setInspectedStopId(stopId);
    }
    setFollowingVan(false);
    show(boardingId ? 'boarding' : 'stop', boardingId ? 'boarding' : id);
  }
  function isMobileMap() {
    return window.matchMedia('(max-width: 999px)').matches;
  }
  function backToStops() {
    setMobileStopDetails(false);
    requestAnimationFrame(() => {
      const list = mobileStopList.current;
      if (list) list.scrollTop = mobileListOffset.current;
      const control = inspectedControl.current;
      if (control && list?.contains(control)) control.focus({ preventScroll: true });
      else list?.focus({ preventScroll: true });
    });
  }
  function toggleStops() {
    setMobileStopDetails(false);
    setStopsExpanded(open => !open);
  }
  function inspectStop(id: string) {
    if (isMobileMap() && !mobileStopDetails) {
      mobileListOffset.current = mobileStopList.current?.scrollTop ?? 0;
      inspectedControl.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setMobileStopDetails(true);
    }
    close(false);
    setFollowingVan(false);
    setInspectedStopId(id);
    setStopsExpanded(true);
    requestAnimationFrame(() => {
      const section = stopInfoSection.current;
      section?.focus({ preventScroll: true });
      if (isMobileMap()) {
        const container = section?.parentElement;
        if (container) container.scrollTop = 0;
      } else section?.scrollIntoView({ block: 'nearest' });
    });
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

  return <main id="main-content" data-route-explorer={preview ? undefined : true} className={preview ? `${styles.page} ${styles.preview}` : styles.page}
    onKeyDown={event => {
    if (event.key !== 'Escape') return;
    if (panel) close();
    else if (mobileStopDetails && isMobileMap()) backToStops();
    else if (stopsExpanded && stopsToggle.current?.getClientRects().length) {
      setStopsExpanded(false);
      stopsToggle.current.focus();
    }
  }}>
    <h1 className={preview ? undefined : styles.visuallyHidden}><PublicText text={(requireAssignedRoute && planner.title) || content['routePage.title'] || map?.routes[0]?.name || 'Tour route'}/></h1>
    <div className={styles.workspace} data-stops-card={showStopsCard || undefined} data-open-panel={panel ?? undefined}>
      <div className={styles.map}>
        {preview ? <p className={styles.loading}>Map and live tracking are disabled in this saved draft preview.</p> : <MapBoundary><Map numberedStops parkedAt={vehicle && (live.stopped || currentStop) ? [vehicle.lat, vehicle.lng] : undefined} showRouteDirection routes={routes} stops={stops} pois={pois} boarding={boarding} vehicle={vehicle} lastKnownVehicle={lastKnownVehicle} findVehicle={findVehicle} followingVan={followingVan} onManualView={() => setFollowingVan(false)}
          selected={canvasSelection} visitor={visitor} centerVisitor={panel === 'location'} locationTarget={locationTarget} reset={reset} onSelect={choose} /></MapBoundary>}
        {!preview && vehicle && <p className={styles.mapStatus}><PublicText text={"Live position"}/></p>}
        {!preview && trackingError && !staticMap &&
          <button className={styles.retryTracking} type="button" data-map-obstacle
            onClick={() => refreshTracking.current?.()}><PublicText text={"Retry tracking"}/></button>}
      </div>
      {showStopsCard && <aside className={styles.stopsCard} data-expanded={stopsExpanded} data-stop-details={mobileStopDetails || undefined} aria-labelledby="live-map-stops-title">
        <header className={styles.stopsHeader}>
          <h2 id="live-map-stops-title"><PublicText text="Stops" /></h2>
          <span className={styles.plate}>AB429XB</span>
          <button ref={stopsToggle} className={styles.stopsToggle} type="button" aria-expanded={stopsExpanded}
            aria-controls="live-map-stop-list" onClick={toggleStops}>
            <PublicText text={stopsExpanded ? 'Hide stop list' : 'All stops'} />
            <span aria-hidden="true">{stopsExpanded ? ' ▾' : ' ▴'}</span>
          </button>
        </header>
        <p className={styles.vanStatus}><PublicText text={vanStatus} />
          {!live.closed && (lastKnownVehicle || live.stopped || (gpsStream && !vehicle)) && lastKnownTime && <> · {lastKnownTime}</>}
        </p>
        {featuredStop && <button type="button" className={styles.featuredStop} onClick={() => inspectStop(featuredStop.id)}>
          <span className={styles.timelineNumber}>{featuredStop.number}</span>
          <span className={styles.timelineStop}>
            <strong><PublicText text={featuredStop.name} /></strong>
            <small><PublicText text={featuredStop.state === 'current' ? 'Van here' : 'Next stop'} /></small>
          </span>
          {featuredStop.state === 'next' && eta && <span className={styles.timelineStatus}><PublicText text={eta} /></span>}
        </button>}
        <div id="live-map-stop-list" className={styles.stopListBody}>
        <ol ref={mobileStopList} className={styles.stopTimeline} tabIndex={-1}>
          {stopProgress.map(({ id, name, number, state, returning, segmentPassed }) => {
            const type = stops[number - 1]?.stopType;
            const description = returning ? 'Return to stop' : type ? stopLabels[type] : undefined;
            const status = state === 'current' ? 'Van here' : state === 'departed' ? 'Passed' :
              state === 'next' ? eta ?? 'Next stop' : '';
            const inspected = id === infoStop?.id && returning === (infoProgress?.returning ?? false);
            return <li key={returning ? 'return' : id} data-state={state} data-inspected={inspected || undefined} data-segment-passed={segmentPassed || undefined}>
              <button type="button" onClick={() => inspectStop(id)} aria-controls="live-map-stop-info" aria-current={state === 'current' ? 'step' : undefined}>
                <span className={styles.timelineNumber}>{number}</span>
                <span className={styles.timelineStop}>
                  <strong><PublicText text={name} /></strong>
                  {description && <small><PublicText text={description} /></small>}
                </span>
                {status && <span className={styles.timelineStatus}><PublicText text={status} />
                  {vehicle && state === 'current' && <small className={styles.timelinePlate}>AB429XB</small>}
                </span>}
              </button>
            </li>;
          })}
        </ol>
        {infoStop && <section ref={stopInfoSection} className={styles.stopInfo} id="live-map-stop-info"
          aria-labelledby="live-map-stop-info-title" tabIndex={-1}>
          <button className={styles.backToStops} type="button" onClick={backToStops}>
            <span aria-hidden="true">‹</span> <PublicText text="Back to stops" />
          </button>
          <p className={styles.stopInfoKicker}>
            <PublicText text="Stop " />{infoIndex < 0 ? 1 : infoIndex + 1}
            {infoStop.stopType && <> · <PublicText text={stopLabels[infoStop.stopType]} /></>}
          </p>
          <h3 id="live-map-stop-info-title"><PublicText text={infoTitle} /></h3>
          {infoPhoto && <Image className={styles.stopInfoPhoto} unoptimized={!safeWebsiteImage(infoPhoto)} src={infoPhoto}
            alt={infoStop.photo?.alt ?? infoStop.place?.alt ?? ''} width={480} height={200}
            sizes="(max-width: 999px) 92vw, 400px" quality={85} />}
          {infoText && <p className={styles.stopInfoDescription}><PublicText text={infoText} /></p>}
          {vehicle && (infoEta || infoProgress?.state === 'current') && <p className={styles.stopInfoLive}>
            <strong><PublicText text={infoEta ?? 'Van here'} /></strong>
            <span className={styles.plate}>AB429XB</span>
          </p>}
          {(infoDirections || infoStop.place?.link?.startsWith('/explore/')) && <div className={styles.stopInfoActions}>
            {infoDirections && <a className={styles.directions} href={infoDirections} target="_blank" rel="noopener noreferrer">
              <PublicText text="Get directions" />
            </a>}
            {infoStop.place?.link?.startsWith('/explore/') && <PublicAnchor className={styles.guideLink} href={infoStop.place.link}>
              <PublicText text="Visitor guide" />
            </PublicAnchor>}
          </div>}
        </section>}
        </div>
      </aside>}
      {panel && <section ref={panelElement} className={styles.panel} id="route-panel" aria-label={panel === 'stop' ? selected?.name ?? selectedPoi?.name : panel === 'location' ? 'Boarding directions' : panel === 'tracking' ? 'Tracking details' : panel} data-map-obstacle>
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
              <button type="button" onClick={() => choose('boarding')}><PublicText text={"Boarding point"}/></button>}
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
            {lastKnownTime && <p className={styles.trackingTime}><PublicText text={"Last GPS update at "}/>{lastKnownTime}<PublicText text={", Shkodra time."}/></p>}
            {vehicle && eta && <p><PublicText text={"Next stop in "}/><PublicText text={eta}/>.</p>}
          </>}
          {panel === 'departures' && showDepartures && <>
            <h2 id="journey-departures"><PublicText text={content['routePage.departures'] || 'Departures'}/></h2>
            <p className={styles.departuresMeta}>
              {planner.product && <><strong><PublicText text={planner.title}/></strong><span aria-hidden="true"> · </span></>}<PublicText text={"Today, Shkodra time"}/></p>
            <div className={styles.departuresRow}>
              {times?.length ? <ul className={styles.times} aria-label={publicT("Departure times")}>
                {times.map(time => <li key={time}><time dateTime={time}>{time}</time></li>)}
              </ul> : <p><PublicText text={times ? 'No service scheduled today.' : scheduleLoaded ? 'The timetable is currently unavailable.' : 'Loading the timetable…'}/></p>}
              {activeProduct ? <ProductBookingLink className="p-button p-button-booking" product={activeProduct}><PublicText text={bookYourDay}/></ProductBookingLink>
                : <BookButton />}
            </div>
          </>}
        </div>
      </section>}
      <nav className={styles.bar} aria-label={publicT("Map controls")} data-map-obstacle data-departures={showDepartures}>
        {showDepartures && <button type="button" aria-expanded={panel === 'departures'}
          aria-controls={panel === 'departures' ? 'route-panel' : undefined}
          onClick={() => panel === 'departures' ? close() : show('departures')}><RouteControlIcon name="departures" /><PublicText text={"Departures"}/></button>}
        <button type="button" disabled={preview} aria-expanded={panel === 'location'} aria-controls={panel === 'location' ? 'route-panel' : undefined} onClick={() => panel === 'location' ? close() : findMe()}><RouteControlIcon name="me" /><PublicText text={"Find me"}/></button>
        <button type="button" disabled={preview} aria-expanded={panel === 'tracking'} aria-controls={panel === 'tracking' ? 'route-panel' : undefined} onClick={() => {
          if (showStopsCard && isMobileMap()) {
            close(false);
            setStopsExpanded(false);
            setMobileStopDetails(false);
          } else {
            if (panel === 'tracking' && followingVan) { close(); return; }
            show('tracking');
          }
          setFollowingVan(true);
          setFindVehicle(value => value + 1);
        }}><RouteControlIcon name="van" /><PublicText text={"Find van"}/></button>
        <button type="button" onClick={() => {
          close(false);
          setVisitor(null);
          setInspectedStopId(null);
          setFollowingVan(false);
          setReset(value => value + 1);
        }}><RouteControlIcon name="route" /><PublicText text={"Route"}/></button>
      </nav>
    </div>
  </main>;
}
