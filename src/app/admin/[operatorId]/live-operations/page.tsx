import Link from 'next/link';
import {notFound} from 'next/navigation';
import {validProductId} from '@/modules/booking/products';
import {withOperatorService} from '@/modules/identity/operator-service';
import {AdminActionLink} from '../../admin-controls';
import styles from '../driver/driver.module.css';

type Operation = {
  departureId:string|null;vehicle:string;driver:string|null;state:string|null;date:string|null;time:string|null;
  warning:string|null;reserved:number|null;capacity:number|null;
};

export default async function LiveOperations({params}:{params:Promise<{operatorId:string}>}) {
  const {operatorId}=await params;
  if(!validProductId(operatorId)) notFound();
  const operations=await withOperatorService(operatorId,'departures.manage',async(client,context)=>{
    if(context.role!=='owner') return null;
    const {data,error}=await client.rpc('read_owner_vehicle_operations_v1',{
      p_operator:context.operatorId,p_actor:context.staffProfileId,
    });
    if(error) return null;
    const rows = data as Operation[];
    const ids = rows.flatMap(row=>row.departureId ? [row.departureId] : []);
    if (!ids.length) return rows.map(row=>({...row,scheduleId:null}));
    const {data: departures} = await client.from('departures').select('id,schedule_id')
      .eq('operator_id',context.operatorId).in('id',ids);
    const schedules = new Map(departures?.map(row=>[row.id,row.schedule_id]));
    return rows.map(row=>({...row,scheduleId:row.departureId ? schedules.get(row.departureId) : null}));
  }).catch(()=>null);

  return <main className={styles.page}>
    <Link href={`/admin/${operatorId}/live-map`}>Live Map</Link>
    <h1>Live Operations</h1>
    {operations===null?<p role="alert">Vehicle overview is unavailable. <a href={`/admin/${operatorId}/live-operations`}>Try again</a></p>:
      !operations.length&&<p role="status">No vehicles configured.</p>}
    {operations?.map((operation,index)=><article className={styles.card} key={operation.departureId??index}>
      <h2>{operation.vehicle}</h2>
      <p>{operation.time?.slice(0,5)??'No departure today'}{operation.state&&` · ${operation.state}`}</p>
      <p>{operation.driver?`Driver account ${operation.driver}`:'Driver not assigned'}</p>
      {operation.reserved!==null&&<p>{operation.reserved} of {operation.capacity} seats reserved</p>}
      {operation.warning&&<p><strong>Reported issue</strong> · {operation.warning}</p>}
      {operation.departureId && operation.scheduleId && operation.date && operation.time &&
        <AdminActionLink href={`/admin/${operatorId}/departures?${new URLSearchParams({
          view:'agenda', date:operation.date, schedule:operation.scheduleId,
          time:operation.time.slice(0,5), departure:operation.departureId,
        })}`}>Passenger list</AdminActionLink>}
      <p>Vehicle GPS association unavailable</p>
      <p>Audioguide status unavailable</p>
    </article>)}
  </main>;
}
