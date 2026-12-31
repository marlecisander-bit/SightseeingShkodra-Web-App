import { ActionCard, ActionCardGrid } from '@/components/public/action-card';
import { businessStructuredData } from '@/modules/content/business-structured-data';
import { bookingLabel } from '@/components/public/booking-label';
import { showTourSamples } from '@/modules/public-preview/tours';
import { SampleTours } from '../sample';
import { Suspense } from 'react';
import { mapForPublicOffer } from '@/modules/tracking/published-map';
import { readPublicMap } from '@/modules/tracking/public-map-server';
import { routeItinerary } from '@/modules/tracking/route-itinerary';
import { websiteFaq } from '@/modules/content/faq';
import { notFound } from 'next/navigation';
import { PublicMoney, PublicText as T } from '@/components/public/public-locale';
import { ProductBookingLink } from '@/components/public/product-booking-link';
import { Media } from '@/components/public/ui';
import { getBookableProducts } from '@/modules/booking/products-server';
import { availabilityPresentation } from '@/modules/booking/product-availability';
import { getCurrentMeetingPoint } from '@/modules/booking/meeting-point-server';
import { getTourInclusions } from '@/modules/content/tour-details-server';
import { getWebsitePublication } from '@/modules/content/website-server';
import { publicTours, tourPaths } from '@/modules/content/tours';
import { tourSearchSummary } from '@/modules/content/public-locales/metadata-copy';
import { localizedMetadata, requestPublicLocale } from '@/modules/content/public-locales/metadata';
import { publicCopy } from '@/modules/content/public-locales/copy';
import { localizedPath } from '@/modules/content/public-locales/routing';
import { pageMetadata, safeJsonLd, seoConfig } from '@/modules/content/seo';
import styles from './tours.module.css';

type Props = { params: Promise<{ path?: string[] }> };
const compare = 'Compare Shkodra tours';
const intro = 'Compare a scheduled panoramic city tour with a flexible Hop-On Hop-Off day ticket in Shkodra. Check seasonal availability before you book.';

async function PublishedStops({version,slug}:{version:number;slug:string}) {
  const result = await readPublicMap(undefined,false,version,false);
  const map = mapForPublicOffer(result?.map,slug,true);
  const stops = routeItinerary(null,map,[]).stops;
  if (!stops.length) return null;
  return <><h2><T text="Tour itinerary"/></h2>
    <ol>{stops.map(stop=><li key={stop.id}><T text={stop.name}/></li>)}</ol></>;
}

async function directory({params}: Props) {
  const {path} = await params;
  const href = ['/tours', ...(path ?? [])].join('/');
  if (!tourPaths.includes(href)) notFound();
  const [site, products] = await Promise.all([getWebsitePublication(), getBookableProducts()]);
  if (site.unavailable && process.env.VERCEL_ENV === 'preview') return null;
  if (site.unavailable) throw Error('Website publication unavailable');
  const tours = publicTours(products);
  const detail = tours.find(({tour}) => tour.path === href);
  if (!site.published || !tours.length || (path && !detail)) notFound();
  return {content:site.content, tours, href, entries: detail ? [detail] : tours, detail,
    title: detail?.tour.full ?? compare, description: detail?.tour.summary ?? intro};
}

export async function generateMetadata(props: Props) {
  const data = await directory(props);
  if (!data) return {robots:{index:false,follow:false}};
  const {href,title,description,detail} = data;
  const searchDescription = detail?.tour.path === '/tours/hop-on-hop-off'
    ? tourSearchSummary(description, availabilityPresentation(detail.product)) : description;
  const metadata = pageMetadata(href,title,searchDescription);
  const image = detail?.product.card?.image;
  if (image && metadata.openGraph) metadata.openGraph.images = [image];
  return localizedMetadata(metadata);
}

