type Item = {order_id:string; quantity:number};
type Order = {id:string; status:string; collection_mode:string};

export function todaySummary(items:Item[], confirmed:string[], orders:Order[], paid:string[], times:string[], clock:string) {
  const booked = new Set(confirmed);
  const parties = new Set<string>();
  let passengers = 0;
  for (const item of items) {
    if (!booked.has(item.order_id)) continue;
    passengers += item.quantity;
    parties.add(item.order_id);
  }
  const recorded = new Set(paid);
  const due = orders.filter(order => parties.has(order.id) && order.status === 'confirmed' &&
    order.collection_mode === 'meeting_point' && !recorded.has(order.id)).length;
  const next = times.map(time => time.slice(0,5)).filter(time => time > clock).sort()[0];
  return {bookings: parties.size, passengers, due, next};
}
