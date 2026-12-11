import { PublicAnchor, PublicDate, PublicMoney, PublicPassenger, PublicText } from "./public-locale";
import {reservationLabel} from '@/modules/booking/products';
import { meetingPoint } from "@/modules/booking/meeting-point";
import { passengerCaption, bookingMoney } from "./booking-presentation";
import type { PendingOrder } from '@/modules/booking/contracts';
import { bookingQrMatrix } from '@/modules/booking/qr-matrix';
import {DownloadBookingPass} from "./download-booking-pass";
import styles from './booking-pass.module.css';
export function BookingQr({token}:{token:string}) {
  const matrix=bookingQrMatrix(token),quiet=4,size=matrix.size+quiet*2;
  let path='';
  for(let y=0;y<matrix.size;y++)for(let x=0;x<matrix.size;x++)if(matrix.get(y,x))path+='M'+(x+quiet)+' '+(y+quiet)+'h1v1h-1z';
  return <svg className={styles.qr} role="img" aria-label="Your unique booking QR code" viewBox={'0 0 '+size+' '+size} width="205" height="205" shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff"/><path d={path} fill="#000"/></svg>;
}
export function BookingPassCard({order}:{order:PendingOrder}) {
  const confirmed=order.bookingStatus==='confirmed';
  return <section className={styles.pass} aria-label="Booking pass">
    <div className={styles.confirmation} aria-hidden="true">{confirmed?'✓':'!'}</div>
    <h3><PublicText text={confirmed?"You're booked!":'Booking '+(order.bookingStatus??order.status)}/></h3>
    {confirmed&&order.pass ? <BookingQr token={order.pass.token}/> : confirmed&&<p role="status"><PublicText text={"Reload this page to retrieve your QR pass."}/></p>}
    {confirmed&&<><p className={styles.facts}>{order.pass?.departures.map((d,i)=><strong key={i}>{d.date} · {d.time.slice(0,5)}<PublicText text={"Shkodër time"}/></strong>)}</p>
    <p><strong>{(order.meetingPoint??meetingPoint).name}</strong><br/><a href={(order.meetingPoint??meetingPoint).url} target="_blank" rel="noreferrer"><PublicText text={"Boarding directions"}/></a></p></>}
    <p className={styles.reference}><PublicText text={"Booking reference"}/><br/><strong>{order.bookingReference??order.orderId}</strong></p>
    <div>{order.items.flatMap(i=>i.passengerSnapshot?.lines??[]).map((l,i)=><p key={i}><PublicPassenger category={l.category} quantity={l.quantity}/> <PublicText text={l.category==="infant"&&l.total===0?"Free":bookingMoney(l.total,order.currency)}/></p>)}</div><div className={styles.facts}>{order.pass?.departures.map((d,i)=><div key={i}><strong><PublicDate value={d.date+"T12:00:00Z"} options={{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}}/></strong><span>{d.time.slice(0,5)} | {d.guests} <PublicText text={d.guests===1?'guest':'guests'}/></span></div>)}<strong><PublicMoney amount={order.total} currency={order.currency}/></strong></div>
    {order.items.map(item=>item.reservationSnapshot&&<p key={item.id}><PublicText text={reservationLabel(item.reservationSnapshot)}/></p>)}
    <h4><PublicText text={"Your booking pass"}/></h4>
    <p><PublicText text={confirmed?'Show this QR code to our staff when you arrive.':'This booking is not valid for boarding. Contact staff for assistance.'}/></p>
    {order.pass?.checkedInAt&&<p><PublicText text={"Checked in: "}/>{new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Tirane'}).format(new Date(order.pass.checkedInAt))}</p>}
    <p className={styles.payment}><PublicText text={order.status==='cancelled'?'Reservation cancelled.':order.paymentStatus==='paid'?'Payment received.':'Pay at the van by cash or card.'}/></p>
    {confirmed&&<p>{(order.meetingPoint??meetingPoint).directions}</p>}
    {order.managementToken&&<PublicAnchor className="p-button p-button-booking" href={"/booking/manage#token="+order.managementToken}><PublicText text={"Manage booking"}/></PublicAnchor>}
    <p className={styles.instructions}><PublicText text={"Keep your booking pass and private management link. Online changes close 15 minutes before departure."}/></p>
  </section>;
}

export function CompactBookingPass({order,title,customerName}:{order:PendingOrder;title?:string;customerName?:string}) {
  const point=order.meetingPoint??meetingPoint;
  const reference=order.bookingReference??order.orderId;
  const passengerLines=order.items.flatMap(item=>item.passengerSnapshot?.lines.filter(line=>line.quantity>0)??[]);
  const payment=order.paymentStatus==="paid" ? "Paid" : order.collectionMode==="online" ? "Payment pending" : "Pay at the van · Cash or card";
  return <section className="p-compact-boarding-pass" aria-label="Boarding ticket">
    <header className="p-boarding-pass-success">
      <div className="p-boarding-pass-check" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6"/></svg>
      </div>
      <div>
        <h3 className="p-screen-reader-only"><PublicText text={"Booking confirmed"}/></h3>
        {customerName?.trim() && <p className="p-boarding-pass-name">{customerName.trim()}</p>}
        {title && <p className="p-boarding-pass-tour"><PublicText text={title}/></p>}
      </div>
    </header>
    {order.pass?.departures.map((departure,index)=><div className="p-boarding-pass-departure" key={index}>
      <div><span><PublicText text={"Boarding date"}/></span><strong><PublicDate value={departure.date+"T12:00:00Z"} options={{weekday:"short",day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}}/></strong></div>
      <div><span><PublicText text={"Shkodra time"}/></span><strong className="p-boarding-pass-time">{departure.time.slice(0,5)}</strong></div>
    </div>)}
    {order.pass && <BookingQr token={order.pass.token}/>}
    <div className="p-boarding-pass-reference">
      <span><PublicText text={order.pass ? "Show the QR code to the driver" : "Show this reference to the driver"}/></span>
      <strong>{reference}</strong>
    </div>
    <dl className="p-boarding-pass-facts">
      <div><dt><PublicText text={"Passengers"}/></dt><dd>{passengerLines.length
        ? passengerLines.map(line=>passengerCaption(line.category,line.quantity)).join(" · ")
        : `${order.items.reduce((count,item)=>count+item.quantity,0)} guests`}</dd></div>
      <div><dt><PublicText text={"Meeting point"}/></dt><dd><PublicText text={point.name}/><a href={point.url} target="_blank" rel="noopener noreferrer"><PublicText text={"Open in Google Maps"}/></a></dd></div>
      <div className="p-boarding-pass-total"><dt><PublicText text={"Total"}/></dt><dd>{bookingMoney(order.total,order.currency)}<small><PublicText text={payment}/></small></dd></div>
    </dl>
    <div className="p-boarding-pass-actions">
      <DownloadBookingPass/>
      {order.managementToken&&<PublicAnchor className="p-text-button" href={"/booking/manage#token="+order.managementToken}><PublicText text={"Manage booking"}/></PublicAnchor>}
    </div>
  </section>;
}
