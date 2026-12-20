import 'server-only';
import {cookies} from 'next/headers';
import {createClient} from '@supabase/supabase-js';
import {createSessionClient} from '@/modules/identity/supabase-server';
import {requirePermission} from '@/modules/identity/require-permission';
import {matchesPublicMapProject,publicMapBinding} from './public-map-binding';

const trackingOrigin='https://dmqdiazosamyrnkmbtcd.supabase.co';
export function trackingAdminEnabled(operatorId:string){
 return process.env.VERCEL_ENV!=='preview'&&operatorId===process.env.PUBLIC_OPERATOR_ID&&
  process.env.LIVE_MAP_SUPABASE_URL?.replace(/\/$/,'')===trackingOrigin&&
  !!process.env.LIVE_MAP_PUBLISHABLE_KEY&&matchesPublicMapProject(process.env.LIVE_MAP_PROJECT_SLUG);
}

export async function trackingAdminSession(operatorId:string){
 const staff=await requirePermission(operatorId,'tracking.manage');
 if(!trackingAdminEnabled(operatorId))return null;
 const web=await createSessionClient();
 // Permission checks above use getUser. The bridge independently verifies this
 // web token and the active membership. Never use it as a tracking DB token.
 const {data:{session}}=await web.auth.getSession();
 if(!session||session.user.id!==staff.userId)return null;
 const key=process.env.LIVE_MAP_PUBLISHABLE_KEY!;
 async function bridge(resource:string,args:unknown,query?:URLSearchParams){
  return fetch(trackingOrigin+'/functions/v1/web-map-admin',{
   method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{apikey:key,Authorization:'Bearer '+session!.access_token,'Content-Type':'application/json'},
   body:JSON.stringify({resource,args,status:query?.get('status'),includeMap:query?.get('select')?.split(',').includes('map_data')})
  });
 }
 async function forward(resource:string,query:URLSearchParams,body?:string){
  if(resource==='map_versions')return bridge(resource,undefined,query);
  if(resource.startsWith('rpc/')&&body)return bridge(resource.slice(4),JSON.parse(body));
  if(!['projects','vehicle_service_hours','tracking_live_snapshots'].includes(resource))throw Error('Unexpected map resource');
  return fetch(trackingOrigin+'/rest/v1/'+resource+'?'+query,{headers:{apikey:key},signal:AbortSignal.timeout(8000),cache:'no-store'});
 }
 const client=createClient(trackingOrigin,key,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>{
   const url=new URL(String(input));
   if(url.origin!==trackingOrigin||!url.pathname.startsWith('/rest/v1/'))throw Error('Unexpected map origin');
   return forward(url.pathname.slice(9),url.searchParams,typeof init?.body==='string'?init.body:undefined);
  }}
 });
 const {data,error}=await client.from('projects').select('id,name,slug,default_vehicle_id,is_public')
  .eq('slug',publicMapBinding.project).eq('is_public',true).limit(1);
 if(error||!data?.[0])return null;
 return {client,forward,role:staff.role,project:data[0],projectId:data[0].id as string,vehicleId:data[0].default_vehicle_id as string|null};
}

// Retire a legacy cookie if a previously issued recovery link is used.
export async function disconnectTrackingAdmin(operatorId:string){
 await requirePermission(operatorId,'tracking.manage');
 (await cookies()).set('shkodra-tracking-admin','',{path:'/admin',maxAge:0,httpOnly:true,sameSite:'strict',secure:true});
}
