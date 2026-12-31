import { ActionCard, ActionCardGrid } from '@/components/public/action-card';
import { VisitorGuidance } from '@/components/public/visitor-guidance';
import { tourFor } from '@/modules/content/tours';
import { localizedPath } from '@/modules/content/public-locales/routing';
import { publicCopy } from '@/modules/content/public-locales/copy';
import { localizedMetadata, requestPublicLocale } from '@/modules/content/public-locales/metadata';
import { PublicLink as Link, PublicText } from "@/components/public/public-locale";
import {notFound} from 'next/navigation';
import {getBookableProducts,resolveBookableProduct} from '@/modules/booking/products-server';
import {activePublicOffer,reservationLabel} from '@/modules/booking/products';
import {getCurrentMeetingPoint} from '@/modules/booking/meeting-point-server';
import {getTourInclusions} from '@/modules/content/tour-details-server';
import {isPublicTourPublished} from '@/modules/content/sitemap-server';
import {getWebsitePublication,getPublicShellContent} from '@/modules/content/website-server';
import {editorialMetadata, safeJsonLd, seoConfig} from '@/modules/content/seo';
import {BookingFlow,BookingProvider} from '@/components/public/booking';
import {pausedDailyTicket} from '@/components/public/seasonal-booking-copy';
import {BookingDialogFrame} from '@/components/public/booking-dialog-frame';
import {MeetingPointSummary} from '@/components/public/meeting-point-summary';

type Query = {productId?:string|string[];date?:string|string[];adult?:string;child?:string;infant?:string};
export async function generateMetadata(){
 const [{content,published},product]=await Promise.all([getWebsitePublication(),isPublicTourPublished().catch(()=>false)]);
 return localizedMetadata(editorialMetadata('/book','bookPage',content,published&&product));
}
export default async function Book({searchParams,overlay=false}:{searchParams:Promise<Query>;overlay?:boolean}){
 const [{productId,date,adult,child,infant},content,products,meeting,inclusions,locale]=await Promise.all([
  searchParams,getPublicShellContent(),getBookableProducts().catch(()=>[]),getCurrentMeetingPoint(),getTourInclusions(),requestPublicLocale(),
 ]);
 if(productId!==undefined&&(typeof productId!=='string'||!productId))notFound();
 const product=productId?await resolveBookableProduct(productId,true):activePublicOffer(products);
 if(productId!==undefined&&!product)notFound();
 const validDate=typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date?date:'';
 const seasonal=product?pausedDailyTicket(product):null;
 const count=(value:string|undefined,fallback:number)=>value&&/^\d{1,2}$/.test(value)?Number(value):fallback;
 const passengers={adult:Math.max(1,count(adult,1)),child:count(child,0),infant:count(infant,0)};
 const guests=passengers.adult+passengers.child+passengers.infant;
 const {origin,index}=seoConfig();
 const trip = !overlay && index && origin && product && product.active !== false && !productId && !seasonal ? {
   '@context':'https://schema.org', '@type':'TouristTrip',
   name:publicCopy(locale,tourFor(product)?.full ?? product.title),
   description:product.card?.description ? publicCopy(locale,product.card.description) : undefined,
   url:origin+localizedPath('/book',locale),
   provider:{'@type':'Organization','@id':origin+'/#organization',name:content['footer.business']||'Sightseeing Shkodra'},
 } : null;
 const page=<main id={overlay?undefined:"main-content"} className="p-subpage p-container p-book-page p-ticket-app">
  {trip && <script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(trip)}}/>}
  <header className="p-ticket-intro">
   <h1><PublicText text={product ? (tourFor(product)?.title ?? product.title) : 'Book your tour'}/></h1>
   {product&&<p><PublicText text={seasonal?.validity??reservationLabel(product)}/></p>}
   {meeting&&<MeetingPointSummary value={meeting}/>}
   {product&&<details><summary><PublicText text={"Tour details"}/></summary>{!seasonal&&product.card?.description&&<p><PublicText text={product.card.description}/></p>}{!seasonal&&inclusions[product.id]&&<p><PublicText text={inclusions[product.id]}/></p>}</details>}
  </header>
  {product&&product.active!==false?<BookingProvider key={product.id} product={product} content={content} currentMeetingPoint={meeting}
   initialSelection={{productId:product.id,date:validDate,departureId:'',guests:guests<=99?guests:1,passengers:guests<=99?passengers:{adult:1,child:0,infant:0}}}>
    <BookingFlow productHeading={false} overlay={overlay}/>
   </BookingProvider>:<p role="status"><PublicText text={seasonal?.returnLabel||product?.unavailableMessage||'This experience is currently unavailable for booking.'}/></p>}
  <details className="p-ticket-other"><summary><PublicText text={"Other experiences"}/></summary><ul>{products.filter(offer=>offer.id!==product?.id).map(offer=><li key={offer.id}>{offer.active===false?
   <><strong><PublicText text={tourFor(offer)?.title ?? offer.title}/></strong> · <PublicText text={pausedDailyTicket(offer)?.returnLabel||offer.unavailableMessage||'Currently unavailable'}/></>:
   <Link replace={overlay} scroll={false} data-checkout-switch={overlay||undefined} href={`/book?productId=${offer.id}`}><PublicText text={tourFor(offer)?.title ?? offer.title}/></Link>}</li>)}</ul></details>
  <nav aria-label="Booking help" className="p-ticket-help"><ActionCardGrid><ActionCard href="/booking/manage" icon="ticket" target={overlay?"_blank":undefined} rel={overlay?"noopener noreferrer":undefined} label={<PublicText text="Find my booking"/>}/><ActionCard href="/faq" icon="help" target={overlay?"_blank":undefined} rel={overlay?"noopener noreferrer":undefined} label={<PublicText text="Booking help"/>}/></ActionCardGrid></nav>
    {!overlay && product && <VisitorGuidance page="book" />}
 </main>;
 return overlay?<BookingDialogFrame title={product?.title??"Book your tour"}>{page}</BookingDialogFrame>:page;
}
