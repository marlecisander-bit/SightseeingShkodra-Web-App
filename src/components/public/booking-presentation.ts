import { formatPublicCopy, publicCopy } from '@/modules/content/public-locales/copy';
import type { PublicLocale } from '@/modules/content/public-locales/routing';
import { passengerLabels, type PassengerKey } from "@/modules/booking/passengers";

/** Formatting only: amounts are authoritative minor-unit values, never recalculated here. */
export function bookingMoney(value:number,currency:string,discovery=false,locale:PublicLocale="en") {
  return new Intl.NumberFormat(locale==="en"?"en-IE":locale,{style:"currency",currency,...(discovery&&value%100===0?{minimumFractionDigits:0,maximumFractionDigits:0}:{})}).format(value/100);
}
export function passengerCaption(key:PassengerKey,quantity:number,locale:PublicLocale="en") {
  return quantity+" "+publicCopy(locale,quantity===1?{adult:"Adult",child:"Child",infant:"Infant"}[key]:passengerLabels[key]);
}
export function bookingCutoff(value:string,locale:PublicLocale="en") {
  const date=new Date(value);
  return Number.isNaN(date.getTime())?undefined:new Intl.DateTimeFormat(locale==="en"?"en-GB":locale,{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Tirane"}).format(date);
}

/** Minimum among already supplied, date-scoped authoritative quotes. */
export function lowestQuotedFare(amounts:readonly number[]) {
 const valid=amounts.filter(value=>Number.isFinite(value)&&value>=0);
 const minimum=valid.length?Math.min(...valid):undefined;
 return minimum;
}

export function bookingDate(value:string,compact=false,locale:PublicLocale="en") {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return publicCopy(locale,"Choose a date");
 const date=new Date(value+"T12:00:00Z");
 return Number.isNaN(date.getTime())?publicCopy(locale,"Choose a date"):new Intl.DateTimeFormat(locale==="en"?"en-GB":locale,compact?{day:"numeric",month:"short",timeZone:"UTC"}:{weekday:"short",day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(date);
}

// Scarcity affects wording only; remaining and availability are supplied by the engine.
export const scarcityThreshold=2;
export function availabilityLabel({remaining,available}:{remaining:number;available:boolean},locale:PublicLocale="en") {
 if(!Number.isFinite(remaining))return publicCopy(locale,"Unavailable");
 if(remaining<=0)return publicCopy(locale,"Sold out");
 if(!available)return publicCopy(locale,"Not enough seats");
 return remaining<=scarcityThreshold?formatPublicCopy(locale,"Only {count} left",{count:remaining}):publicCopy(locale,"Available");
}

/** Only explicitly mapped tourist messages may reach management error feedback. */
export function safeBookingFeedback(error:unknown,messages:Record<string,string>) {
 return error instanceof Error&&Object.values(messages).includes(error.message)?error.message:messages.UNAVAILABLE;
}
