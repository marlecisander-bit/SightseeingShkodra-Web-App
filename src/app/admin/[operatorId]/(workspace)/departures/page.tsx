import {redirect} from 'next/navigation';
import {sectionAccess,type SectionProps} from '../../../section-access';
import {hasPermission} from '@/modules/identity/roles';
import {validBookingDay} from '../../../bookings-presentation';
import {withOperatorService} from '@/modules/identity/operator-service';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function Page(props:SectionProps){
 const {operatorId,role}=await sectionAccess('departures',props);
 const root=`/admin/${encodeURIComponent(operatorId)}`;
 const {view,product,schedule,date,time,fromBookings}=await props.searchParams;
 if(view==='live'||view==='route'){
  if(hasPermission(role,'tracking.manage'))redirect(root+'/live-map');
  if(view==='route'&&hasPermission(role,'content.manage'))redirect(root+'/route-stops');
  redirect('/route');
 }
 const query=new URLSearchParams();
 const day=validBookingDay(date);
 if(day)query.set('date',day);
 if(fromBookings==='1')query.set('fromBookings','1');
 if(view!=='prices'&&view!=='tickets'){
  const scheduleId=schedule&&uuid.test(schedule)?schedule:undefined;
  const productId=product&&uuid.test(product)?product:scheduleId
   ?await withOperatorService(operatorId,'departures.manage',async client=>{
    const {data,error}=await client.from('service_schedules').select('product_id')
     .eq('operator_id',operatorId).eq('id',scheduleId).maybeSingle();
    return error?undefined:data?.product_id;
   }):undefined;
  if(productId){
   query.set('product',productId);
   query.set('tab','schedule');
   if(scheduleId)query.set('schedule',scheduleId);
  }
 }
 const anchor=query.has('product')?(time&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)?'#departure-'+time:'#operating-calendar'):'';
 redirect(root+'/products'+(query.size?'?'+query:'')+anchor);
}
