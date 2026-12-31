'use client';
import { PublicDate, PublicText, usePublicCopy } from '@/components/public/public-locale';
import Image from 'next/image';
import { useId, useRef, useState } from 'react';
import type { GuestReview, ReviewSelection } from '@/modules/content/reviews';
import { ExpandableText } from './expandable-text';
import styles from './guest-reviews.module.css';
import { ActionCard, ActionCardGrid } from './action-card';
function publicReviewLink(value:string) {
 try {
  const url=new URL(value);
  if(url.hostname==='www.google.com' && url.pathname==='/search'){
   for(const key of ['authuser','ved','mat']) url.searchParams.delete(key);
   return url.href;
  }
 } catch { return value; }
 return value;
}

export function ReviewCard({review:r,label="View original"}:{review:GuestReview;label?:string}) {
 return <article className={styles.card} lang={r.language??undefined}>
  <p className={styles.stars} ><span className={styles.srOnly}>{r.rating}<PublicText text={" out of 5 stars"}/></span><span aria-hidden="true">{'\u2605'.repeat(r.rating)}{'\u2606'.repeat(5-r.rating)}</span></p>
  <ExpandableText text={r.body} as="blockquote" className={styles.quote}/>
  <div className={styles.author}>{r.avatar_url&&<Image unoptimized src={r.avatar_url} alt="" width={40} height={40} loading="lazy"/>}<strong>{r.author}</strong></div>
  <p className={styles.source}>{r.source}{r.review_date&&<> | <time dateTime={r.review_date}><PublicDate value={r.review_date+"T12:00:00Z"} options={{dateStyle:"medium",timeZone:"UTC"}}/></time></>}</p>
  {r.original_url&&<a href={publicReviewLink(r.original_url)} target="_blank" rel="noopener noreferrer" className={styles.original}><PublicText text={label}/><span className={styles.srOnly}><PublicText text={"(opens in a new tab)"}/></span></a>}
 </article>;
}
export function GuestReviews({selection,labels={},eyebrow='LOVED BY OUR GUESTS',title='Your stories belong here.',subtitle='Real experiences from people who explored Shkodra with us.'}:{labels?:Record<string,string>;selection:ReviewSelection;eyebrow?:string;title?:string;subtitle?:string}) {
  const publicT = usePublicCopy();
 const rail=useRef<HTMLDivElement>(null),railId=useId(),[active,setActive]=useState(0);
 if(!selection.reviews.length)return null;
 return <section className={`${styles.section} p-section`} aria-label={publicT("Guest reviews")}><div className="p-container">
 <p className="p-eyebrow"><PublicText text={eyebrow}/></p><h2><PublicText text={title}/></h2>{subtitle&&<p><PublicText text={subtitle}/></p>}<p className={styles.curated}><PublicText text={"Reviews may describe different tours and seasons. Check the current itinerary before booking."}/></p>
 <div className={styles.rail} ref={rail} id={railId} tabIndex={0} role="region" aria-label={publicT("Browse guest reviews")} onScroll={()=>{const el=rail.current;if(el){const cards=Array.from(el.children) as HTMLElement[];let closest=0;cards.forEach((card,i)=>{if(Math.abs(card.offsetLeft-el.scrollLeft)<Math.abs(cards[closest].offsetLeft-el.scrollLeft))closest=i;});setActive(closest);}}}>
 {selection.reviews.map(r=><ReviewCard key={r.id} review={r} label={labels["labels.originalReview"]}/>)}</div>
 <div className={styles.dots} role="group" aria-label={publicT("Choose review")}>{selection.reviews.map((r,i)=><button key={r.id} type="button" aria-controls={railId} aria-label={`Show reviews starting at ${i+1}`} aria-pressed={active===i} onClick={()=>{const el=rail.current,card=el?.children[i] as HTMLElement|undefined;if(el&&card)el.scrollTo({left:card.offsetLeft,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}}><span/></button>)}</div>
 <ActionCardGrid>{selection.settings.google_reviews_url&&<ActionCard href={publicReviewLink(selection.settings.google_reviews_url)} icon="star" target="_blank" rel="noopener noreferrer" label={<PublicText text={labels["labels.reviews"]??"See all reviews on Google Maps"}/>}/>}
 {selection.settings.leave_review_url&&<ActionCard href={publicReviewLink(selection.settings.leave_review_url)} icon="star" target="_blank" rel="noopener noreferrer" label={<PublicText text={labels["labels.leaveReview"]??"Leave a review"}/>}/>}</ActionCardGrid>
 </div></section>;
}
