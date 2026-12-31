import { showTourSamples } from '@/modules/public-preview/tours';
import { HomepageHero } from '@/components/public/homepage-hero';
import { VisitLinks, VisitQuestions } from '@/components/public/visit-guide';
import { initialWebsiteContent } from '@/modules/content/website-schema';
import { SampleOffers } from './tours/sample';
import { publicTours, tourFor } from '@/modules/content/tours';
import { PublicLink, PublicText } from '@/components/public/public-locale';
import { localizedMetadata, requestPublicLocale } from '@/modules/content/public-locales/metadata';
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
import { homepageCardFallback } from "@/modules/content/homepage";
import { getHomepage } from "@/modules/content/homepage-server";
import { getWebsitePublication } from "@/modules/content/website-server";
import { HomepageDetails, HomepageView } from "@/components/public/homepage-view";
import {homepageGraph} from "@/modules/content/business-structured-data";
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
  // Start independent reads together while keeping live fares uncached.
  const [publication, products] = await Promise.all([
    getWebsitePublication().then(site => {
      if (site.published && homepageVisible(site.content, "hero")) preloadHomepageHero(site.content);
      return site;
    }),
    getBookableProducts().catch(() => []),
  ]);
  if (!publication.published && showTourSamples()) return (
    <main id="main-content" className="p-home">
      <HomepageHero content={initialWebsiteContent}>
        <SampleOffers/>
      </HomepageHero>
      <VisitLinks/><VisitQuestions/>
    </main>
  );
  if (!publication.published) return <main id="main-content" className="p-section p-container"><p role="alert"><PublicText text={"Website content is temporarily unavailable. Please try again later."}/></p></main>;
  const content = publication.content;
  const home = await homepageCardFallback(products, homepageVisible(content, "hero"), getHomepage);
  const tours = publicTours(products);
  const offer = activePublicOffer(products);
  const assigned = !!offer?.seasonRouteVersion || usesFixedDepartureItinerary(products);
  return <><HomepageView products={products} home={home} content={content}
    details={<>{tours.length > 0 && <div className="p-container">
      <div className="p-visit-links">
        <PublicLink href="/tours"><PublicText text="Compare Shkodra tours"/></PublicLink>
        {tours.map(({tour})=><PublicLink key={tour.path} href={tour.path}><PublicText text={tour.title}/></PublicLink>)}
      </div>
    </div>}<Suspense fallback={null}><PublishedHomepageDetails content={content} fixedDeparture={assigned} productSlug={offer?.slug} routeVersion={offer?.seasonRouteVersion??undefined} productTitle={offer && (tourFor(offer)?.title ?? offer.title)}/></Suspense></>}/>
    {seoConfig().origin&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(homepageGraph(seoConfig().origin!,content,await requestPublicLocale()))}}/>}</>;
}
