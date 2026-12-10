import assert from 'node:assert/strict';
import test from 'node:test';
import { projectNativeJourney, projectSharedStopProgress } from '../../src/modules/tracking/native-journey.ts';

const observed = '2026-11-24T12:00:00.000Z';
const now = Date.parse(observed) + 5000;
const map = { state: 'ready', routes: [], points: [1, 2, 3].map(number => ({
  id: 'stop-' + number, number: String(number), name: 'Stop ' + number, kind: 'stop', coordinate: [42, 19],
})) };
const fixture = () => ({
  position: { source_run_id: 'run', source_recorded_at: observed, accuracy_m: 10 },
  stop: { project_id: 'project', vehicle_id: 'van', map_version_id: 1,
    expected_next_stop_id: 'stop-3', last_completed_stop_id: 'stop-1',
    operational_state: { version: 3, mapVersion: 1, sourceRun: 'run', timestamp: observed,
      currentStop: null, nextStop: 3, lastDeparted: 1, movement: 'MOVING', etaSeconds: 120 },
  },
  eta: { map_version_id: 1, next_stop_number: 3, calculated_at: observed, eta_seconds: 120, confidence: 'HIGH' },
});
const project = (snapshot, time = now) => projectNativeJourney(snapshot, map, 1, 'project', 'van', time);

test('uses published stop IDs and never infers a skipped stop was visited', () => {
  const journey = project(fixture());
  assert.deepEqual(journey.stops.map(({ state, eta }) => [state, eta]), [
    ['departed', ''], ['upcoming', ''], ['next', '~2 min'],
  ]);
});
test('keeps confirmed earlier stops departed and excludes the current stop from passed stops', () => {
  const snapshot = fixture();
  snapshot.stop.current_stop_id = 'stop-3';
  snapshot.stop.expected_next_stop_id = 'stop-1';
  snapshot.stop.last_completed_stop_id = 'stop-2';
  Object.assign(snapshot.stop.operational_state, {
    currentStop: 3, nextStop: 1, lastDeparted: 2, movement: 'STATIONARY', outside: 0,
    completedStops: [1, 2, 3, 99, 'bad'],
  });
  const journey = project(snapshot);
  assert.deepEqual(journey.stops.map(({ state, passed }) => [state, passed]),
    [['next', true], ['departed', true], ['current', undefined]]);

  snapshot.stop.expected_next_stop_id = null;
  snapshot.stop.last_completed_stop_id = null;
  Object.assign(snapshot.stop.operational_state, { nextStop: null, lastDeparted: null, completedStops: [1, 3] });
  assert.deepEqual(project(snapshot).stops.map(stop => stop.passed), [true, undefined, undefined]);
});

test('drops estimates with mismatched provenance and expires stale progress', () => {
  const snapshot = fixture();
  snapshot.eta.next_stop_number = 2;
  assert.equal(project(snapshot).confidence.eta, 'unavailable');
  assert.equal(project(snapshot, Date.parse(observed) + 90_000), null);
  snapshot.stop.operational_state.sourceRun = 'old-run';
  assert.equal(project(snapshot), null);
});
test('shows a confirmed stationary stop without an arrival countdown', () => {
  const snapshot = fixture();
  snapshot.stop.current_stop_id = 'stop-2';
  Object.assign(snapshot.stop.operational_state, { currentStop: 2, movement: 'STATIONARY', outside: 0 });
  const journey = project(snapshot);
  assert.equal(journey.phase, 'PARKED');
  assert.equal(journey.stops[1].state, 'current');
  assert.equal(journey.stops[2].eta, '');
});

test('uses an estimate timestamped by the same moving observation when the ETA row is absent', () => {
  const snapshot = fixture();
  snapshot.eta = null;
  snapshot.stop.operational_state.etaCalculatedAt = observed;
  const journey = project(snapshot);
  assert.equal(journey.confidence.eta, 'valid');
  assert.equal(journey.stops.find(stop => stop.state === 'next').eta, '~2 min');

  snapshot.stop.operational_state.etaCalculatedAt = '2026-11-24T11:59:20Z';
  assert.equal(project(snapshot).confidence.eta, 'unavailable');
});

test('projects confirmed stops onto the matching seasonal subset by ID and location', () => {
  const source = { ...map, routes: [{ stopSequence: ['stop-1', 'stop-2', 'stop-3', 'stop-1'] }] };
  const target = { ...map, routes: [{ stopSequence: ['stop-1', 'stop-3'] }],
    points: [map.points[0], { ...map.points[2], number: '2' }] };
  const journey = project(fixture());
  const progress = projectSharedStopProgress(journey, source, target);
  assert.deepEqual(progress.stops.map(({ id, number, state, eta }) => [id, number, state, eta]), [
    ['stop-1', '1', 'departed', ''], ['stop-3', '2', 'next', ''],
  ]);
  assert.equal(progress.movement, undefined);
  assert.equal(projectSharedStopProgress(journey, source, {
    ...target, points: [target.points[0], { ...target.points[1], coordinate: [43, 19] }],
  }), null);
  assert.equal(projectSharedStopProgress(journey, source, {
    ...target, routes: [{ stopSequence: ['stop-1', 'stop-3', 'stop-2'] }], points: map.points,
  }), null);
});
