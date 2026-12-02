import type {AvailabilityPresentation} from './product-availability';
import type {ProductFeatureKey,ProductFeatureIcons} from './product-features';
/** Public offer metadata only. Prices and inventory come from the booking engine. */
export type BookableProduct = {
  id: string; title: string; slug: string; primary?:boolean; active?:boolean; availability?:AvailabilityPresentation; unavailableMessage?:string; displayOrder?:number;
  seasonRouteVersion?: number|null; seasonScheduleId?: string|null;
  mode: 'selected_departure' | 'whole_day'; minutes: number; adultPrice?:number|null;
  card?: {description: string; image: string; alt: string; enabled: boolean; order: number;features?:ProductFeatureKey[];feature_icons?:ProductFeatureIcons};
};
export function activePublicOffer(products: BookableProduct[]) {
  return products.find(product => product.active !== false && product.primary) ??
    products.find(product => product.active !== false);
}

export function unavailableMessage(product: Pick<BookableProduct,'unavailableMessage'>) {
  return product.unavailableMessage?.trim() || 'Temporarily unavailable';
}
export function reservationLabel(product: Pick<BookableProduct,'mode'|'minutes'>) {
  return product.mode === 'whole_day' ? 'Seat reserved all operating day' : `Seat reserved for your selected departure · ${product.minutes%60===0?`${product.minutes/60} ${product.minutes===60?"hour":"hours"}`:`${product.minutes} minutes`}`;
}
export function validProductId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export type SeatReservation = {mode:'selected_departure'|'whole_day';minutes:number;start:string;end:string};

/** A fixed-departure offer replaces the daily itinerary when only the former is on sale. */
export function usesFixedDepartureItinerary(products: BookableProduct[]) {
  return activePublicOffer(products)?.mode === 'selected_departure' &&
    products.some(product => product.mode === 'whole_day' && product.active === false) &&
    !products.some(product => product.mode === 'whole_day' && product.active !== false);
}
