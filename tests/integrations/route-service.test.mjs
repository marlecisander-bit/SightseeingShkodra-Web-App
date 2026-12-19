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
