import {test} from 'node:test';
import assert from 'node:assert/strict';
import {streamStatus} from '../../src/modules/tracking/gps-stream.ts';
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
