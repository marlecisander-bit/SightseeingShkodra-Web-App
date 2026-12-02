import assert from 'node:assert/strict';
import {test} from 'node:test';
import {availabilityPresentation} from '../../src/modules/booking/product-availability.ts';
import {activePublicOffer,reservationLabel,usesFixedDepartureItinerary} from '../../src/modules/booking/products.ts';
import {departureLabels,weekDates} from '../../src/modules/dashboard/daily-departures.ts';
import {mapForPublicOffer,projectMapVersion,projectPublishedMap} from '../../src/modules/tracking/published-map.ts';

test('winter uses the active offer while the Daily Ticket keeps its operating-day validity', () => {
  const daily = {mode:'whole_day',primary:true,active:false,minutes:120};
  const panorama = {mode:'selected_departure',active:true,minutes:120};
  assert.equal(activePublicOffer([daily,panorama]),panorama);
  assert.equal(usesFixedDepartureItinerary([daily,panorama]),true);
  assert.match(reservationLabel(daily),/operating day/);
  assert.match(reservationLabel(panorama),/selected departure/);
  assert.equal(availabilityPresentation(daily).reopening,'Expected to reopen in April 2027');
  assert.equal(availabilityPresentation({...daily,availability:{state:'seasonal_break',reopening:{precision:'day',value:'2027-04-12'}}}).reopening,'Expected to reopen on 12 April 2027');
});

test('the active itinerary keeps only its assigned geometry and ordered points', () => {
  const feature = (type,coordinates,properties) => ({type:'Feature',geometry:{type,coordinates},properties});
  const map = projectPublishedMap({type:'FeatureCollection',features:[
    feature('Point',[19,42],{objectId:'boarding',stopType:'boarding'}),
    feature('Point',[19.1,42],{objectId:'photo',stopType:'photo_stop'}),
    feature('Point',[19.3,42],{objectId:'summer'}),
    feature('LineString',[[19,42],[19.1,42]],{productSlug:'panorama',stopSequence:['boarding','photo']}),
    feature('LineString',[[19,42],[19.3,42]],{stopSequence:['boarding','summer']}),
  ]});
  const active = mapForPublicOffer(map,'panorama',true);
  assert.deepEqual(active.routes[0].stopSequence,['boarding','photo']);
  assert.deepEqual(active.points.map(point=>point.stopType),['boarding','photo_stop']);
  assert.equal(mapForPublicOffer(map,'unconfigured',true).state,'empty');
});

test('operations and sales labels stay independent and the week crosses months', () => {
  const slot = {onlineOpen:true,status:'scheduled',remaining:3,time:'11:00'};
  const labels = (override={},now='10:30',paused=false) =>
    departureLabels({...slot,...override},'2026-12-02','2026-12-02',now,paused);
  assert.deepEqual(labels(),{progress:'Scheduled',sales:'Sales open',seats:3});
  assert.equal(labels({remaining:0}).sales,'Full');
  assert.equal(labels({},'10:30',true).sales,'Sales paused');
  assert.deepEqual(labels({},'11:01'),{progress:'Departure time passed',sales:'Sales closed',seats:null});
  for (const [status,progress] of Object.entries({completed:'Completed',cancelled:'Cancelled',boarding:'Boarding',in_progress:'In progress'}))
    assert.equal(labels({status}).progress,progress);
  assert.equal(weekDates('2026-12-30').at(-1),'2027-01-05');
});


test('only published version 121 gets the legacy Daily Ticket binding', () => {
  const raw = {type:'FeatureCollection',features:[
    {type:'Feature',geometry:{type:'Point',coordinates:[19,42]},properties:{objectId:'stop'}},
    {type:'Feature',geometry:{type:'LineString',coordinates:[[19,42],[19.1,42]]},properties:{stopSequence:['stop']}},
  ]};
  const daily = 'hop-on-hop-off-daily-ticket';
  assert.equal(mapForPublicOffer(projectMapVersion(raw,121),daily,true).points.length,1);
  assert.equal(mapForPublicOffer(projectMapVersion(raw,121),'sightseeing-tour-loop',true).state,'empty');
  assert.equal(mapForPublicOffer(projectMapVersion(raw,120),daily,true).state,'empty');
  assert.equal(projectPublishedMap(raw).routes[0].productSlug,undefined);
});
