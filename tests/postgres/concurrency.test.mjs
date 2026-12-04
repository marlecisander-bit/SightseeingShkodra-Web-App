import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import { platformSql, applyMigrations, loadDevelopmentFixtures } from '../helpers/database.mjs';

let cluster, directory, observer, first, second;
const clients = [];

test('admin projection and push claims serialize across workers without duplicate deliveries',async()=>{
 const op='10000000-0000-4000-8000-000000000001',session='admin-push-concurrency-session-123456789';
 const product=(await observer.query(`insert into products(operator_id,type,title,slug,status,pricing_rules,capacity_rules) values($1,'van_tour','Push concurrency',gen_random_uuid()::text,'published','{"version":1,"model":"per_guest","currency":"EUR","unit_price":1000}','{"version":1,"model":"departure_seats"}') returning id`,[op])).rows[0].id;
 const user=(await observer.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
 await observer.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'owner')",[op,user]);
 for(let i=0;i<2;i++)await observer.query("insert into admin_push_subscriptions(operator_id,user_id,endpoint,p256dh,auth,device_name) values($1,$2,'https://fcm.googleapis.com/'||gen_random_uuid(),repeat('B',87),repeat('A',22),'Concurrency device')",[op,user]);
 const dep=(await observer.query("insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2031-04-02','12:00',1,'scheduled') returning id",[op,product])).rows[0].id;
 const hold=(await observer.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,session])).rows[0];
 await observer.query("select create_meeting_point_booking_v1($1,$2,$3,'Synthetic','test@example.invalid')",[op,hold.id,session]);
 const sql="select project_admin_notifications_v1($1,'2020-01-01') n";await first.query('begin');let pending;
 try{
  assert.ok((await first.query(sql,[op])).rows[0].n>0);
  pending=second.query(sql,[op]).then(result=>({result}),error=>({error}));await waitForLock();await first.query('commit');
  const duplicate=await pending;assert.ifError(duplicate.error);assert.equal(duplicate.result.rows[0].n,0);
 }finally{await first.query('rollback');if(pending)await pending;}
 await first.query('begin');await second.query('begin');
 try{
  const a=(await first.query('select * from claim_admin_push_v1($1)',[op])).rows[0],b=(await second.query('select * from claim_admin_push_v1($1)',[op])).rows[0];
  assert.ok(a.id&&b.id);assert.notEqual(a.id,b.id);assert.notEqual(a.lease_token,b.lease_token);
  await first.query('rollback');await second.query('rollback');
  assert.equal((await observer.query("select count(*)::int n from admin_push_deliveries where id in ($1,$2) and status='pending' and attempts=0",[a.id,b.id])).rows[0].n,2);
 }finally{await first.query('rollback');await second.query('rollback');}
});

