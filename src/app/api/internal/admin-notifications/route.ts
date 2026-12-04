import { authorizedEmailWorker } from '@/modules/integrations/booking-email-server';
import { runAdminNotifications } from '@/modules/notifications/worker';
import {runLiveOperationsPush} from '@/modules/operations/live-push';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=30;
export async function GET(request:Request){
 if(!authorizedEmailWorker(request.headers.get('authorization')))return Response.json({error:'Unauthorized'},{status:401});
 const operationsPush=runLiveOperationsPush().catch(()=>console.error(JSON.stringify({component:'operations_push',status:'worker_failed'})));
 try{
  const result=await runAdminNotifications();
  await operationsPush;
  return Response.json(result,{headers:{'Cache-Control':'no-store'}});}catch{await operationsPush;console.error(JSON.stringify({component:'admin_notifications',status:'worker_failed'}));return Response.json({error:'Notification worker unavailable'},{status:503});}
}
