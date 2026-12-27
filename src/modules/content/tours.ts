import type { BookableProduct } from '../booking/products';

// Editorial identity only. Never infer an inventory mode from a marketing name.
const panorama = {
  path: '/tours/panoramic-city-tour',
  title: '2-Hour Panoramic City Tour',
  full: 'Shkodra: 2-Hour Panoramic City Tour',
  summary: 'Choose a departure and stay with the same group for a round trip. Take photos during short stops and return to your boarding point. This ticket does not allow reboarding later.',
};
const daily = {
  path: '/tours/hop-on-hop-off',
  title: 'Hop-On Hop-Off Sightseeing Tour',
  full: 'Shkodra: Hop-On Hop-Off Sightseeing Tour (Day Ticket)',
  summary: 'Explore at your own pace. Leave the vehicle at designated stops and rejoin a later service on the same operating day. Check the last departure before getting off.',
};
export const sampleTourCopy = [panorama, daily];
export const tourPaths = ['/tours', panorama.path, daily.path];
export function tourFor(product: BookableProduct) {
  if (product.slug === 'hop-on-hop-off-daily-ticket') return daily;
  if (product.slug === 'sightseeing-tour-loop' && product.mode === 'selected_departure' && product.minutes === 120) return panorama;
}
export function publicTours(products: BookableProduct[]) {
  return products.flatMap(product => {
    const tour = tourFor(product);
    return tour && product.card?.enabled ? [{ product, tour }] : [];
  }).sort((a,b) => Number(b.product.active) - Number(a.product.active) ||
    (a.product.displayOrder ?? 0) - (b.product.displayOrder ?? 0));
}
