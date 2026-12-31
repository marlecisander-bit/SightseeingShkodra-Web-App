"use client";

import { PublicText, usePublicCopy, usePublicLocale } from '@/components/public/public-locale';
import { useEffect, useRef, useState, Children, isValidElement, cloneElement, type ReactNode, type ReactElement } from "react";
import { createPortal } from "react-dom";
import {MeetingPointSummary} from "./meeting-point-summary";
import type {MeetingPoint} from "@/modules/booking/meeting-point";
import type { AvailabilityQuote } from "@/modules/booking/contracts";
import { ageLabel, passengerKeys, passengerLabels, type PassengerCategories, type PassengerCounts } from "@/modules/booking/passengers";
import { bookingMoney as displayMoney, passengerCaption, bookingDate, availabilityLabel } from "./booking-presentation";
import type { PassengerSnapshot } from "@/modules/booking/passengers";
import styles from "./booking-controls.module.css";

export function BookingProgress({step,complete=false,dedicated=false}:{step:number;complete?:boolean;dedicated?:boolean}) {
  const publicT = usePublicCopy();
  return <ol className="p-progress" aria-label={publicT("Booking progress")}>{(dedicated?["Choose seats","Contact & review","Ticket"]:["When","Who","Review"]).map((label,index)=>{
    const done=complete||index+1<step;
    return <li key={label} data-complete={done} aria-current={!complete&&index+1===step?"step":undefined}><span aria-hidden="true">{done?"\u2713":index+1}</span><PublicText text={label}/><small className="p-screen-reader-only"><PublicText text=<PublicText text={done?" completed":index+1===step?" current step":" upcoming"}/>/></small></li>;
  })}</ol>;
}

export function BookingPriceIndicator({amount,date,total=false,currency="EUR",ticketLabel="Daily ticket"}:{ticketLabel?:string;amount?:number;date?:string;total?:boolean;currency?:string}) {
  const locale = usePublicLocale();
  amount=amount!==undefined&&Number.isSafeInteger(amount)&&amount>=0?amount:undefined;
  return <p className="p-booking-price"><strong><PublicText text={amount===undefined?"Check availability":<><span className="p-price-prefix"><PublicText text={total?"Total":"From"}/></span>{` ${displayMoney(amount,currency,!total,locale)}`}</>}/></strong>{amount!==undefined&&!total&&<small><PublicText text={"Per adult · "}/><PublicText text={ticketLabel}/>{date&&<span className="p-price-date">{` · ${bookingDate(date,false,locale)}`}</span>}</small>}</p>;
}

export function BookingDateSelector({value,onChange}:{value:string;onChange:(value:string)=>void}) {
  const publicT = usePublicCopy();
  const update=(next:string)=>{if(next!==value)onChange(next);};
  return <label className={styles.date}><span><PublicText text={"Select date"}/></span><input aria-label={publicT("Your date")} type="date" value={value} onClick={event=>{
    // Keep native keyboard editing and the calendar icon as the fallback.
    try { event.currentTarget.showPicker?.(); } catch { /* Unsupported or restricted browser context. */ }
  }} onChange={event=>update(event.target.value)} onInput={event=>update(event.currentTarget.value)} onBlur={event=>update(event.currentTarget.value)} /></label>;
}

/** Controlled presentation only; callers retain their existing selection and limits. */
export function PassengerSelector({counts,categories,onChange,canRemove,canAdd,showPrices=false,showLegend=true,priceLines,currency="EUR"}:{showPrices?:boolean;showLegend?:boolean;priceLines?:PassengerSnapshot["lines"];currency?:string;counts:PassengerCounts;categories?:PassengerCategories;onChange:(key:keyof PassengerCounts,value:number)=>void;canRemove:(key:keyof PassengerCounts)=>boolean;canAdd:(key:keyof PassengerCounts)=>boolean}) {
  const publicT = usePublicCopy();
  const locale = usePublicLocale();
  return <fieldset className={styles.passengers}><legend className={showLegend ? undefined : "p-screen-reader-only"}><PublicText text={"Passengers"}/></legend>{passengerKeys.map(key=><div className={styles.passenger} key={key}><span>{publicT(passengerLabels[key])}{showPrices&&<small data-passenger-unit-price>{(()=>{const price=priceLines?.find(l=>l.category===key)?.unitPrice??categories?.[key].price;return price==null?publicT("Check price"):price===0?publicT("Free"):displayMoney(price,currency,false,locale);})()}</small>}<small>{categories?locale==='en'?ageLabel(categories[key]):publicT(categories[key].max===null?'Age {min}+':'Ages {min}–{max}',{min:categories[key].min,max:categories[key].max??''}):''}{key==="infant"?`${categories?" · ":""}${publicT("No seat required")}`:""}</small></span><div className={styles.counter} role="group" aria-label={publicT(passengerLabels[key])}><button type="button" disabled={!canRemove(key)} aria-label={publicT(`Remove one ${key}`)} onClick={()=>onChange(key,counts[key]-1)}>−</button><output aria-live="polite">{counts[key]}</output><button type="button" disabled={!canAdd(key)} aria-label={publicT(`Add one ${key}`)} onClick={()=>onChange(key,counts[key]+1)}>+</button></div></div>)}</fieldset>;
}

