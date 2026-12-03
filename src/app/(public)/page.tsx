import {preloadHomepageHero} from '@/components/public/homepage-hero-images';
import { mapForPublicOffer } from '@/modules/tracking/published-map';
import { readPublicMap } from '@/modules/tracking/public-map-server';
import { routeItinerary } from '@/modules/tracking/route-itinerary';
import { activePublicOffer,usesFixedDepartureItinerary } from '@/modules/booking/products';
import {getBookableProducts} from '@/modules/booking/products-server';
import {loadPublicPartners} from '@/modules/content/partners-server';
import {homepageVisible} from '@/modules/content/website-schema';
import {Suspense} from "react";
import {getDestinationStops} from "@/modules/content/destination-stops-server";
import type {WebsiteContent} from "@/modules/content/website-schema";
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
  return websiteMetadata(content, published);
}
async function PublishedHomepageDetails({ content, fixedDeparture, productSlug, routeVersion, productTitle }: { content: WebsiteContent; fixedDeparture: boolean; productSlug?: string; routeVersion?: number; productTitle?: string }) {
  const showRoute = !fixedDeparture && homepageVisible(content, "route");
  const [route, places, reviews, partners, tracking] = await Promise.all([
    showRoute ? getDestinationStops(process.env.PUBLIC_OPERATOR_ID ?? "") : undefined,
    homepageVisible(content, "route") ? getPublicDestinations().catch(() => []) : [],
    homepageVisible(content, "reviews") ? getPublicReviews() : undefined,
    loadPublicPartners(homepageVisible(content, "partners")),
    productSlug && homepageVisible(content, "route") ? readPublicMap(undefined,false,routeVersion) : undefined,
  ]);
  const assigned = fixedDeparture ? routeItinerary(null, mapForPublicOffer(tracking?.map, productSlug, true), places).stops : [];
  return <HomepageDetails itinerary={fixedDeparture && productTitle ? {title:productTitle,stops:assigned} : undefined}
    content={content} showRoute={showRoute} stops={route?.available ? route.stops : null}
    reviews={reviews} places={places.filter(place => place.showOnHomepage)} partners={partners}/>;
}

export default async function Home() {
  const publication = await getWebsitePublication();
  if (!publication.published) return <main id="main-content" className="p-section p-container"><p role="alert">Website content is temporarily unavailable. Please try again later.</p></main>;
  const content = publication.content;
  preloadHomepageHero(content);
  const [home, products] = await Promise.all([getHomepage(), getBookableProducts().catch(() => [])]);
  const offer = activePublicOffer(products);
  const assigned = !!offer?.seasonRouteVersion || usesFixedDepartureItinerary(products);
  return <><HomepageView products={products} home={home} content={content}
    details={<Suspense fallback={null}><PublishedHomepageDetails content={content} fixedDeparture={assigned} productSlug={assigned?offer?.slug:undefined} routeVersion={offer?.seasonRouteVersion??undefined} productTitle={offer?.title}/></Suspense>}/>
    {seoConfig().origin&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(businessStructuredData(seoConfig().origin!,content))}}/>}</>;
}
