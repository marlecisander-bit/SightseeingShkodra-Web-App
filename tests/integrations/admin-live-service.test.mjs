import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const operator = '10000000-0000-4000-8000-000000000001';
const identityModule = 'data:text/javascript,live-service-test-identity';
registerHooks({
  resolve(specifier, context, next) {
    return specifier.endsWith('/require-permission') ? { url: identityModule, shortCircuit: true } : next(specifier, context);
  },
  load(url, context, next) {
    return url === identityModule ? {
      format: 'module', source: 'export const requirePermission = (...args) => globalThis.liveServicePermission(...args);',
      shortCircuit: true,
    } : next(url, context);
  },
});

test('live monitoring is scoped, read-only and distinguishes no tracker, absent and delayed GPS', async () => {
  const env = {
    PUBLIC_OPERATOR_ID: operator, LIVE_MAP_SUPABASE_URL: 'http://127.0.0.1:4199',
    LIVE_MAP_PUBLISHABLE_KEY: 'synthetic', LIVE_MAP_PROJECT_SLUG: 'sightseeing-shkodra',
  };
  const previous = Object.fromEntries([...Object.keys(env), 'VERCEL_ENV'].map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  delete process.env.VERCEL_ENV;
  const originalFetch = globalThis.fetch;
  let allowed = false;
  let tracker = null;
  let position = null;
  let backendDown = false;
  let reads = 0;
  globalThis.liveServicePermission = async (operatorId, permission) => {
    assert.equal(permission, 'tracking.manage');
    if (!allowed) throw new Error('Denied');
    return { operatorId };
  };
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.origin, env.LIVE_MAP_SUPABASE_URL);
    assert.ok(!options?.method || options.method === 'GET');
    reads++;
    const table = url.pathname.split('/').at(-1);
    if (table === 'projects') {
      assert.equal(url.searchParams.get('slug'), 'eq.sightseeing-shkodra');
      if (backendDown) throw new Error('Synthetic failure');
      return Response.json({ id: operator, default_vehicle_id: tracker });
    }
    if (table === 'map_versions') {
      assert.equal(url.searchParams.get('status'), 'eq.published');
      if (url.searchParams.get('select') === 'map_data') {
        assert.equal(url.searchParams.get('id'), 'eq.121');
        assert.equal(options.next?.revalidate, 600);
        return Response.json({ map_data: { type: 'FeatureCollection', features: [] } });
      }
      assert.equal(url.searchParams.get('select'), 'id');
      assert.equal(options.cache, 'no-store');
      assert.equal(url.searchParams.get('order'), 'published_at.desc.nullslast');
      return Response.json([{ id: 121 }]);
    }
    if (table === 'tracking_live_snapshots') {
      assert.equal(url.searchParams.get('vehicle_id'), 'eq.synthetic-vehicle');
      return Response.json(position ? [{ snapshot: { position } }] : []);
    }
    throw new Error('Unexpected resource');
  };
  try {
    const { GET, POST } = await import('../../src/app/api/admin/[operatorId]/live-service/route.ts');
    assert.equal(POST, undefined);
    const read = (operatorId = operator) => GET(new Request('http://127.0.0.1/live-service'), { params: Promise.resolve({ operatorId }) });
    assert.equal((await read()).status, 403);
    allowed = true;
    assert.deepEqual(await (await read('another-operator')).json(), { state: 'unconfigured' });
    process.env.VERCEL_ENV = 'preview';
    assert.deepEqual(await (await read()).json(), { state: 'unconfigured' });
    delete process.env.VERCEL_ENV;
    assert.equal(reads, 0);
    assert.equal((await (await read()).json()).trackingVehicleConfigured, false);
    tracker = 'synthetic-vehicle';
    assert.equal((await (await read()).json()).snapshot.state, 'empty');
    position = { latitude: 42, longitude: 19, source_recorded_at: new Date(Date.now()-40_000).toISOString(),
      movement_state: 'MOVING', delayed_seconds: 20, offline_seconds: 120 };
    const response = await read();
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const { mapVersion, snapshot } = await response.json();
    assert.equal(mapVersion, 121);
    const { positionStatus } = await import('../../src/modules/tracking/positions.ts');
    assert.equal(positionStatus(snapshot.positions[0], Date.now()), 'GPS update delayed');
    assert.equal(positionStatus(snapshot.positions[0], Date.now()+120_000), 'Last known position - GPS offline');
    backendDown = true;
    assert.equal((await read()).status, 503);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.liveServicePermission;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
