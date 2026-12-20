import 'server-only';
import {redirect} from 'next/navigation';
import {requirePermission} from '@/modules/identity/require-permission';
import {AuthorizationError} from '@/modules/identity/authorization';
import {adminSections} from '@/modules/identity/admin-navigation';
import {safeAdminReturn} from '@/modules/notifications/contracts';
export type SectionSearch={route?:string;departure?:string;q?:string;status?:string;page?:string;mapVersion?:string;editDraft?:string;result?:string;product?:string;tab?:string;create?:string;fromBookings?:string;view?:string;history?:string;date?:string;email?:string;requestId?:string;booking?:string;delivery?:string;recipient?:string;schedule?:string;time?:string;walkIn?:string};
export type SectionProps={params:Promise<{operatorId:string}>;searchParams:Promise<SectionSearch>};
export async function sectionAccess(section:string,props:SectionProps){
 const {operatorId}=await props.params;const selected=adminSections.find(item=>item.slug===section)!;
 try{return await requirePermission(operatorId,selected.permission);}
 catch(error){
  if(error instanceof AuthorizationError){
   const search=await props.searchParams;const query=new URLSearchParams();
   if(section==='live-map'&&search.mapVersion&&/^[1-9]\d*$/.test(search.mapVersion)){query.set('mapVersion',search.mapVersion);if(search.editDraft==='1')query.set('editDraft','1');}
   if(section==='live-map'&&!search.mapVersion){
    if(search.view)query.set('view',search.view);
    if(search.route)query.set('route',search.route);
   }
   if(section==='products'){if(search.product)query.set('product',search.product);if(search.tab)query.set('tab',search.tab);if(search.tab==='schedule'){if(search.date)query.set('date',search.date);if(search.schedule)query.set('schedule',search.schedule);}}
   if(section==='bookings'&&search.booking)query.set('booking',search.booking);
   if(['bookings','departures'].includes(section)&&search.date)query.set('date',search.date);
   if(section==='departures'&&search.fromBookings!=='1')for(const key of ['view','schedule','time','walkIn','departure','product'] as const)if(search[key])query.set(key,search[key]);
   if(section==='bookings'&&search.create==='1')query.set('create','1');
   // A sign-in round trip must not drop the safe Bookings handoff into legacy dated preparation.
   const returnSection=section==='departures'&&search.fromBookings==='1'?'bookings':section;
   const next=safeAdminReturn(`/admin/${operatorId}/${returnSection}${query.size?'?'+query:''}`);
   if(section==='live-map'&&error.code==='UNAUTHENTICATED')redirect('/auth/sign-in?next='+encodeURIComponent(next));
   redirect(`/auth/sign-in?next=${encodeURIComponent(next)}&error=${error.code==='UNAUTHENTICATED'?'signin':error.code==='FORBIDDEN'?'access':'unavailable'}`);
  }throw error;
 }
}
