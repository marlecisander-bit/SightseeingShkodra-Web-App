import type { RouteStop } from '@/modules/tracking/route-itinerary';
import { StopSelector } from './stop-selector';

export function HomepageStopPortraits({ stops, learnLabel }: { stops: RouteStop[]; learnLabel?: string }) {
  if (!stops.length) return null;
  return <StopSelector cards emptyDescription="" learnLabel={learnLabel} items={stops.map((stop, index) => ({
    id: stop.id,
    label: stop.name,
    name: stop.name,
    number: index + 1,
    place: stop.place,
    state: 'upcoming',
    eta: '',
    photoUrl: stop.design?.photoUrl,
    color: stop.design?.color,
    caption: stop.stopType === 'boarding' ? 'Boarding point' : stop.stopType === 'photo_stop' ? 'Photo stop' : '',
  }))}/>;
}
