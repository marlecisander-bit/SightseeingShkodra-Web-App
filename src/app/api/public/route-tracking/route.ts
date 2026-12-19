import { gpsStream } from '@/modules/tracking/gps-stream';
import { readPublicMap } from '@/modules/tracking/public-map-server';
import {readDepartureRoutePin} from '@/modules/tracking/departure-route-server';
import {getBookableProducts} from '@/modules/booking/products-server';
import {activePublicOffer} from '@/modules/booking/products';
import { routePublicStatus } from '@/modules/tracking/route-status';

export async function GET(request: Request) {
  if (gpsStream) return new Response(null, { status: 410, headers: { 'Cache-Control': 'no-store' } });
  const query = new URL(request.url).searchParams;
  const departure = query.get('departure');
  const requestedVersion = query.get('routeVersion');
  const pin = departure ? await readDepartureRoutePin(departure).catch(()=>null) : null;
  const version = !departure && requestedVersion ? activePublicOffer(await getBookableProducts().catch(()=>[]))?.seasonRouteVersion : undefined;
  if (version && requestedVersion && String(version) !== requestedVersion) {
    return Response.json({error:'Season changed'},{status:409,headers:{'Cache-Control':'no-store'}});
  }
  if ((departure && !pin) || (requestedVersion && !version)) {
    return Response.json({error:'Assigned route unavailable'},{status:404,headers:{'Cache-Control':'no-store'}});
  }
  const data = await readPublicMap(request.signal,true,pin?.version??version??undefined,!pin);
  const status = routePublicStatus(data);
  const includeMap = query.has('geometry') && data?.mapVersion != null &&
    query.get('geometry') !== String(data.mapVersion);
  return Response.json({ ...status, ...(includeMap ? { map: data.map } : {}) }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
