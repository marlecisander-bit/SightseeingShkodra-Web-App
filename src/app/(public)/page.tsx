import { PublicText } from '@/components/public/public-locale';
import { localizedMetadata } from '@/modules/content/public-locales/metadata';
import { embeddedSizes, visibleProducts } from '@/components/public/product-booking-cards';
import { preloadMedia } from '@/components/public/ui';
import {preloadHomepageHero} from '@/components/public/homepage-hero-images';
import { mapForPublicOffer } from '@/modules/tracking/published-map';
import { readPublicMap } from '@/modules/tracking/public-map-server';
import { routeItinerary } from '@/modules/tracking/route-itinerary';
import { activePublicOffer,usesFixedDepartureItinerary } from '@/modules/booking/products';
import {getBookableProducts} from '@/modules/booking/products-server';
import {loadPublicPartners} from '@/modules/content/partners-server';
import {homepageVisible} from '@/modules/content/website-schema';
import {Suspense} from "react";
import type {WebsiteContent} from "@/modules/content/website-schema";
import { publishedStopPhotos } from '@/modules/content/stop-photos';
import { getPublicDestinations } from "@/modules/content/destinations-server";
import { getPublicReviews } from "@/modules/content/reviews-server";
import { getHomepage } from "@/modules/content/homepage-server";
import { getWebsitePublication } from "@/modules/content/website-server";
import { HomepageDetails, HomepageView } from "@/components/public/homepage-view";
import {businessStructuredData} from "@/modules/content/business-structured-data";
import {safeJsonLd,seoConfig} from "@/modules/content/seo";
import { websiteMetadata } from "@/modules/content/seo";
export async function generateMetadata() {
  const { content, published } = await getWebsitePublication();
  return localizedMetadata(websiteMetadata(content, published));
}
async function PublishedHomepageDetails({ content, fixedDeparture, productSlug, routeVersion, productTitle }: { content: WebsiteContent; fixedDeparture: boolean; productSlug?: string; routeVersion?: number; productTitle?: string }) {
  const showRoute = !fixedDeparture && homepageVisible(content, "route");
  const [places, reviews, partners, tracking] = await Promise.all([
    homepageVisible(content, "route") ? getPublicDestinations().catch(() => []) : [],
    homepageVisible(content, "reviews") ? getPublicReviews() : undefined,
    loadPublicPartners(homepageVisible(content, "partners")),
    homepageVisible(content, "route") ? readPublicMap(undefined,false,routeVersion,false) : undefined,
  ]);
  const guides = places.filter(place => place.showOnPage || place.guidePublished)
    .map(place => ({...place,text:place.text.trim() || place.detail.trim() || place.story.trim()}));
  const map = mapForPublicOffer(tracking?.map, productSlug, fixedDeparture);
  const orderedIds = new Set(map?.routes.flatMap(route => route.stopSequence ?? []));
  const stopPhotos = publishedStopPhotos(places);
  const mapStops = routeItinerary(null,map,guides,stopPhotos).stops
    .filter(stop => !orderedIds.size || orderedIds.has(stop.id));
  return <HomepageDetails itinerary={fixedDeparture && productTitle ? {title:productTitle,stops:mapStops} : undefined}
    content={content} showRoute={showRoute && mapStops.length > 0}
    stops={mapStops.map(stop=>({id:stop.id,label:stop.name}))}
    reviews={reviews} places={guides} partners={partners} stopPhotos={stopPhotos}/>;
}

export default async function Home() {
  // The CMS and product reads are independent of the live fare lookup.
  const website = getWebsitePublication().then(result => {
    if (result.published && homepageVisible(result.content, "hero")) preloadHomepageHero(result.content);
    return result;
  });
  const [home, [publication, products]] = await Promise.all([
    getHomepage(),
    Promise.all([website, getBookableProducts().catch(() => [])]).then(result => {
      const [site, offers] = result;
      // Hint the card while fares resolve, using the same selector as the carousel.
      if (site.published && homepageVisible(site.content, "hero") && activePublicOffer(offers)?.card) {
        const first = visibleProducts(offers, usesFixedDepartureItinerary(offers))[0]?.card;
        if (first?.image) preloadMedia(first.image, first.alt, embeddedSizes, 85);
      }
      return result;
    }),
  ]);
  if (!publication.published) return <main id="main-content" className="p-section p-container"><p role="alert"><PublicText text={"Website content is temporarily unavailable. Please try again later."}/></p></main>;
  const content = publication.content;
  const offer = activePublicOffer(products);
  const assigned = !!offer?.seasonRouteVersion || usesFixedDepartureItinerary(products);
  return <><HomepageView products={products} home={home} content={content}
    details={<Suspense fallback={null}><PublishedHomepageDetails content={content} fixedDeparture={assigned} productSlug={offer?.slug} routeVersion={offer?.seasonRouteVersion??undefined} productTitle={offer?.title}/></Suspense>}/>
    {seoConfig().origin&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(businessStructuredData(seoConfig().origin!,content))}}/>}</>;
}
