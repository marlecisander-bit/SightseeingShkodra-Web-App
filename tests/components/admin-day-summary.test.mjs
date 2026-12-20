import assert from 'node:assert/strict';
import test from 'node:test';
import {todaySummary} from '../../src/app/admin/today-summary.ts';

test('count confirmed parties once, include all passengers and count only outstanding meeting point payments', () => {
  const items = ['a','a','b','c','d'].map(order_id=>({order_id,quantity:2}));
  const orders = ['a','b','c','d'].map(id=>({id,status:'confirmed',collection_mode:id==='c'?'online':'meeting_point'}));
  assert.deepEqual(todaySummary(items,['a','b','c'],orders,['b'],['17:00','09:00','10:00:00','11:30:00'],'10:00'),
    {bookings:3, passengers:8, due:1, next:'11:30'});
});
test('empty and completed service days do not invent a departure', () => {
  assert.deepEqual(todaySummary([],[],[],[],['09:00'],'09:01'), {bookings:0,passengers:0,due:0,next:undefined});
});
