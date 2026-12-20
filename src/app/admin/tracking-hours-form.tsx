import Link from 'next/link';
import {trackingAdminSession} from '@/modules/tracking/admin-server';
import {parseTrackingWeek, trackingWeekdays} from '@/modules/tracking/service-hours';
import {MutationForm} from './mutation-form';
import {SubmitButton} from './submit-button';
import {saveTrackingHours} from './tracking-hours-actions';
import styles from './products.module.css';
import scheduleStyles from './schedule.module.css';

export async function TrackingHoursForm({operatorId,saved,fromMap=false}:{operatorId:string;saved:boolean;fromMap?:boolean}) {
 const session=await trackingAdminSession(operatorId).catch(()=>null);
 const hours=session?.vehicleId?await session.client.from('vehicle_service_hours')
  .select('enabled,time_zone,week').eq('vehicle_id',session.vehicleId).maybeSingle():null;
 const week=parseTrackingWeek(hours?.data?.week);
 const canEdit=hours&&!hours.error&&(!hours.data||(week&&hours.data.time_zone==='Europe/Tirane'));
 return <section className={styles.panel}>
  <h1>Live Map operating hours</h1>
  <p>These hours control van tracking for all products. Set departure times in each product’s schedule.</p>
  {saved&&canEdit&&<p role="status">Operating hours saved.</p>}
  {canEdit?<MutationForm action={saveTrackingHours.bind(null,operatorId)}>
   {fromMap&&<input type="hidden" name="returnTo" value="live-map"/>}
   <p>Shkodër time. Overnight hours end the next day.</p>
   <label className={scheduleStyles.hoursCheck}><input type="checkbox" name="enabled" defaultChecked={hours.data?.enabled}/> Enable operating hours</label>
   <div className={scheduleStyles.hoursGrid}>{trackingWeekdays.map((day,index)=><fieldset key={day}>
    <legend>{day}</legend>
    <label className={scheduleStyles.hoursCheck}><input type="checkbox" name={`day-${index}`} defaultChecked={!!week?.[index]}/> Operating day</label>
    <div className={scheduleStyles.hoursTimes}><label>Opening time <input type="time" name={`open-${index}`} defaultValue={week?.[index]?.open}/></label>
    <label>Closing time <input type="time" name={`close-${index}`} defaultValue={week?.[index]?.close}/></label></div>
   </fieldset>)}</div>
   <SubmitButton>Save operating hours</SubmitButton>
  </MutationForm>:<p>Operating hours are unavailable. <Link href={`/admin/${encodeURIComponent(operatorId)}/live-map#tracking-tools`}>Check the tracking account connection</Link>.</p>}
 </section>;
}
