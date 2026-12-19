import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routeProgress, departureSummary } from '../../src/modules/tracking/route-service.ts';
import { routeDemo, isolatedRouteDemo } from '../../src/modules/tracking/route-demo.ts';
import { expireRouteStatus } from '../../src/modules/tracking/route-status.ts';

function progress(fixture, status=fixture.initialStatus) {
  return routeProgress(fixture.initialMap.points, fixture.initialMap.routes.map(r=>r.stopSequence), status, fixture.demo.operation);
}

test('only a published closing leg adds a return and reuses the actual starting point',()=>{
  const winter=routeDemo(),summer=routeDemo('summer');
  assert.equal(progress(winter).progress.length,4);
  const loop=progress(summer).progress;
  assert.equal(loop.length,6);
  assert.equal(loop.at(-1).id,loop[0].id);
  assert.equal(loop.at(-1).returning,true);
});
test('position, passenger operation, journey confidence and freshness are independent gates',()=>{
  const active=routeDemo('active');
  const {initialStatus:live}=active;
  assert.equal(progress(active).eta,'5 min');
  assert.equal(progress(active).progress[1].state,'next');
  for (const scenario of ['inactive','completed','error','none','stale','']) {
    const other=progress(routeDemo(scenario),live);
    assert.equal(other.eta,null);
    assert.ok(other.progress.every(stop=>!stop.state));
  }
  const expired=expireRouteStatus(live,Date.parse(live.observedAt)+90000);
  assert.ok(expired.lastKnown);
  assert.equal(progress(active,expired).eta,null);
  assert.equal(progress(active,live).eta,'5 min');
  live.journey.confidence.eta='unavailable';
  assert.equal(progress(active).eta,null);
});
test('schedule distinguishes missing, empty, ended and sold out',()=>{
  const summary=scenario=>departureSummary(routeDemo(scenario).demo.schedule);
  assert.equal(summary('none').message,'No service scheduled today.');
  assert.equal(summary('completed').message,'No more departures today');
  assert.equal(summary('error').message,'Timetable unavailable');
  assert.equal(summary('full').next.state,'Fully booked');
  assert.equal(summary('active').next.time,'11:30');
});
test('demo cannot be selected in production even for a matching branch', t=>{
  const original=process.env;
  t.after(()=>{process.env=original;});
  process.env={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'feature/mobile-route-map'};
  assert.equal(isolatedRouteDemo(),false);
  process.env.VERCEL_ENV='preview';
  assert.equal(isolatedRouteDemo(),true);
  process.env.SUPABASE_SECRET_KEY='fixture';
  assert.equal(isolatedRouteDemo(),false);
});

test('calendar projects cutoff, seats and later service without materializing inventory', async t=>{
  const {GET}=await import('../../src/app/api/public/route-schedule/route.ts');
  const original=process.env;
  const id='11111111-1111-4111-9111-111111111111';
  process.env={...original,PUBLIC_OPERATOR_ID:id,NEXT_PUBLIC_SUPABASE_URL:'https://isolated.invalid',SUPABASE_SECRET_KEY:'fixture'};
  t.after(()=>{process.env=original;});
  const now=new Date('2026-02-10T07:00:00Z');
  t.mock.timers.enable({apis:['Date'],now:now.getTime()});
  let scenario='open';
  const reads=[];
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    const name=new URL(url).pathname.split('/').at(-1);
    reads.push(name);
    const rows={
      read_public_products_v1:[{id,title:'Tour',slug:'winter',active:true,unavailableMessage:'',displayOrder:0,mode:'selected_departure',minutes:120,seasonScheduleId:'in-season'}],
      inventory_product_v1:id, service_schedules:[{id:'in-season'},{id:'other'}],departures:[],
      next_operational_date_v1:'2026-02-12',
      booking_cutoff_v1:scenario==='cutoff'?'2026-02-10T06:59:00Z':'2026-02-10T07:45:00Z',
      read_dated_availability_v1:{operator_id:id,product_id:id,service_date:'2026-02-10',
        pricing_rules:{version:1,model:'per_guest',currency:'EUR',unit_price:5},
        departures:scenario==='missing'?[]:[{id,start_time:'09:00:00',capacity:4,committed:2,held:scenario==='full'?2:1}]},
    };
    if (name==='effective_schedule_times_v1') {
      const body=JSON.parse(init.body);
      assert.equal(body.p_schedule_id,'in-season');
      rows[name]=scenario==='later' && body.p_date==='2026-02-10'?[]:[{start_time:'09:00:00'}];
    }
    return Response.json(rows[name]??null);
  });
  for(const [mode,state] of Object.entries({open:'Available',full:'Fully booked',cutoff:'Booking closed',missing:'Check availability'})){
    scenario=mode;
    const result=await (await GET()).json();
    assert.deepEqual(result.slots,[{time:'09:00',state}]);
    assert.ok(!JSON.stringify(result).includes(id));
  }
  scenario='later';
  assert.deepEqual((await (await GET()).json()).nextDay,{date:'2026-02-12',time:'09:00'});
  assert.ok(reads.every(name=>['read_public_products_v1','inventory_product_v1','service_schedules','departures','effective_schedule_times_v1','booking_cutoff_v1','read_dated_availability_v1','next_operational_date_v1'].includes(name)));
});
