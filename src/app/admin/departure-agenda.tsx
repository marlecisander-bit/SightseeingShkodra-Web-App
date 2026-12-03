import Link from 'next/link';
import {ScheduleViewNav} from './schedule-view-nav';
import Form from 'next/form';
import {hasPermission, type StaffRole} from '@/modules/identity/roles';
import {activeScheduleOffers, departureLabels, operatingSlots, weekDates} from '@/modules/dashboard/daily-departures';
import type {ToursProjection} from './tours-workspace';
import {AdminActionLink, AdminButton, AdminButtonGroup} from './admin-controls';
import {AdminIcon} from './admin-icon';
import type {ReactNode} from 'react';
import styles from './departure-agenda.module.css';

export type PassengerList = (input:{date:string;departure?:string;product?:string;create?:string;returnTo:string;time:string;inventory:string})=>ReactNode;

export function DepartureAgenda({operatorId,role,view,projection,error,selectedSchedule,selectedTime,selectedDeparture,walkIn,passengerList,checkInProgress,liveIssue,driverAssignment}: {
 operatorId:string;role:StaffRole;view:'today'|'agenda'|'week';projection?:ToursProjection;error?:string;
 selectedSchedule?:string;selectedTime?:string;selectedDeparture?:string;walkIn?:boolean;passengerList?:PassengerList;checkInProgress?:(id:string)=>ReactNode;liveIssue?:ReactNode;driverAssignment?:(departure:string)=>ReactNode;
}) {
 const root=`/admin/${encodeURIComponent(operatorId)}`;
 const scheduleUrl=`${root}/departures`;
 const heading=view==='today'?'Today':'Schedule';
 if (!projection) return <section className={styles.agenda}><h1>{heading}</h1><p role="alert">{error ?? 'Departure data is unavailable.'}</p></section>;
 const {selected,today,timeZone,meeting}=projection;
 const localTime=new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(projection.now??new Date());
 const dateLabel=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(selected));
 const schedules=projection.calendars.flatMap(calendar=>{
  const offers=activeScheduleOffers(calendar.schedule.product_id,projection.products??[]);
  const paused = calendar.schedule.status !== 'active' || !offers.length;
  return !paused || calendar.days.some(day=>day.slots.some(slot=>slot.booked>0))
    ? [{...calendar,offers,paused}] : [];
 });
 const scope=schedules.find(c=>c.schedule.id===selectedSchedule);
 const scopedSchedules=scope&&!selectedTime?[scope]:schedules;
 const slotsFor = (date:string) => scopedSchedules.flatMap(calendar=>{
  const day=calendar.days.find(day=>day.date===date);
  if(!day)return [];
  const operating=operatingSlots(day);
  const candidates = [...operating,...day.slots.filter(slot=>(slot.booked>0||['cancelled','completed','boarding','in_progress'].includes(slot.status??''))&&!operating.includes(slot))];
  return candidates.filter(slot=>!calendar.paused||slot.booked>0)
   .map(slot=>({...slot,onlineOpen:operating.includes(slot),paused:calendar.paused,schedule:calendar.schedule.id,inventory:calendar.schedule.product_id,offers:calendar.offers,title:calendar.offers.map(offer=>offer.title).join(' / ')||calendar.title}));
 }).sort((a,b)=>a.time.localeCompare(b.time)||a.schedule.localeCompare(b.schedule));
 const slots = slotsFor(selected);
 const labels = (slot:typeof slots[number], date=selected) => departureLabels(slot,date,today,localTime,slot.paused);
 const underway = selected === today ? slots.find(slot=>['Boarding','In progress'].includes(labels(slot).progress)) : undefined;
 const next = underway ?? (selected >= today ? slots.find(slot =>
  labels(slot).progress === 'Scheduled' && slot.onlineOpen && !slot.paused) : undefined);
 const sellable = (slot:typeof slots[number]) => labels(slot).seats ?? 0;
 const statusText = (slot:typeof slots[number], date=selected) => {
  const {progress,sales,seats} = labels(slot,date);
  return `${progress} · ${sales}${seats === null ? '' : ` · ${seats} seats left`}`;
 };
 const canRead=hasPermission(role,'bookings.read'),canCreate=hasPermission(role,'bookings.create');
 const detail=(slot:typeof slots[number], date=selected)=>`${scheduleUrl}?view=agenda&date=${date}&schedule=${slot.schedule}&time=${encodeURIComponent(slot.time)}`;
 const agendaUrl=`${scheduleUrl}?date=${selected}${selectedSchedule?'&schedule='+encodeURIComponent(selectedSchedule):''}`;
 const shiftDate=(amount:number)=>{const date=new Date(selected+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+amount);return date.toISOString().slice(0,10);};
 const chosen=selectedTime?slots.find(slot=>slot.time===selectedTime&&slot.schedule===selectedSchedule&&(!selectedDeparture||slot.id===selectedDeparture)):undefined;
 const passengerUrl=(slot:typeof slots[number])=>detail(slot)+(slot.id?'&departure='+encodeURIComponent(slot.id):'');
 const walkInUrl=(slot:typeof slots[number])=>passengerUrl(slot)+'&walkIn=1';
 if(selectedTime)return <section className={styles.agenda} data-tours-workspace data-passenger-list>
  <Link className={styles.back} prefetch={false} href={agendaUrl}><span aria-hidden="true">←</span> Schedule</Link>
  <h1>Departure details</h1>
  {chosen?<><header className={styles.detailHeader}><strong>{chosen.time.slice(0,5)}</strong><div><h2>{chosen.title}</h2><p>{dateLabel} · {meeting??'Meeting point unavailable'}</p></div></header>
   <div className={styles.summary}><strong>Seat summary</strong><span>{chosen.booked} of {chosen.capacity} seats booked</span><span>{statusText(chosen)}</span></div>
   <AdminButtonGroup>{canCreate&&!walkIn&&sellable(chosen)>0&&<AdminActionLink variant="primary" href={walkInUrl(chosen)}>Add walk-in</AdminActionLink>}
   <details className={styles.manage}><summary>Manage</summary>
    <Link prefetch={false} href={`${scheduleUrl}?view=calendar&date=${selected}&schedule=${chosen.schedule}#departure-${chosen.time.slice(0,5)}`}>Manage departure sales</Link>
    <Link prefetch={false} href={`${scheduleUrl}?view=calendar&date=${selected}&schedule=${chosen.schedule}`}>Manage date</Link>
   </details></AdminButtonGroup>
   {walkIn&&sellable(chosen)===0&&<p role="status">Walk-ins are unavailable. {statusText(chosen)}. <Link href={agendaUrl}>Back to Schedule</Link></p>}
   {role==='owner' && chosen.id && driverAssignment?.(chosen.id)}
   {canRead&&(chosen.id||walkIn)&&passengerList
    ?passengerList({
     date:selected,departure:chosen.id??undefined,
     product:chosen.offers.length===1?chosen.offers[0].id:undefined,
     create:walkIn&&sellable(chosen)>0?'1':undefined,returnTo:detail(chosen),time:chosen.time,inventory:chosen.inventory,
    })
    :canRead&&<p>No passenger bookings for this departure.</p>}
  </>:<p role="status">This departure is unavailable. Return to Schedule to choose another departure.</p>}
 </section>;
 const featured = next ? <article className={styles.next}>
   <span className={styles.badge}>{next===underway?'Current departure':'Next departure'}</span>
   <div className={styles.featuredDetails}>
    <time>{next.time.slice(0,5)}</time><h2>{next.title}</h2>
    <p>{next.booked}/{next.capacity} booked · <span className={styles.sales} data-sales={labels(next).sales}>{labels(next).sales}</span></p>
    {labels(next).progress!=='Scheduled'&&<p>{labels(next).progress}</p>}
    {view==='today'&&(meeting?<p>{meeting}</p>:role==='owner'?
      <Link className={styles.meeting} href={`${scheduleUrl}?view=calendar#booking-meeting-point`}>Set meeting point</Link>:<p>Meeting point unavailable</p>)}
    {next.id&&<ul>{checkInProgress?.(next.id)}</ul>}
   </div>
   <AdminButtonGroup align="fill">
    <AdminActionLink href={passengerUrl(next)}>{canRead?'Passenger list':'Departure details'}</AdminActionLink>
    {canCreate&&sellable(next)>0&&<AdminActionLink variant="primary" href={walkInUrl(next)}>Add walk-in</AdminActionLink>}
   </AdminButtonGroup>
  </article> : null;
 return <section className={styles.agenda} data-tours-workspace data-admin-context={view==='today'?'today':'availability'}>
  <header><h1>{heading}</h1>{view==='today'&&<p>{dateLabel}</p>}</header>
  {view!=='today'&&<ScheduleViewNav operatorId={operatorId} role={role} view={view} date={selected} schedule={scope?.schedule.id}/>}
  {view!=='today'&&<>
   <nav className={styles.dateBar} aria-label="Schedule date">
    <Link href={`${agendaUrl}&view=${view}`.replace(selected,shiftDate(view==='week'?-7:-1))} aria-label="Previous date">‹</Link>
    <strong>{dateLabel}</strong>
    <Link href={`${agendaUrl}&view=${view}`.replace(selected,shiftDate(view==='week'?7:1))} aria-label="Next date">›</Link>
   </nav>
   <details className={styles.dateFilters}><summary>Date and product scope{scope?' · Filtered':''}</summary>
    <Form action={scheduleUrl} prefetch={false} className={styles.filters}>
     <input type="hidden" name="view" value={view}/>
     <label>Date<input type="date" name="date" defaultValue={selected} required/></label>
     <label>Product scope<select name="schedule" defaultValue={scope?.schedule.id??''}><option value="">All active tours</option>{schedules.map(c=><option key={c.schedule.id} value={c.schedule.id}>{c.offers.map(offer=>offer.title).join(' / ')||c.title}</option>)}</select></label>
     <AdminButton type="submit">Show departures</AdminButton>
    </Form>
   </details>
  </>}
  {view==='week' ? <div className={styles.week}>
   {weekDates(selected).map(date=>{
    const departures = slotsFor(date);
    const label = new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date));
    return <section key={date}><h2><Link prefetch={false} href={`${scheduleUrl}?date=${date}`}>{label}</Link></h2>
     {departures.length ? <ul className={styles.rows}>{departures.map(slot=><li key={slot.schedule+slot.time}>
      <Link prefetch={false} href={detail(slot,date)}><time>{slot.time}</time><strong>{slot.title}</strong><span>{statusText(slot,date)}</span></Link>
     </li>)}</ul> : <p>No departures</p>}
    </section>;
   })}
  </div> : <>
  {view==='agenda'&&slots.length>0&&<p>{slots.length} {slots.length===1?'departure':'departures'}</p>}
  {view==='today'&&featured}
  {liveIssue}
  {!slots.length?<p className={styles.summary}>No departures for this date. {view==='today'&&<Link href={agendaUrl}>Open Schedule</Link>}</p>:!next&&<p className={styles.summary}>No upcoming departures for this date.</p>}
  {view==='today'&&slots.some(slot=>slot!==next)&&<h2>Today’s departures</h2>}
  <ul className={styles.rows}>{slots.filter(slot=>view==='agenda'||slot!==next).map(slot=><li key={slot.schedule+slot.time}>{slot===next?featured:<Link prefetch={false} href={detail(slot)}><time>{slot.time.slice(0,5)}</time><strong>{slot.title}</strong><span className={styles.rowStatus}><span className={styles.sales} data-sales={labels(slot).sales}>{labels(slot).sales}</span><small>{slot.booked}/{slot.capacity} booked{labels(slot).progress!=='Scheduled'&&' · '+labels(slot).progress}</small></span><AdminIcon name="arrow-right" size={16}/></Link>}</li>)}</ul>

  </>}
  {view==='today'&&<AdminButtonGroup>
    {!!slots.length&&<AdminActionLink variant="quiet" href={agendaUrl}>Open Schedule</AdminActionLink>}
    {role==='owner'&&<AdminActionLink variant="quiet" href={root+'/live-operations'}>Live Operations</AdminActionLink>}
  </AdminButtonGroup>}
 </section>;
}
