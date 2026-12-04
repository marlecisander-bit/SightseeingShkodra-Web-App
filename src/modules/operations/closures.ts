import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {StaffContext} from '@/modules/identity/authorization';
import {dashboardDate} from '@/modules/dashboard/daily-bookings';
import {activeScheduleOffers} from '@/modules/dashboard/daily-departures';
import type {CalendarDay, Settings} from '@/app/admin/operations-calendar';
import type {ScheduleTime} from '@/app/admin/schedule-editor';

type ClosureDay = Omit<CalendarDay, 'exception'> & {
 exception: (NonNullable<CalendarDay['exception']> & {departure_times?: ScheduleTime[]}) | null;
};

type ClosureChange = {date: string; schedule: string; stamp: string; time?: string; closed: boolean; confirmed: boolean};

async function readSchedules(client: SupabaseClient, context: StaffContext, from: string, to: string, scheduleId?: string) {
 const operatorId=context.operatorId;
 const schedulesQuery=client.from('service_schedules').select('id,product_id,updated_at,weekdays,departure_times,start_date,end_date',{count:'exact'})
  .eq('operator_id',operatorId).eq('status','active').lte('start_date',to).gte('end_date',from).limit(101);
 const [schedules,products]=await Promise.all([
  scheduleId?schedulesQuery.eq('id',scheduleId):schedulesQuery,
  client.from('products').select('id,title,active,status,inventory_product_id',{count:'exact'}).eq('operator_id',operatorId).eq('type','van_tour').limit(101),
 ]);
 if(schedules.error||products.error||schedules.count!==schedules.data.length||products.count!==products.data.length||
  schedules.data.length>100||products.data.length>100)throw Error('Operations schedule unavailable');
 const entries=await Promise.all(schedules.data.map(async schedule=>{
  const offers=activeScheduleOffers(schedule.product_id,products.data);
  if(!offers.length)return null;
  const calendar=await client.rpc('read_operations_calendar_v1',{
   p_operator:operatorId,p_actor:context.staffProfileId,p_schedule:schedule.id,p_month:from.slice(0,7)+'-01',
  }).abortSignal(AbortSignal.timeout(5000));
  if(calendar.error||!Array.isArray(calendar.data?.days))throw Error('Operations schedule unavailable');
  return {...schedule,title:offers.map(offer=>offer.title).join(' / '),days:calendar.data.days as ClosureDay[]};
 }));
 return entries.filter(entry=>entry!==null);
}

function closureForDay(schedule: Awaited<ReturnType<typeof readSchedules>>[number], day: ClosureDay) {
 const weekday=new Date(day.date+'T12:00:00Z').getUTCDay()||7;
 if(day.date<schedule.start_date||day.date>schedule.end_date||
  (!day.exception&&!day.range&&!schedule.weekdays.includes(weekday)))return null;
 const closed=day.exception?.closed??day.range?.closed??false;
 const slots=(schedule.departure_times as ScheduleTime[]).map(({time})=>({
  time,closed:day.exception?.calendar_settings.departures?.[time]?.closed??day.range?.departures?.[time]?.closed??false,
 }));
 return {id:schedule.id,title:schedule.title,stamp:schedule.updated_at,closed,slots,day};
}

export async function readClosureCalendar(client: SupabaseClient, context: StaffContext, date: string, scheduleId?: string) {
 const operator=await client.from('operators').select('timezone').eq('id',context.operatorId).single();
 if(operator.error)throw Error('Operations schedule unavailable');
 const editable=date>=dashboardDate(new Date(),operator.data.timezone);
 if(!editable)return {editable,schedules:[]};
 const schedules=await readSchedules(client,context,date,date,scheduleId);
 return {editable,schedules:schedules.flatMap(schedule=>{
  const day=schedule.days.find(entry=>entry.date===date);
  if(!day)throw Error('Operations schedule unavailable');
  const closure=closureForDay(schedule,day);
  return closure?[closure]:[];
 })};
}

export async function readMonthClosures(client: SupabaseClient, context: StaffContext, from: string) {
 const end=new Date(from+'T12:00:00Z');
 end.setUTCMonth(end.getUTCMonth()+1,0);
 const schedules=await readSchedules(client,context,from,end.toISOString().slice(0,10));
 const counts=new Map<string,{open:number;closed:number}>();
 for(const schedule of schedules)for(const day of schedule.days){
  const closure=closureForDay(schedule,day);
  if(!closure)continue;
  const count=counts.get(day.date)??{open:0,closed:0};
  for(const slot of closure.slots){
   if(closure.closed||slot.closed)count.closed++;
   else count.open++;
  }
  counts.set(day.date,count);
 }
 return Object.fromEntries([...counts].filter(([,count])=>count.closed>0)
  .map(([date,count])=>[date,count.open>0?'partial':'closed']));
}

export async function saveOperationsClosure(client: SupabaseClient, context: StaffContext, change: ClosureChange) {
 const calendar=await readClosureCalendar(client,context,change.date,change.schedule);
 const current=calendar.schedules[0];
 if(!calendar.editable||!current)return {status:422,message:'This service date is no longer editable.'};
 if(current.stamp!==change.stamp)return {status:409,message:'The schedule changed. Review the refreshed availability before trying again.'};
 const slot=change.time ? current.slots.find(item=>item.time===change.time):undefined;
 if(change.time&&(!slot||current.closed))return {status:422,message:'Open this service day before changing an individual departure.'};
 if((slot?.closed??current.closed)===change.closed)return {status:200};
 const {day}=current;
 const settings:Settings={...day.exception?.calendar_settings};
 const departures={...settings.departures};
 // Keep legacy per-time capacities when the calendar RPC materializes a new override.
 for(const item of day.exception?.departure_times??day.range?.times??[]){
  if(item.capacity!=null&&departures[item.time]?.capacity==null&&settings.capacity==null&&day.range?.capacity==null){
   departures[item.time]={...departures[item.time],capacity:item.capacity};
  }
 }
 if(slot)departures[slot.time]={...departures[slot.time],closed:change.closed};
 else settings.closed=change.closed;
 if(Object.keys(departures).length)settings.departures=departures;
 const {error}=await client.rpc('save_calendar_override_v1',{
  p_operator:context.operatorId,p_actor:context.staffProfileId,p_schedule:current.id,p_stamp:current.stamp,
  p_from:change.date,p_to:change.date,p_weekdays:[1,2,3,4,5,6,7],p_value:settings,
  p_confirm_closure:change.confirmed,p_restore:false,
 });
 if(!error)return {status:200};
 if(error.code==='PT409')return {status:409,message:'The schedule changed. Review the refreshed availability before trying again.'};
 if(error.code==='PT428')return {status:428,message:'This departure has reservations or active holds. Confirm closure to keep the bookings and stop new sales.'};
 if(['PT422','22023'].includes(error.code))return {status:422,message:error.message};
 throw Error('Operations schedule update unavailable');
}
