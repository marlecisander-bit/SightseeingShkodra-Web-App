import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readOperationsDay} from '../../src/modules/operations/day-manifest.ts';

const context = {operatorId: 'operator', staffProfileId: 'owner'};
const now = new Date('2026-12-07T23:30:00Z');
const localDate = '2026-12-08';

function fixture({manifestError = false} = {}) {
  const calls = [];
  const slot = {id: 'departure', time: '09:00', open: false, remaining: 6, booked: 2, capacity: 8, status: 'scheduled'};
  const calendar = {days: [{date: localDate, slots: [slot]}]};
  const party = {
    quantity: 3, occupied_seats: 2,
    departure: {id: 'departure', start_time: '09:00', schedule_id: 'schedule'},
    product: {title: 'Panorama'},
    order: {booking: {id: 'booking'}, customer: {name: 'Fixture guest'}},
  };
  const responses = {
    operators: {data: {timezone: 'Europe/Tirane'}},
    service_schedules: {count: 1, data: [{id: 'schedule', product_id: 'panorama'}]},
    products: {count: 1, data: [{id: 'panorama', title: 'Panorama', active: true, status: 'published'}]},
    booking_items: manifestError ? {error: Error('Unavailable')} : {count: 1, data: [party]},
    calendar: {data: calendar},
  };
  function query(table) {
    calls.push([table]);
    const filters = calls.at(-1);
    const builder = {
      then: resolve => Promise.resolve(responses[table]).then(resolve),
      eq: (field, value) => { filters.push([field, value]); return builder; },
    };
    for (const method of ['select', 'single', 'lte', 'gte', 'limit', 'abortSignal', 'order', 'overrideTypes']) {
      builder[method] = () => builder;
    }
    return builder;
  }
  return {client: {from: query, rpc: () => query('calendar')}, calls};
}

test('combined Today resolves the operator’s day once and keeps closed departures and booking counts', async () => {
  const {client, calls} = fixture();
  const board = await readOperationsDay(client, context, undefined, now, true);
  assert.equal(board.date, localDate);
  assert.equal(board.manifestIncluded, true);
  assert.equal(board.departures[0].salesClosed, true);
  assert.equal(board.departures[0].capacity, 8);
  assert.equal(board.departures[0].parties[0].guests, 3);
  assert.equal(board.departures[0].parties[0].seats, 2);
  assert.equal(calls.filter(([table]) => table === 'operators').length, 1);
  const manifest = calls.find(([table]) => table === 'booking_items');
  assert.deepEqual(manifest.find(([column]) => column === 'departure.service_date'), ['departure.service_date', localDate]);
  assert.deepEqual(manifest.find(([column]) => column === 'operator_id'), ['operator_id', context.operatorId]);
});

test('combined Today returns departures if booking counts are unavailable, while the dated manifest stays strict', async () => {
  const {client} = fixture({manifestError: true});
  const board = await readOperationsDay(client, context, undefined, now, true);
  assert.equal(board.manifestIncluded, false);
  assert.equal(board.departures.length, 1);
  assert.equal(board.departures[0].parties, undefined);
  assert.equal(await readOperationsDay(client, context, localDate, now, true), null);
});
