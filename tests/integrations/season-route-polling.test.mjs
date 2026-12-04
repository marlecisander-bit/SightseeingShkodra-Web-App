import assert from 'node:assert/strict';
import {test} from 'node:test';
import {GET} from '../../src/app/api/public/route-tracking/route.ts';

test('a pinned departure reconnect reads its published version while the season uses the replacement',async()=>{
  const operator='10000000-0000-4000-8000-000000000001';
  const departure='10000000-0000-4000-8000-000000000002';
  const env={PUBLIC_OPERATOR_ID:operator,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:3001',
    SUPABASE_SECRET_KEY:'synthetic-only',LIVE_MAP_SUPABASE_URL:'http://127.0.0.1:3002',
    LIVE_MAP_PUBLISHABLE_KEY:'synthetic-only',LIVE_MAP_PROJECT_SLUG:'sightseeing-shkodra'};
  const previous=Object.fromEntries(Object.keys(env).map(name=>[name,process.env[name]]));
  Object.assign(process.env,env);
  const original=globalThis.fetch;
  const versionReads=[];
  const geometryReads=[];
  let directoryUnavailable=false;
  globalThis.fetch=async (input, init)=>{
    const u=new URL(typeof input==='string'?input:input.url??input.href);
    switch(u.pathname.split('/').at(-1)){
      case 'read_departure_route_pin_v1': return Response.json({version:100,slug:'season-a'});
      case 'read_public_products_v1': if(directoryUnavailable)return new Response(null,{status:503}); return Response.json([{id:operator,title:'Summer',slug:'season-b',active:true,
        unavailableMessage:'',displayOrder:0,mode:'selected_departure',minutes:120,seasonRouteVersion:200}]);
      case 'projects': return Response.json({id:operator,default_vehicle_id:'fixture'});
      case 'map_versions': {
        assert.equal(u.searchParams.get('status'),'eq.published');
        assert.equal(u.searchParams.get('project_id'),'eq.'+operator);
        const version=Number(u.searchParams.get('id')?.slice(3));
        if(u.searchParams.get('select')==='map_data'){
          assert.equal(init.next?.revalidate,600);
          geometryReads.push(version);
          return Response.json({map_data:{type:'FeatureCollection',features:[]}});
        }
        assert.equal(u.searchParams.get('select'),'id');
        assert.equal(init.cache,'no-store');
        versionReads.push(version);
        return Response.json([{id:version}]);
      }
      case 'tracking_live_snapshots':
        assert.equal(init.cache,'no-store');
        return Response.json([{
        snapshot:{position:{latitude:42,longitude:19,source_recorded_at:new Date(Date.now()-180_000).toISOString()},stop:{map_version_id:200}},
      }]);
      case 'vehicle_service_hours':return Response.json([]);
      default: throw Error('Unexpected synthetic read');
    }
  };
  try {
    const request=query=>GET(new Request('http://127.0.0.1/api/public/route-tracking?'+query));
    for(let i=0;i<2;i++){
      const result=await (await request('geometry=&departure='+departure)).json();
      assert.equal(result.mapVersion,100);
      assert.equal(result.position,null);
      assert.equal(result.eta,null);
      assert.equal(result.observedAt,null);
    }
    assert.equal((await request('geometry=100&routeVersion=100')).status,409);
    const current=await (await request('geometry=&routeVersion=200')).json();
    assert.equal(current.mapVersion,200);
    assert.equal(current.eta,null);
    assert.ok(current.observedAt);
    directoryUnavailable=true;
    assert.equal((await request('geometry=200&routeVersion=200')).status,503);
    assert.deepEqual(versionReads,[100,100,200]);
    assert.deepEqual(geometryReads,[100,100,200]);
  } finally {
    globalThis.fetch=original;
    for(const [name,value] of Object.entries(previous)) {
      if(value===undefined) delete process.env[name]; else process.env[name]=value;
    }
  }
});
