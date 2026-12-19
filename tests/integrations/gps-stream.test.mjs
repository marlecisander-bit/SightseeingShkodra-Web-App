import assert from 'node:assert/strict';
import { test } from 'node:test';
import { streamStatus } from '../../src/modules/tracking/gps-stream.ts';

const now = Date.parse('2026-07-14T10:00Z');
const live = { state:'live', lat:42.06, lng:19.5, recorded:now-3000, until:now+3000 };

test('GPS stream retains the observation timestamp and never infers a journey from coordinates', () => {
  const status = streamStatus(135, { ...live, journey:{}, eta:'1 minute', vehicleId:'private' }, now);
  assert.deepEqual(status.position, { vehicleId:'public-van', lat:42.06, lng:19.5, updatedAt:new Date(now-3000).toISOString() });
  assert.equal(status.mapVersion,135);
  assert.equal(status.journey,null);
  assert.equal(status.eta,null);
});

test('closed, disconnected, malformed or expired stream events retain no marker', () => {
  for (const patch of [{state:'closed'}, {state:'unavailable'}, {lat:Infinity}, {lng:181},
    {lat:null}, {until:now}, {until:now+60000}, {recorded:now-90000}, {recorded:now+1}]) {
    const status = streamStatus(135,{...live,...patch},now);
    assert.equal(status.closed,patch.state==='closed');
    assert.equal(status.position,null);
    assert.equal(status.lastKnown,null);
    assert.equal(status.observedAt,null);
  }
});

test('delayed observations show only their source time, without a stale marker',()=>{
  const event={...live,state:'delayed',recorded:now-420000};
  const status=streamStatus(135,event,now);
  assert.equal(status.observedAt,new Date(event.recorded).toISOString());
  assert.equal(status.position,null);
  assert.equal(status.lastKnown,null);
  assert.equal(streamStatus(135,event,event.until).observedAt,null);
});

test('arrival estimates require an exact published version and matching live fix',()=>{
  const journey={type:'shkodra:journey',version:1,unavailable:false,
    lastObservationAt:new Date(live.recorded).toISOString(),statusValidUntil:new Date(live.recorded+90000).toISOString(),
    phase:'EN_ROUTE',confidence:{position:'live',eta:'valid'},
    stops:[{id:'second',label:'Second',number:'2',state:'next',eta:'~3 min'}]};
  const event={...live,defaultVersion:121,journeys:{121:journey}};
  assert.equal(streamStatus(121,event,now).eta,'~3 min');
  assert.equal(streamStatus(null,event,now).eta,'~3 min');
  assert.equal(streamStatus(135,event,now).eta,null);
  assert.equal(streamStatus(121,{...event,recorded:live.recorded+1000},now).eta,null);
  assert.equal(streamStatus(121,{...event,state:'closed'},now).eta,null);
});
