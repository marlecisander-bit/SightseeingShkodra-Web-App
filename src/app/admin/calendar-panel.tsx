import {redirect} from 'next/navigation';
import {hasPermission} from '@/modules/identity/roles';
import {requirePermission} from '@/modules/identity/require-permission';
import {withOperatorService} from '@/modules/identity/operator-service';
import {validBookingDay} from './bookings-presentation';
import {OperatingCalendarWorkspace} from './operating-calendar-workspace';
import type {CalendarDay} from './operations-calendar';
import type {ServiceSchedule} from './schedule-editor';
import styles from './tours.module.css';

export async function CalendarPanel({
 operatorId,date,result,fromBookings,view,history,time,schedule:requestedSchedule,product:requestedProduct,productScope,
}:{
 operatorId:string;date?:string;result?:string;fromBookings?:string;view?:string;history?:string;time?:string;schedule?:string;product?:string;productScope?:string;
}) {
 const context=await requirePermission(operatorId,'departures.manage');
 const root=`/admin/${encodeURIComponent(context.operatorId)}`;
 if(view==='prices'||view==='tickets')redirect(root+'/products');
 if(view==='live'||view==='route'){
  if(hasPermission(context.role,'tracking.manage'))redirect(root+'/live-map');
  if(view==='route'&&hasPermission(context.role,'content.manage'))redirect(root+'/route-stops');
  redirect('/route');
 }
 if ((view && view!=='calendar') || history) {
  const query=new URLSearchParams();
  for (const [key,value] of Object.entries({date,result,fromBookings,schedule:requestedSchedule,product:requestedProduct})) {
   if(value)query.set(key,value);
  }
  const departure=time&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)?'#departure-'+time:'';
  redirect(root+'/departures'+(query.size?'?'+query:'')+departure);
 }
 const data=await withOperatorService(operatorId,'departures.manage',async(client,ctx)=>{
  try {
   const schedulesQuery=client.from('service_schedules').select('*',{count:'exact'}).eq('operator_id',operatorId);
   if(productScope)schedulesQuery.eq('product_id',productScope);
   const [schedules,products,operator]=await Promise.all([
    schedulesQuery.order('start_date').limit(101),
    client.from('products').select('id,title,status,active,availability_presentation,inventory_product_id',{count:'exact'}).eq('operator_id',operatorId).eq('type','van_tour').limit(101),
    client.from('operators').select('timezone').eq('id',operatorId).single(),
   ]);
   if(schedules.error||products.error||operator.error||
      schedules.count!==schedules.data.length||products.count!==products.data.length||
      schedules.data.length>100||products.data.length>100)return null;
   const timeZone=operator.data.timezone;
   const today=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const selected=validBookingDay(date)??today;
   const month=selected.slice(0,7)+'-01';
   const wanted=requestedSchedule??schedules.data.find(s=>s.product_id===(products.data.find(p=>p.id===requestedProduct)?.inventory_product_id??requestedProduct))?.id;
   const current=schedules.data.find(s=>s.id===wanted)??schedules.data.find(s=>
    s.status==='active'&&selected>=s.start_date&&selected<=s.end_date&&products.data.some(p=>
     (p.inventory_product_id??p.id)===s.product_id&&p.active!==false&&p.status==='published'))??schedules.data[0];
   const calendars=schedules.data.map(schedule=>{
    const product=products.data.find(item=>item.id===schedule.product_id);
    if(!product)throw Error('Calendar data unavailable');
    return {schedule:schedule as ServiceSchedule,title:product.title,days:[] as CalendarDay[]};
   });
   if(current){
    const {data,error}=await client.rpc('read_operations_calendar_v1',{
     p_operator:operatorId,p_actor:ctx.staffProfileId,p_schedule:current.id,p_month:month,
    });
    if(error||!Array.isArray(data?.days))throw Error('Calendar data unavailable');
    calendars[schedules.data.indexOf(current)].days=data.days;
   }
   return {role:ctx.role,calendars,current:current?.id,products:products.data,today,month,selected,timeZone};
  }catch{return null;}
 });
 return <div className={styles.tours} data-admin-context="availability">
  {productScope?<h2>Monthly operating calendar</h2>:<h1>Schedule</h1>}
  {data ? <>
   {result&&<p role="status">{result==='prepared'?'Existing schedule loaded for the selected date.':'Schedule updated.'}</p>}
   <OperatingCalendarWorkspace operatorId={operatorId} calendars={data.calendars} products={data.products}
    selectedSchedule={data.current}
    selectedDate={data.selected} month={data.month} today={data.today} timeZone={data.timeZone}
    canPrice={hasPermission(data.role,'pricing.manage')} fromBookings={fromBookings==='1'}/>
  </> : <p role="alert" className={styles.note}>Schedule is temporarily unavailable. Refresh before making changes.</p>}
 </div>;
}
