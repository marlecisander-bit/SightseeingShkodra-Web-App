import Link from 'next/link';
import {ScheduleViewNav} from '../../../schedule-view-nav';
import { RouteDraftEditor } from './route-draft-editor';
import { listSeasonRoutes, readPublicMap } from '@/modules/tracking/public-map-server';
import { PublishedRoutePreview } from '@/modules/tracking/shared-map';
import { routeItinerary, freshRoutePosition } from '@/modules/tracking/route-itinerary';
import styles from './live-map.module.css';
import { trackingAdminEnabled, trackingAdminSession } from '@/modules/tracking/admin-server';
import { AdminSectionContext } from '../../../admin-workspace-context';
import { sectionAccess, type SectionProps } from '../../../section-access';
import { connectMapAccount, disconnectMapAccount } from '../../../tracking-map-actions';

const messages: Record<string, string> = {
  connected: 'Tracking account connected.',
  'password-reset': 'Live Map password updated. Sign in with the new password.',
  disconnected: 'Tracking account disconnected.',
  'connection-failed': 'Your Live Map session ended. Connect your tracking account again.',
  'invalid-credentials': 'The Live Map account email or password was rejected. Use the credentials from the former Live Map admin.',
  'email-not-confirmed': 'Confirm the email address for your Live Map account before signing in.',
  'tracking-access-denied': 'That account signed in successfully, but it has no administrator access to the Sightseeing Shkodra tracking project.',
  'connection-unavailable': 'The Live Map sign-in could not be completed. Try again shortly.',
  'try-later': 'Too many sign-in attempts. Wait a few minutes before trying again.',
};

