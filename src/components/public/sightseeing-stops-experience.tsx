'use client';
import { PublicAnchor, PublicText, usePublicCopy } from '@/components/public/public-locale';
import Image from 'next/image';
import {StopPortrait} from './stop-portrait';
import {useEffect,useId,useRef,useState} from 'react';
import {sightseeingStops,sightseeingStatus,type StopPlace} from '@/modules/content/sightseeing-stops';
import type {JourneySnapshot} from '@/modules/tracking/journey-contract';
import styles from './sightseeing-stops.module.css';
function VanIcon(){return <svg aria-hidden="true" width="24" height="18" viewBox="0 0 32 24" fill="none"><path d="M3 4h18l7 7v8H3V4Z" fill="currentColor"/><path d="M6 7h6v5H6zm9 0h5l5 5H15Z" fill="white"/><circle cx="9" cy="19" r="4" fill="currentColor" stroke="white" strokeWidth="2"/><circle cx="23" cy="19" r="4" fill="currentColor" stroke="white" strokeWidth="2"/></svg>;}
export function SightseeingStopsExperience({mode,layout='timeline',stops,places,journey,stale=false,onMap,learnLabel='Learn more',mapLabel='View on map'}:{mode:'live'|'discover';layout?:'timeline'|'cards';stops:readonly {id:string;label:string}[];places:readonly StopPlace[];journey?:JourneySnapshot|null;stale?:boolean;onMap?:(id:string)=>void;learnLabel?:string;mapLabel?:string}){
  const publicT = usePublicCopy();
 const [selected,setSelected]=useState('');const [active,setActive]=useState(0);const list=useRef<HTMLOListElement>(null);const detailId=useId();const trigger=useRef<HTMLButtonElement|null>(null);const close=()=>{setSelected('');trigger.current?.focus();};
 const items=sightseeingStops(stops,places,mode==='live'&&!stale?journey:null);const chosen=items.find(s=>s.id===selected);const parked=items.some(s=>s.state==='current');
 // Center once for each authoritative target transition; a heartbeat never resets a swipe.
 const target=mode==='live'?items.find(s=>s.state==='current')?.id||items.find(s=>s.state==='next')?.id:undefined;
 const lastTarget=useRef<string|undefined>(undefined);
 useEffect(()=>{
  if(!target){lastTarget.current=undefined;return;}
  if(lastTarget.current===target)return;
  lastTarget.current=target;
  const rail=list.current;
  const node=rail?.querySelector<HTMLElement>(`[data-stop-id="${CSS.escape(target)}"]`);
  if(rail&&node&&rail.scrollWidth>rail.clientWidth&&(node.offsetLeft<rail.scrollLeft||node.offsetLeft+node.offsetWidth>rail.scrollLeft+rail.clientWidth))rail.scrollTo({left:node.offsetLeft-(rail.clientWidth-node.offsetWidth)/2,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 },[target]);
 const go=(index:number)=>{const node=list.current?.children[index];if(node instanceof HTMLElement){node.scrollIntoView({block:'nearest',inline:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});setActive(index);}};
 return <div className={styles.experience} data-mode={mode} data-layout={layout} data-floating-obstacle>
  {mode==='live'&&<p className={styles.status} role="status"><span><VanIcon/></span>{sightseeingStatus(items,journey,stale)}</p>}
  {!items.length&&<p><PublicText text={"Published stops are temporarily unavailable."}/></p>}
  <ol ref={list} tabIndex={0} aria-label={publicT("Destination stops")} className={styles.stops} onScroll={event=>{if(mode!=='discover')return;const el=event.currentTarget;const children=Array.from(el.children) as HTMLElement[];const nearest=children.reduce((best,node,i)=>Math.abs(node.offsetLeft-el.offsetLeft-el.scrollLeft)<Math.abs(children[best].offsetLeft-el.offsetLeft-el.scrollLeft)?i:best,0);setActive(nearest);}}>{items.map(s=><li key={s.id} data-state={s.state} data-stop-id={s.id}>
   <button className={styles.card} type="button" aria-label={mode==='live'?`Stop ${s.number}: ${s.name}. ${s.state==='current'?'Van here':s.state==='next'?'Next stop':s.state==='departed'?'Departure confirmed':'Upcoming'}. Show details`:undefined} aria-expanded={selected===s.id} aria-controls={detailId} onClick={event=>{trigger.current=event.currentTarget;setSelected(selected===s.id?'':s.id);}}>
    <StopPortrait number={s.number} name={s.name} image={s.place?.image} alt={s.place?.alt} unoptimized={mode!=='live'}>{s.state==='current'&&<span className={styles.van}><VanIcon/><span className={styles.indicatorText}><PublicText text={"Van here"}/></span></span>}</StopPortrait>
    <span className={styles.copy}>{s.place?.text&&<span className={styles.description}>{s.place.text}</span>}{mode==='live'&&s.state!=='upcoming'&&<small className={styles.badge}><PublicText text={s.state==='current'?'Van here':s.state==='next'?`Next stop${!parked&&s.eta?` · ${s.eta}`:''}`:s.state==='departed'?'Departure confirmed':'Stop '+s.number}/></small>}</span>
   </button>{mode==='discover'&&s.place&&<a className={styles.learn} href={s.place.link}>{learnLabel}</a>}
  </li>)}</ol>
  {mode==='discover'&&items.length>1&&<div className={styles.controls} aria-label={publicT("Choose a stop")}><button type="button" aria-label={publicT("Previous stop")} disabled={active===0} onClick={()=>go(active-1)}>{publicT("Previous stop")}</button>{items.map((s,i)=><button key={s.id} type="button" aria-label={`Show stop ${s.number}: ${s.name}`} aria-current={active===i?'true':undefined} onClick={()=>go(i)}><span/></button>)}<button type="button" aria-label={publicT("Next stop")} disabled={active===items.length-1} onClick={()=>go(active+1)}>{publicT("Next stop")}</button></div>}
  <div id={detailId}>{chosen&&<section className={styles.detail} aria-label={`${chosen.name} details`} onKeyDown={event=>{if(event.key==='Escape')close();}}>
   {chosen.place?.image&&<Image src={chosen.place.image} alt={chosen.place.alt||chosen.name} width={400} height={260} unoptimized/>}<div><p className="p-eyebrow"><PublicText text={"Stop "}/>{chosen.number}</p><h3>{chosen.name}</h3><p>{chosen.place?.text||'Destination details are not yet published.'}</p>{mode==='live'&&<p>{chosen.state==='current'?'Van at this stop':chosen.state==='departed'?'Departure confirmed':chosen.state==='next'?`Next stop${!parked&&chosen.eta?` · ${chosen.eta}`:''}`:'No confirmed live status for this stop.'}</p>}<div className={styles.actions}>{chosen.place&&<a className="ss-button" href={chosen.place.link}>{learnLabel}</a>}{mode==='live'?<button className="ss-button" type="button" onClick={()=>onMap?.(chosen.id)}>{mapLabel}</button>:<PublicAnchor className="ss-button" href="/route">{mapLabel}</PublicAnchor>}<button className="ss-button" type="button" onClick={close}><PublicText text={"Close details"}/></button></div></div>
  </section>}</div>
 </div>;
}
