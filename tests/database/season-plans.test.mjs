import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createTestDatabase,loadDevelopmentFixtures} from '../helpers/database.mjs';

test('season activation is atomic and boarding pins a route across activation and reconnect', async()=>{
  const db=await createTestDatabase({now:'2030-06-01T09:00:00Z'});
  try {
    await loadDevelopmentFixtures(db);
    const operator='10000000-0000-4000-8000-000000000001';
    const user=async()=> (await db.query('insert into auth.users values(gen_random_uuid()) returning id')).rows[0].id;
    const owner=await user(),driver=await user();
    const actor=(await db.query("insert into staff_profiles(operator_id,auth_user_id,role) values($1,$2,'owner') returning id",[operator,owner])).rows[0].id;
    const vehicle=(await db.query("insert into vehicles(operator_id,name) values($1,'Synthetic van') returning id",[operator])).rows[0].id;
    const makeOffer=async slug=>{
      const product=(await db.query(`insert into products(operator_id,type,title,slug,status,pricing_rules,capacity_rules,passenger_pricing)
        values($1,'van_tour',$2,$2,'published','{"version":1,"model":"per_guest","currency":"EUR","unit_price":1000}',
        '{"version":1,"model":"departure_seats"}','{"adult":{"min":13,"max":null,"price":1000},"child":{"min":3,"max":12,"price":500},"infant":{"min":0,"max":2,"price":0}}')
        returning id`,[operator,slug])).rows[0].id;
      const schedule=(await db.query(`insert into service_schedules(operator_id,product_id,start_date,end_date,weekdays,departure_times,default_capacity,vehicle_id,status)
        values($1,$2,'2030-06-01','2030-06-30','{1,2,3,4,5,6,7}','[{"time":"13:00"}]',8,$3,'active') returning id`,[operator,product,vehicle])).rows[0].id;
      return {product,schedule};
    };
    const a=await makeOffer('season-a'), b=await makeOffer('season-b');
    const save=async (version,{product,schedule},start='2030-06-01T11:00')=>(await db.query(
      'select save_season_draft_v1($1,$2,$3,$4,$5,$6) id',
      [operator,actor,'Synthetic season',start,version,JSON.stringify({[product]:schedule})])).rows[0].id;
    const activate=(id,version)=>db.query('select activate_season_plan_v1($1,$2,$3,$4)',[operator,actor,id,version]);
    const read=async()=>(await db.query('select read_public_products_v1($1) offers',[operator])).rows[0].offers;
    const first=await save(100,a);
    const second=await save(200,b);
    assert.equal((await db.query('select activates_at from season_plans where id=$1',[first])).rows[0].activates_at.toISOString(),'2030-06-01T09:00:00.000Z');
    await activate(first,100);
    const snapshot=await read();
    assert.equal(snapshot.find(product=>product.id===a.product).seasonRouteVersion,100);
    assert.equal(snapshot.find(product=>product.id===b.product).active,false);
    await assert.rejects(activate(second,201),error=>error.code==='PT409');
    await assert.rejects(activate(await save(201,{...b,schedule:randomUUID()}),201),error=>error.code==='PT409');
    await assert.rejects(activate(await save(201,b,'2030-06-02T11:00'),201),error=>error.code==='PT409');
    assert.deepEqual(await read(),snapshot);

    await db.exec(`create function pg_temp.fail_season_activation() returns trigger language plpgsql as $$
      begin
        if old.activated_at is null and new.activated_at is not null then raise exception 'Synthetic activation failure'; end if;
        return new;
      end $$;
      create trigger fail_season_activation before update on season_plans
        for each row execute function pg_temp.fail_season_activation();`);
    await assert.rejects(activate(second,200),/Synthetic activation failure/);
    assert.deepEqual(await read(),snapshot);
    await db.exec('drop trigger fail_season_activation on season_plans');

    const dep=(await db.query(`insert into departures(operator_id,product_id,vehicle_id,service_date,start_time,capacity,status,schedule_id)
      values($1,$2,$3,'2030-06-01','13:00',8,'scheduled',$4) returning id`,[operator,a.product,vehicle,a.schedule])).rows[0].id;
    await db.query('insert into departure_operations(operator_id,departure_id,driver_user_id) values($1,$2,$3)',[operator,dep,driver]);
    await db.query("update departure_operations set state='boarding' where departure_id=$1",[dep]);
    const pin=async()=>(await db.query('select read_departure_route_pin_v1($1,$2) pin',[operator,dep])).rows[0].pin;
    assert.deepEqual(await pin(),{version:100,slug:'season-a'});
    await save(201,b);
    assert.deepEqual(await read(),snapshot);
    assert.deepEqual(await pin(),{version:100,slug:'season-a'});
    const session='synthetic-season-checkout-session-123456789';
    const hold=(await db.query('select * from create_hold_v1($1,$2,$3,$4,1)',[operator,dep,session,randomUUID()])).rows[0];
    await assert.rejects(activate(second,200),error=>error.code==='PT409');
    assert.deepEqual(await read(),snapshot);
    const order=(await db.query("select create_meeting_point_booking_v1($1,$2,$3,'Synthetic guest','season@example.invalid') booking",
      [operator,hold.id,session])).rows[0].booking;
    const readBooking=async()=>(await db.query(
      'select b.booking_reference,b.qr_token,o.total from bookings b join orders o on o.id=b.order_id where o.id=$1',
      [order.orderId])).rows[0];
    const saved=await readBooking();
    await activate(second,200);
    assert.deepEqual(await readBooking(),saved);
    await db.query("update departure_operations set state='underway' where departure_id=$1",[dep]);
    assert.equal((await read()).find(product=>product.id===b.product).seasonRouteVersion,200);
    assert.deepEqual(await pin(),{version:100,slug:'season-a'});
    await assert.rejects(db.query('update departure_operations set pinned_route_version=200 where departure_id=$1',[dep]),error=>error.code==='23514');
    assert.deepEqual(await pin(),{version:100,slug:'season-a'});
  } finally {await db.close();}
});
