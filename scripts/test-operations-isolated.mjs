import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(new URL(url).hostname,'127.0.0.1');
const key=process.env.SUPABASE_SECRET_KEY;
const client=createClient(url,key,{auth:{persistSession:false}});
const operator=process.env.PUBLIC_OPERATOR_ID;
const fixture={};
const origin='http://127.0.0.1:4490/api/operations';
if (process.env.OPERATIONS_TEST_ENABLED!=='true' || process.env.VERCEL_ENV) {
 throw Error('Explicit isolated Operations test configuration is required.');
}
async function must(p,label) {
 const {error,data}=await p;
 if(error)throw Error(label+': '+error.message);
 return data;
}
async function createStaff(role) {
 const email='operations-'+randomUUID()+'@example.test';
 const password='Test-'+randomUUID();
 const {user}=await must(client.auth.admin.createUser({email,password,email_confirm:true}),'synthetic '+role);
 await must(client.from('staff_profiles').insert({operator_id:operator,auth_user_id:user.id,role,is_active:true}),role+' membership');
 return {email,password};
}
const credentials=await createStaff('owner');
async function request(query='',body,token) {
 const response=await fetch(origin+query,{method:body?'POST':'GET',headers:{
  ...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})
 },body:body?JSON.stringify(body):undefined});
 const result=await response.json();
 return {status:response.status,result};
}
const signin=await request('',{action:'signin',...credentials});
assert.equal(signin.status,200,JSON.stringify(signin.result));
const token=signin.result.accessToken;
assert.equal((await request('?view=today')).status,401);
assert.equal((await request('',{action:'signin',...await createStaff('operations')})).status,403);
const fakeDevice=randomBytes(32).toString('hex');
assert.equal((await request('',{action:'register',token:fakeDevice},token)).status,200);
assert.equal((await request('',{action:'register',token:fakeDevice},token)).status,200);
const today=await request('?view=today',null,token);
assert.equal(today.status,200,JSON.stringify(today.result));
assert.equal(today.result.timezone,'Europe/Tirane');
console.log('Today',today.result.date,today.result.departures.map(d=>[d.time,d.booked,d.available]));
const user=await must(client.from('staff_profiles').select('id').eq('auth_user_id',signin.result.userId).eq('operator_id',operator).single(),'owner id');
const initial=await request('',null,token);
assert.equal(initial.status,200);
console.log('Authenticated feed',initial.result.items.length);
try{
 const products=await must(client.from("products").select("id").eq("operator_id",operator).eq("status","published").eq("active",true),"active product");
 fixture.product=products[0].id;
 await must(client.rpc("ensure_schedule_date_v1",{p_operator_id:operator,p_product_id:fixture.product,p_date:today.result.date}),"prepare synthetic departures");
 const scheduled=await must(client.from('departures').select('id,service_date,start_time,product_id').eq('operator_id',operator)
  .eq('product_id',fixture.product).eq('status','scheduled').gte('service_date',today.result.date)
  .order('service_date').order('start_time'),'departures');
 const future=scheduled.filter(x=>Date.parse(x.service_date+'T'+x.start_time+'+01:00')>Date.now()+3600000);
 if(future.length<2)throw Error('Two future synthetic departure slots required.');
 const [first,second]=future;
 const args={p_operator_id:operator,p_actor_id:user.id,p_departure_id:first.id,p_request_id:randomUUID(),p_quantity:1,
  p_name:'Synthetic Native Booking',p_email:'native-booking@example.test',p_phone:null,p_counts:{adult:1,child:0,infant:0},p_product:fixture.product};
 const order=await must(client.rpc('create_staff_product_booking_v1',args),'admin confirmation');
 const orderId=order.orderId;
 const booking=await must(client.from('bookings').select('id,management_token,management_version').eq('operator_id',operator).eq('order_id',orderId).single(),'booking');
 const item=await must(client.from('booking_items').select('total_price').eq('operator_id',operator).eq('order_id',orderId).single(),'item');
 await must(client.rpc('modify_customer_booking_v1',{p_token:booking.management_token,p_version:booking.management_version,p_departure:second.id,
  p_counts:args.p_counts,p_expected_total:item.total_price,p_request:randomUUID()}),'public modification');
 await must(client.rpc('cancel_order_v1',{p_operator_id:operator,p_order_id:orderId,p_actor_id:user.id,p_reason:'Isolated Operations verification'}),'admin cancellation');
 const feed=await request('',null,token);
 const events=feed.result.items.filter(x=>x.booking_id===booking.id);
 assert.deepEqual(events.map(x=>x.kind),['cancelled','modified','confirmed']);
 assert.notEqual(events[1].changes.before.time+events[1].changes.before.date,events[1].changes.after.time+events[1].changes.after.date);
 assert(!JSON.stringify(events).includes('@example.test'));
 const detail=await request('?event='+events[1].id,null,token);
 assert.equal(detail.result.items[0].id,events[1].id);
 const owed=await must(client.rpc('operations_claim_push'),'claim jobs');
 const relevant=owed.filter(job=>job.token===fakeDevice);
 assert.equal(relevant.length,3);
 const duplicate=await must(client.rpc('operations_claim_push'),'check leases');
 assert.equal(duplicate.filter(job=>job.token===fakeDevice).length,0);
 const [retry,...rest]=relevant;
 await must(client.rpc('operations_finish_push',{p_id:retry.id,p_lease:retry.lease,p_result:'retry'}),'record temporary rejection');
 for(const job of rest)await must(client.rpc('operations_finish_push',{p_id:job.id,p_lease:job.lease,p_result:'sent'}),'simulate provider acceptance');
 await new Promise(resolve=>setTimeout(resolve,2200));
 const retried=(await must(client.rpc('operations_claim_push'),'retry queue')).filter(job=>job.token===fakeDevice);
 assert.equal(retried.length,1);
 assert.equal(retried[0].id,retry.id);
 assert.notEqual(retried[0].lease,retry.lease);
 await must(client.rpc('operations_finish_push',{p_id:retried[0].id,p_lease:retried[0].lease,p_result:'sent'}),'finish retry');
 console.log('Three distinct jobs, duplicate claim blocked, temporary rejection retried once with a new lease.');
 const sessionKey='operations-public-'+randomUUID();
 const hold=await must(client.rpc('create_product_hold_v1',{
  p_operator_id:operator,p_departure_id:first.id,p_session_key:sessionKey,p_request_id:randomUUID(),
  p_quantity:1,p_counts:args.p_counts,p_product:fixture.product
 }),'public checkout hold');
 const publicOrder=await must(client.rpc('create_meeting_point_booking_v1',{
  p_operator_id:operator,p_hold_id:hold.id,p_session_key:sessionKey,p_customer_name:'Synthetic Public Booking',
  p_customer_email:'native-public@example.test',p_customer_phone:null
 }),'public confirmation');
 const publicBooking=await must(client.from('bookings').select('id,management_token,management_version')
  .eq('operator_id',operator).eq('order_id',publicOrder.orderId).single(),'public booking');
 const publicItem=await must(client.from('booking_items').select('total_price').eq('operator_id',operator)
  .eq('order_id',publicOrder.orderId).single(),'public item');
 await must(client.rpc('move_staff_booking_v1',{
  p_operator:operator,p_actor:user.id,p_booking:publicBooking.id,p_departure:second.id,
  p_version:publicBooking.management_version,p_expected_total:publicItem.total_price,p_request:randomUUID()
 }),'staff modification');
 await must(client.rpc('cancel_customer_booking_v1',{p_token:publicBooking.management_token}),'public cancellation');
 const publicEvents=(await request('',null,token)).result.items.filter(x=>x.booking_id===publicBooking.id);
 assert.deepEqual(publicEvents.map(event=>event.kind),['cancelled','modified','confirmed']);
 console.log('Public confirmation, staff modification and public cancellation captured.');
 console.log('Confirmed, modified, cancelled and caught up after skipping live delivery.',events.map(x=>x.kind));
}
 finally {
 await request('',{action:'unregister',token:fakeDevice},token);
}