test('schedule materialization and capacity edits serialize with authoritative holds',async()=>{
  const op='10000000-0000-4000-8000-000000000001';
  const user=(await observer.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
  const actor=(await observer.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'owner') returning id",[op,user])).rows[0].id;
  for(const holdFirst of [true,false]) {
    const product=(await observer.query(`insert into products(operator_id,type,title,slug,status,pricing_rules,capacity_rules) values($1,'van_tour','Schedule concurrency',gen_random_uuid()::text,'published','{"version":1,"model":"per_guest","currency":"EUR","unit_price":1500}','{"version":1,"model":"departure_seats"}') returning id`,[op])).rows[0].id;
    const save=`select save_service_schedule_v1($1,$2,$3,'2030-09-24','2030-10-31',array[1,2,3,4,5,6,7],'[{"time":"09:00"}]',$4,null,'active',$5)`;
    await observer.query(save,[op,actor,product,2,null]);
    const read='select read_availability_v1($1,$2,\'2030-09-24\') as data';
    await first.query('begin');
    let pending;
    try {
      await first.query(read,[op,product]);
      pending=second.query(read,[op,product]).then(result=>({result}),error=>({error}));
      await waitForLock(); await first.query('commit'); assert.ifError((await pending).error);
    } finally {await first.query('rollback'); if(pending) await pending;}
    const departures=(await observer.query('select id from departures where product_id=$1',[product])).rows;
    assert.equal(departures.length,1);
    const dep=departures[0].id;
    const stamp=(await observer.query('select updated_at::text as stamp from service_schedules where product_id=$1',[product])).rows[0].stamp;
    const hold='select create_hold_v1($1,$2,$3,gen_random_uuid(),2)',hargs=[op,dep,'synthetic-schedule-concurrent-session'];
    const editArgs=[op,actor,product,1,stamp];
    await first.query('begin'); pending=undefined;
    try {
      if(holdFirst) await first.query(hold,hargs); else await first.query(save,editArgs);
      pending=(holdFirst?second.query(save,editArgs):second.query(hold,hargs)).then(result=>({result}),error=>({error}));
      await waitForLock(); await first.query('commit'); assert.equal((await pending).error?.code,'P0001');
      const row=(await observer.query('select capacity,(select coalesce(sum(quantity),0)::int from inventory_holds where departure_id=$1 and status=\'active\') as used from departures where id=$1',[dep])).rows[0];
      assert.ok(row.used<=row.capacity);
    } finally {await first.query('rollback');if(pending)await pending;}
  }
});

test('staff manual booking reuses domain locks, rolls back invalid customer and is idempotent',async()=>{
  const op='10000000-0000-4000-8000-000000000001',product='10000000-0000-4000-8000-000000000020';
  const user=(await observer.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
  const actor=(await observer.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'operations') returning id",[op,user])).rows[0].id;
  await observer.query(`update products set status='published',capacity_rules='{"version":1,"model":"departure_seats"}',pricing_rules='{"version":1,"model":"per_guest","currency":"EUR","unit_price":1250}' where id=$1`,[product]);
  const dep=(await observer.query(`insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2030-12-01','12:00',1,'scheduled') returning id`,[op,product])).rows[0].id;
  const request=(await observer.query('select gen_random_uuid() as id')).rows[0].id;
  const sql='select create_staff_booking_v1($1,$2,$3,$4,1,$5,$6) as result',args=[op,actor,dep,request,'Test','test@example.invalid'];
  await assert.rejects(first.query(sql,[...args.slice(0,5),'invalid']),e=>e.code==='22023');
  assert.equal((await observer.query('select count(*)::int as n from inventory_holds where departure_id=$1',[dep])).rows[0].n,0);
  await assert.rejects(first.query(sql,[op,user,...args.slice(2)]),e=>e.code==='42501');
  await first.query('begin');let pending;
  try{
    const created=(await first.query(sql,args)).rows[0].result;
    pending=second.query(sql,args).then(result=>({result}),error=>({error}));
    await waitForLock();await first.query('commit');
    const replay=await pending;assert.ifError(replay.error);assert.deepEqual(replay.result.rows[0].result,created);
    assert.equal(created.total,1250);assert.equal(created.status,'confirmed');
    assert.equal((await observer.query('select status from orders where id=$1',[created.orderId])).rows[0].status,'confirmed');
    assert.equal((await observer.query('select count(*)::int as n from payments where order_id=$1',[created.orderId])).rows[0].n,0);
    assert.equal((await observer.query("select count(*)::int as n from audit_logs where entity_id=$1 and actor_id=$2 and action='booking.staff_created'",[created.bookingId,actor])).rows[0].n,1);
  }finally{await first.query('rollback');if(pending)await pending;}
});

test('staff capacity edits and hold allocation serialize without overselling', async () => {
  const op='10000000-0000-4000-8000-000000000001', product='10000000-0000-4000-8000-000000000020';
  const user=(await observer.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
  const actor=(await observer.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'operations') returning id",[op,user])).rows[0].id;
  await observer.query(`update products set status='published',capacity_rules='{"version":1,"model":"departure_seats"}' where id=$1`,[product]);
  const edit="select save_departure_v1($1,$2,$3,$4,null,'2030-11-01','12:00',0,'scheduled',$5)";
  for(const holdFirst of [true,false]) {
    const dep=(await observer.query(`insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2030-11-01','12:00',1,'scheduled') returning id,updated_at::text as stamp`,[op,product])).rows[0];
    const args=[op,actor,dep.id,product,dep.stamp];
    const hold='select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)', hargs=[op,dep.id,'synthetic-capacity-race-session-key'];
    await first.query('begin'); let pending;
    try {
      if(holdFirst)await first.query(hold,hargs);else await first.query(edit,args);
      pending=(holdFirst?second.query(edit,args):second.query(hold,hargs)).then(result=>({result}),error=>({error}));
      await waitForLock(); await first.query('commit');
      assert.equal((await pending).error?.code,'P0001');
      const result=(await observer.query(`select capacity,(select coalesce(sum(quantity),0)::int from inventory_holds where departure_id=$1 and status='active') as used from departures where id=$1`,[dep.id])).rows[0];
      assert.ok(result.used<=result.capacity);
      if(!holdFirst)await assert.rejects(first.query(edit,args),e=>e.code==='PT409');
      await assert.rejects(first.query(edit,[op,user,dep.id,product,dep.stamp]),e=>e.code==='42501');
      if(holdFirst) {
        await assert.rejects(first.query("select save_departure_v1($1,$2,$3,$4,null,'2030-11-02','12:00',1,'scheduled',$5)",args),e=>e.code==='P0001');
        await assert.rejects(first.query("select save_departure_v1($1,$2,$3,$4,null,'2030-11-01','12:00',1,'cancelled',$5)",args),e=>e.code==='P0001');
      }
    } finally {await first.query('rollback');if(pending)await pending;}
  }
  const created=(await first.query("select save_departure_v1($1,$2,null,$3,null,'2030-11-03','12:00',4,'draft') as id",[op,actor,product])).rows[0].id;
  assert.equal((await observer.query("select count(*)::int as n from audit_logs where entity_id=$1 and action='departure.changed'",[created])).rows[0].n,1);
});

// Registration order is intentional: this fixture is independent of later tests.
test('staff cancellation releases unpaid inventory and queues paid refund review exactly once', async () => {
  const op='10000000-0000-4000-8000-000000000001', product='10000000-0000-4000-8000-000000000020';
  const user=(await observer.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
  const actor=(await observer.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'operations') returning id",[op,user])).rows[0].id;
  await observer.query(`update products set status='published',capacity_rules='{"version":1,"model":"departure_seats"}',pricing_rules='{"version":1,"model":"per_guest","currency":"EUR","unit_price":1250}' where id=$1`,[product]);
  for (const paid of [false,true]) {
    const dep=(await observer.query(`insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2030-10-01','12:00',1,'scheduled') returning id`,[op,product])).rows[0].id;
    const session='synthetic-cancellation-session-123456789';
    const hold=(await first.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,session])).rows[0];
    const order=(await first.query("select create_pending_order_v1($1,$2,$3,'Test','test@example.invalid') as result",[op,hold.id,session])).rows[0].result;
    if(paid) {
      await first.query('select prepare_booking_v1($1,$2,$3)',[op,order.orderId,session]);
      const payment=(await observer.query("insert into payments(operator_id,order_id,provider,provider_ref,amount,currency) values($1,$2,'test',gen_random_uuid()::text,1250,'EUR') returning id",[op,order.orderId])).rows[0].id;
      await observer.query("update payments set status='paid' where id=$1",[payment]);
      await first.query('select confirm_booking_v1($1,$2,$3)',[op,order.orderId,payment]);
    }
    const sql="select cancel_order_v1($1,$2,$3,'Staff cancellation test') as result", args=[op,order.orderId,actor];
    await assert.rejects(first.query(sql,[op,order.orderId,user]),error=>error.code==='42501');
    await first.query('begin');
    await first.query(sql,args);
    await first.query('rollback');
    assert.equal((await observer.query('select status from orders where id=$1',[order.orderId])).rows[0].status,paid?'confirmed':'pending');
    await first.query('begin');
    let pending;
    try {
      const cancelled=(await first.query(sql,args)).rows[0].result;
      pending=second.query(sql,args).then(result=>({result}),error=>({error}));
      await waitForLock();
      await first.query('commit');
      const replay=await pending; assert.ifError(replay.error);
      assert.deepEqual(replay.result.rows[0].result,cancelled);
      assert.equal(cancelled.refundReviewRequired,paid);
      assert.equal((await observer.query("select count(*)::int as n from booking_items where order_id=$1 and status='confirmed'",[order.orderId])).rows[0].n,0);
      assert.equal((await observer.query('select status from inventory_holds where id=$1',[hold.id])).rows[0].status,paid?'consumed':'released');
      assert.equal((await observer.query("select count(*)::int as n from domain_events where aggregate_id=$1 and event_type='refund.review_requested'",[order.orderId])).rows[0].n,paid?1:0);
      if(paid) assert.equal((await observer.query('select status from payments where order_id=$1',[order.orderId])).rows[0].status,'paid');
      assert.equal((await observer.query('select count(*)::int as n from refunds')).rows[0].n,0);
    } finally { await first.query('rollback'); if(pending)await pending; }
  }
});

test('confirmation requires settled evidence and atomically consumes inventory once under concurrent replay', async () => {
  const op='10000000-0000-4000-8000-000000000001', product='10000000-0000-4000-8000-000000000020';
  await observer.query(`update products set status='published',capacity_rules='{"version":1,"model":"departure_seats"}',pricing_rules='{"version":1,"model":"per_guest","currency":"EUR","unit_price":1250}' where id=$1`,[product]);
  const dep=(await observer.query(`insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2030-09-01','12:00',1,'scheduled') returning id`,[op,product])).rows[0].id;
  const session='synthetic-lifecycle-session-key-123456';
  const h=(await first.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,session])).rows[0];
  const order=(await first.query("select create_pending_order_v1($1,$2,$3,'Test','test@example.invalid') as result",[op,h.id,session])).rows[0].result;
  const prepare='select * from prepare_booking_v1($1,$2,$3)';
  const b=(await first.query(prepare,[op,order.orderId,session])).rows[0];
  assert.equal(b.status,'pending');
  assert.equal((await first.query(prepare,[op,order.orderId,session])).rows[0].id,b.id);
  const pay=(await observer.query("insert into payments(operator_id,order_id,provider,provider_ref,amount,currency) values($1,$2,'test','synthetic-confirmation',1250,'EUR') returning id",[op,order.orderId])).rows[0].id;
  const sql='select * from confirm_booking_v1($1,$2,$3)', args=[op,order.orderId,pay];
  await assert.rejects(first.query(sql,args),error=>error.code==='P0001');
  assert.equal((await observer.query('select status from inventory_holds where id=$1',[h.id])).rows[0].status,'active');
  // Synthetic evidence only inside this disposable database; no provider payment is performed.
  await observer.query("update payments set status='paid' where id=$1",[pay]);
  for (const mutation of [
    () => first.query('update payments set amount=1 where id=$1',[pay]),
    () => first.query("update inventory_holds set status='released' where id=$1",[h.id]),
  ]) {
    await first.query('begin');
    try { await mutation(); await assert.rejects(first.query(sql,args),error=>error.code==='P0001'); }
    finally { await first.query('rollback'); }
  }
  await assert.rejects(first.query('update departures set capacity=0 where id=$1',[dep]),error=>error.code==='PT422');
  await first.query('begin');
  await first.query(sql,args);
  await first.query('rollback');
  assert.equal((await observer.query('select status from inventory_holds where id=$1',[h.id])).rows[0].status,'active');
  await first.query('begin');
  let pending;
  try {
    const confirmed=(await first.query(sql,args)).rows[0];
    pending=second.query(sql,args).then(result=>({result}),error=>({error}));
    await waitForLock();
    await first.query('commit');
    const replay=await pending;
    assert.ifError(replay.error);
    assert.deepEqual(replay.result.rows[0],confirmed);
    assert.equal(confirmed.status,'confirmed');
    assert.ok(confirmed.confirmed_at);
    assert.equal((await observer.query('select status from inventory_holds where id=$1',[h.id])).rows[0].status,'consumed');
    assert.equal((await observer.query('select status from orders where id=$1',[order.orderId])).rows[0].status,'confirmed');
    assert.equal((await observer.query("select count(*)::int as n from domain_events where aggregate_id=$1 and event_type='booking.confirmed'",[b.id])).rows[0].n,1);
    await observer.query('set role authenticated');
    try { await assert.rejects(observer.query(sql,args),error=>error.code==='42501'); }
    finally { await observer.query('reset role'); }
  } finally { await first.query('rollback'); if(pending)await pending; }
});