export default async function Tours(props: Props) {
  const [data,locale] = await Promise.all([directory(props),requestPublicLocale()]);
  if (!data && showTourSamples()) {
    const {path} = await props.params;
    return <SampleTours href={['/tours', ...(path ?? [])].join('/')}/>;
  }
  if (!data) return <main id="main-content" className="p-container p-section">
    <p role="alert"><T text="Website content is temporarily unavailable. Please try again later."/></p>
  </main>;
  const {content,tours,href,entries,detail,title,description} = data;
  const [meeting,inclusions] = await Promise.all([
    entries.some(({product})=>product.active) ? getCurrentMeetingPoint() : null,
    detail ? getTourInclusions() : {} as Record<string,string>,
  ]);
  const questions = detail && detail.product.active ? websiteFaq(content)
    .filter(item => item.active && item.answerSource === 'text' && ['book','board','live'].includes(item.id)) : [];
  const {origin} = seoConfig();
  const url = (path:string) => origin + localizedPath(path,locale);
  const copy = (text:string) => publicCopy(locale,text);
  const graph = origin && {
    '@context':'https://schema.org',
    '@graph':[
      businessStructuredData(origin,content),
      {'@type':'WebPage','@id':url(href)+'#webpage',url:url(href),name:copy(title),
        inLanguage:locale,description:copy(description),
        mainEntity:entries.map(({tour})=>({'@id':url(tour.path)+'#trip'}))},
      {'@type':'BreadcrumbList',itemListElement:[
        ['/', 'Sightseeing Shkodra'], ['/tours', compare], ...(detail ? [[href,title]] : [])
      ].map(([path,name],i)=>({'@type':'ListItem',position:i+1,name:copy(name),item:url(path)}))},
      ...entries.map(({tour,product})=>({'@type':'TouristTrip','@id':url(tour.path)+'#trip',
        url:url(tour.path),name:copy(tour.full),description:copy(tour.summary),
        provider:{'@id':origin+'/#organization'},
        ...(meeting && product.active && {tripOrigin:{
          '@type':'Place',name:copy(meeting.name),hasMap:meeting.url,
          ...(meeting.directions && {description:copy(meeting.directions)}),
        }}),
      })),
    ],
  };
  return <main className={`p-container p-section p-tour-page ${styles.page}`} id="main-content">
    {detail && <ActionCard href="/tours" icon="compare" label={<T text={compare}/>} highlight/>}
    <header className={styles.intro}>
      <h1><T text={title}/></h1>
      <p className="p-lead"><T text={description}/></p>
    </header>
    <div className={styles.grid}>
      {entries.map(({product,tour})=>{
        const card = product.card!;
        const status = availabilityPresentation(product);
        const price = product.adultPrice;
        return <article key={product.id}>
          {card.image && <Media src={card.image} alt={copy(card.alt)} priority={product.id===entries[0].product.id} quality={85} sizes="(max-width: 760px) 94vw, 800px"/>}
          <div className={styles.body}>
            {!detail && <>
              <h2><T text={tour.title}/></h2>
              <p><T text={tour.summary}/></p>
              <ActionCard href={tour.path} icon="bus" label={<T text="View tour details"/>} ariaLabel={copy("View tour details") + " – " + copy(tour.title)}/>
            </>}
            <div className={styles.offer}>
            {product.active === true ? <>
              {typeof price==='number' && Number.isSafeInteger(price) && price>=0 &&
                <p><T text="Standard adult price"/> · <strong><PublicMoney amount={price} currency="EUR"/></strong></p>}
              <ProductBookingLink className="p-button p-button-booking" product={product}><T text={bookingLabel(product)}/></ProductBookingLink>
            </> : <aside><strong><T text={status.label}/></strong>
              {status.reopening && <p><T text={status.reopening}/></p>}<p><T text={status.message}/></p></aside>}
            </div>
            {detail && <>
              {product.active && card.description && <p><T text={card.description}/></p>}
              {product.active && !!product.seasonRouteVersion && <Suspense fallback={null}>
                <PublishedStops version={product.seasonRouteVersion} slug={product.slug}/>
              </Suspense>}
              {inclusions[product.id] && <><h2><T text="Inclusions"/></h2><p><T text={inclusions[product.id]}/></p></>}
              {meeting && product.active && <><h2><T text="Boarding point"/></h2>
                <p><T text={meeting.name}/> <T text={meeting.directions}/></p>
                <ActionCard href={meeting.url} icon="pin" label={<T text={meeting.label}/>}/></>}
            </>}
          </div>
        </article>;
      })}
    </div>
    {!detail && meeting && <section className={styles.plan}>
      <h2><T text="Where do Shkodra city tours start?"/></h2>
      <p><T text={meeting.name}/> <T text={meeting.directions}/></p>
      <p><T text="Check your ticket for the meeting point and departure time. Times are local to Shkodra, Albania."/></p>
      <ActionCard href={meeting.url} icon="pin" label={<T text={meeting.label}/>}/>
    </section>}
    {detail && tours.length > 1 && <section className={styles.plan}>
      <h2><T text="Can I get off and rejoin the tour later?"/></h2>
      <p><T text={detail.tour.path === '/tours/hop-on-hop-off'
        ? 'Yes. On operating days, use your day ticket to reboard at a designated stop. Check the last service before you leave the vehicle.'
        : 'No. The panoramic tour returns with the same group after short photo stops. For a longer visit on your own, check whether the seasonal day ticket is available.'}/></p>
      {tours.filter(({tour})=>tour.path!==href).map(({tour})=>
        <ActionCard key={tour.path} href={tour.path} icon="bus" label={<T text={tour.title}/>}/>)}
    </section>}
    {questions.length > 0 && <section className="p-faq"><h2><T text="Frequently asked questions"/></h2>
      {questions.map(item=><details key={item.id}><summary><T text={item.question}/></summary><p><T text={item.answer}/></p></details>)}
    </section>}
    <section className={styles.plan}>
    <h2><T text="Plan a day in Shkodra"/></h2>
    <p><T text="Start on foot in the historic centre. For a quieter afternoon, head to the lakeside promenade in Shirokë. If you prefer hilltop views, allow extra time for the climb to Rozafa Castle. These are independent visits. Check the current route before planning a connection."/></p>
    <ActionCardGrid>
      <ActionCard href="/explore" icon="compass" label={<T text="Explore Shkodra"/>} subtitle={<T text="Attractions & landmarks"/>}/>
      <ActionCard href="/route" icon="map" label={<T text="Current route and live map"/>}/>
    </ActionCardGrid>
    </section>
    {graph && <script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(graph)}}/>}
  </main>;
}
