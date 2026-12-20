import { plannerClock } from '../content/day-planner';
import type { RouteStatus } from './route-status';
import type { RouteStop } from './route-itinerary';
import { routeStopProgress, routeEta, routeLivePositionMs } from './route-itinerary';

export type Operation = 'active' | 'inactive' | 'completed' | 'unknown';
export type Slot = { time: string; state: 'Available' | 'Fully booked' | 'Booking closed' | 'Check availability' | 'Departed' };
export type Service = { version: number; slot: string; operation: Operation; checkedAt: number };
export type Schedule = { slug: string; date: string; slots: Slot[]; nextDay?: { date: string; time: string }; service?: Service };

// Operating hours alone do not confirm a departure. Keep this label
// separate from tour progress and arrival estimates.
export function serviceLabel(operation: Operation, live: RouteStatus, noServiceToday: boolean) {
  if (noServiceToday) return 'No service today';
  if (operation === 'completed') return 'Tour completed';
  if (live.closed || operation === 'inactive') return 'Off service';
  if (operation === 'active') return 'Tour in progress';
  return live.trackingHoursOpen ? 'Within operating hours' : 'Service unconfirmed';
}

export function departureSummary(schedule: Schedule | null) {
  const next = schedule?.slots.find(slot => slot.state !== 'Departed');
  const message = !schedule ? 'Timetable unavailable' : next ? 'Next departure' :
    schedule.slots.length ? 'No more departures today' : 'No service scheduled today.';
  return { next, message };
}

type Assignment = { state: string; pinned_route_product: string | null; pinned_route_version: number | null };
export type ServiceRow = { start_time: string; status: string; vehicle_id: string | null; schedule_id: string | null;
  departure_operations: Assignment | Assignment[] | null };

// Only the service day, published route and aggregate state may reach the browser.
// No assignment is normal for this operator's single van. It never confirms a public tour.
export function serviceForSchedule(schedule: Schedule, version: number | null | undefined,
  rows: ServiceRow[], checkedAt: number, scheduleId?: string | null): Service | undefined {
  const clock = plannerClock(new Date(checkedAt));
  const slot = schedule.slots.filter(s => s.time <= clock.time).at(-1)?.time;
  if (!slot || !version || schedule.date !== clock.date) return;
  const matching = rows.filter(row => row.start_time.slice(0,5) === slot);
  if (matching.length > 1) return;
  const row = matching[0];
  if (row && (row.status !== 'scheduled' || !row.vehicle_id || (scheduleId && row.schedule_id !== scheduleId))) return;
  const assignments = rows.flatMap(r => r.departure_operations ?? []);
  const assigned = row?.departure_operations;
  const current = Array.isArray(assigned) ? assigned[0] : assigned;
  if (assignments.some(a => a !== current && (a.state === 'underway' || a.state === 'boarding'))) return;
  let operation: Operation = 'unknown';
  if (Array.isArray(assigned) && assigned.length > 1) return;
  if (current) {
    if (current.pinned_route_product !== schedule.slug || current.pinned_route_version !== version) return;
    if (current.state === 'underway') operation = 'active';
    else if (current.state === 'completed') operation = 'completed';
    else return;
  }
  return { version, slot, operation, checkedAt };
}

export function currentService(schedule: Schedule | null, live: RouteStatus, now: number) {
  const service = schedule?.service;
  if (!service || !schedule || service.version !== live.mapVersion ||
      !Number.isFinite(service.checkedAt) || now - service.checkedAt >= routeLivePositionMs) return;
  const clock = plannerClock(new Date(now));
  if (clock.date !== schedule.date || schedule.slots.filter(s=>s.time<=clock.time).at(-1)?.time !== service.slot) return;
  return service;
}

// Only use the planner's ETA. Never convert elapsed schedule time or map distance into an arrival.
export function routeProgress(stops: RouteStop[], sequences: string[][], live: RouteStatus,
  operation: Operation, schedule?: Schedule | null, boardingId?: string | null, now = Date.now()) {
  const sequence = sequences[0] ?? [];
  const loop = sequence.length > 1 && sequence[0] === stops[0]?.id && sequence.at(-1) === sequence[0];
  const empty = () => ({ progress: routeStopProgress(stops,null,loop), eta: null });
  const journey = live.journey;
  const fix = live.position;
  const observed = Date.parse(fix?.updatedAt ?? '');
  const until = Date.parse(journey?.statusValidUntil ?? '');
  if (!fix || live.closed || !journey || journey.unavailable || journey.confidence?.position !== 'live' ||
      journey.lastObservationAt !== fix.updatedAt || !(observed <= now && now - observed < routeLivePositionMs && until > now) ||
      sequences.length !== 1 || stops.length < 2 || sequence.length !== stops.length + Number(loop) ||
      journey.stops.length !== stops.length || !stops.every((s,i) => s.id === sequence[i] && s.id === journey.stops[i].id)) return empty();

  if (operation === 'active' && schedule?.service && currentService(schedule,live,now)?.operation !== 'active') return empty();
  if (operation !== 'active') {
    const service = currentService(schedule ?? null, live, now);
    if (!service || operation !== 'unknown' || service.operation !== 'unknown' || !schedule) return empty();
    const clock = plannerClock(new Date(observed));
    const origin = journey.stops[0];
    if (clock.date !== schedule.date || clock.time < service.slot ||
        (boardingId ? origin.id !== boardingId : stops[0].stopType !== 'boarding') ||
        origin.passed !== true || origin.state === 'current') return empty();
  }
  const parked = journey.phase === 'PARKED' && live.stopped;
  const moving = journey.phase === 'EN_ROUTE' && !live.stopped;
  if (!parked && !moving) return empty();
  const progress = routeStopProgress(stops,journey,loop);
  if (parked) return journey.stops.filter(s=>s.state==='current').length === 1 ? {progress,eta:null} : empty();
  const next = progress.findIndex(s=>s.state === 'next');
  if (next < 1 || journey.stops.some(s=>s.state==='current') ||
      journey.stops.filter(s=>s.state==='next').length !== 1 ||
      (operation !== 'active' && journey.stops[next-1]?.state !== 'departed')) return empty();
  const eta = routeEta(journey,progress[next].id);
  return {progress,eta:eta && /^(?:Less than 1 min|~?[1-9]\d* min)$/.test(eta) ? eta : null};
}
