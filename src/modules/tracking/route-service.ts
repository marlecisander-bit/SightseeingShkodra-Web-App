import type { RouteStatus } from './route-status';
import type { RouteStop } from './route-itinerary';
import { routeStopProgress, routeEta } from './route-itinerary';

export type Operation = 'active' | 'inactive' | 'completed' | 'unknown';
export type Slot = { time: string; state: 'Available' | 'Fully booked' | 'Booking closed' | 'Check availability' | 'Departed' };
export type Schedule = { slug: string; date: string; slots: Slot[]; nextDay?: { date: string; time: string } };

export function departureSummary(schedule: Schedule | null) {
  const next = schedule?.slots.find(slot => slot.state !== 'Departed');
  const message = !schedule ? 'Timetable unavailable' : next ? 'Next departure' :
    schedule.slots.length ? 'No more departures today' : 'No service scheduled today.';
  return { next, message };
}

// A journey describes GPS progress. It is not proof that passengers are being carried.
export function routeProgress(stops: RouteStop[], sequences: string[][], live: RouteStatus, operation: Operation) {
  const loop = sequences.some(sequence => sequence.length > 1 && sequence[0] === stops[0]?.id && sequence.at(-1) === sequence[0]);
  const verified = operation === 'active' && live.position && !live.closed;
  const journey = verified ? live.journey ?? live.sharedProgress ?? null : null;
  const progress = routeStopProgress(stops, journey, loop);
  const next = progress.find(stop => stop.state === 'next');
  return { progress, eta: verified && next ? routeEta(live.journey, next.id) : null };
}
