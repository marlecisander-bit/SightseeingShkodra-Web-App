import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {dashboardRowLimit} from '@/modules/dashboard/daily-bookings';
import {readDailyDepartureBoard,resolveDepartureDay} from '@/modules/dashboard/daily-departures-server';
import type {StaffContext} from '@/modules/identity/authorization';

type Party = {id: string; name: string; guests: number; seats: number; adminPath: string};
type ManifestDeparture = {id: string; scheduleId: string | null; time: string; title: string; booked: number; available: number | null; capacity?: number; status?: string | null; salesClosed?: boolean; parties: Party[]};
type ManifestRow = {
 quantity: number;
 occupied_seats: number;
 departure: {id: string; start_time: string; schedule_id: string | null};
 product: {title: string};
 order: {booking: {id: string}; customer: {name: string}};
};

export function isOperationsDate(value: string) {
 return /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + 'T12:00:00Z')) &&
  new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value;
}

export async function readOperationsMonth(client: SupabaseClient, context: StaffContext, monthStart: string) {
 const operator = context.operatorId;
 const monthEnd = new Date(monthStart + 'T12:00:00Z');
 monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
 const lastDate = monthEnd.toISOString().slice(0, 10);
 const {data, count, error} = await client.from('departures').select(
  'service_date,items:booking_items!inner(order:orders!inner(booking:bookings!inner()))',
  {count:'exact'},
 ).eq('operator_id',operator).gte('service_date',monthStart).lte('service_date',lastDate)
  .eq('items.operator_id',operator).eq('items.status','confirmed')
  .eq('items.order.operator_id',operator).eq('items.order.status','confirmed')
  .eq('items.order.booking.operator_id',operator).eq('items.order.booking.status','confirmed')
  .limit(dashboardRowLimit + 1).abortSignal(AbortSignal.timeout(5000));
 if (error || !data || count !== data.length || data.length > dashboardRowLimit) return null;
 return {bookedDates: [...new Set(data.map(row => row.service_date as string))].sort()};
}

export async function readOperationsDay(client: SupabaseClient, context: StaffContext, serviceDate: string | undefined, now: Date, includeClosed = false) {
 const operator = context.operatorId;
 const resolvedDay = serviceDate === undefined ? await resolveDepartureDay(client, context, now) : undefined;
 const date = serviceDate ?? resolvedDay?.date;
 if (!date) return null;
 const [board, items] = await Promise.all([
  readDailyDepartureBoard(client, context, now, date, includeClosed, resolvedDay ?? undefined),
  client.from('booking_items').select(
   'quantity,occupied_seats,departure:departures!inner(id,start_time,schedule_id),product:products!inner(title),order:orders!inner(booking:bookings!inner(id),customer:customers!inner(name))',
   {count:'exact'},
  ).eq('operator_id',operator).eq('status','confirmed')
   .eq('departure.operator_id',operator).eq('departure.service_date',date)
   .eq('product.operator_id',operator)
   .eq('order.operator_id',operator).eq('order.status','confirmed')
   .eq('order.booking.operator_id',operator).eq('order.booking.status','confirmed')
   .eq('order.customer.operator_id',operator)
   .order('id').limit(dashboardRowLimit + 1).abortSignal(AbortSignal.timeout(5000))
   .overrideTypes<ManifestRow[], {merge: false}>(),
 ]);
 if (!board) return null;
 const partial = serviceDate === undefined
  ? {date, timezone: board.timezone, departures: board.departures, manifestIncluded: false}
  : null;
 if (items.error || !items.data || items.count !== items.data.length || items.data.length > dashboardRowLimit) return partial;

 const departures = new Map<string, ManifestDeparture>(
  board.departures.map(departure => [departure.id, {...departure, parties: []}]),
 );
 const extraTitles = new Map<string, Set<string>>();
 const parties = new Map<string, Party>();
 for (const item of items.data) {
  const {departure, order, product} = item;
  if (!departure?.id || !order?.booking?.id || !order?.customer?.name || !product?.title) return partial;
  let entry = departures.get(departure.id);
  if (!entry) {
   entry = {id: departure.id, scheduleId: departure.schedule_id, time: departure.start_time.slice(0, 5), title: '', booked: 0, available: null, parties: []};
   departures.set(entry.id, entry);
   extraTitles.set(entry.id, new Set());
  }
  // A dated departure can still have a manifest after its offer or calendar slot closes.
  const titles = extraTitles.get(entry.id);
  if (titles) {
   titles.add(product.title);
   entry.title = [...titles].join(' / ');
   entry.booked += item.occupied_seats;
  }
  const id = order.booking.id;
  const key = entry.id + ':' + id;
  let party = parties.get(key);
  if (!party) {
   party = {id, name: order.customer.name, seats: 0, guests: 0, adminPath: `/admin/${operator}/bookings?booking=${id}`};
   parties.set(key, party);
   entry.parties.push(party);
  }
  party.seats += item.occupied_seats;
  party.guests += item.quantity;
 }
 return {
  date,
  timezone: board.timezone,
  ...(serviceDate === undefined ? {manifestIncluded: true} : {}),
  departures: [...departures.values()].sort((a,b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id)),
 };
}
