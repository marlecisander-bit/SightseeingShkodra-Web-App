import {randomUUID} from 'node:crypto';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {createSessionClient} from '@/modules/identity/supabase-server';
import {validProductId} from '@/modules/booking/products';
import {MutationForm} from '../../mutation-form';
import {SubmitButton} from '../../submit-button';
import {advanceDeparture,scanDeparturePass,reportDepartureIssue} from './actions';
import styles from './driver.module.css';

type ManifestParty = {reference:string;name:string;passengers:number;seats:number;checkedIn:boolean};
type Departure = {id:string;date:string;time:string;vehicle:string|null;state:string;capacity:number;remaining:number;manifest:ManifestParty[]};
const controls:Record<string,[string,string]> = {
  scheduled:['boarding','Open boarding'],
  boarding:['underway','Start departure'],
  underway:['completed','Complete departure'],
};
const labels:Record<string,string> = {scheduled:'Scheduled',boarding:'Boarding',underway:'Underway',completed:'Completed',cancelled:'Cancelled'};

export default async function DriverPage({params}:{params:Promise<{operatorId:string}>}) {
  const {operatorId} = await params;
  if (!validProductId(operatorId)) notFound();
  const client = await createSessionClient();
  const {data:{user}} = await client.auth.getUser();
  if (!user) return <main className={styles.page}><h1>Driver</h1><Link href={`/auth/sign-in?next=${encodeURIComponent(`/admin/${operatorId}/driver`)}`}>Sign in</Link></main>;
  const {data,error} = await client.rpc('read_assigned_departures_v1',{p_operator:operatorId});
  const departures = error ? [] : data as Departure[];
  return <main className={styles.page}>
    <h1>Assigned departures</h1>
    {error ? <p role="alert">Assignments are temporarily unavailable.</p> :
      departures.length===0 && <p>You have no assigned departures today or tomorrow.</p>}
    {departures.map(departure=>{
      const next = controls[departure.state];
      const booked = departure.manifest.reduce((total,party)=>total+party.seats,0);
      const checked = departure.manifest.reduce((total,party)=>total+(party.checkedIn?party.passengers:0),0);
      return <article key={departure.id} className={styles.card}>
        <header><h2>{departure.time.slice(0,5)} · {departure.vehicle??'Vehicle unavailable'}</h2>
          <p>{departure.date} · {labels[departure.state]??'Status unavailable'}</p></header>
        {['boarding','underway'].includes(departure.state) && <Link href={`/route?departure=${departure.id}`}>View assigned route</Link>}
        <p>GPS · Not configured · Audioguide · Not configured</p>
        <p>{booked} booked seats · {checked} passengers checked in · {departure.remaining} seats left</p>
        {next && <MutationForm action={advanceDeparture.bind(null,operatorId,departure.id,next[0])}>
          <input type="hidden" name="confirm" value="yes"/>
          <SubmitButton>{next[1]}</SubmitButton>
        </MutationForm>}
        {['boarding','underway'].includes(departure.state) && <details><summary>Scan ticket</summary>
          <MutationForm action={scanDeparturePass.bind(null,operatorId,departure.id)}>
            <label>Ticket code<input name="ticket" required minLength={64} maxLength={64} autoComplete="off" spellCheck={false}/></label>
            <SubmitButton>Check in ticket</SubmitButton>
          </MutationForm>
        </details>}
        {['boarding','underway'].includes(departure.state) && <details><summary>Report an issue</summary>
          <MutationForm action={reportDepartureIssue.bind(null,operatorId,departure.id,randomUUID())}>
            <label>What happened?<textarea name="message" maxLength={250} required/></label>
            <SubmitButton>Send to owner</SubmitButton>
          </MutationForm>
        </details>}
        <details><summary>View passengers</summary>
          <ul>{departure.manifest.map((party,index)=><li key={party.reference+index}>
            {party.name} · {party.passengers} · {party.checkedIn?'Checked in':'Awaiting check-in'}
          </li>)}</ul>
        </details>
      </article>;
    })}
  </main>;
}
