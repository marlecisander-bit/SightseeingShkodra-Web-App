import 'server-only';
import type { BookableProduct } from '../booking/products';
import { plannerClock } from '../content/day-planner';
import type { PublishedMap, Coordinate } from './published-map';
import { routePublicStatus } from './route-status';
import type { Operation, Schedule } from './route-service';

export function isolatedRouteDemo() {
  return process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_GIT_COMMIT_REF === 'feature/mobile-route-map'
    && !process.env.SUPABASE_SECRET_KEY && !process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.LIVE_MAP_SUPABASE_URL;
}

// Deliberately fictional. No external tracker, project IDs or reservation credentials.
export function routeDemo(scenario = '') {
  const summer = scenario === 'summer';
  const product: BookableProduct = {id:'00000000-0000-4000-8000-000000000001',slug:summer?'daily':'winter',
    title:summer?'Hop on hop off':'Winter Panorama Tour',mode:summer?'whole_day':'selected_departure', minutes:120};
  const names = ['City square','Riverside','Old bridge','Lake viewpoint','Market'];
  const coordinates: Coordinate[] = [[42.07,19.51],[42.07,19.53],[42.09,19.53],[42.09,19.51],[42.08,19.49]];
  if (!summer) coordinates.pop();
  const points: PublishedMap['points'] = coordinates.map((coordinate,i) => ({id:'s'+i,coordinate,kind:'stop',
    number:String(i+1),name:names[i],stopType:i===0?'boarding':summer?undefined:'photo_stop'}));
  const map: PublishedMap = {state:'ready',points,routes:[{id:'demo',productSlug:product.slug,name:product.title,
    color:'var(--ss-route)',lines:[summer?[...coordinates,coordinates[0]]:coordinates],
    stopSequence:[...points.map(p=>p.id),...(summer?['s0']:[])]}]};
  const date = plannerClock().date;
  const schedule: Schedule | null = scenario==='error'?null:{date,slug:product.slug,slots:scenario==='none'?[]:[
    {time:'09:00',state:'Departed'},{time:'11:30',state:scenario==='full'?'Fully booked':scenario==='completed'?'Departed':'Available'}]};
  const operation:Operation = scenario==='active'?'active':scenario==='completed'?'completed':scenario==='inactive'?'inactive':'unknown';
  const initialStatus = routePublicStatus(null);
  initialStatus.mapVersion=summer?121:135;
  if (!['none','error'].includes(scenario)) {
    const stale = scenario==='stale';
    const updatedAt=new Date(Date.now()-(stale?180000:2000)).toISOString();
    initialStatus.observedAt=updatedAt;
    initialStatus.stopped=scenario==='inactive';
    initialStatus[stale?'lastKnown':'position']={vehicleId:'demo',lat:42.07,lng:19.52,updatedAt};
    if (schedule && (scenario==='auto' || scenario==='unverified')) {
      const slot = plannerClock(new Date(updatedAt)).time;
      schedule.slots = [{time:slot,state:'Departed'}];
      schedule.service = {version:135,slot,operation:'unknown',checkedAt:Date.now()};
    }
    if (operation==='active' || scenario==='auto' || scenario==='unverified') initialStatus.journey={type:'shkodra:journey',version:1,unavailable:false,phase:'EN_ROUTE',
      lastObservationAt:updatedAt,statusValidUntil:new Date(Date.parse(updatedAt)+90000).toISOString(),
      confidence:{position:'live',eta:'valid'},stops:points.map((point,i)=>({id:point.id,label:point.name,
        passed:i===0 && scenario!=='unverified',state:i===0?'departed':i===1?'next':'upcoming',eta:i===1?'5 min':''}))};
  }
  return {demo:{product,schedule,operation},planner:{date,title:product.title,product,times:null,fares:[],stops:null},
    initialMap:map,initialStatus,places:[{id:'demo',stopId:'s1',name:names[1],text:'Photo stop beside the river.',image:'/images/bridge-view.webp',link:'/explore/bridge'}],
    fallbackStops:null,meeting:{name:names[0],stopId:'s0',url:'https://www.google.com/maps?q=42.07,19.51',directions:'',label:names[0]}};
}
