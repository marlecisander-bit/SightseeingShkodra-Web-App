'use client';
import {useState,useSyncExternalStore,type ReactNode} from 'react';
import Link from 'next/link';
import Form from 'next/form';
import {AdminActionLink,AdminButton,AdminButtonGroup} from './admin-controls';
import {AdminIcon} from './admin-icon';
import {bookingListQuery,bookingMatches,bookingStatuses,type BookingListStatus} from './bookings-presentation';
import {ownerStatus} from './presentation';
import styles from './bookings.module.css';
const subscribe=()=>()=>{};
const clientReady=()=>true,serverReady=()=>false;
export type BookingEntry={id:string;status:string;searchText:string;content:ReactNode;active?:boolean;detail?:ReactNode};
export function BookingsWorkspace({overview,operatorId,today,day,email,selectedBooking,entries,listHref:backHref,creation,canCreate,result,limited,serverSearch}:{overview?:ReactNode;operatorId:string;today:string;day?:string;email?:string;selectedBooking?:string;entries:BookingEntry[];listHref?:string;creation?:ReactNode;canCreate:boolean;result?:string;limited:boolean;serverSearch?:{query:string;status:string;page:number;total:number;pageSize:number}}){
 const ready=useSyncExternalStore(subscribe,clientReady,serverReady);
 const [search,setSearch]=useState(serverSearch?.query??''),[status,setStatus]=useState<BookingListStatus>((serverSearch?.status as BookingListStatus)??'all');
 const root=`/admin/${encodeURIComponent(operatorId)}`,base=`${root}/bookings`;
 const listHref=(selectedDay?:string,page?:number)=> {
  const query=bookingListQuery({day:selectedDay,email,query:serverSearch?.query,status:serverSearch?.status,page});
  return query.size?`${base}?${query}`:base;
 };
 const visible=selectedBooking||serverSearch?entries:entries.filter(row=>bookingMatches(row,search,status));
 const pagination=(label:string)=>serverSearch?<nav className={styles.filters} aria-label={label}>{[-1,1].map(delta=>{const target=serverSearch.page+delta;if(target<1||delta===1&&target>Math.ceil(serverSearch.total/serverSearch.pageSize))return null;const params=new URLSearchParams({page:String(target),q:serverSearch.query,status:serverSearch.status,...(day?{date:day}:{}),...(email?{email}:{} )});return <Link key={delta} prefetch={false} href={`${base}?${params}`}>{delta<0?'← Previous':'Next →'}</Link>;})}</nav>:null;
 const selected=visible.find(entry=>entry.active);
 const detail=selected?.detail??(!serverSearch&&visible.length===1?visible[0].content:undefined);
 return <div className={styles.workspace} data-bookings-workspace>
  <div className={selectedBooking?styles.bookingSplit:undefined}>
  <div className={styles.bookingResultsPane}>
  <header className={styles.header}><div><h1>Bookings</h1></div>
   {canCreate&&!selectedBooking&&<AdminActionLink variant="primary" data-inline-new-booking href={`${base}?${new URLSearchParams({...(day?{date:day}:{}),create:'1'})}#new-booking`}><AdminIcon name="ticket" size={18}/>New booking</AdminActionLink>}
  </header>
  {result&&<p role="status" className={styles.notice}>{result}</p>}
  {overview}
  {serverSearch?<Form action={base} prefetch={false} className={styles.serverControls} key={[serverSearch.query,serverSearch.status,day,email].join(':')}>
   <label className={styles.search}><AdminIcon name="search" size={18}/><span className={styles.sr}>Search bookings</span><input id="booking-search" name="q" type="search" maxLength={200} defaultValue={serverSearch.query} placeholder="Search guest or reference"/></label>
   <AdminButton variant="secondary" type="submit" className={styles.searchSubmit}><AdminIcon name="search" size={18}/><span className={styles.sr}>Search</span></AdminButton>
   <nav className={styles.filters} aria-label="Booking date filters"><Link prefetch={false} aria-current={day===today?'page':undefined} href={listHref(today)}>Today</Link><Link prefetch={false} aria-current={!day?'page':undefined} href={listHref()}>All bookings</Link></nav>
   <details className={styles.lookup}><summary><AdminIcon name="settings-2" size={18}/> Filters{day||email||serverSearch.status!=='all'?' · Applied':''}</summary><label>Departure date<input type="date" name="date" defaultValue={day}/></label>
   <label>Customer email<input type="email" name="email" defaultValue={email} maxLength={254}/></label>
   <label>Status<select name="status" defaultValue={serverSearch.status}>{bookingStatuses.map(value=><option key={value} value={value}>{value==='all'?'All statuses':ownerStatus(value)}</option>)}</select></label>
   <AdminButtonGroup><AdminActionLink variant="quiet" href={base}>Clear filters</AdminActionLink><AdminButton type="submit">Apply filters</AdminButton></AdminButtonGroup></details>
  </Form>:!selectedBooking&&<div className={styles.controls}>
   <label className={styles.search}><AdminIcon name="users" size={18}/><span className={styles.sr}>Filter these results</span><input type="search" disabled={!ready} placeholder="Filter these results" value={search} onChange={e=>setSearch(e.target.value)} aria-describedby="booking-search-scope"/></label>
   <nav className={styles.filters} aria-label="Booking date filters"><Link prefetch={false} aria-current={day===today?'page':undefined} href={`${base}?date=${today}`}>Today</Link><Link prefetch={false} aria-current={!day&&!selectedBooking&&!email?'page':undefined} href={base}>All bookings</Link><Link prefetch={false} href={`${root}/departures?fromBookings=1${day?'&date='+day:''}`}>Schedule</Link></nav>
   <label className={styles.statusFilter}>Reservation status <select disabled={!ready} value={status} onChange={e=>setStatus(e.target.value as BookingListStatus)}>{bookingStatuses.map(value=><option key={value} value={value}>{value==='all'?'All statuses':ownerStatus(value)}</option>)}</select></label>
   <details className={styles.lookup}><summary>Date &amp; email lookup</summary><Form action={base} prefetch={false}><label>Departure date<input type="date" name="date" defaultValue={day}/></label><label>Customer email (exact match)<input name="email" type="email" defaultValue={email} maxLength={254}/></label><AdminButton type="submit">Find bookings</AdminButton><Link prefetch={false} href={base}>Clear lookup</Link></Form></details>
  </div>}
  {!selectedBooking&&serverSearch&&<p role="status" className={serverSearch.total<=serverSearch.pageSize&&serverSearch.page===1?styles.sr:undefined}>{serverSearch.total} matching {serverSearch.total===1?'booking':'bookings'} · Page {serverSearch.page} of {Math.max(1,Math.ceil(serverSearch.total/serverSearch.pageSize))}</p>}
  {!selectedBooking&&!serverSearch&&<p id="booking-search-scope" className={styles.scope}>Search and status filter loaded results only. {limited?'Showing the latest 100 matches.':'Showing up to 100 recent matches.'} Use date &amp; email lookup for other bookings.</p>}
  {pagination("Booking result pages")}
  {email&&<p className={styles.scope}>Exact-email lookup: {email}</p>}
  {creation}
  {day&&visible.length>0&&!selectedBooking&&<h2 className={styles.dayHeading}>{new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(day))}</h2>}
  {!selectedBooking&&<div className={styles.tableHeader} aria-hidden="true"><span>Guest &amp; reference</span><span>Departure &amp; guests</span><span>Reservation / payment</span><span>Value</span></div>}
  <div className={styles.list} aria-label="Booking results">
   {visible.map(row=><div key={row.id} data-booking-active={row.active||undefined}>{row.content}</div>)}
  </div>
  {pagination("Booking result pages, bottom")}
  {!visible.length&&<section className={styles.empty}><AdminIcon name="ticket"/><h2>{serverSearch?'No bookings on this page':entries.length?'No loaded bookings match':'No bookings found'}</h2><p>{serverSearch?'Try a different search or clear the filters.':entries.length?'Try a different search or status.':'Try a different departure date or exact email lookup.'}</p>{!serverSearch&&(search||status!=='all')&&<AdminButton variant="secondary" onClick={()=>{setSearch('');setStatus('all');}}>Reset loaded filters</AdminButton>}</section>}
  <details className={styles.lookup}><summary>Payments, changes and cancellations</summary><p>Collect the balance at the meeting point. Use the guest’s booking link for changes. Cancelling a paid booking requests a refund review. No refund is issued automatically.</p></details>
  </div>
  {selectedBooking&&<div className={styles.bookingDetailPane}>
   {detail??<><Link prefetch={false} href={backHref??base} className={styles.back}>← Back to bookings</Link><h1>Booking unavailable</h1><p role="status">This booking is unavailable. It may have been deleted.</p></>}
  </div>}
  </div>
 </div>;
}
