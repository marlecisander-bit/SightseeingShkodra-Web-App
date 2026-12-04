import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publishedStopPhotos } from '../../src/modules/content/stop-photos.ts';
import { routeItinerary } from '../../src/modules/tracking/route-itinerary.ts';

const legacy = 'https://example.test/original-cathedral.jpg';
const linked = { stopId: 'cathedral', image: '/images/centre.webp', alt: 'Cathedral entrance', name: 'Historic Centre' };
const input = {
  state: 'ready',
  routes: [{ id: 'r', name: 'Panorama', color: '#000000', lines: [], stopSequence: ['cathedral', 'bridge'] }],
  points: ['bridge','cathedral'].map(id => ({
    id, name: id, kind: 'stop', number: '3', coordinate: [42.06, 19.51],
    design: { number: '3', color: '#FF8412', photoUrl: legacy },
  })),
};

test('published destination photo wins for itinerary and map marker without rewriting geometry', () => {
  const photos = publishedStopPhotos([
    { ...linked, image: 'javascript:invalid' }, linked,
    { ...linked, image: '/images/lake.webp' }, { ...linked, stopId: null, image: '/images/castle.webp' },
  ]);
  const { stops } = routeItinerary(null, input, [], photos);
  assert.deepEqual(stops.map(stop => stop.id), ['cathedral', 'bridge']);
  assert.deepEqual(stops[0].photo, { url: linked.image, alt: linked.alt });
  assert.deepEqual(stops[0].design, { ...input.points[1].design, photoUrl: linked.image });
  assert.equal(stops[1].design.photoUrl, legacy);
  assert.equal(input.points[1].design.photoUrl, legacy);
  assert.equal(routeItinerary(null, input, []).stops[0].design.photoUrl, legacy);
});