test('checkout rejects expired/released holds and invalid pricing without creating records', async () => {
  const op = '10000000-0000-4000-8000-000000000001', product = '10000000-0000-4000-8000-000000000020';
  const departure = (await observer.query(`insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2030-08-02','12:00',8,'scheduled') returning id`,[op,product])).rows[0].id;
  const session='synthetic-invalid-checkout-session-key';
  const hold=(await observer.query(`insert into inventory_holds(operator_id,departure_id,session_key,quantity,expires_at) values($1,$2,$3,1,clock_timestamp()+interval '100 milliseconds') returning id`,[op,departure,session])).rows[0].id;
  const sql='select create_pending_order_v1($1,$2,$3,$4,$5)';
  await new Promise(resolve=>setTimeout(resolve,160));
  await assert.rejects(first.query(sql,[op,hold,session,'Test','test@example.invalid']),error=>error.code==='P0001');
  const active=(await observer.query(`insert into inventory_holds(operator_id,departure_id,session_key,quantity,expires_at) values($1,$2,$3,1,clock_timestamp()+interval '10 minutes') returning id`,[op,departure,session])).rows[0].id;
  await observer.query(`update products set status='published',capacity_rules='{"version":1,"model":"departure_seats"}',pricing_rules='{}' where id=$1`,[product]);
  const before=(await observer.query('select count(*)::int as n from customers')).rows[0].n;
  await assert.rejects(first.query(sql,[op,active,session,'Test','test@example.invalid']),error=>error.code==='22023');
  assert.equal((await observer.query('select count(*)::int as n from customers')).rows[0].n,before);
  await first.query('select manage_hold_v1($1,$2,$3,true)',[op,active,session]);
  await assert.rejects(first.query(sql,[op,active,session,'Test','test@example.invalid']),error=>error.code==='P0001');
});

test('checkout is atomic, server-priced, idempotent under contention and session scoped', async () => {
  const op = '10000000-0000-4000-8000-000000000001';
  const product = '10000000-0000-4000-8000-000000000020';
  await observer.query(`update products set status='published',capacity_rules='{"version":1,"model":"departure_seats"}',pricing_rules='{"version":1,"model":"per_guest","currency":"EUR","unit_price":1250}' where id=$1`, [product]);
  const departure = (await observer.query(`insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2030-08-01','12:00',4,'scheduled') returning id`, [op,product])).rows[0].id;
  const session = 'synthetic-checkout-session-key-123456';
  const hold = (await first.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),2)', [op,departure,session])).rows[0];
  const sql = 'select create_pending_order_v1($1,$2,$3,$4,$5) as result';
  const args = [op,hold.id,session,'Test Customer','test@example.invalid'];
  const countBefore = (await observer.query('select count(*)::int as n from orders')).rows[0].n;
  await first.query('begin');
  await first.query(sql,args);
  await first.query('rollback');
  assert.equal((await observer.query('select count(*)::int as n from orders')).rows[0].n,countBefore);
  assert.equal((await observer.query('select order_id from inventory_holds where id=$1',[hold.id])).rows[0].order_id,null);
  await first.query('begin');
  let pending;
  try {
    const order = (await first.query(sql,args)).rows[0].result;
    assert.equal(order.total,2500);
    assert.equal(order.status,'pending');
    assert.equal(order.items[0].quantity,2);
    pending = second.query(sql,args).then(result=>({result}),error=>({error}));
    await waitForLock();
    await first.query('commit');
    const replay = await pending;
    assert.ifError(replay.error);
    assert.deepEqual(replay.result.rows[0].result,order);
    await assert.rejects(first.query(sql,[op,hold.id,'wrong','Test Customer','test@example.invalid']),error=>error.code==='P0002');
    await assert.rejects(first.query(sql,[op,hold.id,session,'Changed Customer','test@example.invalid']),error=>error.code==='23505');
    const persisted = (await observer.query('select status,expires_at from inventory_holds where id=$1',[hold.id])).rows[0];
    assert.equal(persisted.status,'active');
    assert.deepEqual(persisted.expires_at,hold.expires_at);
  } finally { await first.query('rollback'); if(pending)await pending; }
});
before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'shkodra-postgres-'));
  const socket = createServer();
  await new Promise((resolve, reject) => { socket.once('error', reject); socket.listen(0, '127.0.0.1', resolve); });
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  cluster = new EmbeddedPostgres({ databaseDir: path.join(directory, 'data'),
    port, user: 'postgres', password: randomBytes(24).toString('hex'),
    persistent: true, createPostgresUser: false, authMethod: 'scram-sha-256',
    postgresFlags: ['-h', '127.0.0.1'], onLog() {}, onError() {} });
  await cluster.initialise();
  await cluster.start();
  for (let i = 0; i < 3; i++) {
    const client = cluster.getPgClient('postgres', '127.0.0.1');
    clients.push(client);
    await client.connect();
    await client.query("set statement_timeout = '8s'");
  }
  [observer, first, second] = clients;
  await observer.query(platformSql);
  await applyMigrations((sql) => observer.query(sql));
  await loadDevelopmentFixtures({ exec: (sql) => observer.query(sql) });
  await first.query('set role service_role');
  await second.query('set role service_role');
}, { timeout: 60000 });

