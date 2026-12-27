import { tourFor } from '@/modules/content/tours';
import { isolatedRouteDemo, routeDemo } from '@/modules/tracking/route-demo';
import { gpsStream } from '@/modules/tracking/gps-stream';
import { localizedMetadata } from '@/modules/content/public-locales/metadata';
import { PublicText } from '@/components/public/public-locale';
import type { Viewport } from 'next';
import { getPublicShellContent, getWebsitePublication } from '@/modules/content/website-server';
import { publishedStopPhotos } from '@/modules/content/stop-photos';
import { getPublicDestinations } from '@/modules/content/destinations-server';
import { activePublicOffer, usesFixedDepartureItinerary } from '@/modules/booking/products';
import { mapForPublicOffer } from '@/modules/tracking/published-map';
import { getBookableProducts } from '@/modules/booking/products-server';
import { getDestinationStops } from '@/modules/content/destination-stops-server';
import { plannerClock, type DayPlannerData } from '@/modules/content/day-planner';
import { editorialMetadata } from '@/modules/content/seo';
import { getCurrentMeetingPoint } from '@/modules/booking/meeting-point-server';
import { readPublicMap } from '@/modules/tracking/public-map-server';
import { routeItinerary } from '@/modules/tracking/route-itinerary';
import { routePublicStatus } from '@/modules/tracking/route-status';
import {readDepartureRoutePin} from '@/modules/tracking/departure-route-server';
import { RouteExplorer } from '@/components/public/route-explorer';

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export async function generateMetadata() {
  const { content, published } = await getWebsitePublication();
  return localizedMetadata(editorialMetadata('/route', 'routePage', content, published));
}
export default async function RoutePage({searchParams}: {searchParams:Promise<{departure?:string;scenario?:string}>}) {
  const {departure,scenario} = await searchParams;
  if (!departure && isolatedRouteDemo()) {
    const {content} = await getWebsitePublication();
    return <RouteExplorer {...routeDemo(scenario)} content={{...content,'departures.showOnHomepage':'true'}} />;
  }
  // The GPS read only depends on the assigned departure and product.
  const routeData = Promise.all([
    typeof departure === 'string' ? readDepartureRoutePin(departure).catch(() => null) : null,
    getBookableProducts().catch(() => []),
  ]).then(async ([pin, products]) => {
    const product = pin ? products.find(offer => offer.slug === pin.slug) : activePublicOffer(products);
    const version = pin?.version ?? product?.seasonRouteVersion ?? undefined;
    const requireAssignedRoute = !!departure || version !== undefined || usesFixedDepartureItinerary(products);
    const tracking = departure && !pin ? null : await readPublicMap(undefined,true,version,!pin && !gpsStream);
    return { pin, product, version, requireAssignedRoute, tracking };
  });
  const [{pin, product, version, requireAssignedRoute, tracking}, places, meeting, content] = await Promise.all([
    routeData, getPublicDestinations().catch(() => []), getCurrentMeetingPoint(), getPublicShellContent(),
  ]);
  const planner: DayPlannerData = {
    date: plannerClock().date, title: product ? (tourFor(product)?.title ?? product.title) : 'View tickets',
    product: product && { slug: product.slug, mode: product.mode, minutes: product.minutes },
    times: null, fares: [], stops: null,
  };
  // Send only stop-card fields. Full guide stories and galleries stay on the server.
  const routePlaces = places.filter(place => place.showOnPage)
    .map(({ id, name, text, link, stopId, image, alt }) => ({ id, name, text, link, stopId, image, alt }));
  const { stops } = routeItinerary(null, mapForPublicOffer(tracking?.map, product?.slug, requireAssignedRoute), routePlaces);
  const fallback = stops.length || requireAssignedRoute || tracking?.map.routes.some(route => route.productSlug) ? null : await getDestinationStops(process.env.PUBLIC_OPERATOR_ID ?? '');
  if (departure && !pin) return <main id="main-content" className="p-container"><p><PublicText text={"Assigned route unavailable."}/></p></main>;
  return <RouteExplorer departure={departure} routeVersion={version} routeProductSlug={pin?.slug} requireAssignedRoute={requireAssignedRoute} planner={planner} initialMap={tracking?.map} initialStatus={routePublicStatus(tracking)}
    places={routePlaces} stopPhotos={publishedStopPhotos(places)} fallbackStops={fallback?.stops ?? null} meeting={meeting} content={content} />;
}
