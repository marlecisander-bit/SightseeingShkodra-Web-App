'use client';
import { PublicText, usePublicCopy, usePublicLocale } from '@/components/public/public-locale';
import {useEffect,useId,useRef,useState,useSyncExternalStore} from 'react';
import type {AvailabilityQuote} from '@/modules/booking/contracts';
import styles from './mobile-booking-date.module.css';

function day(date:Date){return date.toISOString().slice(0,10);}
function localToday(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Tirane',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(key=>parts.find(p=>p.type===key)?.value).join('-');}
function useCalendarFormat() {
 const locale=usePublicLocale();
 return (value:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(locale==='en'?'en-GB':locale,{...options,timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
}
type BookingDateProps = {
 value:string;
 onChange:(value:string,checked?:boolean)=>void;
 quote?:AvailabilityQuote;
 checkDate:(date:string,signal:AbortSignal)=>Promise<AvailabilityQuote>;
};

// iOS's native picker can still offer dates outside the HTML input limits.
function usesAppleMobilePicker(){
 return /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
}
const subscribeDevice=()=>()=>{};
export function MobileTicketDate(props:BookingDateProps){
 const useSiteCalendar=useSyncExternalStore(subscribeDevice,usesAppleMobilePicker,()=>false);
 return useSiteCalendar
  ? <MobileBookingDate {...props}/>
  : <NativeMobileBookingDate value={props.value} onChange={props.onChange} minimum={props.quote?.businessDate}/>;
}

export function NativeMobileBookingDate({value,onChange,minimum}:{
 value:string;
 onChange:(date:string)=>void;
 minimum?:string;
}){
  const publicT = usePublicCopy();
 const format=useCalendarFormat();
 const [today,setToday]=useState(localToday);
 const dateLimit=(day:string)=>minimum && minimum>day ? minimum : day;
 function updateMinimum(input:HTMLInputElement){
  const currentDay=localToday();
  input.min=dateLimit(currentDay);
  setToday(currentDay);
 }
 return <label className={`${styles.toggle} ${styles.nativeDate}`}>
  <span><PublicText text={"Date"}/></span>
  <strong aria-hidden="true"><PublicText text={value ? format(value,{weekday:'short',day:'numeric',month:'short',year:'numeric'}) : 'Choose a date'}/></strong>
  <span aria-hidden="true">▾</span>
  <input type="date" aria-label={publicT("Choose booking date")} min={dateLimit(today)} value={value}
   onFocus={event=>updateMinimum(event.currentTarget)}
   onClick={event=>{
    updateMinimum(event.currentTarget);
    try { event.currentTarget.showPicker?.(); } catch { /* The browser can open the input directly. */ }
   }}
   onChange={event=>{
    const input=event.currentTarget;
    updateMinimum(input);
    if(input.validity.valid)onChange(input.value);
    else input.value=value;
   }}/>
 </label>;
}

export function MobileBookingDate({value,onChange,quote,checkDate}:BookingDateProps){
 const format=useCalendarFormat();
 const [expanded,setExpanded]=useState(false);
 const toggle=useRef<HTMLButtonElement>(null);
 const calendarId=useId();
 return <div>
  <button ref={toggle} className={styles.toggle} data-booking-date-toggle type="button" aria-expanded={expanded} aria-controls={calendarId} onClick={()=>setExpanded(open=>!open)}>
   <span><PublicText text={"Date"}/></span><strong><PublicText text={value ? format(value,{weekday:'short',day:'numeric',month:'short',year:'numeric'}) : 'Choose a date'}/></strong><span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
  </button>
  <div id={calendarId} hidden={!expanded}>
   {expanded && <BookingCalendar value={value} quote={quote} checkDate={checkDate} onChange={(date,checked)=>{
    onChange(date,checked);
    setExpanded(false);
    toggle.current?.focus({preventScroll:true});
   }}/>}
  </div>
 </div>;
}

/** Availability is validated before committing a date. */
function BookingCalendar({value,onChange,quote,checkDate}:BookingDateProps){
  const publicT = usePublicCopy();
 const format=useCalendarFormat();
 const [today]=useState(localToday),[month,setMonth]=useState((value||today).slice(0,7));
 const [checking,setChecking]=useState(''),[error,setError]=useState(''),[unavailable,setUnavailable]=useState<string[]>([]);
 const request=useRef<AbortController|null>(null);
 const minimum=quote?.businessDate && quote.businessDate>today ? quote.businessDate : today;
 useEffect(()=>()=>request.current?.abort(),[]);
 useEffect(()=>{const clear=()=>setUnavailable([]),timer=setInterval(clear,30000);window.addEventListener('focus',clear);return()=>{clearInterval(timer);window.removeEventListener('focus',clear);};},[]);
 function moveMonth(amount:number){request.current?.abort();setChecking('');setError('');setUnavailable([]);const date=new Date(month+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+amount);setMonth(day(date).slice(0,7));}
 async function choose(date:string){
  if(date<minimum || checking===date)return;
  request.current?.abort();const controller=new AbortController();request.current=controller;setChecking(date);setError('');
  try{const next=await checkDate(date,controller.signal);if(controller.signal.aborted)return;
   if(!next.departures.some(d=>d.available)){setUnavailable(old=>old.includes(date)?old:[...old,date]);setError('No departures available. Choose another date.');return;}
   onChange(date,true);
  }catch(error){if(!controller.signal.aborted)setError(error instanceof Error?error.message:'Availability is temporarily unavailable. Please retry.');}finally{if(!controller.signal.aborted)setChecking('');}
 }
 const count=new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate(),blank=(new Date(month+'-01T12:00:00Z').getUTCDay()+6)%7,total=Math.ceil((blank+count)/7)*7;
 return <section className={styles.root} aria-label={publicT("Booking calendar")}>
  <div className={styles.month}><strong aria-live="polite">{format(month+'-01',{month:'long',year:'numeric'})}</strong><div><button type="button" aria-label={publicT("Previous month")} disabled={month<=minimum.slice(0,7)} onClick={()=>moveMonth(-1)}>‹</button><button type="button" aria-label={publicT("Next month")} onClick={()=>moveMonth(1)}>›</button></div></div>
  <div className={styles.weekdays} aria-hidden="true">{Array.from({length:7},(_,i)=>format(`2026-01-${String(5+i).padStart(2,'0')}`,{weekday:'short'})).map((day,i)=><span key={i}>{day}</span>)}</div>
  <div className={styles.days} role="group" aria-label={publicT("Choose booking date")}>{Array.from({length:total},(_,i)=>{const number=i-blank+1,dateObject=new Date(month+'-01T12:00:00Z');dateObject.setUTCDate(number);const date=day(dateObject),outside=date.slice(0,7)!==month,disabled=outside||date<minimum||unavailable.includes(date)||(quote?.date===date&&!quote.departures.some(d=>d.available));return <button type="button" key={date} disabled={disabled||checking===date} aria-pressed={date===value} aria-busy={checking===date} aria-label={`${publicT(disabled?'Unavailable':'Check availability')}: ${format(date,{day:'numeric',month:'long',year:'numeric'})}`} onClick={()=>void choose(date)}>{dateObject.getUTCDate()}</button>;})}</div>
  {(checking||error)&&<p role="status" aria-live="polite"><PublicText text={checking?'Checking availability…':error}/></p>}
 </section>;
}