after(async () => {
  await Promise.allSettled(clients.map((client) => client.end()));
  if (cluster) await cluster.stop();
  if (directory) {
    const relative = path.relative(path.resolve(tmpdir()), path.resolve(directory));
    assert.match(relative, /^shkodra-postgres-[^\\/]+$/);
    await rm(directory, { recursive: true, force: true });
  }
});

for (const commit of [true, false]) {
  test(`last seat has one winner after first transaction ${commit ? 'commits' : 'rolls back'}`, async () => {
    const operator = '10000000-0000-4000-8000-000000000001';
    const product = '10000000-0000-4000-8000-000000000020';
    await observer.query(`update products set status='published',capacity_rules='{"version":1,"model":"departure_seats"}' where id=$1`, [product]);
    const departure = (await observer.query(`insert into departures(operator_id,product_id,service_date,start_time,capacity,status)
      values ($1,$2,'2030-07-01','12:00',1,'scheduled') returning id`, [operator, product])).rows[0].id;
    const sql = 'select * from create_hold_v1($1,$2,$3,$4,1)';
    const requestA = (await observer.query('select gen_random_uuid() as id')).rows[0].id;
    const requestB = (await observer.query('select gen_random_uuid() as id')).rows[0].id;
    const session = 'synthetic-session-key-for-last-seat-test';
    let pending;
    await first.query('begin');
    try {
      const initial = (await first.query(sql, [operator, departure, session, requestA])).rows[0];
      pending = second.query(sql, [operator, departure, session, requestB]).then(result => ({ result }), error => ({ error }));
      await waitForLock();
      await first.query(commit ? 'commit' : 'rollback');
      const outcome = await pending;
      if (commit) {
        assert.equal(outcome.error?.code, 'P0001');
        const replay = (await first.query(sql, [operator, departure, session, requestA])).rows[0];
        assert.equal(replay.id, initial.id);
        assert.deepEqual(replay.expires_at, initial.expires_at);
        await assert.rejects(first.query(sql, [operator, departure, session + 'wrong', requestA]), error => error.code === '23505');
        await assert.rejects(first.query('select * from manage_hold_v1($1,$2,$3,true)', [operator, initial.id, 'wrong']), error => error.code === 'P0002');
        await first.query('select * from manage_hold_v1($1,$2,$3,true)', [operator, initial.id, session]);
        const replacement = await second.query(sql, [operator, departure, session, requestB]);
        assert.equal(replacement.rows[0].status, 'active');
      } else assert.ifError(outcome.error);
      const count = (await observer.query("select sum(quantity)::int as used from inventory_holds where departure_id=$1 and status='active'", [departure])).rows[0].used;
      assert.equal(count, 1);
    } finally { await first.query('rollback'); if (pending) await pending; }
  });
}

test('elapsed hold is reclaimed by allocator and expiry batch is repeatable', async () => {
  const operator = '10000000-0000-4000-8000-000000000001';
  const product = '10000000-0000-4000-8000-000000000020';
  const departure = (await observer.query(`insert into departures(operator_id,product_id,service_date,start_time,capacity,status)
    values ($1,$2,'2030-07-02','12:00',1,'scheduled') returning id`, [operator, product])).rows[0].id;
  const expired = (await observer.query(`insert into inventory_holds(operator_id,departure_id,session_key,quantity,expires_at)
    values($1,$2,'short-lived-test',1,clock_timestamp()+interval '100 milliseconds') returning id`, [operator, departure])).rows[0].id;
  await new Promise(resolve => setTimeout(resolve, 160));
  const result = await first.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)', [operator, departure, 'synthetic-session-key-for-expiry-test']);
  assert.equal(result.rows[0].status, 'active');
  assert.equal((await observer.query('select status from inventory_holds where id=$1', [expired])).rows[0].status, 'expired');
  await first.query('select expire_holds_v1($1,100)', [operator]);
  assert.equal((await first.query('select expire_holds_v1($1,100) as count', [operator])).rows[0].count, 0);
  await assert.rejects(first.query('update inventory_holds set request_id=gen_random_uuid() where id=$1', [result.rows[0].id]), error => error.code === '23514');
});

