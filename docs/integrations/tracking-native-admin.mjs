// Supabase Edge Function (tracking project). Web sessions are validated by their
// issuing Auth server and staff policies. Never send them to the tracking database.
const web='https://ybngoppqqiohcduojfyg.supabase.co';
const operator='9185510e-0e82-4027-ab1c-8604dad5c92e';
const project='d672a29f-231d-4040-98c2-ed4b81a9eb4c';
const actions=new Map([
 ['save_tracking_map',['p_expected_head','p_expected_published','p_expected_draft','p_status','p_map','p_request']],
 ['save_vehicle_service_hours',['hours_enabled','hours_week']],
 ['read_tracking_route_draft',['p_base']],
 ['save_tracking_route_draft',['p_base','p_revision','p_map']],
 ['publish_tracking_route_draft',['p_base','p_revision']]
]);
const headers={'Cache-Control':'private, no-store','Content-Type':'application/json'};
const fail=(status=403)=>Response.json({code:'42501',message:'Map request unavailable.'},{status,headers});
export async function handle(req,env,send=fetch){
 try{
  if(req.method!=='POST'||Number(req.headers.get('content-length'))>4050000)return fail(400);
  const auth=req.headers.get('authorization'),apikey='sb_publishable_JmE6gWDz2Li-YQlhNd6Cyg_4w8KyTB5';
  if(!auth?.startsWith('Bearer '))return fail(401);
  const userHeaders={authorization:auth,apikey};
  const get=async(path)=>{
   const r=await send(web+path,{headers:userHeaders,redirect:'error',signal:AbortSignal.timeout(5000)});
   return r.ok?r.json():null;
  };
  const user=await get('/auth/v1/user');
  if(!user?.id||user.is_anonymous)return fail(401);
  const staff=await get('/rest/v1/staff_profiles?select=role&operator_id=eq.'+operator+'&is_active=eq.true&auth_user_id=eq.'+encodeURIComponent(user.id));
  const role=staff?.length===1?staff[0].role:null;
  if(!['owner','admin','operations'].includes(role))return fail();
  const {resource,args={},status,includeMap}=await req.json();
  const service=env.get('SUPABASE_SERVICE_ROLE_KEY');
  const db=(path,body)=>send(env.get('SUPABASE_URL')+'/rest/v1/'+path,{
    method:body?'POST':'GET',body:body&&JSON.stringify(body),redirect:'error',
    headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},signal:AbortSignal.timeout(10000)
  });
  const check=await db('projects?select=default_vehicle_id&is_public=eq.true&slug=eq.sightseeing-shkodra&id=eq.'+project);
  if(!check.ok)return fail(503);
  const [binding]=await check.json();
  if(!binding)return fail();
  let result;
  if(resource==='map_versions'){
   if(status&&!['eq.draft','eq.published'].includes(status))return fail(400);
   const order=status==='eq.published'?'published_at.desc.nullslast,id.desc':'id.desc';
   result=await db('map_versions?select=id,status,published_at,created_at'+(includeMap?',map_data':'')+'&project_id=eq.'+project+'&limit=1&order='+order+(status?'&status='+status:''));
  }else{
   const fields=actions.get(resource);
   if(!fields||!fields.every(k=>Object.hasOwn(args,k)))return fail(400);
   if(resource.endsWith('_route_draft')&&role!=='owner')return fail();
   const body=Object.fromEntries(fields.map(k=>[k,args[k]]));
   if(resource==='save_vehicle_service_hours'){
    if(!binding.default_vehicle_id||args.target_vehicle!==binding.default_vehicle_id)return fail();
    body.target_vehicle=binding.default_vehicle_id;
   }else{
    if(args.p_project!==project)return fail();
    body.p_project=project;
   }
   body.p_web_actor=user.id;
   result=await db('rpc/web_'+resource,body);
  }
  if(!result.ok){
   const {code}=await result.json();
   return Response.json({code,message:code==='40001'?'Another editor saved changes. Reload before retrying.':'The map request could not be completed.'},{headers,status:result.status});
  }
  return new Response(result.body,{headers,status:result.status});
 }catch{return fail(503);}
}
if(import.meta.main)Deno.serve(request=>handle(request,Deno.env));
