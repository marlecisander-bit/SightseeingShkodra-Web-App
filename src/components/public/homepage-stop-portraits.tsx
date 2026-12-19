import type { RouteStop } from '@/modules/tracking/route-itinerary';
import { StopSelector } from './stop-selector';

function stopPhotoSource(photoUrl: string | undefined) {
  if (!photoUrl) return {};
  try {
    const thumbnail = new URL(photoUrl);
    if (thumbnail.origin === 'https://www.sightseeingshkodra.com' && thumbnail.pathname === '/_next/image') {
      const source = new URL(thumbnail.searchParams.get('url') ?? '');
      // Only unwrap originals covered by Next Image's website-media allowlist.
      if (source.protocol === 'https:' && /^[a-z0-9]+\.supabase\.co$/.test(source.hostname) &&
          !source.username && !source.password && !source.port && !source.search && !source.hash &&
          source.pathname.startsWith('/storage/v1/object/public/website-media/')) {
        return {photoUrl:source.href,photoUnoptimized:false};
      }
    }
  } catch { /* Use the original photo URL when there is no recognized thumbnail wrapper. */ }
  return {photoUrl,photoUnoptimized:true};
}

export function HomepageStopPortraits({ stops, learnLabel }: { stops: RouteStop[]; learnLabel?: string }) {
  if (!stops.length) return null;
  return <StopSelector cards emptyDescription="" learnLabel={learnLabel} items={stops.map((stop, index) => ({
    id: stop.id,
    label: stop.name,
    name: stop.name,
    number: index + 1,
    // Route places can also contain the full visitor guide and CMS media.
    // Only serialize the fields the stop selector and its detail card read.
    place: stop.place && {
      id: stop.place.id, name: stop.place.name, text: stop.place.text,
      link: stop.place.link, image: stop.place.image, alt: stop.place.alt,
    },
    state: 'upcoming',
    eta: '',
    ...(stop.photo
      ? { photoUrl: stop.photo.url, photoAlt: stop.photo.alt, photoUnoptimized: false }
      : stopPhotoSource(stop.design?.photoUrl)),
    color: stop.design?.color,
    caption: stop.stopType === 'boarding' ? 'Boarding point' : stop.stopType === 'photo_stop' ? 'Photo stop' : '',
  }))}/>;
}
