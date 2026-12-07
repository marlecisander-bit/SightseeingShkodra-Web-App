import 'server-only';
import {withOperatorService} from '@/modules/identity/operator-service';
import {dashboardDate} from './daily-bookings';
import {summarizeDepartures,unavailableDepartures,activeScheduleOffers,operatingSlots,departureLabels} from './daily-departures';
import type {CalendarDay} from '@/app/admin/operations-calendar';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {StaffContext} from '@/modules/identity/authorization';

export function getDailyDepartures(operatorId:string,now:Date){
 return withOperatorService(operatorId,'departures.manage',async(client,context)=>
  (await readDailyDepartureBoard(client,context,now))?.summary ?? unavailableDepartures());
}

export async function resolveDepartureDay(client: SupabaseClient, context: StaffContext, now: Date, serviceDate?: string) {
 const operator=await client.from('operators').select('timezone').eq('id',context.operatorId).abortSignal(AbortSignal.timeout(5000)).single();
 if(operator.error||!operator.data?.timezone)return null;
 const timezone=operator.data.timezone;
 const today=dashboardDate(now,timezone);
 return {date:serviceDate??today,today,timezone};
}

export async function readDailyDepartureBoard(client:SupabaseClient,context:StaffContext,now:Date,serviceDate?:string,includeClosed=false,
 resolvedDay?: NonNullable<Awaited<ReturnType<typeof resolveDepartureDay>>>){

  try{
   const dayContext=resolvedDay??await resolveDepartureDay(client,context,now,serviceDate);
   if(!dayContext)return null;
   const {date,today,timezone}=dayContext;
   const [schedules,products]=await Promise.all([
    client.from('service_schedules').select('id,product_id',{count:'exact'}).eq('operator_id',context.operatorId).eq('status','active').lte('start_date',date).gte('end_date',date).limit(101).abortSignal(AbortSignal.timeout(5000)),
    client.from('products').select('id,title,active,status,inventory_product_id',{count:'exact'}).eq('operator_id',context.operatorId).eq('type','van_tour').limit(101).abortSignal(AbortSignal.timeout(5000)),
   ]);
   if(schedules.error||schedules.count!==schedules.data?.length||schedules.data.length>100)return null;
   if(products.error||products.count!==products.data?.length||products.data.length>100)return null;
   const enabled=schedules.data.map(schedule=>({schedule,offers:activeScheduleOffers(schedule.product_id,products.data)})).filter(item=>item.offers.length);
   const calendars=await Promise.all(enabled.map(async ({schedule,offers})=>{
    const response=await client.rpc('read_operations_calendar_v1',{p_operator:context.operatorId,p_actor:context.staffProfileId,p_schedule:schedule.id,p_month:date.slice(0,7)+'-01'}).abortSignal(AbortSignal.timeout(5000));
    if(response.error||!Array.isArray(response.data?.days))throw Error('Schedule unavailable');
    return {id:schedule.id,title:offers.map(p=>p.title).join(' / '),days:response.data.days as CalendarDay[]};
   }));
   const localTime=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
   const summary=summarizeDepartures(calendars,date,localTime);
   const departures=calendars.flatMap(calendar=>{
    const day=calendar.days.find(value=>value.date===date);
    if(!day)return [];
    const openSlots=operatingSlots(day);
    return (includeClosed?day.slots:openSlots).map(slot=>{
     const sales=departureLabels({...slot,onlineOpen:openSlots.includes(slot)},date,today,localTime).sales;
     return {
      id:slot.id??calendar.id+'-'+slot.time,
      scheduleId:calendar.id,time:slot.time.slice(0,5),title:calendar.title,booked:slot.booked,
      available:slot.remaining,capacity:slot.capacity,status:slot.status??null,salesClosed:sales==='Sales closed',
     };
    });
   })
    .sort((a,b)=>a.time.localeCompare(b.time)||a.id.localeCompare(b.id));
   return {date,timezone,summary,departures};
  }catch{return null;}
}
