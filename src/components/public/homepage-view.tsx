import { tourFor } from '@/modules/content/tours';
import { PublicText } from '@/components/public/public-locale';
import type { StopPhotos } from '@/modules/content/stop-photos';
import { Suspense, type ReactNode } from 'react';
import {ProductBookingCards} from './product-booking-cards';
import {activePublicOffer,usesFixedDepartureItinerary,type BookableProduct} from '@/modules/booking/products';
import type { RouteStop } from '@/modules/tracking/route-itinerary';
import { HomepageStopPortraits } from './homepage-stop-portraits';
import { PartnersSection } from './partners-section';
import type {Partner} from '@/modules/content/partners';
import {HomepageJourney,HomepageJourneyProvider} from './homepage-journey';
import {routeHeading} from '@/modules/content/editorial-fields';
import type { DayPlannerData } from "@/modules/content/day-planner";
import { HomepageHero } from "./homepage-hero";
import { GuestReviews } from "./guest-reviews";
import { defaultReviewSettings, type ReviewSelection } from "@/modules/content/reviews";
import { ActionLink } from "./ui";
import { homepageVisible, websitePlaces, type WebsiteContent } from "@/modules/content/website-schema";
import type { Homepage } from "@/modules/content/homepage";

type HomepageDetailsProps = {
  content: WebsiteContent;
  stops?: DayPlannerData['stops'];
  stopPhotos?: StopPhotos;
  reviews?: ReviewSelection;
  places?: ReturnType<typeof websitePlaces>;
  partners?: Partner[];
  showRoute?: boolean;
  itinerary?: { title: string; stops: RouteStop[] };
};
export function HomepageDetails({ content: c, stops, stopPhotos, reviews = {reviews:[],settings:defaultReviewSettings}, places, partners = [], showRoute = true, itinerary }: HomepageDetailsProps) {
  const destinations = places ?? websitePlaces(c);
  return <>
    {itinerary && homepageVisible(c,"route") && <section id="route" className="p-section p-container p-home-stops" aria-label="Route and stops">
      <div className="p-home-route-heading">
        <div><h2><PublicText text={itinerary.title}/>{" "}<PublicText text={"itinerary"}/></h2></div>
      </div>
      <Suspense fallback={null}>
        <HomepageStopPortraits stops={itinerary.stops} learnLabel={c['labels.destination']}/>
      </Suspense>
    </section>}
    {showRoute && homepageVisible(c,"route") && <section id="route" className="p-section p-container p-home-stops" aria-label="Route and stops">
      <div className="p-home-route-heading"><div><p className="p-eyebrow"><PublicText text={c["homeRoute.eyebrow"]}/></p>
      <h2>{routeHeading(c["homeRoute.title"],stops?.length)}</h2><p><PublicText text={c["homeRoute.text"]}/></p></div><ActionLink href="/route"><PublicText text={c["homeRoute.action"]}/></ActionLink></div>
      <HomepageJourney emptyDescription="" stops={stops??[]} places={destinations} stopPhotos={stopPhotos} learnLabel={c['labels.destination']}/>
    </section>}
    {homepageVisible(c,"reviews") && <Suspense fallback={null}><GuestReviews labels={{
      "labels.originalReview": c["labels.originalReview"],
      "labels.reviews": c["labels.reviews"],
      "labels.leaveReview": c["labels.leaveReview"],
    }} selection={reviews} eyebrow={c["reviews.eyebrow"]} title={c["reviews.title"]} subtitle={c["reviews.text"]}/></Suspense>}
    <PartnersSection content={c} partners={partners}/>
  </>;
}

export function HomepageView({ home, content: c, reviews, places, planner, partners, products = [], preview=false, details }: { details?: ReactNode; products?:BookableProduct[]; preview?:boolean; partners?:Partner[]; planner?:DayPlannerData; home: Homepage; content: WebsiteContent; reviews?: ReviewSelection; places?: ReturnType<typeof websitePlaces> }) {
  const active = activePublicOffer(products);
  const fixedDeparture = active && usesFixedDepartureItinerary(products);
  const assignedRoute = fixedDeparture || !!active?.seasonRouteVersion;
  const heroContent = fixedDeparture ? {
    ...c,
    'hero.title': tourFor(active)?.title ?? active.title,
    'hero.emphasis': '',
    'hero.subtitle': 'Choose a departure and reserve your seats.',
  } : c;
  const fallback = home.product;
  const offers: (BookableProduct & {omitReservationLabel?:boolean})[] = products.length || !fallback ? products : [{
    ...fallback, ...(fallback.reservation ?? {mode:'selected_departure' as const,minutes:120}),
    omitReservationLabel: !fallback.reservation,
  }];
  const cards=offers.map(p=>p.id===(active?.id??home.product?.id)&&!p.card?{...p,card:{image:c['hero.desktop'],alt:c['hero.alt'],description:fixedDeparture?'':c['hero.description']??'',order:0,enabled:true}}:p);
  return <HomepageJourneyProvider enabled={!preview&&!assignedRoute&&homepageVisible(c,"route")}><main id="main-content" className={`p-home${homepageVisible(c,"hero") ? "" : " p-home-no-hero"}`}>
    {!homepageVisible(c,"hero") && <h1 className="p-screen-reader-only">{home.product?.title ?? c["seo.title"]}</h1>}
    {homepageVisible(c,"hero") ? <HomepageHero content={heroContent}>
      <ProductBookingCards activeFirst={fixedDeparture} embedded products={cards} content={heroContent} preview={preview} fares={home.product&&home.heroFare?{[home.product.id]:home.heroFare}:{}}/>
    </HomepageHero> : <ProductBookingCards activeFirst={fixedDeparture} products={cards} content={heroContent} preview={preview} fares={home.product&&home.heroFare?{[home.product.id]:home.heroFare}:{}}/>}
    {!details && assignedRoute && active && homepageVisible(c,"route") && <section id="route" className="p-section p-container">
      <h2><PublicText text={tourFor(active)?.title ?? active.title}/>{" "}<PublicText text={"itinerary"}/></h2>
    </section>}
    {details ?? <HomepageDetails showRoute={!assignedRoute} content={c} stops={planner?.stops} reviews={reviews} places={places} partners={partners}/>}
  </main></HomepageJourneyProvider>;
}