export default async function Page(props: SectionProps) {
  const context = await sectionAccess('live-map', props);
  const operatorId = context.operatorId;
  const { mapVersion, editDraft, result, date, schedule, product } = await props.searchParams;
  const enabled = trackingAdminEnabled(operatorId);
  const session = enabled ? await trackingAdminSession(operatorId).catch(() => null) : null;
  const owner = context.role === 'owner';
  const [tracking, seasonRoutes] = await Promise.all([
    owner || enabled ? readPublicMap(undefined,false,undefined,enabled) : null,
    owner ? listSeasonRoutes(operatorId).catch(() => null) : [],
  ]);
  const liveMapUrl = `/admin/${encodeURIComponent(operatorId)}/live-map`;
  const selected = owner && mapVersion ? seasonRoutes?.find(route => String(route.id) === mapVersion) : undefined;
  const editing = editDraft === '1' && !!selected;
  const preview = selected ? await readPublicMap(undefined,false,selected.id,false,editing) : null;
  const shared = editing && selected && session ? await session.client.rpc('read_tracking_route_draft',{
    p_project:session.projectId,p_base:selected.id,
  }) : null;
  const stops = preview ? routeItinerary(null,preview.map,[]).stops : [];
  const observation = tracking?.snapshot.positions[0];
  const fresh = freshRoutePosition(observation);
  const workspaceUrl = `/admin/${encodeURIComponent(operatorId)}/live-map/workspace`;

  return <div className={styles.workspace}>
    <header>
      <h1>Live Map admin</h1>
      {!session && <Link href="/route" target="_blank" rel="noopener noreferrer">Open public route map</Link>}
    </header>
    <ScheduleViewNav operatorId={operatorId} role={context.role} view="live" date={date} schedule={schedule} product={product}/>
    {owner && <Link href={`/admin/${operatorId}/live-operations`}>Open Live Operations</Link>}
    {owner && <section aria-labelledby="published-routes">
      <h2 id="published-routes">Published routes</h2>
      {seasonRoutes === null ? <p>Published routes are temporarily unavailable.</p> :
        seasonRoutes.length === 0 ? <p>No published routes are available.</p> :
        <ul className={styles.routeLibrary}>{seasonRoutes.map(route=><li key={route.id}>
          <div><strong>{route.name}</strong><p>Version {route.id}{tracking?.mapVersion === route.id ? ' · Public default' : ''}</p></div>
          <div className={styles.workspaceLinks}>
            <Link href={`${liveMapUrl}?mapVersion=${route.id}`} aria-current={selected?.id === route.id ? 'true' : undefined}>
              Preview <span className={styles.visuallyHidden}>{route.name}, version {route.id}</span>
            </Link>
            <Link href={`${liveMapUrl}?mapVersion=${route.id}&editDraft=1`}>Edit draft <span className={styles.visuallyHidden}>{route.name}, version {route.id}</span></Link>
            <Link href={`/admin/${encodeURIComponent(operatorId)}/seasons?route=${route.id}`}>Use in season plan <span className={styles.visuallyHidden}>{route.name}, version {route.id}</span></Link>
          </div>
        </li>)}</ul>}
    </section>}
    {owner && mapVersion && <section aria-labelledby="route-preview">
      <h2 id="route-preview">{selected ? `${selected.name} · Version ${selected.id}` : 'Route preview'}</h2>
      <Link href={liveMapUrl}>Close route preview</Link>
      {selected && preview?.map.state === 'ready' ? editing ? <RouteDraftEditor key={selected.id}
        draftKey={`live-map-draft:${operatorId}:${context.userId}:${selected.id}`} version={selected.id} source={preview.source} operatorId={operatorId}
        sharedAvailable={!!shared&&!shared.error} sharedDraft={shared?.error ? null : shared?.data}/> : <div className={styles.routePreview}>
        <PublishedRoutePreview key={selected.id} map={preview.map}/>
        <div><h3>Stops in route order</h3><ol>{stops.map(stop=><li key={stop.id}>{stop.name}
          {stop.stopType && <> · {stop.stopType === 'boarding' ? 'Boarding' : stop.stopType === 'photo_stop' ? 'Photo stop' : 'Pass-by'}</>}
        </li>)}</ol></div>
      </div> : <p>The selected published route is unavailable.</p>}
    </section>}
    {enabled && <section aria-label="Published map and GPS">
      <h2>Published map and GPS</h2>
      <p>{tracking?.mapVersion ? `Published map version ${tracking.mapVersion}` : 'Published map unavailable'}</p>
      <p>{fresh ? 'Receiving live van position' : 'No recent van position'}</p>
      {observation && <p>Last van update <time dateTime={observation.updatedAt}>{new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Tirane',
      }).format(new Date(observation.updatedAt))}</time> · Shkodra time</p>}
    </section>}
    {result && Object.hasOwn(messages, result) && <p role="status">{result === 'connected' && !session ? messages['connection-failed'] : messages[result]}</p>}
    {enabled ? <section>
      <h2>Map editing and publishing</h2>
      {!session ? <form action={connectMapAccount.bind(null, operatorId)}>
        <p>Use the account from the former Live Map admin. Your website staff account is separate.</p>
        <label>Tracking account email <input name="email" type="email" autoComplete="section-livemap username" required /></label>
        <label>Tracking account password <input name="password" type="password" autoComplete="section-livemap current-password" required /></label>
        <button type="submit">Connect tracking account</button>
        <Link href="/auth/live-map-recovery">Forgot your Live Map password?</Link>
      </form> : <>
        <form action={disconnectMapAccount.bind(null, operatorId)}><button type="submit">Disconnect tracking account</button></form>
        <div className={styles.workspaceLinks}>
          <Link href={`/admin/${encodeURIComponent(operatorId)}/departures?view=calendar`}>Back to Calendar</Link>
          <Link href={workspaceUrl} target="_blank" rel="noopener noreferrer">Open existing map tools</Link>
        </div>
      </>}
    </section> : <p>Map editing is unavailable for this workspace.</p>}
    <AdminSectionContext identity={context} />
  </div>;
}
