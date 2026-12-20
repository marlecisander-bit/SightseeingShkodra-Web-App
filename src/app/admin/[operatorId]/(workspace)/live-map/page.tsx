import Link from 'next/link';
import { RouteDraftEditor } from './route-draft-editor';
import { listSeasonRoutes, readPublicMap } from '@/modules/tracking/public-map-server';
import { PublishedRoutePreview } from '@/modules/tracking/shared-map';
import { routeItinerary } from '@/modules/tracking/route-itinerary';
import styles from './live-map.module.css';
import { TrackingSignInDialog } from './tracking-sign-in-dialog';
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

import {TrackingHoursForm} from '../../../tracking-hours-form';

export default async function Page(props: SectionProps) {
  const context = await sectionAccess('live-map', props);
  const operatorId = context.operatorId;
  const { mapVersion, editDraft, result, view } = await props.searchParams;
  const enabled = trackingAdminEnabled(operatorId);
  if (view==='hours') return <div className={styles.workspace}>
    <div className={styles.workspaceLinks}><Link href={`/admin/${encodeURIComponent(operatorId)}/live-map`}>Back to Live Map</Link></div>
    <TrackingHoursForm operatorId={operatorId} saved={result==='hours-saved'} fromMap/>
    <AdminSectionContext identity={context}/>
  </div>;
  const session = enabled ? await trackingAdminSession(operatorId).catch(() => null) : null;
  const owner = context.role === 'owner';
  const liveMapUrl = `/admin/${encodeURIComponent(operatorId)}/live-map`;
  const seasonRoutes = owner && mapVersion ? await listSeasonRoutes(operatorId).catch(() => null) : null;
  const selected = seasonRoutes?.find(route => String(route.id) === mapVersion);
  const editing = editDraft === '1' && !!selected;
  const preview = selected ? await readPublicMap(undefined,false,selected.id,false,editing) : null;
  const shared = editing && selected && session ? await session.client.rpc('read_tracking_route_draft',{
    p_project:session.projectId,p_base:selected.id,
  }) : null;
  const stops = preview ? routeItinerary(null,preview.map,[]).stops : [];
  const feedback = result && Object.hasOwn(messages, result)
    ? result === 'connected' && !session ? messages['connection-failed'] : messages[result]
    : null;
  const workspaceUrl = `/admin/${encodeURIComponent(operatorId)}/live-map/workspace`;

  const showWorkspace = !!session && !mapVersion;

  return <div className={styles.workspace} data-live-map-workspace={showWorkspace || undefined}>
    {session && !mapVersion && <div className={styles.workspaceLinks}>
      <Link href={liveMapUrl+'?view=hours'}>Operating hours</Link>
      <Link href={liveMapUrl+'#tracking-tools'}>Tracking settings</Link>
    </div>}
    {showWorkspace && <iframe className={styles.editorFrame} src={view === 'routes' ? workspaceUrl + '?view=routes' : workspaceUrl} title="Live Map editing workspace" />}
    <header>
      <h1>Live Map</h1>
      {!session && <Link href="/route" target="_blank" rel="noopener noreferrer">Open public route map</Link>}
    </header>
    {owner && <Link href={`/admin/${operatorId}/live-operations`}>Open Live Operations</Link>}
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
    {(session || !enabled) && feedback && <p role="status">{feedback}</p>}
    {enabled ? <section id="tracking-tools">
      <h2>Map editing and publishing</h2>
      {!session ? <TrackingSignInDialog autoOpen={!mapVersion}>
        {feedback && <p role="status">{feedback}</p>}
        <form action={connectMapAccount.bind(null, operatorId)}>
          <label>Tracking account email <input name="email" type="email" autoComplete="section-livemap username" required /></label>
          <label>Tracking account password <input name="password" type="password" autoComplete="section-livemap current-password" required /></label>
          <button type="submit">Connect tracking account</button>
          <Link href="/auth/live-map-recovery">Forgot your Live Map password?</Link>
        </form>
      </TrackingSignInDialog> : <>
        <form action={disconnectMapAccount.bind(null, operatorId)}><button type="submit">Disconnect tracking account</button></form>
        <div className={styles.workspaceLinks}>
          <Link href={liveMapUrl+"?view=hours"}>Live Map operating hours</Link>
          <Link href={workspaceUrl} target="_blank" rel="noopener noreferrer">Open map tools</Link>
        </div>
      </>}
    </section> : <section id="tracking-tools"><h2>Live Map account and tools</h2><p>Map editing is unavailable for this workspace.</p></section>}
    <AdminSectionContext identity={context} />
  </div>;
}
