import Link from 'next/link';
import {notFound} from 'next/navigation';
import {validProductId} from '@/modules/booking/products';
import {withOperatorService} from '@/modules/identity/operator-service';
import styles from '../driver/driver.module.css';

type Operation = {
  departureId:string;vehicle:string;driver:string|null;state:string|null;date:string|null;time:string|null;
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
    return data as Operation[];
  }).catch(()=>null);

  return <main className={styles.page}>
    <Link href={`/admin/${operatorId}/overview`}>Today</Link>
    <h1>Live Operations</h1>
    {operations===null?<p role="alert">Vehicle overview is unavailable.</p>:
      !operations.length&&<p>No vehicles configured.</p>}
    {operations?.map((operation,index)=><article className={styles.card} key={operation.departureId??index}>
      <h2>{operation.vehicle}</h2>
      <p>{operation.time?.slice(0,5)??'No departure today'}{operation.state&&` · ${operation.state}`}</p>
      <p>{operation.driver?`Driver account ${operation.driver}`:'Driver not assigned'}</p>
      {operation.reserved!==null&&<p>{operation.reserved} of {operation.capacity} seats reserved</p>}
      {operation.warning&&<p><strong>Reported issue</strong> · {operation.warning}</p>}
      <p>GPS · Not configured</p>
      <p>Audioguide · Not configured</p>
    </article>)}
  </main>;
}
