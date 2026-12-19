import {gpsStream} from '@/modules/tracking/gps-stream';
import {matchesPublicMapProject} from '@/modules/tracking/public-map-binding';

export const maxDuration = 130;
export async function GET(request: Request) {
  const {LIVE_MAP_SUPABASE_URL, LIVE_MAP_PUBLISHABLE_KEY, LIVE_MAP_PROJECT_SLUG} = process.env;
  const url = LIVE_MAP_SUPABASE_URL && URL.parse(LIVE_MAP_SUPABASE_URL);
  if (gpsStream !== '/api/public/gps' || !url || !LIVE_MAP_PUBLISHABLE_KEY || !matchesPublicMapProject(LIVE_MAP_PROJECT_SLUG) ||
    (url.origin !== 'https://dmqdiazosamyrnkmbtcd.supabase.co' &&
      (process.env.VERCEL || url.hostname !== '127.0.0.1' || url.protocol !== 'http:'))) {
    return new Response(null,{status:404});
  }
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null,{status:403});
  try {
    const upstream = await fetch(new URL('/functions/v1/gps-stream',url.origin), {
      cache:'no-store', redirect:'error', headers:{apikey:LIVE_MAP_PUBLISHABLE_KEY, Accept:'text/event-stream'},
      signal:AbortSignal.any([request.signal,AbortSignal.timeout(120000)]),
    });
    if (upstream.ok && upstream.headers.get('content-type')?.startsWith('text/event-stream')) {
      return new Response(upstream.body,{headers:{
        'Content-Type':'text/event-stream','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no',
      }});
    }
    await upstream.body?.cancel();
  } catch { /* never forward service errors or authentication details */ }
  return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});
}
