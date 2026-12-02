import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createTestDatabase,loadDevelopmentFixtures,setTestClock} from '../helpers/database.mjs';

test('owner assigns a driver without granting staff privileges; only the assignee can advance',async()=>{
 const db=await createTestDatabase({now:'2030-06-01T06:00:00Z'});
 try {
  await loadDevelopmentFixtures(db);
  const operator='10000000-0000-4000-8000-000000000001';
  const product=(await db.query(`insert into products(operator_id,type,title,slug,status,pricing_rules,capacity_rules,passenger_pricing)
   values($1,'van_tour','Driver fixture','driver-fixture','published',
    '{"version":1,"model":"per_guest","currency":"EUR","unit_price":1000}',
    '{"version":1,"model":"departure_seats"}',
    '{"adult":{"min":13,"max":null,"price":1000},"child":{"min":3,"max":12,"price":500},"infant":{"min":0,"max":2,"price":0}}') returning id`,[operator])).rows[0].id;
  const user=async()=> (await db.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
  const owner=await user(), driver=await user(), other=await user();
  const ownerProfile=(await db.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'owner') returning id",[operator,owner])).rows[0].id;
  const vehicle=(await db.query("insert into vehicles(operator_id,name) values($1,'Test van') returning id",[operator])).rows[0].id;
  const departure=(await db.query(`insert into departures(operator_id,product_id,vehicle_id,service_date,start_time,capacity,status)
   values($1,$2,$3,'2030-06-01','13:00',8,'scheduled') returning id`,
  [operator,product,vehicle])).rows[0].id;
  const session='local-driver-qualification-session-12345678';
  const hold=(await db.query('select * from create_hold_v1($1,$2,$3,$4,1)',[operator,departure,session,randomUUID()])).rows[0];
  const order=(await db.query(
   "select create_meeting_point_booking_v1($1,$2,$3,'Synthetic guest','driver-test@example.invalid') booking",
   [operator,hold.id,session],
  )).rows[0].booking;
  const token=(await db.query('select qr_token from bookings where order_id=$1',[order.orderId])).rows[0].qr_token;
  const scan=()=>db.query('select scan_assigned_departure_pass_v1($1,$2,$3) outcome',[operator,departure,token]);
  const identity=async id=>{
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role authenticated');
  };
  const assign=()=>db.query('select assign_departure_driver_v1($1,$2,$3)',[operator,departure,driver]);
  const read=async()=> (await db.query('select read_assigned_departures_v1($1) rows',[operator])).rows[0].rows;
  const advance=state=>db.query('select advance_assigned_departure_v1($1,$2,$3)',[operator,departure,state]);
  await identity(other);
  await assert.rejects(assign(),error=>error.code==='42501');
  await identity(owner);
  await assign();
  assert.deepEqual(await read(),[]);
  await identity(other);
  await assert.rejects(advance('boarding'),error=>error.code==='42501');
  await assert.rejects(db.query('select * from departure_operations'),error=>error.code==='42501');
  await identity(driver);
  const initial=await read();
  assert.equal(initial[0].vehicle,'Test van');
  assert.equal(initial[0].manifest[0].name,'Synthetic guest');
  assert.deepEqual(Object.keys(initial[0].manifest[0]).sort(),['checkedIn','name','passengers','reference','seats']);
  assert.equal(initial[0].remaining,7);
  await assert.rejects(scan(),error=>error.code==='42501');
  assert.equal(initial[0].state,'scheduled');
  await assert.rejects(advance('completed'),error=>error.code==='PT409');
  await advance('boarding');
  await advance('boarding');
  assert.equal((await read())[0].state,'boarding');
  assert.equal((await scan()).rows[0].outcome,'CHECKED_IN');
  assert.equal((await scan()).rows[0].outcome,'ALREADY_CHECKED_IN');
  assert.equal((await read())[0].manifest[0].checkedIn,true);
  const issue=randomUUID();
  const report=()=>db.query('select report_assigned_departure_issue_v1($1,$2,$3,$4)',[operator,departure,issue,'Synthetic vehicle issue']);
  await report();
  await report();
  await identity(other);
  await assert.rejects(report(),error=>error.code==='42501');
  await assert.rejects(scan(),error=>error.code==='42501');
  await db.exec('reset role');
  const overview=(await db.query('select read_owner_vehicle_operations_v1($1,$2) rows',[operator,ownerProfile])).rows[0].rows;
  const active=overview.find(row=>row.vehicle==='Test van');
  assert.equal(active.state,'Boarding');
  assert.equal(active.reserved,1);
  assert.equal(active.driver,driver);
  assert.equal(active.warning,'Synthetic vehicle issue');
  assert.equal((await db.query("select count(*)::int n from domain_events where aggregate_id=$1 and event_type='departure.issue_reported'",[departure])).rows[0].n,1);
  await identity(driver);
  await assert.rejects(advance('underway'),error=>error.code==='PT409');
  await db.exec('reset role');
  await setTestClock(db,'2030-06-01T10:50:00Z');
  await identity(driver);
  await advance('underway');
  await advance('underway');
  assert.equal((await read())[0].state,'underway');
  await advance('completed');
  await advance('completed');
  assert.equal((await read())[0].state,'completed');
  await assert.rejects(advance('boarding'),error=>error.code==='PT409');
 } finally {await db.close();}
});
