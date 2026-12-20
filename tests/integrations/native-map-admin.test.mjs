import {safeAdminReturn} from '../../src/modules/notifications/contracts.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../../docs/integrations/tracking-native-admin.mjs';
const project='d672a29f-231d-4040-98c2-ed4b81a9eb4c';
const env={get:key=>key==='SUPABASE_URL'?'https://tracking.invalid':'fixture-service'};
async function request(role,resource,args={}){
 const calls=[];
 const send=async(url,init)=>{
  const path=new URL(url).pathname;
  calls.push({path,init});
  if(path==='/auth/v1/user')return Response.json({id:'user'});
  if(path.endsWith('/staff_profiles'))return Response.json(role?[{role}]:[]);
  if(path.endsWith('/projects'))return Response.json([{default_vehicle_id:'van'}]);
  return Response.json([]);
 };
 const result=await handle(new Request('https://tracking.invalid',{method:'POST',headers:{Authorization:'Bearer staff'},body:JSON.stringify({resource,args})}),env,send);
 return {result,calls};
}
test('map access enforces active staff roles and owner-only version tools',async()=>{
 for(const role of [null,'content_editor','driver']){
  const {result,calls}=await request(role,'map_versions');
  assert.equal(result.status,403);assert.equal(calls.length,2);
 }
 for(const role of ['admin','operations','owner']){
  assert.equal((await request(role,'map_versions')).result.status,200);
  const {result}=await request(role,'read_tracking_route_draft',{p_project:project,p_base:121});
  assert.equal(result.status,role==='owner'?200:403);
 }
});
test('map requests pin the vehicle, project and staff actor and reject unrelated actions',async()=>{
 const args={target_vehicle:'van',hours_week:[],hours_enabled:true,p_web_actor:'other'};
 const {result,calls}=await request('operations','save_vehicle_service_hours',args);
 assert.equal(result.status,200);
 assert.deepEqual(JSON.parse(calls.at(-1).init.body),{...args,p_web_actor:'user'});
 assert.equal((await request('owner','save_vehicle_service_hours',{...args,target_vehicle:'other'})).result.status,403);
 assert.equal((await request('owner','read_tracking_route_draft',{p_project:'other',p_base:121})).result.status,403);
 assert.equal((await request('owner','unrelated')).result.status,400);
 assert.equal(calls[0].init.headers.authorization,'Bearer staff');
 assert.equal(calls.at(-1).init.headers.Authorization,'Bearer fixture-service');
});

test('staff sign-in preserves only safe Live Map views and positive route versions',()=>{
 const root='/admin/9185510e-0e82-4027-ab1c-8604dad5c92e/live-map';
 for(const suffix of ['?view=hours','?view=routes&route=121','?view=stops'])assert.equal(safeAdminReturn(root+suffix),root+suffix);
 for(const suffix of ['?view=https://example.org','?route=-1','?view=routes&view=map','?route=1&next=external'])assert.equal(safeAdminReturn(root+suffix),'/admin');
});
