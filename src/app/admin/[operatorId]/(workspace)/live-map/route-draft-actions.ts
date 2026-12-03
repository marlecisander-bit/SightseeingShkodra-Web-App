'use server';

import {revalidatePath} from 'next/cache';
import {requirePermission} from '@/modules/identity/require-permission';
import {trackingAdminSession} from '@/modules/tracking/admin-server';
import {projectPublishedMap} from '@/modules/tracking/published-map';

async function ownerSession(operatorId:string, version:number) {
  if (!Number.isSafeInteger(version) || version<1) return null;
  const owner = await requirePermission(operatorId,'operator.manage').catch(()=>null);
  if (owner?.role !== 'owner') return null;
  return trackingAdminSession(operatorId).catch(()=>null);
}

function draftError(error:{code?:string},fallback:string) {
  if (error.code==='40001') return 'The shared draft changed. Reload it before trying again.';
  if (error.code==='42883' || error.code==='PGRST202') return 'Shared route drafts are unavailable on this tracking database.';
  if (error.code==='22023' || error.code==='P0002' || error.code==='P0003') return fallback;
  return 'The tracking database could not confirm the request. Reload the shared draft before retrying.';
}

export async function saveRouteDraft(operatorId:string,version:number,revision:number|null,source:unknown) {
  const session = await ownerSession(operatorId,version);
  if (!session) return {error:'Connect an authorized tracking account to save a shared draft.'};
  if (revision!==null && (!Number.isSafeInteger(revision)||revision<1)) return {error:'Reload the shared draft before saving.'};
  const text = JSON.stringify(source);
  if (!text || Buffer.byteLength(text)>3_900_000 || projectPublishedMap(source).state!=='ready') {
    return {error:'Enter valid route GeoJSON under 3.9 MB.'};
  }
  const {data,error}=await session.client.rpc('save_tracking_route_draft',{
    p_project:session.projectId,p_base:version,p_revision:revision,p_map:source,
  });
  if (error || !Number.isSafeInteger(data)) return {error:error ? draftError(error,'Retain this route’s identity and product binding.') : 'The save was not confirmed.'};
  return {revision:data as number};
}

export async function publishRouteDraft(operatorId:string,version:number,revision:number) {
  const session = await ownerSession(operatorId,version);
  if (!session) return {error:'Connect an authorized tracking account to publish a route.'};
  if (!Number.isSafeInteger(revision)||revision<1) return {error:'Save the shared draft before publishing.'};
  const {data,error}=await session.client.rpc('publish_tracking_route_draft',{
    p_project:session.projectId,p_base:version,p_revision:revision,
  });
  if (error || !Number.isSafeInteger(data)) return {error:error ? draftError(error,'Check the route geometry, stop sequence, and roles before publishing.') : 'The publication was not confirmed.'};
  revalidatePath(`/admin/${operatorId}/live-map`);
  return {publishedVersion:data as number};
}
