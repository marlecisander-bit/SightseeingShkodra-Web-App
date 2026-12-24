import {currentService, serviceForSchedule, serviceLabel} from '../../src/modules/tracking/route-service.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {streamStatus} from '../../src/modules/tracking/gps-stream.ts';
import {expireRouteStatus, isStationaryTracking} from '../../src/modules/tracking/route-status.ts';
const now=Date.parse('2026-12-20T10:00:00Z');
const stops=[{id:'lake',name:'Lake',coordinate:[42,19]}];
const event={state:'delayed',recorded:now-120000,until:now+4000,parkedStops:{135:'lake'}};
test('parked status is available on first visit without advertising a live GPS fix or ETA',()=>{
 const parked=streamStatus(135,event,now,stops);
 assert.equal(parked.stopped,true);
 assert.deepEqual(parked.lastKnown,{lat:42,lng:19,vehicleId:'public-van',updatedAt:new Date(event.recorded).toISOString()});
 assert.equal(parked.position,null);assert.equal(parked.eta,null);assert.equal(parked.journey,null);
 const live=streamStatus(135,{state:'live',recorded:now,until:now+3000,lat:42.1,lng:19},now,stops);
 assert.equal(live.position.lat,42.1);assert.equal(live.stopped,false);assert.equal(live.lastKnown,null);
});
test('expired, unverified, closed and wrong-route events cannot place a van',()=>{
 for(const change of [{until:now},{state:'closed'},{state:'unavailable'},{parkedStops:null},{parkedStops:{135:'unknown'}},{recorded:now-7200000},{parkedStops:{136:'lake'}},{recorded:now+1}]){
  const result=streamStatus(135,{...event,...change},now,stops);
  assert.equal(result.position,null);assert.equal(result.lastKnown,null);assert.equal(result.stopped,false);
 }
});

test('live tracking stays active for repeated stationary reports, never for a disconnected historical stop', () => {
  const recorded = now - 130000;
  const fresh = streamStatus(135, {
    state: 'live', recorded, until: recorded + 4000, lat: 42, lng: 19,
    journeys: {135: {
      type: 'shkodra:journey', version: 1, unavailable: false, stops: [], phase: 'PARKED',
      confidence: {position: 'live'}, lastObservationAt: new Date(recorded).toISOString(),
      statusValidUntil: new Date(recorded + 4000).toISOString(),
    }},
  }, recorded, stops);
  assert.equal(isStationaryTracking(fresh), true);
  assert.equal(isStationaryTracking(expireRouteStatus(fresh, now, true)), false);
  for (const time of [now, now + 60000]) {
    const report = {...event, recorded, until: time + 4000};
    const active = streamStatus(135, report, time, stops);
    assert.equal(isStationaryTracking(active), true);
    assert.equal(active.parkedStopId, 'lake');
    assert.equal(active.observedAt, fresh.observedAt);
    assert.equal(isStationaryTracking(expireRouteStatus(active, time, true)), false);
    assert.equal(isStationaryTracking(streamStatus(135, report, report.until, stops)), false);
    assert.equal(isStationaryTracking(streamStatus(135, {...report, state: 'closed'}, time, stops)), false);
  }
});

test('open tracking hours do not require an assigned or underway departure', () => {
  const parked = streamStatus(135, event, now, stops);
  const schedule = {slug: 'daily', date: '2026-12-20', slots: [{time: '11:30', state: 'Available'}]};
  // 11:00 in Shkodra. Tracking is open before the first departure.
  assert.equal(serviceForSchedule(schedule, 135, [], now), undefined);
  assert.equal(serviceLabel('unknown', parked, false), 'Within operating hours');
  schedule.slots.unshift({time: '10:30', state: 'Departed'});
  schedule.service = serviceForSchedule(schedule, 135, [], now);
  const operation = currentService(schedule, parked, now).operation;
  assert.equal(operation, 'unknown');
  assert.equal(serviceLabel(operation, parked, false), 'Within operating hours');
  assert.equal(serviceLabel('active', parked, false), 'Tour in progress');
  assert.equal(serviceLabel('completed', parked, false), 'Tour completed');
  assert.equal(serviceLabel('inactive', parked, false), 'Off service');
  assert.equal(serviceLabel('unknown', parked, true), 'No service today');
});

test('hours follow the relay lease at opening, closing and connection loss', () => {
  const label = status => serviceLabel('unknown', status, false);
  const closed = streamStatus(135, {state: 'closed'}, now, stops);
  assert.equal(label(closed), 'Off service');
  const fix = {state:'live', lat:42, lng:19, recorded:now, until:now+4000};
  assert.equal(label(streamStatus(135, fix, now, stops)), 'Within operating hours');
  const parked = streamStatus(135, event, event.until - 1, stops);
  assert.equal(label(parked), 'Within operating hours');
  assert.equal(label(streamStatus(135, event, event.until, stops)), 'Service unconfirmed');
  assert.equal(label(expireRouteStatus(parked, now, true)), 'Service unconfirmed');
  assert.equal(label(streamStatus(135, {state:'unavailable'}, now, stops)), 'Service unconfirmed');
  assert.equal(label(streamStatus(135, {...event, state:'closed'}, now, stops)), 'Off service');
});

test('route fallback is last known only and expires with the relay lease',()=>{
 const signal={...event,parkedStops:{},lastRoutes:{135:[42.06,19.51]}};
 const result=streamStatus(135,signal,now,stops);
 assert.equal(result.lastKnown.lat,42.06);
 assert.equal(result.position,null);
 assert.equal(result.eta,null);
 assert.equal(result.stopped,false);
 assert.equal(isStationaryTracking(result),false);
 assert.equal(streamStatus(135,{...signal,parkedStops:event.parkedStops},now,stops).parkedStopId,'lake');
 assert.equal(streamStatus(121,signal,now,stops).lastKnown,null);
 for(const change of [{state:'closed'},{until:now},{recorded:now-7200000},{lastRoutes:{135:[91,0]}},{lastRoutes:{135:['42',19]}}]){
  assert.equal(streamStatus(135,{...signal,...change},now,stops).lastKnown,null);
 }
});