async function waitForLock() {
  const until = Date.now() + 5000;
  while (Date.now() < until) {
    const { rows } = await observer.query('select wait_event_type from pg_stat_activity where pid = $1', [second.processID]);
    if (rows[0]?.wait_event_type === 'Lock') return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.fail('Second connection never reached a PostgreSQL lock wait');
}

function activity(client, key, payload = {}) {
  return client.query(`select * from public.record_domain_activity(
    '10000000-0000-4000-8000-000000000001', null, $1, 'product',
    '10000000-0000-4000-8000-000000000020', 'product.updated', $2::jsonb,
    'product.updated', '{}'::jsonb)`, [key, JSON.stringify(payload)]);
}

for (const scenario of ['duplicate', 'conflict', 'rollback']) {
  test(`concurrent activity ${scenario}: real lock wait and atomic event/audit outcome`, async () => {
    const key = `native-${scenario}`;
    await first.query('begin');
    let pending;
    try {
      const original = await activity(first, key);
      pending = activity(second, key, scenario === 'conflict' ? { different: true } : {})
        .then((result) => ({ result }), (error) => ({ error }));
      await waitForLock();
      await first.query(scenario === 'rollback' ? 'rollback' : 'commit');
      const outcome = await pending;
      if (scenario === 'conflict') assert.equal(outcome.error?.code, '23505');
      else {
        assert.ifError(outcome.error);
        if (scenario === 'duplicate') assert.deepEqual(outcome.result.rows, original.rows);
        else assert.notEqual(outcome.result.rows[0].event_id, original.rows[0].event_id);
      }
      for (const table of ['domain_events', 'audit_logs']) {
        const { rows } = await observer.query(`select count(*)::int as count from public.${table} where idempotency_key = $1`, [key]);
        assert.equal(rows[0].count, 1);
      }
    } finally {
      await first.query('rollback');
      if (pending) await pending;
    }
  });
}

for (const commit of [true, false]) {
  test(`concurrent hold consumption and release after ${commit ? 'commit' : 'rollback'}`, async () => {
    const operator = '10000000-0000-4000-8000-000000000001';
    const customer = (await observer.query("insert into customers(operator_id,name) values ($1,'Synthetic concurrency customer') returning id", [operator])).rows[0].id;
    const order = (await observer.query('insert into orders(operator_id,customer_id,subtotal,total) values ($1,$2,0,0) returning id', [operator, customer])).rows[0].id;
    const hold = (await observer.query(`insert into inventory_holds(operator_id,departure_id,session_key,quantity,expires_at)
      values ($1,'10000000-0000-4000-8000-000000000051',$2,1,now()+interval '1 hour') returning id`, [operator, `race-${commit}`])).rows[0].id;
    await first.query('begin');
    let pending;
    try {
      await first.query("update inventory_holds set status='consumed',order_id=$1 where id=$2", [order, hold]);
      pending = second.query("update inventory_holds set status='released' where id=$1", [hold])
        .then((result) => ({ result }), (error) => ({ error }));
      await waitForLock();
      await first.query(commit ? 'commit' : 'rollback');
      const outcome = await pending;
      if (commit) assert.equal(outcome.error?.code, '23514');
      else { assert.ifError(outcome.error); assert.equal(outcome.result.rowCount, 1); }
      const row = (await observer.query('select status,order_id from inventory_holds where id=$1', [hold])).rows[0];
      assert.deepEqual(row, { status: commit ? 'consumed' : 'released', order_id: commit ? order : null });
    } finally {
      await first.query('rollback');
      if (pending) await pending;
    }
  });
}


test('meeting-point confirmation is atomic, session scoped and retry safe; unpaid seats remain allocated',async()=>{
  const op='10000000-0000-4000-8000-000000000001', product='10000000-0000-4000-8000-000000000020',session='meeting-point-test-session-1234567890';
  await observer.query(`update products set status='published',capacity_rules='{"version":1,"model":"departure_seats"}',pricing_rules='{"version":1,"model":"per_guest","currency":"EUR","unit_price":1250}' where id=$1`,[product]);
  const dep=(await observer.query("insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2031-01-01','12:00',1,'scheduled') returning id",[op,product])).rows[0].id;
  const h=(await first.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,session])).rows[0];
  const sql="select create_meeting_point_booking_v1($1,$2,$3,'Meeting Test',$4) as result",args=[op,h.id,session,'meeting@example.invalid'];
  await assert.rejects(first.query(sql,[op,h.id,'foreign-session-key-1234567890123456',args[3]]),e=>e.code==='P0002');
  await assert.rejects(first.query(sql,[...args.slice(0,3),'invalid']),e=>e.code==='22023');
  await first.query('begin');await first.query(sql,args);await first.query('rollback');
  assert.equal((await observer.query('select order_id from inventory_holds where id=$1',[h.id])).rows[0].order_id,null);
  await first.query('begin');let pending,created;
  try{
    created=(await first.query(sql,args)).rows[0].result;
    pending=second.query(sql,args).then(result=>({result}),error=>({error}));await waitForLock();await first.query('commit');
    const replay=await pending;assert.ifError(replay.error);assert.deepEqual(replay.result.rows[0].result,created);
  }finally{await first.query('rollback');if(pending)await pending;}
  assert.equal(created.status,'confirmed');assert.equal(created.paymentStatus,'due');assert.equal(created.total,1250);assert.ok(created.bookingReference);
  assert.equal((await observer.query('select count(*)::int n from payments where order_id=$1',[created.orderId])).rows[0].n,0);
  assert.equal((await observer.query('select status from inventory_holds where id=$1',[h.id])).rows[0].status,'consumed');
  await assert.rejects(first.query('select create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,'another-session-key-123456789012345']),e=>e.code==='P0001');
  await assert.rejects(first.query(sql,[...args.slice(0,3),'changed@example.invalid']),e=>e.code==='23505');
  assert.equal((await observer.query("select count(*)::int n from domain_events where aggregate_id=(select id from bookings where order_id=$1) and event_type='booking.confirmed'",[created.orderId])).rows[0].n,1);
  const user=(await observer.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
  const actor=(await observer.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'operations') returning id",[op,user])).rows[0].id;
  const collect='select collect_meeting_point_payment_v1($1,$2,$3) as id',cargs=[op,created.orderId,actor];
  await assert.rejects(first.query(collect,[op,created.orderId,user]),e=>e.code==='42501');
  await first.query('begin');let receipt;
  try{receipt=(await first.query(collect,cargs)).rows[0].id;pending=second.query(collect,cargs).then(result=>({result}),error=>({error}));await waitForLock();await first.query('commit');const replay=await pending;assert.ifError(replay.error);assert.equal(replay.result.rows[0].id,receipt);}finally{await first.query('rollback');if(pending)await pending;}
  assert.equal((await observer.query('select count(*)::int n from payments where order_id=$1',[created.orderId])).rows[0].n,1);
  assert.equal((await first.query(sql,args)).rows[0].result.paymentStatus,'paid');
  await first.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);await first.query('set role authenticated');
  try{
    assert.equal((await first.query('select count(*)::int n from payments where id=$1',[receipt])).rows[0].n,1);
    assert.equal((await first.query("select count(*)::int n from payments where provider<>'meeting_point' or operator_id<>$1",[op])).rows[0].n,0);
    await assert.rejects(first.query("update payments set amount=0 where id=$1",[receipt]),e=>e.code==='42501');
  }finally{await first.query('reset role');await first.query("select set_config('request.jwt.claim.sub','',false)");}

  const cancelled=(await first.query("select cancel_order_v1($1,$2,$3,'Changed plans') as result",cargs)).rows[0].result;assert.equal(cancelled.refundReviewRequired,true);
  assert.equal((await first.query(sql,args)).rows[0].result.bookingStatus,'cancelled');
  await assert.rejects(first.query(collect,cargs),e=>e.code==='P0001');
  await first.query('select create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,'after-cancellation-session-123456789']);
});

test('meeting-point expired forms fail; unpaid cancellation releases seats without refund work',async()=>{
  const op='10000000-0000-4000-8000-000000000001',product='10000000-0000-4000-8000-000000000020',session='meeting-expiry-test-session-123456789';
  const dep=(await observer.query("insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2031-02-01','12:00',1,'scheduled') returning id",[op,product])).rows[0].id;
  const h=(await observer.query("insert into inventory_holds(operator_id,departure_id,session_key,quantity,expires_at) values($1,$2,$3,1,clock_timestamp()+interval '100 milliseconds') returning id",[op,dep,session])).rows[0].id;
  await observer.query('select pg_sleep(0.15)');
  await assert.rejects(first.query("select create_meeting_point_booking_v1($1,$2,$3,'Test','test@example.invalid')",[op,h,session]),e=>e.code==='P0001');
  const active=(await first.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,session])).rows[0];
  const result=(await first.query("select create_meeting_point_booking_v1($1,$2,$3,'Test','test@example.invalid') as result",[op,active.id,session])).rows[0].result;
  const actor=(await observer.query("select id from staff_profiles where operator_id=$1 and role='operations' and is_active limit 1",[op])).rows[0].id;
  const cancel=(await first.query("select cancel_order_v1($1,$2,$3,'No show') as result",[op,result.orderId,actor])).rows[0].result;
  assert.equal(cancel.refundReviewRequired,false);
  assert.equal((await observer.query("select count(*)::int n from booking_items where departure_id=$1 and status='confirmed'",[dep])).rows[0].n,0);
  for(const role of ['anon','authenticated']){await first.query('set role '+role);try{await assert.rejects(first.query("select create_meeting_point_booking_v1($1,$2,$3,'Test','test@example.invalid')",[op,active.id,session]),e=>e.code==='42501');await assert.rejects(first.query('select collect_meeting_point_payment_v1($1,$2,$3)',[op,result.orderId,actor]),e=>e.code==='42501');}finally{await first.query('reset role');}}
});


