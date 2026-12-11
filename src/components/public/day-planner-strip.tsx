'use client';
import { PublicText, usePublicCopy } from '@/components/public/public-locale';
import { bookYourDay } from '@/modules/content/website-schema';
import {createPortal} from 'react-dom';
import { PublicBookingLink as Link } from "./booking";
import { useEffect, useState, useRef, useId, useSyncExternalStore, type ReactNode } from 'react';
import { plannerClock, plannerSummary, type DayPlannerData } from '@/modules/content/day-planner';

// The server-rendered hero target is stable for this page's lifetime. Hydration
// attaches a second presentation to the same clock/data owner, without polling twice.
const subscribeHeroTarget=()=>()=>{};
export function DayPlannerStrip({initial, compact=false, service=false, showSchedule=true, showLive=true, heroSummaryTarget}:{initial?:DayPlannerData;compact?:boolean;service?:boolean;showSchedule?:boolean;showLive?:boolean;heroSummaryTarget?:string}) {
  const publicT = usePublicCopy();
 const heroTarget=useSyncExternalStore(subscribeHeroTarget,()=>heroSummaryTarget?document.getElementById(heroSummaryTarget):null,()=>null);
 const [data,setData]=useState<DayPlannerData|null>(initial??null),[failed,setFailed]=useState(false),[now,setNow]=useState(()=>new Date());
 const day=plannerClock(now).date;
 useEffect(()=>{const id=setInterval(()=>setNow(new Date()),30000);return()=>clearInterval(id);},[]);
 useEffect(()=>{
  const controller=new AbortController();let pending=false;
  async function refresh(){if(pending||document.visibilityState==='hidden')return;pending=true;try{const r=await fetch('/api/public/day-planner',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});if(!r.ok)throw Error();const value=await r.json();if(!controller.signal.aborted){setData(value);setFailed(false);}}catch{if(!controller.signal.aborted){setData(null);setFailed(true);}}finally{pending=false;}}
  if(initial?.date!==day)void refresh();
  const timer=setInterval(()=>void refresh(),60000);
  const visible=()=>{if(document.visibilityState==='visible')void refresh();};
  document.addEventListener('visibilitychange',visible);
  return()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[day,initial]);
 const summary=data?plannerSummary(data,now):null;
 if(service) return <><div className="p-home-service-summary">
  {showSchedule && <div><strong role="status">{summary?.status??(failed?'Schedule temporarily unavailable':'Checking today\u2019s service\u2026')}</strong>{!!summary?.upcoming?.length && <p>{summary.upcoming.join(' \u00b7 ')}</p>}<small><PublicText text={"Scheduled departures · Local Shkodra time. Check availability when booking."}/></small></div>}
  {showLive && <p role="status"><PublicText text={"Open the live map for the current van status."}/></p>}
 </div>{showSchedule && heroTarget && createPortal(<span>{summary?.upcoming?.length?`Next departure ${summary.upcoming[0]}`:summary?.status??'Check today’s schedule'}</span>,heroTarget)}</>;
 return <div className={`p-facts p-day-planner${compact?" p-day-planner-compact":""}`} aria-label={publicT("Plan your day")}>
  <Link href="/book"><span><PublicText text={"01 / HOP ON"}/></span><strong><PublicText text={bookYourDay}/></strong>{summary?.price!=null&&<small>{`From ${new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(summary.price/100)} per adult`}</small>}<small>{data?.title??'Daily ticket'}</small></Link>
  {!compact&&<PlannerPanel title={publicT("Route & stops")} label={<><span><PublicText text={"02 / EXPLORE"}/></span><strong>{data?.stops?`${data.stops.length} stops around Shkodra`:data||failed?'Explore route':'Loading route…'}</strong><small><PublicText text={"View route & stops"}/></small></>}><ol>{data?.stops?.map(s=><li key={s.id}><PublicText text={s.label}/></li>)}</ol><Link href="/route"><PublicText text={"Open live map"}/></Link></PlannerPanel>}
  <PlannerPanel title={publicT("Today’s departures")} label={<><span><PublicText text={"03 / HOP BACK ON"}/></span><strong>{summary?.status??(failed?'Schedule temporarily unavailable':'Checking today’s service…')}</strong><small>{summary?.upcoming?.join(' · ')}</small><small><PublicText text={"Times shown in local Shkodra time."}/></small></>}>{data?.times?.length?<ul>{data.times.map(t=><li key={t}>{t} — {t<=plannerClock(now).time?'Scheduled earlier':t===summary?.upcoming?.[0]?'Next':'Upcoming'}</li>)}</ul>:<p>{summary?.status??'Schedule unavailable'}</p>}<Link href="/book"><PublicText text={bookYourDay}/></Link></PlannerPanel>
  {!compact&&<Link href="/route"><span><PublicText text={"ALWAYS CLOSE BY"}/></span><strong><PublicText text={"View live van status"}/></strong><small><PublicText text={"Open live map for the current van status"}/></small></Link>}
 </div>;
}

function PlannerPanel({title,label,children}:{title:string;label:ReactNode;children:ReactNode}) {
 const dialog=useRef<HTMLDialogElement>(null),id=useId();const [open,setOpen]=useState(false);
 return <div><button className="p-planner-trigger" type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls={id} onClick={()=>{dialog.current?.showModal();setOpen(true);}}><PublicText text={label}/></button><dialog className="p-planner-dialog" id={id} ref={dialog} aria-label={title} onClose={()=>setOpen(false)}><h2><PublicText text={title}/></h2>{children}<form method="dialog"><button className="ss-button" autoFocus><PublicText text={"Close"}/></button></form></dialog></div>;
}
