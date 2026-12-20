import {BookingDate} from './booking-date';
import {randomUUID} from 'node:crypto';
import Link from 'next/link';
import {createSessionClient} from '@/modules/identity/supabase-server';
import {requirePermission} from '@/modules/identity/require-permission';
import {hasPermission} from '@/modules/identity/roles';
import {withOperatorService} from '@/modules/identity/operator-service';
import type {PassengerCategories,PassengerSnapshot} from '@/modules/booking/passengers';
import {BookingQr} from '@/components/public/booking-pass';
import {resendBookingRecipientEmail} from './email-actions';
import {emailAdminStatus} from '@/modules/integrations/email-admin-status';
import {canRetryEmail,emailOutcomeLabel} from '@/modules/integrations/email-delivery-status';
import {ownerStatus} from './presentation';
import {bookingListQuery,validBookingDay,bookingAmount,bookingPaymentLabel,type BookingRecordView} from './bookings-presentation';
import {BookingsWorkspace,type BookingEntry} from './bookings-workspace';
import {BookingRecord} from './booking-record';
import {BookingDeletionForm} from './booking-deletion-form';
import {BookingConfirmation} from './booking-confirmation';
import {StaffPassengers} from './staff-passengers';
import {MutationForm} from './mutation-form';
import {SubmitButton} from './submit-button';
import {manualBooking,cancelBooking,collectPayment,loadBookingDepartures,loadWalkInDepartures,deleteBooking,checkInDepartureParty,checkInDepartureTicket} from './booking-actions';
import {moveStaffBooking} from './booking-move-action';
import styles from './bookings.module.css';
import agenda from './departure-agenda.module.css';
function unavailable(message:string){return <div className={styles.workspace}><h1>Bookings</h1><p role="alert">{message} No partial booking details are shown.</p><Link prefetch={false} href="?">Retry without filters</Link></div>;}
export async function BookingsPanel({
  operatorId,
  result,
  create,
  date,
  email,
  requestId,
  q, status, page,
  booking: selectedBooking, departure, product, manifest, returnTo, time, inventory,
}: {
  operatorId: string;
  result?: string;
  create?: string;
  date?: string;
  email?: string;
  requestId?: string;
  q?:string;status?:string;page?:string;
  booking?: string; departure?: string; product?: string; manifest?: boolean; returnTo?: string; time?: string; inventory?: string;
}) {
  const context = await requirePermission(operatorId, "bookings.read");
  const client = await createSessionClient();
  if(selectedBooking&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selectedBooking))return unavailable('The booking link is invalid.');
  const day=validBookingDay(date),creating=create==='1';
  const searchEmail=email?.trim().toLowerCase().slice(0,254);
  const operator=await client.from('operators').select('timezone').eq('id',operatorId).single();
  if(operator.error)return unavailable('Booking dates are temporarily unavailable.');
  const now=new Date();
  let today:string;try{today=new Intl.DateTimeFormat('en-CA',{timeZone:operator.data.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}catch{return unavailable('Booking dates are temporarily unavailable.');}
  const bookingDay=day??(creating&&!manifest ? today : undefined);
  let departureChoices = client.from('departures').select('id,product_id,service_date,start_time')
    .eq('operator_id', operatorId).eq('status', 'scheduled');
  departureChoices = bookingDay ? departureChoices.eq('service_date',bookingDay)
    : departureChoices.gte('service_date',today);
  if(manifest&&creating){
    if(departure)departureChoices=departureChoices.eq('id',departure);
    else if(inventory&&time)departureChoices=departureChoices.eq('product_id',inventory).eq('start_time',time);
  }
  const query=(q??'').trim().slice(0,200),searchStatus=['confirmed','pending','cancelled','expired'].includes(status??'')?status!:'all';
  const pageNumber=/^[1-9]\d{0,5}$/.test(page??'')?Number(page):1;
  const [departures,products,searchResult,manifestItems]=await Promise.all([
    (creating||selectedBooking&&hasPermission(context.role,'bookings.create'))?departureChoices.order('service_date').order('start_time').limit(100):Promise.resolve({data:[],error:null}),
    client.from('products').select('id,title,inventory_product_id,status,type,active').eq('operator_id',operatorId).limit(100),
    manifest?Promise.resolve(null):withOperatorService(operatorId,'bookings.read',async(service,ctx)=>{
      const result=await service.rpc('search_admin_orders_v1',{p_operator:ctx.operatorId,p_actor:ctx.staffProfileId,p_query:query,p_day:day??null,p_email:searchEmail??null,p_status:searchStatus,p_page:pageNumber});
      if(result.error)throw Error('Booking search unavailable');return result.data as {ids:string[];total:number;page:number;pageSize:number};
    }).catch(()=>undefined),
    manifest&&departure?client.from('booking_items').select('order_id',{count:'exact'}).eq('operator_id',operatorId).eq('departure_id',departure).eq('status','confirmed'):{data:[],error:null,count:0},
  ]);
  if(manifestItems.error||manifestItems.count!==manifestItems.data?.length||departures.error||products.error||searchResult===undefined)return unavailable('Booking search is temporarily unavailable.');
  const categories:Record<string,PassengerCategories>=creating&&hasPermission(context.role,'bookings.create')&&departures.data.length
    ?await withOperatorService(operatorId,'bookings.create',async service=>{
      const inventoryIds=new Set(departures.data.map(d=>d.product_id));
      const ids=products.data.filter(p=>inventoryIds.has(p.id)||inventoryIds.has(p.inventory_product_id)).map(p=>p.id);
      const {data,error}=await service.rpc('admin_product_setup_batch_v1',{p_operator:operatorId,p_ids:ids,p_check:false,p_prices:true});
      if(error||ids.some(id=>!data?.[id]?.categories))throw Error('Passenger categories unavailable');
      return Object.fromEntries(ids.map(id=>[id,data[id].categories]));
    }):{};
  const ordersQuery=client.from('orders').select('id,customer_id,status,total,currency,collection_mode').eq('operator_id',operatorId).order('created_at',{ascending:false}).order('id',{ascending:false});
  let selectedOrderId:string|undefined;
  let selectedToken:string|null=null;
  if(selectedBooking){
    const selected=await client.from('bookings').select('order_id,qr_token').eq('operator_id',operatorId).eq('id',selectedBooking).maybeSingle();
    if(selected.error)return unavailable('Booking is temporarily unavailable.');
    selectedOrderId=selected.data?.order_id;
    selectedToken=selected.data?.qr_token??null;
  }
  const requestedIds=[...new Set(selectedBooking?[...(searchResult?.ids??[]),...(selectedOrderId?[selectedOrderId]:[])]:
    manifest?manifestItems.data.map(item=>item.order_id):searchResult!.ids)];
  const orders=requestedIds.length?await ordersQuery.in('id',requestedIds):{data:[],error:null};
  if (orders.error || (manifest&&orders.data.length!==requestedIds.length))
    return unavailable('Orders are temporarily unavailable.');
  const ids = orders.data.map((o) => o.id);
  // One result page plus a selected booking can reference at most 26 customers.
  const pageBound=(searchResult?.pageSize??25)+1;
  const customerIds=[...new Set(orders.data.map(o=>o.customer_id))];
  const none={data:[],error:null,count:0};
  const listIds=ids.filter(id=>id!==selectedOrderId);
  const [people, bookings, items, payments, details] = await Promise.all([
    customerIds.length?client.from("customers").select("id,name,email,phone",customerIds.length>pageBound?{count:"exact"}:{})
      .eq("operator_id", operatorId).in("id",customerIds):none,
    ids.length?(manifest&&departure&&hasPermission(context.role,'bookings.create')
      ?client.from("bookings").select("id,order_id,booking_reference,status,qr_token,checked_in_at,management_version",{count:"exact"})
      :client.from("bookings").select("id,order_id,booking_reference,status,checked_in_at,management_version",{count:"exact"}))
      .eq("operator_id", operatorId).in("order_id",ids):none,
    listIds.length?client
      .from("booking_items")
      .select("order_id,product_id,departure_id,quantity,occupied_seats,status",{count:"exact"})
      .eq("operator_id", operatorId)
      .in("order_id", listIds):none,
    ids.length&&hasPermission(context.role, "payments.collect")
      ? client
          .from("payments")
          .select("order_id,status,amount,currency",{count:"exact"})
          .eq("operator_id", operatorId)
          .in("order_id", ids)
      : Promise.resolve({ data: [], error: null, count:0 }),
    selectedOrderId&&ids.includes(selectedOrderId)
      ?client.from("booking_items").select("order_id,product_id,departure_id,quantity,occupied_seats,status,passenger_snapshot",{count:"exact"})
        .eq("operator_id",operatorId).eq("order_id",selectedOrderId)
      :none,
  ]);
  if (
    details.error || details.count!==details.data?.length || people.error ||
    bookings.error ||
    items.error ||
    payments.error || (customerIds.length>pageBound&&people.count!==people.data.length) || bookings.count!==bookings.data?.length || items.count!==items.data?.length || payments.count!==payments.data?.length
  )
    return unavailable('Booking details are temporarily unavailable.');
  const allItems=[...items.data.map(item=>({...item,passenger_snapshot:null})),...details.data];
  const preparedOrders=new Set(bookings.data.map(b=>b.order_id));
  const holdIds=manifest?[]:selectedBooking?(selectedOrderId?[selectedOrderId]:[]):orders.data.filter(o=>!preparedOrders.has(o.id)).map(o=>o.id);
  const holds=holdIds.length?await client.from('inventory_holds').select('order_id,status,expires_at',{count:'exact'}).eq('operator_id',operatorId).in('order_id',holdIds):{data:[],error:null,count:0};
  if(holds.error||holds.count!==holds.data?.length)return unavailable('Temporary seat reservations are unavailable.');
  const departureIds=[...new Set(allItems.map(i=>i.departure_id).filter(Boolean))];
  const itemDepartures = !manifest&&departureIds.length?await client.from("departures").select("id,service_date,start_time,schedule_id",departureIds.length>pageBound?{count:"exact"}:{})
    .eq("operator_id",operatorId).in("id",departureIds):none;
  if(itemDepartures.error||(!manifest&&departureIds.length>pageBound&&itemDepartures.count!==itemDepartures.data.length)) return unavailable('Departure details are temporarily unavailable.');
  const [deliveries,activity]=await Promise.all([
   selectedOrderId?client.from("notification_deliveries")
    .select("id,booking_id,status,channel,attempt_count,last_error_code,provider_status,provider_updated_at,provider_reason,provider_reference,recipient_type,event_type,manual,created_at")
    .eq("operator_id",operatorId).eq("booking_id",selectedBooking)
    .order("created_at",{ascending:false}).limit(100):{data:[],error:null},
   selectedOrderId?withOperatorService(operatorId,'bookings.read',async(service,ctx)=>
    service.from('operations_booking_events').select('kind,occurred_at').eq('operator_id',ctx.operatorId)
     .eq('booking_id',selectedBooking).order('sequence',{ascending:false}).limit(50)
   ).catch(()=>({data:null,error:true})):{data:[],error:null},
  ]);
  const messages:Record<string,string>={moved:'Booking moved to the selected departure.',deleted:'Booking permanently deleted. Financial and audit history retained. No refund was issued.',email_queued:'Confirmation emails requested. Check message status after refreshing.',created:'Reservation confirmed. Payment is due at the meeting point.',collected:'Full payment recorded at the meeting point.',cancelled:'Booking cancelled.',review:'Booking cancelled. Refund review requested. No refund issued.',departures_ready:'Departures loaded.',error:'Unable to complete the action. Check the latest booking details before retrying.'};
  const root=`/admin/${encodeURIComponent(operatorId)}`;
  const filters=bookingListQuery({day,email:searchEmail,query,status:searchStatus,page:searchResult?.page??pageNumber});
  const listHref=`${root}/bookings${filters.size?'?'+filters:''}`;
  const usableDepartures=departures.data.filter(d=>categories[d.product_id]);
  const selectedDeparture=departure??departures.data.find(row=>row.product_id===inventory&&row.start_time.slice(0,5)===time)?.id;
  const choices=usableDepartures.flatMap(d=>products.data.filter(p=>p.active&&p.status==='published'&&p.type==='van_tour'&&(p.inventory_product_id??p.id)===d.product_id).map(p=>({id:d.id,productId:p.id,label:`${d.service_date} ${d.start_time.slice(0,5)} | ${p.title}`,categories:categories[p.id]})));
  const departureOffers=choices.filter(option=>option.id===selectedDeparture&&(!product||option.productId===product));
  const preferred=departureOffers.length===1?departureOffers[0]:undefined;
  const departureReady=!manifest||departureOffers.length>0;
  const choicesForBooking=manifest?departureOffers:choices;
  const reservation=creating&&hasPermission(context.role,'bookings.create')? <BookingConfirmation message="Reserve seats now? Full payment is due at the meeting point."><MutationForm action={manualBooking.bind(null,operatorId)}>
    <input type="hidden" name="request_id" value={requestId&&/^[0-9a-f-]{36}$/i.test(requestId)?requestId:randomUUID()}/>
    <StaffPassengers lockedDeparture={manifest} departures={departureReady?choicesForBooking:[]} initialChoice={preferred?`${preferred.productId}/${preferred.id}`:undefined}/>
    <label>Guest name<input name="name" maxLength={200} autoComplete="name" required/></label><label>Email<input name="email" type="email" maxLength={254} autoComplete="email" required/></label><label>Phone<input name="phone" type="tel" maxLength={50} autoComplete="tel"/></label>
    <SubmitButton variant="primary" disabled={!choicesForBooking.length||!departureReady}>Confirm reservation</SubmitButton>
    {!departureReady?<p role="status">This departure is no longer available for walk-ins. <Link href={returnTo??root+'/departures'}>Back to departure</Link></p>:!choicesForBooking.length&&<p>No departures are ready to book. Choose a service date above.</p>}
    <small>{manifest?'We recheck seats, deadlines and prices at confirmation.':'Showing up to 100 departures. We recheck seats, deadlines and prices at confirmation.'}</small>
   </MutationForm></BookingConfirmation>:null;
  const creation=creating&&hasPermission(context.role,'bookings.create')?<section id="new-booking" className={styles.creation}>
   <div className={styles.creationTitle}><h2>{manifest?'Add walk-in':'New booking'}</h2><Link prefetch={false} href={returnTo??`${root}/bookings${day?'?date='+day:''}`}>Close</Link></div>
   <p>Confirm a reservation with payment due at the meeting point.</p>
   {(manifest && !selectedDeparture)&&<details open={!usableDepartures.length||!departureReady}><summary>Choose a service date</summary><p>Load departures from the schedule to start a booking.</p>
    <BookingConfirmation message="Add scheduled departures for this date? No seats will be reserved."><MutationForm action={returnTo?loadWalkInDepartures.bind(null,operatorId,returnTo):loadBookingDepartures.bind(null,operatorId)}><label>Service date<input type="date" name="date" defaultValue={day??today} readOnly={manifest} required/></label><SubmitButton variant="primary">Load departures</SubmitButton></MutationForm></BookingConfirmation>
   </details>}
   {manifest && selectedDeparture && departureReady && <p className={styles.departureSelection}><strong>Selected departure</strong> · {departureOffers[0].label.split(' | ')[0]}</p>}
   {manifest?reservation:<BookingDate key={day??today} date={day??today} action={loadBookingDepartures.bind(null,operatorId)}>{reservation}</BookingDate>}
  </section>:undefined;
  // Index related rows once instead of rescanning every collection for every card.
  const peopleById=new Map(people.data.map(p=>[p.id,p])),bookingByOrder=new Map(bookings.data.map(b=>[b.order_id,{...b,qr_token:b.id===selectedBooking?selectedToken:("qr_token" in b && typeof b.qr_token==="string"?b.qr_token:null)}]));
  const departureById=new Map(itemDepartures.data.map(d=>[d.id,d])),productById=new Map(products.data.map(p=>[p.id,p]));
  const group=<T extends {order_id:string|null}>(rows:T[])=>{const map=new Map<string,T[]>();for(const row of rows)if(row.order_id){const list=map.get(row.order_id)??[];list.push(row);map.set(row.order_id,list);}return map;};
  const itemsByOrder=group(allItems),paymentsByOrder=group(payments.data),holdsByOrder=group(holds.data);
  if(manifest){
   const parties=orders.data.flatMap(order=>{
    const booking=bookingByOrder.get(order.id);
    const partyItems=(itemsByOrder.get(order.id)??[]).filter(item=>item.departure_id===departure&&item.status==='confirmed');
    if(booking?.status!=='confirmed'||!partyItems.length)return [];
    const guests=partyItems.reduce((sum,item)=>sum+item.quantity,0),seats=partyItems.reduce((sum,item)=>sum+item.occupied_seats,0);
    const payment=hasPermission(context.role,'payments.collect')?bookingPaymentLabel({payments:paymentsByOrder.get(order.id)??[],collectionMode:order.collection_mode,orderStatus:order.status}):null;
    return [{booking,name:peopleById.get(order.customer_id)?.name??'Guest unavailable',guests,seats,payment}];
   });
   return <>
    <p>{parties.filter(party=>party.booking.checked_in_at).length} of {parties.length} {parties.length===1?'party':'parties'} checked in</p>
    {departure&&hasPermission(context.role,'bookings.create')&&<details className={`${agenda.summary} ${agenda.scan}`}><summary>Scan ticket</summary>
     <p>Scan the QR code or paste the ticket code.</p>
     <MutationForm action={checkInDepartureTicket.bind(null,operatorId,departure)}><label>Ticket code<input name="ticket" autoComplete="off" spellCheck={false} autoCapitalize="off" maxLength={64} required/></label><SubmitButton variant="primary">Check in ticket</SubmitButton></MutationForm>
    </details>}
    {creation}
    {parties.length?<ul className={agenda.parties} aria-label="Passenger parties">{parties.map(({booking,name,guests,seats,payment})=><li key={booking.id} className={agenda.party}>
     <Link prefetch={false} href={`${root}/bookings?booking=${booking.id}`}>{name}</Link>
     <p>{guests} {guests===1?'guest':'guests'}{guests!==seats&&` · ${seats} seats used`}</p>
     <div className={agenda.partyStatus}><span data-checked={booking.checked_in_at?true:undefined}>{booking.checked_in_at?'Checked in':'Awaiting check-in'}</span>{payment&&<span data-due={payment==='Due at meeting point'?true:undefined}>{payment}</span>}</div>
     {departure&&booking.qr_token&&!booking.checked_in_at&&hasPermission(context.role,'bookings.create')&&<BookingConfirmation message={`Check in ${name}’s party?`}><MutationForm action={checkInDepartureParty.bind(null,operatorId,departure,booking.id)}><input type="hidden" name="confirm" value="yes"/><SubmitButton variant="primary" className={agenda.checkIn} aria-label={`Check in ${name}’s party`}>Check in</SubmitButton></MutationForm></BookingConfirmation>}
    </li>)}</ul>:<p>No confirmed passenger bookings for this departure.</p>}
   </>;
  }
  const entries:BookingEntry[]=orders.data.map(order=>{
   const person=peopleById.get(order.customer_id),booking=bookingByOrder.get(order.id),orderItems=itemsByOrder.get(order.id)??[],orderPayments=paymentsByOrder.get(order.id)??[];
   const row:BookingRecordView={id:order.id,bookingId:booking?.id,reference:booking?.booking_reference??'Pending reservation',name:person?.name??'Guest unavailable',email:person?.email,phone:person?.phone,status:booking?.status??order.status,orderStatus:order.status,total:order.total,currency:order.currency,collectionMode:order.collection_mode,checkedInAt:booking?.checked_in_at,hasQr:!!booking?.qr_token,payments:orderPayments,paymentVisible:hasPermission(context.role,'payments.collect'),items:orderItems.map(i=>{const d=departureById.get(i.departure_id);return {scheduleId:d?.schedule_id,productId:i.product_id,product:productById.get(i.product_id)?.title??'Product unavailable',date:d?.service_date,time:d?.start_time,quantity:i.quantity,seats:i.occupied_seats,status:i.status,snapshot:i.passenger_snapshot as PassengerSnapshot|null};})};
   const selected=!!booking&&booking.id===selectedBooking;
   const singleItem = orderItems.length===1 ? orderItems[0] : null;
   const offer = singleItem ? productById.get(singleItem.product_id) : undefined;
   const moveTargets = selected && booking?.status==='confirmed' && !booking.checked_in_at &&
    order.collection_mode==='meeting_point' && orderPayments.every(payment=>payment.status==='failed') &&
    hasPermission(context.role,'bookings.create') && offer?.active && offer.status==='published' &&
    singleItem?.passenger_snapshot ? departures.data.filter(d =>
      d.id!==singleItem.departure_id && d.product_id===(offer.inventory_product_id??offer.id)) : [];
   const edit=booking && moveTargets.length>0 ? <>
      <h3>Move to another departure</h3>
      <MutationForm action={moveStaffBooking.bind(null,operatorId,booking.id,booking.management_version,order.total,filters.toString())}>
        <input type="hidden" name="request_id" value={randomUUID()}/>
        <label>New departure<select name="departure" defaultValue="" required>
          <option value="" disabled>Choose a departure</option>
          {moveTargets.map(departure=><option key={departure.id} value={departure.id}>{departure.service_date} · {departure.start_time.slice(0,5)}</option>)}
        </select></label>
        <p>The selected departure must have enough seats at the same fare.</p>
        <input type="hidden" name="confirm" value="yes"/>
        <SubmitButton variant="primary">Save changes</SubmitButton>
      </MutationForm>
    </>:undefined;
   const payment=hasPermission(context.role,'payments.collect')&&order.collection_mode==='meeting_point'&&order.status==='confirmed'&&!orderPayments.length&&<BookingConfirmation size="standard" title="Record payment" confirmLabel="Record payment" message={`Record full payment of ${bookingAmount(order.total,order.currency)} as received for ${row.reference}? This records receipt; it does not charge a card.`}><MutationForm action={collectPayment.bind(null,operatorId,order.id)}><label className={styles.check}><input type="checkbox" name="received" value="yes" required/>I received the full {bookingAmount(order.total,order.currency)} at the meeting point</label><SubmitButton variant="primary">Record payment received</SubmitButton></MutationForm></BookingConfirmation>;
   const checkIn=selected && booking?.status==='confirmed' && !booking.checked_in_at && booking.qr_token &&
    singleItem?.status==='confirmed' && singleItem.departure_id && row.items[0]?.date===today &&
    hasPermission(context.role,'bookings.create') ? <BookingConfirmation title="Check in guests?" confirmLabel="Check in"
      message={`Check in ${row.name}’s party for ${row.items[0].time?.slice(0,5)} today?`}>
      <MutationForm action={checkInDepartureParty.bind(null,operatorId,singleItem.departure_id,booking.id)} successMessage="Checked in.">
        <input type="hidden" name="confirm" value="yes"/><SubmitButton variant="primary">Check in</SubmitButton>
      </MutationForm>
    </BookingConfirmation> : null;
   const actions=<>
    {!selected&&payment}

    {hasPermission(context.role,'bookings.cancel')&&['pending','awaiting_payment','paid','confirmed'].includes(order.status)&&<details className={styles.cancel}><summary>Cancel this booking</summary><BookingConfirmation destructive title="Cancel booking?" confirmLabel="Cancel booking" message={`Cancel ${row.reference} and release its reserved seats? Paid bookings are flagged for review; no refund is issued.`}><MutationForm action={cancelBooking.bind(null,operatorId,order.id)}><label>Cancellation reason<textarea name="reason" maxLength={500} required/></label><label className={styles.check}><input type="checkbox" name="confirm" value="yes" required/>Confirm cancellation and release these seats</label><SubmitButton variant="danger-outline">Cancel booking</SubmitButton><p>Paid bookings are flagged for refund review. This does not issue a refund.</p></MutationForm></BookingConfirmation></details>}
    {selected&&booking&&hasPermission(context.role,'bookings.delete')&&<>
      <hr/>
      <BookingDeletionForm reference={row.reference} name={row.name}
       departure={row.items.map(item=>[item.date,item.time?.slice(0,5)].filter(Boolean).join(' · ')).filter(Boolean).join(' / ')||'Departure unavailable'}
       passengers={row.items.reduce((count,item)=>count+item.quantity,0)}
       seats={row.items.filter(item=>item.status==='confirmed').reduce((count,item)=>count+item.seats,0)||Number((holdsByOrder.get(order.id)??[]).some(hold=>hold.status==='active'))}
       financial={orderPayments.length>0||['paid','partially_refunded','refunded'].includes(order.status)}
       action={deleteBooking.bind(null,operatorId,booking.id,row.reference,filters.toString())}/>
    </>}
   </>;
   const history=deliveries.data?.filter(d=>d.booking_id===booking?.id)??[];
   const customerDelivery = history.find(delivery=>delivery.recipient_type==='customer');
   const emailConfig = booking && selected && hasPermission(context.role,'integrations.manage') ? emailAdminStatus(operatorId) : null;
   const communications = <>
    <p>Ticket email: {deliveries.error?'Status unavailable':customerDelivery?emailOutcomeLabel(customerDelivery):'No delivery recorded'}</p>
    {emailConfig && booking && <Link prefetch={false} href={`${root}/email?booking=${encodeURIComponent(booking.booking_reference)}`}>View email status</Link>}
   </>;
   const resend=booking && customerDelivery && emailConfig?.enabled && emailConfig.ready && canRetryEmail(customerDelivery) ?
      <MutationForm action={resendBookingRecipientEmail.bind(null,operatorId,booking.id,customerDelivery.id)}>
        <input type="hidden" name="request_id" value={randomUUID()}/>
        <label><input type="checkbox" name="confirm" value="yes" required/>Confirm resend to the booking email</label>
        <SubmitButton variant="primary">Resend ticket email</SubmitButton>
      </MutationForm>:undefined;
   const params=new URLSearchParams(filters);
   if(booking)params.set('booking',booking.id);
   const detailHref=booking?`${root}/bookings?${params}`:undefined;
   const eventLabels:Record<string,string>={confirmed:'Booking confirmed',modified:'Booking modified',cancelled:'Booking cancelled'};
   const events=activity.data?.filter(event=>event.kind in eventLabels)??[];
   const timeline=activity.error?<p>Booking activity unavailable.</p>:events.length?<ul>{events.map((event,index)=><li key={index}>
    {eventLabels[event.kind]} · <time dateTime={event.occurred_at}>{new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:operator.data.timezone}).format(new Date(event.occurred_at))}</time>
   </li>)}</ul>:<p>No booking activity recorded.</p>;
   const holdNotes=(holdsByOrder.get(order.id)??[]).filter(h=>h.status!=='consumed').map((h,i)=><p key={i}>Temporary seat reservation: {ownerStatus(h.status)} · ends {new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:operator.data.timezone}).format(new Date(h.expires_at))}.</p>);
   const content=<BookingRecord operatorId={operatorId} row={row} detailHref={detailHref}
     actions={!booking?actions:undefined} holdNotes={!booking?holdNotes:undefined}/>;
   return {id:order.id,status:row.status,searchText:'',content,
    active:selected,detail:selected?<BookingRecord operatorId={operatorId} row={row} selected
      quickActions={checkIn||payment ? <div className={styles.quickActions}>{checkIn}
        {payment&&<details><summary data-admin-action="secondary">Record payment</summary>{payment}</details>}
      </div> : null} actions={<>{resend}{actions}</>} edit={edit}
      communications={communications} history={timeline} listHref={listHref}
      qr={booking?.qr_token?<BookingQr token={booking.qr_token}/>:undefined}
      holdNotes={holdNotes}/>:undefined};

  });
  return <BookingsWorkspace operatorId={operatorId} today={today} day={day} email={searchEmail} selectedBooking={selectedBooking} entries={entries} listHref={listHref} creation={creation} canCreate={hasPermission(context.role,'bookings.create')} serverSearch={{query,status:searchStatus,page:searchResult?.page??1,total:searchResult?.total??entries.length,pageSize:25}} limited={orders.data.length<requestedIds.length} result={result?messages[result]??messages.error:undefined}/>;
}