test('confirmed meeting-point seats survive the original form expiry',async()=>{
  const op='10000000-0000-4000-8000-000000000001',product='10000000-0000-4000-8000-000000000020',session='confirmed-expiry-session-123456789012';
  const dep=(await observer.query("insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2031-03-01','12:00',1,'scheduled') returning id",[op,product])).rows[0].id;
  const h=(await observer.query("insert into inventory_holds(operator_id,departure_id,session_key,quantity,expires_at) values($1,$2,$3,1,clock_timestamp()+interval '1 second') returning id",[op,dep,session])).rows[0].id;
  const sql="select create_meeting_point_booking_v1($1,$2,$3,'Test','expiry@example.invalid') as result",args=[op,h,session];
  const confirmed=(await first.query(sql,args)).rows[0].result;
  await observer.query('select pg_sleep(1.05)');
  await observer.query('select expire_holds_v1($1)',[op]);
  assert.deepEqual((await first.query(sql,args)).rows[0].result,confirmed);
  await assert.rejects(first.query('select create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,'another-confirmed-expiry-session-123456']),e=>e.code==='P0001');
  assert.equal((await observer.query('select status from inventory_holds where id=$1',[h])).rows[0].status,'consumed');
});


test('notification consumers skip locked deliveries and rollback leaves the job available',async()=>{
 const op='10000000-0000-4000-8000-000000000001',product='10000000-0000-4000-8000-000000000020',session='notification-concurrency-session-123456';
 const dep=(await observer.query("insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2031-04-01','12:00',1,'scheduled') returning id",[op,product])).rows[0].id;
 const hold=(await first.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,session])).rows[0];
 const order=(await first.query("select create_meeting_point_booking_v1($1,$2,$3,'Test','queue@example.invalid') as result",[op,hold.id,session])).rows[0].result;
 await observer.query("insert into notification_deliveries(operator_id,event_id,booking_id) select e.operator_id,e.id,b.id from bookings b join domain_events e on e.operator_id=b.operator_id and e.aggregate_id=b.id and e.event_type='booking.confirmed' where b.order_id=$1",[order.orderId]);
 await first.query('begin');try{const job=(await first.query('select * from claim_booking_notification_v1($1)',[op])).rows[0];assert.ok(job.id);assert.equal((await second.query('select * from claim_booking_notification_v1($1)',[op])).rows.length,0);await first.query('rollback');const retried=(await first.query('select * from claim_booking_notification_v1($1)',[op])).rows[0];assert.equal(retried.id,job.id);assert.equal(retried.attempt_count,1);}finally{await first.query('rollback');}
 assert.equal((await observer.query('select status from orders where id=$1',[order.orderId])).rows[0].status,'confirmed');
});

test('two staff devices cannot check in the same QR twice',async()=>{
 const op='10000000-0000-4000-8000-000000000001',product='10000000-0000-4000-8000-000000000020';
 const user=(await observer.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
 const actor=(await observer.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'operations') returning id",[op,user])).rows[0].id;
 const dep=(await observer.query("insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2031-10-01','12:00',1,'scheduled') returning id",[op,product])).rows[0].id;
 const session='qr-concurrent-session-1234567890123456';
 const hold=(await observer.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,session])).rows[0];
 const order=(await observer.query("select create_meeting_point_booking_v1($1,$2,$3,'QR Test','qr@example.invalid') as result",[op,hold.id,session])).rows[0].result;
 const booking=(await observer.query('select id,qr_token from bookings where order_id=$1',[order.orderId])).rows[0];
 const sql='select resolve_booking_pass_v1($1,$2,$3,true) as result',args=[op,actor,booking.qr_token];
 await first.query('begin');let pending;
 try{
  const success=(await first.query(sql,args)).rows[0].result;
  pending=second.query(sql,args).then(result=>({result}),error=>({error}));await waitForLock();await first.query('commit');
  const duplicate=await pending;assert.ifError(duplicate.error);assert.equal(success.status,'CHECKED_IN');assert.equal(duplicate.result.rows[0].result.status,'ALREADY_CHECKED_IN');assert.equal(success.checkedInAt,duplicate.result.rows[0].result.checkedInAt);
 }finally{await first.query('rollback');if(pending)await pending;}
 assert.equal((await observer.query("select count(*)::int n from domain_events where aggregate_id=$1 and event_type='booking.checked_in'",[booking.id])).rows[0].n,1);
});

test('event email enqueue and claims are safe with concurrent workers',async()=>{
 const op='10000000-0000-4000-8000-000000000001';
 const sql="select enqueue_booking_emails_v2($1,'2020-01-01') as n";
 await first.query('begin');let pending;
 try {
  const count=(await first.query(sql,[op])).rows[0].n;assert.ok(count>=2);
  pending=second.query(sql,[op]).then(result=>({result}),error=>({error}));
  await waitForLock();await first.query('commit');const duplicate=await pending;assert.ifError(duplicate.error);assert.equal(duplicate.result.rows[0].n,0);
 }finally{await first.query('rollback');if(pending)await pending;}
 await first.query('begin');await second.query('begin');
 try {
  const a=(await first.query('select * from claim_booking_email_v2($1)',[op])).rows[0];
  const b=(await second.query('select * from claim_booking_email_v2($1)',[op])).rows[0];
  assert.ok(a.id&&b.id);assert.notEqual(a.id,b.id);assert.equal(a.attempt_count,1);assert.equal(b.attempt_count,1);
  await first.query('rollback');await second.query('rollback');
  const ready=(await observer.query("select count(*)::int n from notification_deliveries where id in ($1,$2) and status='pending' and attempt_count=0",[a.id,b.id])).rows[0].n;
  assert.equal(ready,2);
 }finally{await first.query('rollback');await second.query('rollback');}
});

