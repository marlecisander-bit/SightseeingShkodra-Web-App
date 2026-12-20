import {normalizeCustomerPhone} from "@/modules/booking/customer-phone";
import type {ReactNode} from 'react';
import Link from 'next/link';
import {BookingOpenLabel} from './booking-open-label';
import {BookingCard} from './booking-card';
import {BookingCopyReference} from './booking-copy-reference';
import {AdminIcon} from './admin-icon';
import {AdminStatus} from './admin-status';
import {ownerStatus} from './presentation';
import {passengerLabels} from '@/modules/booking/passengers';
import {bookingAmount,bookingPaymentLabel,type BookingRecordView} from './bookings-presentation';
import styles from './bookings.module.css';
export function BookingRecord({operatorId,row,selected=false,quickActions,actions,edit,communications,qr,holdNotes,history,listHref,detailHref}:{operatorId:string;row:BookingRecordView;selected?:boolean;quickActions?:ReactNode;actions?:ReactNode;edit?:ReactNode;communications?:ReactNode;qr?:ReactNode;holdNotes?:ReactNode;history?:ReactNode;listHref?:string;detailHref?:string}){
 const root=`/admin/${encodeURIComponent(operatorId)}`,href=row.bookingId?(detailHref??`${root}/bookings?booking=${encodeURIComponent(row.bookingId)}`):undefined;
 const first = row.items[0];
 const guests = row.items.reduce((total,item)=>total+item.quantity,0);
 const mobile = <span className={styles.mobileBooking}>
  <span><strong>{row.name}</strong><small>{first?.time?.slice(0,5)||'Time unavailable'} · {guests} {guests===1?'guest':'guests'}</small></span>
  <AdminStatus status={row.status}>{ownerStatus(row.status)}</AdminStatus>
 </span>;
 const summary=<div className={styles.summary}><span className={styles.guest}><span className={styles.avatar}><AdminIcon name="users" size={18}/></span><span><strong>{row.name}</strong><small title={row.reference}>{row.reference}</small></span></span><span className={styles.tourSummary}>{row.items.map((item,i)=><span key={i}><span>{item.date??'Date unavailable'} <b>{item.time?.slice(0,5)}</b></span><small>{item.quantity} passengers · {item.seats} seats</small></span>)}</span><span className={styles.statuses}><span><AdminStatus status={row.status}>{ownerStatus(row.status)}</AdminStatus></span><small>Payment: {row.paymentVisible===false?'Restricted':bookingPaymentLabel(row)}</small></span><span className={styles.value}><strong>{bookingAmount(row.total,row.currency)}</strong><span className={styles.open}>{href?<BookingOpenLabel/>:<>View booking <AdminIcon name="arrow-right" size={16}/></>}</span></span></div>;
 if(href&&!selected)return <article className={styles.row}><Link prefetch={false} href={href} className={styles.cardLink} aria-label={`View booking ${row.reference} for ${row.name}`}>{mobile}{summary}</Link></article>;
 if(selected){
  const guests=row.items.reduce((count,item)=>count+item.quantity,0);
  const seats=row.items.reduce((count,item)=>count+item.seats,0);
  const paid=row.payments.filter(payment=>payment.status==='paid'&&payment.currency===row.currency);
  const paidAmount=paid.reduce((total,payment)=>total+payment.amount,0);
  const amountsKnown=row.payments.every(payment=>['paid','failed'].includes(payment.status)&&payment.currency===row.currency);
  const pass=<>{qr}{row.checkedInAt&&<p>Checked in · {new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Tirane'}).format(new Date(row.checkedInAt))}</p>}{holdNotes}</>;
  return <article className={styles.bookingDetail} aria-labelledby="booking-guest">
   <Link prefetch={false} href={listHref??`${root}/bookings`} className={styles.back}>← Back to bookings</Link>
   <header className={styles.bookingHeading}>
    <div><h2 id="booking-guest">{row.name}</h2><p>{row.reference}</p></div>
    <AdminStatus status={row.status}>{ownerStatus(row.status)}</AdminStatus>
   </header>
   <section className={styles.bookingOverview} aria-label="Booking summary">
    {row.items.map((item,index)=><div key={index} className={styles.overviewTour}><strong>{item.product}</strong><p>{item.date??'Date unavailable'} · {item.time?.slice(0,5)??'Time unavailable'}</p></div>)}
    <dl className={styles.bookingMetrics}>
     <div><dt>Passengers</dt><dd>{guests}</dd></div>
     <div><dt>Booking total</dt><dd>{bookingAmount(row.total,row.currency)}</dd></div>
     <div><dt>Payment</dt><dd>{row.paymentVisible===false?'Restricted':paid.length&&amountsKnown?bookingAmount(paidAmount,row.currency)+' paid':bookingPaymentLabel(row)}</dd></div>
    </dl>
   </section>
   {quickActions}
   {row.checkedInAt&&<p role="status">Checked in</p>}
   <div className={styles.bookingToolbar} aria-label="Booking actions">
    {edit&&<details className={styles.bookingPopup}><summary data-admin-action="primary">Edit booking</summary><div className={styles.bookingPopupBody}>{edit}</div></details>}
    {qr&&<details className={styles.bookingPopup}><summary data-admin-action="secondary">View ticket</summary><div className={styles.bookingPopupBody}>{pass}</div></details>}
    <details className={styles.bookingPopup}><summary data-admin-action="secondary">More actions</summary><div className={styles.bookingPopupBody}>
     <BookingCopyReference reference={row.reference}/>
     {actions}
    </div></details>
   </div>
   <div className={styles.bookingFacts}>
    <section><h3>Contact</h3>
     {row.email&&<a href={`mailto:${row.email}`}>{row.email}</a>}
     {row.phone&&<p><a href={`tel:${row.phone}`}>{row.phone}</a>{normalizeCustomerPhone(row.phone)&&<> · <a href={`https://wa.me/${normalizeCustomerPhone(row.phone)!.slice(1)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></>}</p>}
     {!row.email&&!row.phone&&<p>No contact details available.</p>}
    </section>
    <section><h3>Passenger breakdown</h3>
     {row.items.map((item,index)=><div key={index}>
      {row.items.length>1&&<strong>{item.product}</strong>}
      {item.snapshot?<ul>{item.snapshot.lines.map(line=><li key={line.category}>{line.quantity} {passengerLabels[line.category]}</li>)}</ul>:<p>Passenger categories unavailable.</p>}
      {item.date&&<Link prefetch={false} href={item.scheduleId&&item.time?
       `${root}/departures?date=${item.date}&schedule=${encodeURIComponent(item.scheduleId)}#departure-${item.time.slice(0,5)}`:
       `${root}/departures?view=calendar&date=${item.date}&fromBookings=1${item.productId?'&product='+encodeURIComponent(item.productId):''}${item.time?'#departure-'+item.time.slice(0,5):''}`}>View departure</Link>}
     </div>)}
     {guests!==seats&&<p>{seats} occupied seats</p>}
    </section>
    {row.paymentVisible!==false&&(amountsKnown&&paid.length>0||row.collectionMode==='meeting_point'||row.payments.length>0)&&<section><h3>Payment details</h3>
     {row.collectionMode==='meeting_point'&&<p>Payment at the meeting point</p>}
     {paid.length>0&&amountsKnown&&paidAmount<row.total&&row.status!=='cancelled'&&<p>Outstanding: {bookingAmount(row.total-paidAmount,row.currency)}</p>}
     {!amountsKnown&&row.payments.map((payment,index)=><p key={index}>{ownerStatus(payment.status)} · {bookingAmount(payment.amount,payment.currency)}</p>)}
    </section>}
   </div>
   <details className={styles.bookingDisclosure}><summary>Booking history and communications</summary>{history}{communications}</details>
   {!qr&&<details className={styles.bookingDisclosure}><summary>Ticket and check-in</summary>{pass}<p>Ticket unavailable.</p></details>}
  </article>;
 }
 return <BookingCard id={row.bookingId??row.id} initiallyOpen={selected} summary={selected?<div className={styles.detailSummary}><div><small>Reservation details</small><h2>{row.reference}</h2><span>{row.name}</span></div><AdminStatus status={row.status}>{ownerStatus(row.status)}</AdminStatus></div>:summary}>
  {(selected||!href)?<div className={styles.detail}>
   <div className={styles.detailGrid}>
    <section className={styles.section}><h3><AdminIcon name="users" size={18}/>Guest</h3><strong>{row.name}</strong>{row.email&&<p><a href={`mailto:${row.email}`}>{row.email}</a></p>}{row.phone&&<p><a href={`tel:${row.phone}`}>{row.phone}</a>{normalizeCustomerPhone(row.phone)&&<> · <a href={`https://wa.me/${normalizeCustomerPhone(row.phone)!.slice(1)}`} target="_blank" rel="noopener noreferrer">Open WhatsApp</a></>}</p>}<p>Reservation: {ownerStatus(row.status)}</p></section>
    <section className={styles.section}><h3><AdminIcon name="bus-front" size={18}/>Tour &amp; passengers</h3>{row.items.map((item,index)=><div key={index} className={styles.item}><strong>{item.product}</strong><p>{item.date??'Date unavailable'} · {item.time?.slice(0,5)??'Time unavailable'}</p><p>{item.quantity} passengers · {item.seats} occupied seats · {ownerStatus(item.status)}</p>{item.snapshot?<ul>{item.snapshot.lines.map(line=><li key={line.category}>{line.quantity} {passengerLabels[line.category]} · {bookingAmount(line.total,row.currency)}</li>)}</ul>:<p>Passenger breakdown unavailable.</p>} {item.date&&item.scheduleId&&item.time?<Link prefetch={false} href={`${root}/departures?date=${item.date}&schedule=${encodeURIComponent(item.scheduleId)}#departure-${item.time.slice(0,5)}`}>View departure <AdminIcon name="arrow-right" size={16}/></Link>:item.date&&<Link prefetch={false} href={`${root}/departures?view=calendar&date=${item.date}&fromBookings=1${item.productId?'&product='+encodeURIComponent(item.productId):''}${item.time?'#departure-'+item.time.slice(0,5):''}`}>View departure in calendar <AdminIcon name="arrow-right" size={16}/></Link>}</div>)}</section>
    <section className={styles.section}><h3><AdminIcon name="tags" size={18}/>Payment</h3><strong className={styles.total}>{bookingAmount(row.total,row.currency)}</strong><p>Payment: {bookingPaymentLabel(row)}</p>{row.payments.map((p,index)=><p key={index}>{ownerStatus(p.status)} · {bookingAmount(p.amount,p.currency)}</p>)}<small>Booking total, regardless of payment.</small></section>
    <section className={styles.section}><h3><AdminIcon name="mail" size={18}/>Communications</h3>{communications??<p>Communication status unavailable.</p>}</section>
    <section className={styles.section}><h3><AdminIcon name="ticket" size={18}/>Booking pass</h3><p>QR: {row.hasQr?(row.status==='cancelled'?'Retained · cancelled reservation':'Issued'):'Not issued'}.</p><p>Check-in: {row.checkedInAt?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Tirane'}).format(new Date(row.checkedInAt)):'Not checked in'}.</p>{qr}{holdNotes}</section>
    <section className={`${styles.section} ${styles.actions}`}><h3>Reservation actions</h3>{actions??<p>No actions available.</p>}</section>
   </div><details className={styles.technical}><summary>Technical reference</summary><p>Order: {row.id}</p></details>
  </div>:<p className={styles.inlineLink}><Link prefetch={false} href={href}>Open canonical booking details</Link></p>}
 </BookingCard>;
}