export function DepartureSelector({departures,value,onChange,loading=false,showPrices=false,showLocalTime=false,currency="EUR"}:{showPrices?:boolean;showLocalTime?:boolean;currency?:string;departures:AvailabilityQuote["departures"];value:string;onChange:(value:string)=>void;loading?:boolean}) {
  const locale = usePublicLocale();
  return <fieldset data-booking-departures className={styles.departures} aria-busy={loading}><legend><PublicText text={showLocalTime ? "Departure time · Shkodra" : showPrices ? "Departure time" : "Choose departure"}/></legend><div className={styles.grid}>{departures.map(departure=><button type="button" key={departure.id} disabled={loading||!departure.available} aria-pressed={value===departure.id&&departure.available} onClick={()=>onChange(departure.id)}><strong>{departure.startTime.slice(0,5)}{value===departure.id&&departure.available&&<span aria-hidden="true"> ✓</span>}</strong>{showPrices&&departure.passengerQuote&&<span data-departure-price>{displayMoney(departure.passengerQuote.total,currency,false,locale)}</span>}<span>{availabilityLabel(departure,locale)}</span></button>)}</div></fieldset>;
}

export function BookingSummary({date,time,counts,total,currency="EUR",experience,meetingPoint,compact=false}:{compact?:boolean;experience?:string;meetingPoint?:MeetingPoint|null;date:string;time?:string;counts:PassengerCounts;total?:number;currency?:string}) {
  const locale = usePublicLocale();
  const publicT = usePublicCopy();
  return <aside className={styles.summary} aria-label={publicT("Your booking")}><h3><PublicText text={"Your booking"}/></h3>{experience&&<p className="p-booking-summary-product"><PublicText text={experience}/></p>}<dl><div><dt><PublicText text={"Date"}/></dt><dd>{bookingDate(date,false,locale)}</dd></div><div><dt><PublicText text={"Departure"}/></dt><dd>{time?.slice(0,5)||(compact?"—":publicT("Choose a departure"))}</dd></div><div><dt><PublicText text={"Passengers"}/></dt><dd>{passengerKeys.filter(key=>counts[key]>0).map(key=><span key={key}>{passengerCaption(key,counts[key],locale)}{key==="infant"?<PublicText text=" · No seat required"/>:null}</span>)}</dd></div>{!compact && <div><dt><PublicText text={"Total"}/></dt><dd><PublicText text={total===undefined?"Choose your departure":displayMoney(total,currency,false,locale)}/></dd></div>}</dl>{!compact && <p><PublicText text={"Times shown in local Shkodra time."}/></p>}{meetingPoint&&<MeetingPointSummary value={meetingPoint}/>}</aside>;
}

export function CancelBookingDialog({date,time,reference,busy,error,onKeep,onConfirm}:{date:string;time:string;reference:string;busy:boolean;error:string;onKeep:()=>void;onConfirm:()=>void}) {
  const locale = usePublicLocale();
  const dialog=useRef<HTMLDialogElement>(null);
  const keep=useRef<HTMLButtonElement>(null);
  useEffect(()=>{const node=dialog.current;node?.showModal();keep.current?.focus();return()=>node?.close();},[]);
  return <dialog ref={dialog} className={styles.cancel} aria-labelledby="cancel-booking-title" onCancel={event=>{event.preventDefault();if(!busy)onKeep();}}><h2 id="cancel-booking-title"><PublicText text={"Cancel this booking?"}/></h2><p><strong>{reference}</strong></p><p>{bookingDate(date,false,locale)} · {time.slice(0,5)}</p><p><PublicText text={"This booking will be cancelled and your seats released. This cannot be undone."}/></p>{error&&<p role="alert">{error}</p>}<div><button ref={keep} type="button" className="p-button p-button-booking" disabled={busy} onClick={onKeep}><PublicText text={"Keep booking"}/></button><button type="button" className="p-button" disabled={busy} onClick={onConfirm}><PublicText text={busy?"Cancelling…":"Confirm cancellation"}/></button></div></dialog>;
}

export function BookingPriceBreakdown({snapshot,showTotal=true}:{snapshot:PassengerSnapshot;showTotal?:boolean}) {
  const locale = usePublicLocale();
  const publicT = usePublicCopy();
  return <dl className={styles.breakdown} aria-label={publicT("Ticket prices")}>{snapshot.lines.filter(line=>line.quantity>0).map(line=><div key={line.category}><dt>{passengerCaption(line.category,line.quantity,locale)}{line.offer?.label&&<small>{line.offer.label}</small>}</dt><dd><PublicText text={line.category==="infant"&&line.total===0?"Free":displayMoney(line.total,snapshot.currency,false,locale)}/></dd></div>)}{showTotal && <div><dt><PublicText text={"Total"}/></dt><dd>{displayMoney(snapshot.total,snapshot.currency,false,locale)}</dd></div>}</dl>;
}

export function BookingAction({total,currency,children,form,selectionLabel,compact=false}:{compact?:boolean;total?:number;currency:string;children:ReactNode;form?:string;selectionLabel?:string}) {
  const locale = usePublicLocale();
 const anchor = useRef<HTMLSpanElement>(null);
 const [target, setTarget] = useState<Element | null>(null);
 useEffect(() => {
   setTarget(anchor.current?.closest("dialog")?.querySelector("[data-booking-footer]") ?? anchor.current?.closest(".p-book-page")?.querySelector("[data-booking-page-footer]") ?? null);
 }, []);
 const action = <div className="p-booking-action" data-ticket-action={compact || undefined}><div className="p-action-total" aria-live="polite">{(compact || total!==undefined)&&<><span><PublicText text={selectionLabel || "Total"}/></span><strong>{total===undefined ? "—" : displayMoney(total,currency,false,locale)}</strong></>}</div>{Children.map(children, child => isValidElement(child) ? cloneElement(child as ReactElement<{form?:string}>, {form}) : child)}</div>;
 return <><span ref={anchor} hidden/>{target ? createPortal(action, target) : action}</>;
}