test('customer allocation concurrency: last seats and moving bookings never oversell',async()=>{
 const op='10000000-0000-4000-8000-000000000001';
 const product=(await observer.query(`insert into products(operator_id,type,title,slug,status,pricing_rules,capacity_rules) values($1,'van_tour','Customer concurrency',gen_random_uuid()::text,'published','{"version":1,"model":"per_guest","currency":"EUR","unit_price":1000}','{"version":1,"model":"departure_seats"}') returning id`,[op])).rows[0].id;
 const dep=async()=> (await observer.query("insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2030-12-02','13:00',8,'scheduled') returning id",[op,product])).rows[0].id;
 const book=async(client,d,n)=>{const session='concurrent-customer-session-123456789';const h=(await client.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),$4)',[op,d,session,n])).rows[0];return(await client.query("select create_meeting_point_booking_v1($1,$2,$3,'Test','test@example.test') b",[op,h.id,session])).rows[0].b;};
 for(const [occupied,requested] of [[7,1],[6,2]]){
  const d=await dep();await book(observer,d,occupied);await first.query('begin');let pending;
  try{await book(first,d,requested);pending=book(second,d,requested).then(result=>({result}),error=>({error}));await waitForLock();await first.query('commit');assert.equal((await pending).error?.code,'P0001');assert.equal((await observer.query("select sum(occupied_seats)::int n from booking_items where departure_id=$1 and status='confirmed'",[d])).rows[0].n,8);}finally{await first.query('rollback');if(pending)await pending;}
 }
 for(const moveFirst of [true,false]){
  const a=await dep(),z=await dep();const b=await book(observer,a,4);await book(observer,z,4);
  const move=client=>client.query('select modify_customer_booking_v1($1,0,$2,$3,4000,gen_random_uuid())',[b.managementToken,z,{adult:4,child:0,infant:0}]);
  await first.query('begin');let pending;
  try{if(moveFirst)await move(first);else await book(first,z,4);pending=(moveFirst?book(second,z,4):move(second)).then(result=>({result}),error=>({error}));await waitForLock();await first.query('commit');assert.equal((await pending).error?.code,'P0001');assert.equal((await observer.query('select departure_id from booking_items where order_id=$1',[b.orderId])).rows[0].departure_id,moveFirst?z:a);assert.equal((await observer.query("select sum(occupied_seats)::int n from booking_items where departure_id=$1 and status='confirmed'",[z])).rows[0].n,8);}finally{await first.query('rollback');if(pending)await pending;}
 }
});
test('cancellation racing a new reservation serializes seat release without overselling',async()=>{
 const op='10000000-0000-4000-8000-000000000001',session='cancel-race-session-12345678901234567890';
 const product=(await observer.query(`insert into products(operator_id,type,title,slug,status,pricing_rules,capacity_rules) values($1,'van_tour','Cancel race',gen_random_uuid()::text,'published','{"version":1,"model":"per_guest","currency":"EUR","unit_price":1000}','{"version":1,"model":"departure_seats"}') returning id`,[op])).rows[0].id;
 for(const cancelFirst of [true,false]){const d=(await observer.query("insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2030-12-02','13:00',8,'scheduled') returning id",[op,product])).rows[0].id;
 const book=async(client,n)=>{const h=(await client.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),$4)',[op,d,session,n])).rows[0];return(await client.query("select create_meeting_point_booking_v1($1,$2,$3,'Test','test@example.test') b",[op,h.id,session])).rows[0].b;};
 const old=await book(observer,4);const cancel=c=>c.query('select cancel_customer_booking_v1($1)',[old.managementToken]);await first.query('begin');let pending;
 try{if(cancelFirst)await cancel(first);else await book(first,4);pending=(cancelFirst?book(second,8):cancel(second)).then(result=>({result}),error=>({error}));await waitForLock();await first.query('commit');assert.ifError((await pending).error);await cancel(observer);assert.equal((await observer.query("select sum(occupied_seats)::int n from booking_items where departure_id=$1 and status='confirmed'",[d])).rows[0].n,cancelFirst?8:4);}finally{await first.query('rollback');if(pending)await pending;}
 }
});

test('provider receipt before acceptance publication recovers without lost outcome or duplicate send',async()=>{
 const op='10000000-0000-4000-8000-000000000001';
 const customer=(await observer.query("insert into customers(operator_id,name,email) values($1,'Provider fixture','synthetic@example.invalid') returning id",[op])).rows[0].id;
 const order=(await observer.query("insert into orders(operator_id,customer_id,currency,subtotal,total) values($1,$2,'EUR',100,100) returning id",[op,customer])).rows[0].id;
 const booking=(await observer.query("insert into bookings(operator_id,order_id,booking_reference) values($1,$2,'SS-'||gen_random_uuid()) returning id",[op,order])).rows[0].id;
 const event=(await observer.query("insert into domain_events(operator_id,aggregate_type,aggregate_id,event_type,payload) values($1,'booking',$2,'booking.confirmed','{}') returning id",[op,booking])).rows[0].id;
 const delivery=(await observer.query("insert into notification_deliveries(operator_id,event_id,booking_id,recipient_type,event_type,status,provider) values($1,$2,$3,'customer','BOOKING_CREATED','accepted','resend') returning id",[op,event,booking])).rows[0].id;
 const message='concurrency-provider-'+randomBytes(8).toString('hex'),id='concurrency-webhook-'+randomBytes(8).toString('hex');
 await first.query('begin');
 try{
  await first.query("select record_email_provider_event_v1($1,$2,$3,'delivered',clock_timestamp(),null)",[op,id,message]);
  await second.query('update notification_deliveries set provider_reference=$2 where id=$1',[delivery,message]);
  await first.query('commit');
 }finally{await first.query('rollback');}
 await observer.query('select link_pending_email_provider_events_v1($1)',[op]);
 assert.equal((await observer.query('select provider_status,status from notification_deliveries where id=$1',[delivery])).rows[0].provider_status,'delivered');
 const at=new Date().toISOString(),same='duplicate-'+randomBytes(8).toString('hex');
 await first.query('begin');let pending;
 try{
  await first.query("select record_email_provider_event_v1($1,$2,$3,'bounced',$4,'hard_bounce')",[op,same,message,at]);
  pending=second.query("select record_email_provider_event_v1($1,$2,$3,'bounced',$4,'hard_bounce') result",[op,same,message,at]).then(result=>({result}),error=>({error}));
  await waitForLock();await first.query('commit');const duplicate=await pending;assert.ifError(duplicate.error);assert.equal(duplicate.result.rows[0].result,'duplicate');
 }finally{await first.query('rollback');if(pending)await pending;}
 assert.equal((await observer.query('select count(*)::int n from email_provider_events where delivery_id=$1',[delivery])).rows[0].n,2);
 assert.equal((await observer.query('select provider_status from notification_deliveries where id=$1',[delivery])).rows[0].provider_status,'bounced');
});

