import type { MeetingPoint } from '../booking/meeting-point';
import type { DayPlannerData } from '../content/day-planner';
import type { JourneySnapshot } from './journey-contract';
import type { Position } from './positions';
import { photoForStop, type StopPhoto, type StopPhotos } from '../content/stop-photos';
import type { Coordinate, ItineraryStopType, PublishedMap, StopDesign } from './published-map';

export type RoutePlace = { id: string; name: string; text: string; link: string; stopId?: string | null; image?: string; alt?: string };
export type RouteStop = { id: string; name: string; coordinate?: Coordinate; description?: string; stopType?: ItineraryStopType; place?: RoutePlace; design?: StopDesign; photo?: StopPhoto };
export type RouteBoarding = { stopId?: string | null; name: string; directions: string; coordinate?: Coordinate; url: string };

export const routeLivePositionMs = 90_000;

function positionAge(position: Position | null | undefined, now: number) {
  if (!position || typeof position.lat !== 'number' || !Number.isFinite(position.lat) ||
      Math.abs(position.lat) > 90 || typeof position.lng !== 'number' ||
      !Number.isFinite(position.lng) || Math.abs(position.lng) > 180) return NaN;
  return now - Date.parse(position.updatedAt);
}

export function freshRoutePosition(position?: Position | null, now = Date.now()) {
  const age = positionAge(position, now);
  return position && Number.isFinite(age) && age >= 0 && age < routeLivePositionMs ? position : null;
}

export function lastKnownRoutePosition(position?: Position | null, now = Date.now()) {
  const age = positionAge(position, now);
  return position && Number.isFinite(age) && age >= 0 ? position : null;
}

export function routeEta(journey?: JourneySnapshot | null) {
  return journey?.confidence?.eta === 'valid' ?
    journey.stops.find(stop => stop.state === 'next' && stop.eta)?.eta ?? null : null;
}

export function routeItinerary(publishedStops: DayPlannerData['stops'], map: PublishedMap | undefined, places: RoutePlace[], photos: StopPhotos = {}) {
  const routes = map?.routes ?? [];
  const points = (map?.points ?? []).filter(point => point.kind === 'stop');
  const byId = new Map(points.map(point => [point.id, point]));
  const orderedIds = [...new Set(routes.flatMap(route => route.stopSequence ?? []))];
  const routeOrder = orderedIds.flatMap(id => byId.get(id) ?? []);
  const inRouteOrder = new Set(routeOrder.map(point => point.id));
  const remaining = points.filter(point => !inRouteOrder.has(point.id))
    .sort((a, b) => (Number(a.number) || Infinity) - (Number(b.number) || Infinity));
  const orderedPoints = [...routeOrder, ...remaining];
  const placeFor = (id: string) => places.find(place => place.stopId === id);
  const stops: RouteStop[] = orderedPoints.length
    ? orderedPoints.map(point => {
      const photo = photoForStop(photos, point.id);
      return {
        id: point.id, name: point.name, coordinate: point.coordinate, description: point.description,
        stopType: point.stopType, place: placeFor(point.id),
        design: photo && point.design ? { ...point.design, photoUrl: photo.url } : point.design,
        ...(photo ? { photo } : {}),
      };
    })
    : (publishedStops ?? []).map(stop => {
      const photo = photoForStop(photos, stop.id);
      return {
        id: stop.id, name: stop.label.replace(/^Stop \d+ - /, ''), place: placeFor(stop.id),
        ...(photo ? { photo } : {}),
      };
    });
  return { stops, pois: (map?.points ?? []).filter(point => point.kind === 'poi'), lines: routes.flatMap(route => route.lines) };
}

export function nearestRouteStop(location: Coordinate, stops: RouteStop[]) {
  const radians = Math.PI / 180;
  let nearest: { stop: RouteStop; coordinate: Coordinate; distance: number } | null = null;
  for (const stop of stops) {
    if (!stop.coordinate) continue;
    const [latitude, longitude] = stop.coordinate;
    const a = Math.sin((latitude - location[0]) * radians / 2) ** 2 +
      Math.cos(location[0] * radians) * Math.cos(latitude * radians) *
      Math.sin((longitude - location[1]) * radians / 2) ** 2;
    const distance = 12_742_000 * Math.asin(Math.sqrt(Math.min(a, 1)));
    if (!nearest || distance < nearest.distance) nearest = { stop, coordinate: stop.coordinate, distance };
  }
  return nearest;
}

export const nearbyBoardingAccuracy = 100;

export function walkingToNearestStop(stops: RouteStop[], visitor: { coordinate: Coordinate; accuracy: number } | null) {
  if (!visitor || visitor.accuracy > nearbyBoardingAccuracy) return null;
  const nearest = nearestRouteStop(visitor.coordinate, stops);
  if (!nearest) return null;
  const query = new URLSearchParams({
    api: '1',
    origin: visitor.coordinate.join(','),
    destination: nearest.coordinate.join(','),
    travelmode: 'walking',
  });
  return { ...nearest, url: `https://www.google.com/maps/dir/?${query}` };
}

export function walkingBoarding(
  mode: NonNullable<DayPlannerData['product']>['mode'] | undefined,
  boarding: RouteBoarding | null,
  stops: RouteStop[],
  visitor: { coordinate: Coordinate; accuracy: number } | null,
) {
  const closest = mode === 'whole_day' && visitor && visitor.accuracy <= nearbyBoardingAccuracy
    ? nearestRouteStop(visitor.coordinate, stops.filter(stop => !stop.stopType || stop.stopType === "boarding"))
    : null;
  const useStop = closest && closest.stop.id !== boarding?.stopId;
  const coordinate = useStop ? closest.coordinate : boarding?.coordinate ?? closest?.coordinate;
  const name = useStop ? closest.stop.name : boarding?.name ?? closest?.stop.name;
  if (!name) return null;
  const url = coordinate
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coordinate.join(','))}&travelmode=walking`
    : boarding?.url;
  return { name, coordinate, url, walking: !!coordinate, directions: useStop ? '' : boarding?.directions };
}

export function routeBoarding(meeting: MeetingPoint | null, map?: PublishedMap): RouteBoarding | null {
  if (!meeting) return null;
  const bound = meeting.stopId ? map?.points.find(point => point.id === meeting.stopId && point.kind === 'stop') : undefined;
  const url = new URL(meeting.url);
  const verifiedPickup = url.href === 'https://maps.app.goo.gl/rssrPnaBYZVWp316A';
  const target = url.searchParams.get('destination') ?? url.searchParams.get('query') ?? url.searchParams.get('q');
  const match = target?.match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/);
  const parsed: Coordinate | undefined = match ? [Number(match[1]), Number(match[2])] : undefined;
  const coordinate: Coordinate | undefined = parsed && Math.abs(parsed[0]) <= 90 && Math.abs(parsed[1]) <= 180
    ? parsed : verifiedPickup ? [42.067722, 19.512861] : bound?.coordinate;
  return { stopId: meeting.stopId, name: verifiedPickup && meeting.name === 'Meeting point' ? 'Hotel Rozafa / Democracy Square' : meeting.name,
    directions: meeting.directions, coordinate,
    url: coordinate ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coordinate.join(','))}` : meeting.url };
}
