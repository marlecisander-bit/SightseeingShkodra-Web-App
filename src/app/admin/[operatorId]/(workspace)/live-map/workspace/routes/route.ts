import {requirePermission} from '@/modules/identity/require-permission';
import {listSeasonRoutes} from '@/modules/tracking/public-map-server';

export async function GET(_:Request,{params}:{params:Promise<{operatorId:string}>}){
 const {operatorId}=await params;
 const access=await requirePermission(operatorId,'tracking.manage').catch(()=>null);
 const headers={'Cache-Control':'private, no-store'};
 if(access?.role!=='owner')return Response.json([],{status:403,headers});
 const items=await listSeasonRoutes(operatorId).catch(()=>null);
 return Response.json(items?.map(({id,name})=>({id,name}))??[],{status:items?200:503,headers});
}
