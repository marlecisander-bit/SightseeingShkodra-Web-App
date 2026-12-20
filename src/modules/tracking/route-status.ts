import { freshRoutePosition, lastKnownRoutePosition, routeEta, routeLivePositionMs } from './route-itinerary';
import { withinTrackingHours } from './service-hours';
import type { readPublicMap } from './public-map-server';

const closedHistoryMs = 600_000;

function retainFix(age: number, closed: boolean) {
  return age >= 0 && (!closed || age < closedHistoryMs);
}

export function routePublicStatus(data: Awaited<ReturnType<typeof readPublicMap>>, now = Date.now()) {
  const observed = lastKnownRoutePosition(data?.snapshot.positions[0], now);
  const closed = withinTrackingHours(data?.serviceHours ?? null, new Date(now)) === false;
  const versionMismatch = data?.snapshotMapVersion != null && String(data.snapshotMapVersion) !== String(data.mapVersion);
  // Coordinates belong to the vehicle. Journey and ETA belong to a route version.
  const position = closed ? null : freshRoutePosition(observed, now);
  const journey = position && !versionMismatch ? data?.journey ?? null : null;
  const lastKnown = observed && !position && retainFix(now - Date.parse(observed.updatedAt), closed) ? observed : null;
  return {
    mapVersion: data?.mapVersion ?? null,
    closed,
    position,
    lastKnown,
    observedAt: observed?.updatedAt ?? null,
    stopped: !!(position || lastKnown) && data?.stopped === true,
    movement: journey?.movement ?? null,
    eta: journey ? routeEta(journey) : null,
    journey,
    ...(position && data?.sharedProgress
      ? { sharedProgress: data.sharedProgress } : {}),
  };
}

export type RouteStatus = ReturnType<typeof routePublicStatus> & {
  // Only a current relay event can confirm a stationary public stop.
  parkedStopId?: string;
  trackingHoursOpen?: true;
};

export function isStationaryTracking(status: RouteStatus) {
  return !status.closed && status.stopped && !!(status.position || (status.lastKnown && status.parkedStopId));
}

export function expireRouteStatus(status: RouteStatus, now = Date.now(), disconnected = false): RouteStatus {
  const observed = status.position ?? status.lastKnown;
  const age = observed ? now - Date.parse(observed.updatedAt) : Infinity;
  const position = !disconnected && age >= 0 && age < routeLivePositionMs ? status.position : null;
  return {
    ...status,
    parkedStopId: undefined,
    trackingHoursOpen: undefined,
    position,
    lastKnown: !position && retainFix(age, status.closed) ? observed : null,
    stopped: !!observed && retainFix(age, status.closed) && status.stopped,
    movement: position ? status.movement : null,
    eta: position ? status.eta : null,
    journey: position ? status.journey : null,
    sharedProgress: !disconnected && age >= 0 && age < routeLivePositionMs ? status.sharedProgress : undefined,
  };
}

export function routeStatusDeadline(status: RouteStatus) {
  const observed = status.position ?? status.lastKnown;
  if (!observed) return null;
  if (status.position || status.sharedProgress) return Date.parse(observed.updatedAt) + routeLivePositionMs;
  return status.closed ? Date.parse(observed.updatedAt) + closedHistoryMs : null;
}
