import { PublicAnchor, PublicText } from '@/components/public/public-locale';
import { bookYourDay } from '@/modules/content/website-schema';
import {availabilityPresentation} from '@/modules/booking/product-availability';
import type {BookableProduct} from '@/modules/booking/products';
import type {MeetingPoint} from '@/modules/booking/meeting-point';
import {seasonalActive} from '@/modules/content/seasonal-announcement';
import {safeJsonLd,seoConfig} from '@/modules/content/seo';
import styles from './tour-summary.module.css';
export function TourSummary({products,content,meeting,inclusions}:{products:BookableProduct[];content:Record<string,string>;meeting:MeetingPoint|null;inclusions:Record<string,string>}) {
 const visible=products.filter(p=>p.card?.enabled);
 if(!visible.length)return null;
 const winter=!products.some(product=>product.seasonRouteVersion)&&seasonalActive(content),origin=seoConfig().origin;
 const daily=visible.find(product=>/daily ticket/i.test(product.title));
 return <details className={styles.summary}><summary id="tour-information"><PublicText text={"Tour and boarding details"}/></summary>
 <div className={styles.grid}>{visible.map(product=>{
 const panorama=product.id==='7d7257f2-ee83-43cf-85bf-5dba3bbf5196';
 const stops=panorama&&winter?content['seasonal.stops'].split('\n').filter(Boolean):[];
 const description=product.card?.description??'';
 const url=origin?origin+'/book#tour-'+product.id:null;
 return <article key={product.id} id={'tour-'+product.id}>{product.id===daily?.id&&<span id="daily-ticket"/>}<h3><PublicText text={product.title}/></h3><p><PublicText text={description}/></p>
 {panorama&&winter&&<><p><PublicText text={"Approximately two hours, with departures at "}/><PublicText text={content['seasonal.departures']}/><PublicText text={". Each photo stop lasts 15 minutes."}/></p><h4><PublicText text={"Photo stops"}/></h4><ul>{stops.map(stop=><li key={stop}><PublicText text={stop}/></li>)}</ul><p><PublicText text={"This panorama-tour ticket covers your selected tour. It is separate from the hop-on hop-off Daily Ticket."}/></p></>}
 {product.mode==='whole_day'||/daily ticket/i.test(product.title)?<p><PublicText text={"The hop-on hop-off Daily Ticket is valid on the selected operating day, during that day’s operating hours. It is not valid for 24 hours. "}/>{product.active===false&&<PublicText text={availabilityPresentation({...product,mode:'whole_day'}).reopening}/>}</p>:null}
 {inclusions[product.id]&&<><h4><PublicText text={"Inclusions"}/></h4><p className={styles.copy}><PublicText text={inclusions[product.id]}/></p></>}
 {meeting&&<><h4><PublicText text={"Boarding point"}/></h4><p><PublicText text={meeting.name}/>{meeting.directions&&<> — <PublicText text={meeting.directions}/></>}</p><a href={meeting.url}><PublicText text={meeting.label}/></a></>}
 <p><PublicText text={"Check your selected date for operating departures, current prices and available seats. Your confirmation contains the exact meeting details."}/></p>
 {product.active===false?<p><PublicText text={product.unavailableMessage||'Temporarily unavailable'}/></p>:<PublicAnchor href={'/book?productId='+product.id}><PublicText text={bookYourDay}/></PublicAnchor>}
 {url&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd({'@context':'https://schema.org','@type':'TouristTrip','@id':url,url,name:product.title,description,provider:{'@id':origin+'/#organization'},...(stops.length?{itinerary:{'@type':'ItemList',itemListElement:stops.map((name,index)=>({'@type':'ListItem',position:index+1,name}))}}:{})})}}/>}
 </article>;
 })}</div></details>;
}
