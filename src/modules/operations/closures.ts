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

export async function readClosureCalendar(client: SupabaseClient, context: StaffContext, date: string, scheduleId?: string) {
 const operatorId=context.operatorId;
 const schedulesQuery=client.from('service_schedules').select('id,product_id,updated_at,weekdays,departure_times',{count:'exact'})
  .eq('operator_id',operatorId).eq('status','active').lte('start_date',date).gte('end_date',date).limit(101);
 const [operator,schedules,products]=await Promise.all([
  client.from('operators').select('timezone').eq('id',operatorId).single(),
  scheduleId?schedulesQuery.eq('id',scheduleId):schedulesQuery,
  client.from('products').select('id,title,active,status,inventory_product_id',{count:'exact'}).eq('operator_id',operatorId).eq('type','van_tour').limit(101),
 ]);
 if(operator.error||schedules.error||products.error||
  schedules.count!==schedules.data.length||products.count!==products.data.length||
  schedules.data.length>100||products.data.length>100)throw Error('Operations schedule unavailable');
 const editable=date>=dashboardDate(new Date(),operator.data.timezone);
 if(!editable)return {editable,schedules:[]};
 const weekday=new Date(date+'T12:00:00Z').getUTCDay()||7;
 const entries=await Promise.all(schedules.data.map(async schedule=>{
  const offers=activeScheduleOffers(schedule.product_id,products.data);
  if(!offers.length)return null;
  const calendar=await client.rpc('read_operations_calendar_v1',{
   p_operator:operatorId,p_actor:context.staffProfileId,p_schedule:schedule.id,p_month:date.slice(0,7)+'-01',
  });
  const day: ClosureDay|undefined=calendar.data?.days?.find((entry: CalendarDay)=>entry.date===date);
  if(calendar.error||!day)throw Error('Operations schedule unavailable');
  if(!day.exception&&!day.range&&!schedule.weekdays.includes(weekday))return null;
  const closed=day.exception?.closed??day.range?.closed??false;
  const slots=(schedule.departure_times as ScheduleTime[]).map(({time})=>({
   time,closed:day.exception?.calendar_settings.departures?.[time]?.closed??day.range?.departures?.[time]?.closed??false,
  }));
  return {id:schedule.id,title:offers.map(offer=>offer.title).join(' / '),stamp:schedule.updated_at,closed,slots,day};
 }));
 return {editable,schedules:entries.filter(entry=>entry!==null)};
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
