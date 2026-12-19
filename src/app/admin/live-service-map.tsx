'use client';

import { useEffect, useState } from 'react';
import {gpsStream, subscribeGps} from '@/modules/tracking/gps-stream';
import { SharedMap } from '@/modules/tracking/shared-map';
import type { PublishedMap } from '@/modules/tracking/published-map';
import type { Snapshot } from '@/modules/tracking/positions';

type LiveServiceData =
  | { state: 'unconfigured' }
  | { state: 'ready'; map: PublishedMap; mapVersion: number | string | null; snapshot: Snapshot; trackingVehicleConfigured: boolean };

export function LiveServiceMap({ operatorId }: { operatorId: string }) {
  const [data, setData] = useState<LiveServiceData>();
  const [gps,setGps] = useState<Snapshot>({state:'empty',positions:[]});
  const version = data?.state==='ready' && data.trackingVehicleConfigured ? data.mapVersion : null;
  useEffect(()=>{
    if(!gpsStream || version==null) return;
    const stream=subscribeGps(Number(version), status=>setGps(status.position
      ? {state:'ready',positions:[status.position]} : {state:'empty',positions:[]}));
    return stream.dispose;
  },[version]);
  const [failure, setFailure] = useState<'connection' | 'access'>();
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const response = await fetch(`/api/admin/${encodeURIComponent(operatorId)}/live-service`, {
          cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
        });
        if (controller.signal.aborted) return;
        if (response.status === 403) {
          setData(undefined);
          setFailure('access');
          return;
        }
        if (!response.ok) throw new Error('Tracking connection unavailable');
        const next: LiveServiceData = await response.json();
        if (controller.signal.aborted) return;
        setData(previous => next.state === 'ready' && previous?.state === 'ready' && previous.mapVersion === next.mapVersion
          && previous.map.state === 'ready' && next.map.state === 'ready'
          ? { ...next, map: previous.map } : next);
        setFailure(undefined);
      } catch {
        if (!controller.signal.aborted) setFailure('connection');
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, gpsStream ? 60_000 : 5_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [operatorId]);

  return <section aria-label="Live GPS">
    <h2>Live GPS</h2>
    {failure === 'access' && <p role="alert">Tracking access has ended. Sign in to the workspace again.</p>}
    {failure === 'connection' && <p role="alert">Tracking feed unavailable. Retrying automatically.</p>}
    {!data && !failure && <p role="status">Loading route and GPS…</p>}
    {data?.state === 'unconfigured' && <p>Tracking is unavailable for this workspace.</p>}
    {data?.state === 'ready' && <>
      <p>Published map {data.mapVersion ?? 'unavailable'} · Companion tracking feed</p>
      {!data.trackingVehicleConfigured && <p>No tracking vehicle is configured for the companion project.</p>}
      {data.trackingVehicleConfigured && (gpsStream ? gps : data.snapshot).state === 'empty' && !failure && <p>No accepted GPS update received.</p>}
      <SharedMap mode="view" publishedMap={data.map}
        snapshot={failure ? { state: 'unavailable', positions: [] } : gpsStream ? gps : data.snapshot} />
    </>}
  </section>;
}
