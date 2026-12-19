import { createClient } from '@supabase/supabase-js';
import { getBookableProducts } from '@/modules/booking/products-server';
import { activePublicOffer } from '@/modules/booking/products';
import { quoteAvailability } from '@/modules/booking/availability';
import { plannerClock } from '@/modules/content/day-planner';
import { serviceForSchedule, type Schedule, type Slot, type ServiceRow } from '@/modules/tracking/route-service';

// Fixed tenant and offer. Never ensure a date, create a departure or take a hold.
async function readSchedule(): Promise<Schedule | null> {
  const operator = process.env.PUBLIC_OPERATOR_ID;
  const product = activePublicOffer(await getBookableProducts());
  if (!operator || !product) return null;
  const signal = AbortSignal.timeout(7000);
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (url, init) => fetch(url, { ...init, signal, cache: 'no-store' }) },
  });
  const {date, time} = plannerClock();
  const inventory = await client.rpc('inventory_product_v1', {p_product: product.id}).throwOnError();
  if (!inventory.data) return null;
  const schedules = await client.from('service_schedules').select('id')
    .eq('operator_id',operator).eq('product_id',inventory.data).throwOnError();
  const ids = schedules.data.filter(s => !product.seasonScheduleId || product.seasonScheduleId === s.id);
  if (product.seasonScheduleId && !ids.length) return null;
  let todayRows: ServiceRow[] = [];
  async function times(day: string) {
    const [departures, ...calendar] = await Promise.all([
      client.from('departures').select('start_time,status,schedule_id,vehicle_id,departure_operations(state,pinned_route_product,pinned_route_version)').eq('operator_id',operator).eq('product_id',inventory.data)
        .eq('service_date',day).throwOnError(),
      ...ids.map(s => client.rpc('effective_schedule_times_v1',{p_schedule_id:s.id,p_date:day}).throwOnError()),
    ]);
    const dated: ServiceRow[] = departures.data;
    if (day === date) todayRows = dated;
    const standalone = dated.filter(row => !row.schedule_id && row.status === 'scheduled');
    const rows: {start_time:string}[] = [...(product?.seasonScheduleId ? [] : standalone), ...calendar.flatMap(r => r.data)];
    return [...new Set(rows.map(row => row.start_time.slice(0,5)))].sort();
  }
  const today = await times(date);
  const slots: Slot[] = today.map(t => ({time:t,state:t <= time ? 'Departed' : 'Check availability'}));
  const result: Schedule = {slug:product.slug,date,slots};
  result.service = serviceForSchedule(result, product.seasonRouteVersion, todayRows, Date.now(), product.seasonScheduleId);
  const next = slots.find(slot => slot.time > time);
  if (!next) {
    const day = await client.rpc('next_operational_date_v1',{p_operator:operator,p_product:inventory.data,p_after:date});
    if (day.data && day.data > date) {
      const first = await times(day.data).catch(() => []);
      if (first.length) result.nextDay = { date:day.data, time:first[0] };
    }
    return result;
  }
  const [snapshot, cutoff] = await Promise.all([
    client.rpc('read_dated_availability_v1',{p_operator_id:operator,p_product_id:product.id,p_date:date}),
    client.rpc('booking_cutoff_v1',{p_date:date,p_time:next.time}),
  ]);
  if (Date.parse(cutoff.data) <= Date.now()) next.state = 'Booking closed';
  if (snapshot.data) {
    try {
      const quote = quoteAvailability({version:1,operatorId:operator,productId:product.id,date,guests:1},snapshot.data);
      for (const slot of slots) {
        if (slot.state !== 'Check availability') continue;
        const matches = quote.departures.filter(d => d.startTime.slice(0,5) === slot.time);
        if (matches.length) slot.state = matches.some(d => d.available) ? 'Available' : 'Fully booked';
      }
    } catch { /* Keep the timetable when inventory is unconfirmed. */ }
  }
  return result;
}

export async function GET() {
  const schedule = await readSchedule().catch(() => null);
  return Response.json(schedule, {headers:{'Cache-Control':'no-store'}});
}
