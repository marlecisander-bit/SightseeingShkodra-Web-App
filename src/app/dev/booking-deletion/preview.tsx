'use client';

import {useState} from 'react';
import {BookingDeletionForm} from '@/app/admin/booking-deletion-form';
import {BookingRecord} from '@/app/admin/booking-record';
import {MutationForm} from '@/app/admin/mutation-form';
import {SubmitButton} from '@/app/admin/submit-button';
import {hasPermission,type StaffRole} from '@/modules/identity/roles';
import type {BookingRecordView} from '@/app/admin/bookings-presentation';
import admin from '@/app/admin/admin.module.css';
import bookings from '@/app/admin/bookings.module.css';

const operatorId='00000000-0000-4000-8000-000000000001';
const row:BookingRecordView={
 id:'synthetic-order',bookingId:'synthetic-booking',reference:'SS-SYNTHETIC-DELETE',
 name:'Mira Dervishi',email:'mira@example.test',phone:'+355 69 123 4567',
 total:3000,currency:'EUR',collectionMode:'meeting_point',status:'confirmed',orderStatus:'confirmed',hasQr:true,payments:[],
 items:[{product:'Winter Panorama Tour',date:'2027-01-15',time:'11:00',quantity:3,seats:2,status:'confirmed',snapshot:null}],
};
export function DeletionPreview(){
 const [role,setRole]=useState<StaffRole>('owner');
 const [deleted,setDeleted]=useState(false),[fail,setFail]=useState(false),[saved,setSaved]=useState(false);
 const [cancelled,setCancelled]=useState(false);
 const booking=cancelled?{...row,status:'cancelled',orderStatus:'cancelled'}:row;
 const edit=<MutationForm action={async data=>{
   if(data.get('departure')!=='15:00')return {error:'Select a departure.'};
   setSaved(true);
  }} successMessage="Synthetic departure saved.">
    <label>New departure<select name="departure" required defaultValue=""><option value="">Choose a departure</option><option>15:00</option></select></label>
    <SubmitButton>Save changes</SubmitButton>
  </MutationForm>;
 const actions=hasPermission(role,'bookings.delete')?<BookingDeletionForm reference={row.reference} name={row.name}
  departure="2027-01-15 · 11:00" passengers={3} seats={cancelled?0:2} financial
  action={async form=>{
   if(form.get('confirm')!=='yes')return {error:'Confirm deletion.'};
   if(fail)return {error:'A payment or message delivery is in progress. Try again later.'};
   setDeleted(true);
  }}/>:null;
 return <main className={admin.shell}><section className={admin.panel}><div className={bookings.workspace}>
  <p>Synthetic booking preview · No live data or messages</p>
  <div className={bookings.bookingSplit}>
   <aside className={bookings.bookingResultsPane}>
    <h1>Bookings</h1>
    <label>Search bookings<input type="search" defaultValue="Mira"/></label>
    <div className={bookings.list} data-booking-active><BookingRecord operatorId={operatorId} row={booking}/></div>
   </aside>
   <div className={bookings.bookingDetailPane}>
    {deleted?<p role="status">Booking permanently deleted.</p>:<BookingRecord operatorId={operatorId} row={saved?{...booking,items:booking.items.map(item=>({...item,time:'15:00'}))}:booking} selected edit={edit} actions={actions}
     listHref="/dev/booking-deletion" qr={<p>Synthetic ticket · No QR token</p>}
     history={<p>Booking confirmed · 3 December 2026, 14:00</p>} communications={<p>No delivery recorded.</p>}/>}
   </div>
  </div>
  <details className={bookings.lookup}><summary>Fixture controls</summary>
   <label>Review role<select value={role} onChange={e=>setRole(e.target.value as StaffRole)}><option>owner</option><option>admin</option></select></label>
   <label className={bookings.check}><input type="checkbox" checked={fail} onChange={e=>setFail(e.target.checked)}/>Simulate busy payment or delivery</label>
   <label className={bookings.check}><input type="checkbox" checked={cancelled} onChange={e=>setCancelled(e.target.checked)}/>Cancelled booking</label>
  </details>
 </div></section></main>;
}
