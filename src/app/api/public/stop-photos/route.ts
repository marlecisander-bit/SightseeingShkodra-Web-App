import { getPublicDestinations } from '@/modules/content/destinations-server';
import { publishedStopPhotos } from '@/modules/content/stop-photos';
import { publicMapBinding } from '@/modules/tracking/public-map-binding';

const headers = { 'Access-Control-Allow-Origin': publicMapBinding.origin };

export async function GET() {
  try {
    const photos = publishedStopPhotos(await getPublicDestinations());
    return Response.json(Object.fromEntries(Object.entries(photos).map(([id, photo]) => [
      id, new URL(photo.url, 'https://www.sightseeingshkodra.com').href,
    ])), { headers: { ...headers, 'Cache-Control': 'public, max-age=0, s-maxage=30' } });
  } catch {
    return Response.json({ error: 'Stop photos are temporarily unavailable' },
      { status: 503, headers: { ...headers, 'Cache-Control': 'no-store' } });
  }
}