test('different products and departures on the same van serialize shared occupancy, including whole-day holds',async()=>{
 const op='10000000-0000-4000-8000-000000000001',session='shared-product-concurrency-1234567890';
 for(const mode of ['selected_departure','whole_day'])for(const rollback of [false,true]){
  const vehicle=(await observer.query("insert into vehicles(operator_id,name) values($1,'Shared concurrency van') returning id",[op])).rows[0].id;
  const source=(await observer.query(`insert into products(operator_id,type,title,slug,status,pricing_rules,capacity_rules) values($1,'van_tour','Shared source',gen_random_uuid()::text,'published','{"version":1,"model":"per_guest","currency":"EUR","unit_price":1000}','{"version":1,"model":"departure_seats"}') returning id`,[op])).rows[0].id;
  const offer=(await observer.query(`insert into products(operator_id,type,title,slug,status,inventory_product_id,seat_reservation_mode,pricing_rules,capacity_rules) values($1,'van_tour','Shared offer',gen_random_uuid()::text,'published',$2,$3,'{"version":1,"model":"per_guest","currency":"EUR","unit_price":1000}','{"version":1,"model":"departure_seats"}') returning id`,[op,source,mode])).rows[0].id;
  const dep=(await observer.query("insert into departures(operator_id,product_id,vehicle_id,service_date,start_time,capacity,status) values($1,$2,$3,'2031-06-01','09:00',8,'scheduled'),($1,$2,$3,'2031-06-01','10:00',8,'scheduled') returning id",[op,source,vehicle])).rows;
  const sql='select create_product_hold_v1($1,$2,$3,gen_random_uuid(),8,\'{"adult":8,"child":0,"infant":0}\',$4)';
  await first.query('begin');let pending;
  try{
   await first.query(sql,[op,dep[0].id,session,offer]);pending=second.query(sql,[op,dep[1].id,session,source]).then(result=>({result}),error=>({error}));
   await waitForLock();await first.query(rollback?'rollback':'commit');const result=await pending;
   if(rollback)assert.ifError(result.error);else assert.equal(result.error?.code,'P0001');
   assert.equal((await observer.query("select sum(occupied_seats)::integer n from inventory_holds where operator_id=$1 and departure_id in ($2,$3) and status='active'",[op,dep[0].id,dep[1].id])).rows[0].n,8);
  }finally{await first.query('rollback');if(pending)await pending;}
 }
});

test('permanent deletion serializes seat release with a replacement and retry is idempotent',async()=>{
 const op='10000000-0000-4000-8000-000000000001',session='permanent-delete-concurrency-session';
 const user=(await observer.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
 const actor=(await observer.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'owner') returning id",[op,user])).rows[0].id;
 const product=(await observer.query(`insert into products(operator_id,type,title,slug,status,pricing_rules,capacity_rules) values($1,'van_tour','Deletion concurrency',gen_random_uuid()::text,'published','{"version":1,"model":"per_guest","currency":"EUR","unit_price":1000}','{"version":1,"model":"departure_seats"}') returning id`,[op])).rows[0].id;
 const dep=(await observer.query("insert into departures(operator_id,product_id,service_date,start_time,capacity,status) values($1,$2,'2031-06-01','15:00',1,'scheduled') returning id",[op,product])).rows[0].id;
 const hold=(await observer.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,session])).rows[0];
 const order=(await observer.query("select create_meeting_point_booking_v1($1,$2,$3,'Synthetic','delete@example.test') result",[op,hold.id,session])).rows[0].result;
 const b=(await observer.query('select id,booking_reference from bookings where order_id=$1',[order.orderId])).rows[0];
 const sql="select delete_admin_booking_v1($1,$2,$3,$4,'Synthetic concurrency test') result",args=[op,actor,b.id,b.booking_reference];
 await first.query('begin');let waiting;
 try{
  await first.query(sql,args);
  waiting=second.query('select * from create_hold_v1($1,$2,$3,gen_random_uuid(),1)',[op,dep,session+'-replacement']).then(result=>({result}),error=>({error}));
  await waitForLock();await first.query('commit');const replacement=await waiting;assert.ifError(replacement.error);assert(replacement.result.rows[0].id);
  assert.equal((await observer.query('select count(*)::int n from bookings where id=$1',[b.id])).rows[0].n,0);
 }finally{await first.query('rollback');if(waiting)await waiting;}
 // Replayed deletion must not erase financial evidence or duplicate audit records.
 const again=(await second.query(sql,args)).rows[0].result;assert.equal(again.deleted,true);
 assert.equal((await observer.query("select count(*)::int n from audit_logs where entity_id=$1 and action='booking.deleted'",[b.id])).rows[0].n,1);
 assert.equal((await observer.query('select count(*)::int n from orders where id=$1',[order.orderId])).rows[0].n,1);
});


test('public checkout limits serialize across tabs and preserve release and idempotent retries', async () => {
  const operator = '10000000-0000-4000-8000-000000000001';
  const network = 'a'.repeat(64);
  const session = 'b'.repeat(64);
  const product = (await observer.query(`insert into products(operator_id,type,title,slug,status,pricing_rules,capacity_rules)
    values($1,'van_tour','Public checkout limits',gen_random_uuid()::text,'published',
      '{"version":1,"model":"per_guest","currency":"EUR","unit_price":1000}',
      '{"version":1,"model":"departure_seats"}') returning id`, [operator])).rows[0].id;
  const departures = (await observer.query(`insert into departures(operator_id,product_id,service_date,start_time,capacity,status)
    values($1,$2,'2031-05-10','10:00',8,'scheduled'),($1,$2,'2031-05-10','11:00',8,'scheduled') returning id`, [operator, product])).rows;
  const [firstRequest, secondRequest] = (await observer.query('select gen_random_uuid() id from generate_series(1,2)')).rows.map(row => row.id);
  const hold = 'select id from create_public_checkout_hold_v1($1,$2,$3,$4,2,\'{"adult":2,"child":0,"infant":0}\',$5,$6)';
  const a = [operator, departures[0].id, session, firstRequest, product, network];
  const b = [operator, departures[1].id, session, secondRequest, product, network];
  await first.query('begin');
  let pending;
  let held;
  try {
    held = (await first.query(hold, a)).rows[0].id;
    pending = second.query(hold, b).then(() => null, error => error);
    await waitForLock();
    await first.query('commit');
    assert.equal((await pending)?.code, 'PT409');
  } finally {
    await first.query('rollback');
    if (pending) await pending;
  }
  const counter = "select request_count from private.checkout_rate_windows where operator_id=$1 and action='hold' and network_key=$2";
  assert.equal((await observer.query(hold, a)).rows[0].id, held);
  assert.equal((await observer.query(counter, [operator, network])).rows[0].request_count, 1);
  await observer.query('select manage_hold_v1($1,$2,$3,true)', [operator, held, session]);
  assert.ok((await observer.query(hold, b)).rows[0].id);
  await observer.query(`update private.checkout_rate_windows set request_count=12
    where operator_id=$1 and action='hold' and network_key=$2`, [operator, network]);
  assert.equal((await observer.query(hold, b)).rows.length, 1);
  await assert.rejects(observer.query(hold, [...a.slice(0, 2), 'c'.repeat(64), secondRequest, product, network]), { code: 'PT429' });

  const issue = 'select throttle_checkout_session_v1($1,$2) as allowed';
  for (let index = 0; index < 30; index++)
    assert.equal((await observer.query(issue, [operator, network])).rows[0].allowed, true);
  assert.equal((await observer.query(issue, [operator, network])).rows[0].allowed, false);
  await observer.query(`update private.checkout_rate_windows set expires_at=clock_timestamp()-interval '1 second'
    where operator_id=$1 and action='session' and network_key=$2`, [operator, network]);
  assert.equal((await observer.query(issue, [operator, network])).rows[0].allowed, true);
  await observer.query('set role anon');
  try {
    await assert.rejects(observer.query(issue, [operator, network]), { code: '42501' });
    await assert.rejects(observer.query(hold, a), { code: '42501' });
  } finally {
    await observer.query('reset role');
  }
});
