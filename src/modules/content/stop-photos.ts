import type { Destination } from './destinations';
import { safeWebsiteImage } from './website-schema';

export type StopPhoto = { url: string; alt: string };
export type StopPhotos = Readonly<Record<string, StopPhoto>>;

/** Consume published destinations in their existing editorial order. */
export function publishedStopPhotos(destinations: readonly Pick<Destination, 'stopId' | 'image' | 'alt' | 'name'>[]): StopPhotos {
  const photos = new Map<string, StopPhoto>();
  for (const destination of destinations) {
    const { stopId, image, alt, name } = destination;
    if (!stopId || photos.has(stopId) || !safeWebsiteImage(image)) continue;
    photos.set(stopId, { url: image, alt: alt.trim() || name });
  }
  return Object.fromEntries(photos);
}

export function photoForStop(photos: StopPhotos, stopId: string) {
  return Object.hasOwn(photos, stopId) ? photos[stopId] : undefined;
}
