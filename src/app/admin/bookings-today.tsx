import {hasPermission} from '@/modules/identity/roles';
import Link from 'next/link';
import {withOperatorService} from '@/modules/identity/operator-service';
import {todaySummary} from './today-summary';
import styles from './bookings.module.css';

// Read the full service day independently of the paginated, filtered guest list.
async function readDay(operatorId:string, day:string, clock:string, payments:boolean) {
  return withOperatorService(operatorId, 'bookings.read', async (client,context) => {
    const canCollect=payments && hasPermission(context.role,'payments.collect');
    const [departures, schedules, items] = await Promise.all([
      client.from('departures').select('start_time,schedule_id',{count:'exact'})
        .eq('operator_id',operatorId).eq('service_date',day).eq('status','scheduled').throwOnError(),
      client.from('service_schedules').select('id',{count:'exact'})
        .eq('operator_id',operatorId).eq('status','active').throwOnError(),
      client.from('booking_items').select('quantity,order_id,departures!inner(service_date,operator_id)',{count:'exact'})
        .eq('operator_id',operatorId).eq('status','confirmed').eq('departures.operator_id',operatorId)
        .eq('departures.service_date',day).throwOnError(),
    ]);
    if ([departures,schedules,items].some(result=>result.count!==result.data.length)) throw Error('Incomplete day');
    const times:string[] = departures.data.filter(d=>!d.schedule_id).map(d=>d.start_time);
    const calendar = await Promise.all(schedules.data.map(s=>client.rpc('effective_schedule_times_v1',
      {p_schedule_id:s.id,p_date:day}).throwOnError()));
    for(const result of calendar) for(const row of result.data) times.push(row.start_time);
    const ids = [...new Set<string>(items.data.map(item=>item.order_id))];
    const confirmed:string[] = [], recorded:string[] = [];
    const orders:{id:string;status:string;collection_mode:string}[] = [];
    for (let i=0; i<ids.length; i+=75) {
      const batch=ids.slice(i,i+75);
      const bookings=await client.from('bookings').select('order_id').eq('operator_id',operatorId)
        .eq('status','confirmed').in('order_id',batch).throwOnError();
      confirmed.push(...bookings.data.map(row=>row.order_id));
      if(!canCollect) continue;
      const [sales,receipts] = await Promise.all([
        client.from('orders').select('id,status,collection_mode').eq('operator_id',operatorId).in('id',batch).throwOnError(),
        client.from('payments').select('order_id',{count:'exact'}).eq('operator_id',operatorId).in('order_id',batch).throwOnError(),
      ]);
      if(receipts.count!==receipts.data.length || sales.data.length!==batch.length) throw Error('Incomplete payments');
      orders.push(...sales.data);
      recorded.push(...receipts.data.map(row=>row.order_id));
    }
    return {...todaySummary(items.data,confirmed,orders,recorded,times,clock),canCollect};
  });
}

export async function BookingsToday({operatorId,day,clock,payments}:{operatorId:string;day:string;clock:string;payments:boolean}) {
  const summary=await readDay(operatorId,day,clock,payments).catch(()=>null);
  const href='/admin/'+encodeURIComponent(operatorId)+'/bookings?date='+day;
  return <section className={styles.today} aria-label="Today’s overview">
    <Link prefetch={false} href={href}>Today · {day}</Link>
    {summary ? <dl>
      <div><dt>Confirmed bookings</dt><dd>{summary.bookings}</dd></div>
      <div><dt>Passengers</dt><dd>{summary.passengers}</dd></div>
      {summary.canCollect&&<div><dt>Payments due</dt><dd>{summary.due}</dd></div>}
      <div><dt>Next departure</dt><dd>{summary.next??'None left'}</dd></div>
    </dl> : <p>Today’s totals are unavailable. Open today’s bookings to check.</p>}
  </section>;
}
