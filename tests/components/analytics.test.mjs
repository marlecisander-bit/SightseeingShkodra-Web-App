import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsAllowedPath, initializeAnalytics, trackBookingEvent, trackPage, consentKey } from '../../src/modules/analytics/browser.ts';
test('analytics excludes private, utility and unexpected paths', () => {
  for (const path of ['/admin', '/auth/activate', '/api/public/checkout', '/booking/manage', '/your-day', '/tour', '/dev/example', '/explore/secret@example.com']) assert.equal(analyticsAllowedPath(path), false);
  for (const path of ['/', '/route', '/book', '/explore/rozafa-castle']) assert.equal(analyticsAllowedPath(path), true);
});
test('consent, sanitized payloads and persistent conversion deduplication', async () => {
  const values = new Map();
  globalThis.localStorage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  globalThis.window = { dataLayer: [] };
  globalThis.location = { pathname: '/book', href: 'https://sightseeingshkodra.app/book?email=private@example.com#secret' };
  trackBookingEvent('purchase', 'opaque-id', 2500);
  assert.equal(window.dataLayer.length, 0);
  values.set(consentKey, 'granted');
  initializeAnalytics(); initializeAnalytics();
  assert.equal(window.dataLayer.length, 3);
  trackPage('/book');
  await Promise.all([
    trackBookingEvent('purchase', 'opaque-id', 2500),
    trackBookingEvent('purchase', 'opaque-id', 2500),
  ]);
  const purchases = window.dataLayer.filter(event => event[1] === 'purchase');
  assert.equal(purchases.length, 1);
  assert.equal(purchases[0][2].value, 25);
  assert.equal(purchases[0][2].transaction_id.length, 64);
  assert.ok(!JSON.stringify(window.dataLayer).includes('private@example.com'));
  assert.ok(!JSON.stringify(window.dataLayer).includes('opaque-id'));
  values.set(consentKey, 'denied');
  const length = window.dataLayer.length;
  trackPage('/route'); await trackBookingEvent('purchase', 'other', 5000);
  assert.equal(window.dataLayer.length, length);
});

test('tour and checkout paths in four languages stay public and exclude private or unregistered paths', () => {
  for (const prefix of ['', '/it', '/de', '/es']) {
    for (const path of ['/tours','/tours/panoramic-city-tour','/tours/hop-on-hop-off','/book','/route']) {
      assert.equal(analyticsAllowedPath(prefix+path),true);
    }
    for (const path of ['/tours/private','/tours?token=example','/booking/manage','/admin','/api']) {
      assert.equal(analyticsAllowedPath(prefix+path),false);
    }
  }
});
test('consented .com visits retain the public origin without campaign queries or fragments', () => {
  globalThis.localStorage={getItem:()=> 'granted'};
  globalThis.window={dataLayer:[]};
  globalThis.location={hostname:'www.sightseeingshkodra.com',pathname:'/it/tours'};
  initializeAnalytics();
  trackPage('/it/tours');
  for (const command of window.dataLayer) {
    assert.equal(Object.prototype.toString.call(command), '[object Arguments]');
  }
  assert.equal(window.dataLayer.at(-1)[1], 'page_view');
  assert.equal(window.dataLayer.at(-1)[2].page_location,'https://www.sightseeingshkodra.com/it/tours');
  trackPage('/it/tours?token=private');
  assert.equal(window.dataLayer.length,4);
});
