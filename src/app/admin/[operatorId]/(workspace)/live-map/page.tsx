import Link from 'next/link';
import { RouteDraftEditor } from './route-draft-editor';
import { listSeasonRoutes, readPublicMap } from '@/modules/tracking/public-map-server';
import { PublishedRoutePreview } from '@/modules/tracking/shared-map';
import { routeItinerary } from '@/modules/tracking/route-itinerary';
import styles from './live-map.module.css';
import {trackingAdminEnabled,trackingAdminSession} from '@/modules/tracking/admin-server';
import {AdminSectionContext} from '../../../admin-workspace-context';
import {sectionAccess,type SectionProps} from '../../../section-access';
import {TrackingHoursForm} from '../../../tracking-hours-form';
import {gpsStream} from '@/modules/tracking/gps-stream';
import {MapPanel} from './map-panel';

export default async function Page(props:SectionProps){
 const context=await sectionAccess('live-map',props);
 const {operatorId,userId,role}=context;
 const {mapVersion,editDraft,result,view,route}=await props.searchParams;
 const owner=role==='owner';
 const liveMapUrl='/admin/'+encodeURIComponent(operatorId)+'/live-map';
 if(view==='hours')return <div className={styles.workspace}>
   <Link href={liveMapUrl}>Back to Live Map</Link>
   <TrackingHoursForm operatorId={operatorId} saved={result==='hours-saved'} fromMap/>
   <AdminSectionContext identity={context}/>
 </div>;
 const session=trackingAdminEnabled(operatorId)?await trackingAdminSession(operatorId).catch(()=>null):null;
 const seasonRoutes=owner&&(mapVersion||view==='routes'||route)?await listSeasonRoutes(operatorId).catch(()=>null):null;
 const activeRoute=seasonRoutes?.find(item=>String(item.id)===route);
 const invalid=!!route&&!activeRoute;
  const selected = seasonRoutes?.find(route => String(route.id) === mapVersion);
  const editing = editDraft === '1' && !!selected;
  const preview = selected ? await readPublicMap(undefined,false,selected.id,false,editing) : null;
  const shared = editing && selected && session ? await session.client.rpc('read_tracking_route_draft',{
    p_project:session.projectId,p_base:selected.id,
  }) : null;
  const stops = preview ? routeItinerary(null,preview.map,[]).stops : [];

 return <div className={styles.workspace} data-live-map-workspace={!mapVersion||undefined}>
  {!mapVersion&&(session&&!invalid?
   <MapPanel key={activeRoute?.id??'default'} root={liveMapUrl} userId={userId} projectId={session.projectId}
     owner={owner} streamGps={gpsStream==='/api/public/gps'} initial={view??'map'} route={activeRoute?.id}
     routes={seasonRoutes?.map(r=>({id:r.id,name:r.name}))??[]}/>:
   <p role="alert">{invalid?'This route is unavailable.':'Live Map is temporarily unavailable.'} <a href={liveMapUrl}>Reload Live Map</a></p>)}
    {owner && mapVersion && <section aria-labelledby="route-preview">
      <h2 id="route-preview">{selected ? `${selected.name} · Version ${selected.id}` : 'Route preview'}</h2>
      <Link href={liveMapUrl + '?view=routes'}>Back to Route tools</Link>
      {selected && preview?.map.state === 'ready' ? editing ? <RouteDraftEditor key={selected.id}
        draftKey={`live-map-draft:${operatorId}:${context.userId}:${selected.id}`} version={selected.id} source={preview.source} operatorId={operatorId}
        sharedAvailable={!!shared&&!shared.error} sharedDraft={shared?.error ? null : shared?.data}/> : <div className={styles.routePreview}>
        <PublishedRoutePreview key={selected.id} map={preview.map}/>
        <div><h3>Stops in route order</h3><ol>{stops.map(stop=><li key={stop.id}>{stop.name}
          {stop.stopType && <> · {stop.stopType === 'boarding' ? 'Boarding' : stop.stopType === 'photo_stop' ? 'Photo stop' : 'Pass-by'}</>}
        </li>)}</ol></div>
      </div> : <p>The selected published route is unavailable.</p>}
    </section>}
  <AdminSectionContext identity={context}/>
 </div>;
}
