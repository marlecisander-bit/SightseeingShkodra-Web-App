import 'server-only';
import {createPrivateKey, sign} from 'node:crypto';
import {connect} from 'node:http2';
import {createClient} from '@supabase/supabase-js';
import {backgroundDeliveryPaused} from '@/modules/integrations/background-delivery';

const topic = 'com.sightseeingshkodra.operations.live';
const productionDatabase = 'https://ybngoppqqiohcduojfyg.supabase.co';

export function liveOperationsPushEnabled() {
  return process.env.VERCEL_ENV === 'production' &&
    process.env.APP_ENV === 'production' &&
    process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') === productionDatabase &&
    process.env.OPERATIONS_LIVE_PUSH_ENABLED === 'true' && !backgroundDeliveryPaused();
}

type Job = {id: string; lease: string; event_id: string; token: string};
type Outcome = 'sent' | 'retry' | 'uncertain' | 'failed' | 'invalid';
const encode = (value: object | Buffer) =>
  (Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value))).toString('base64url');

export async function runLiveOperationsPush() {
  if (!liveOperationsPushEnabled()) return;
  const {SUPABASE_SECRET_KEY, OPERATIONS_LIVE_APNS_KEY_ID, OPERATIONS_LIVE_APNS_PRIVATE_KEY} = process.env;
  if (!SUPABASE_SECRET_KEY || !OPERATIONS_LIVE_APNS_KEY_ID || !OPERATIONS_LIVE_APNS_PRIVATE_KEY) {
    throw Error('operations_push_configuration');
  }
  const key = createPrivateKey(OPERATIONS_LIVE_APNS_PRIVATE_KEY);
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw Error('operations_push_key');
  }
  const client = createClient(productionDatabase, SUPABASE_SECRET_KEY, {
    auth: {persistSession: false, autoRefreshToken: false},
    global: {fetch: (input, init) => fetch(input, {...init, cache: 'no-store', signal: AbortSignal.timeout(3000)})},
  });
  const issuedAt = Math.floor(Date.now() / 1000);
  if (!providerToken || issuedAt >= providerToken.expires || providerToken.keyId !== OPERATIONS_LIVE_APNS_KEY_ID) {
    const claims = encode({alg: 'ES256', kid: OPERATIONS_LIVE_APNS_KEY_ID}) +
      '.' + encode({iss: '7GCWJKZUGR', iat: issuedAt});
    providerToken = {
      value: claims + '.' + encode(sign('sha256', Buffer.from(claims), {key, dsaEncoding: 'ieee-p1363'})),
      keyId: OPERATIONS_LIVE_APNS_KEY_ID,
      expires: issuedAt + 45 * 60,
    };
  }
  const bearer = providerToken.value;
  const {data, error} = await client.rpc('operations_claim_push');
  if (error || !Array.isArray(data)) throw Error('operations_push_claim');
  const jobs = data as Job[];
  if (!jobs.length) return;

  const badges = new Map<string, number>();
  try {
    const counts = await client.rpc('operations_read_push_badges', {p_tokens: [...new Set(jobs.map(job => job.token))]});
    if (!counts.error && Array.isArray(counts.data)) {
      for (const {token, badge} of counts.data) {
        if (typeof token === 'string' && Number.isInteger(badge) && badge >= 0) badges.set(token, badge);
      }
    }
  } catch {
    // Keep delivering alerts if badge counts are temporarily unavailable.
  }

  // The privately installed Xcode build uses an Apple development entitlement.
  const session = connect('https://api.sandbox.push.apple.com');
  session.on('error', () => session.destroy());
  try {
    const outcomes = await Promise.allSettled(jobs.map(async job => {
      const result = await deliver(job);
      const finish = await client.rpc('operations_finish_push', {p_id: job.id, p_lease: job.lease, p_result: result});
      if (finish.error) throw Error('operations_push_finish');
      return result;
    }));
    const tally: Record<string, number> = {};
    for (const outcome of outcomes) {
      const result = outcome.status === 'fulfilled' ? outcome.value : 'unrecorded';
      tally[result] = (tally[result] ?? 0) + 1;
    }
    console.info(JSON.stringify({component: 'operations_push', ...tally}));
  } finally {
    session.destroy();
  }

  function deliver(job: Job): Promise<Outcome> {
    return new Promise(resolve => {
      const stream = session.request({
        ':method': 'POST', ':path': '/3/device/' + job.token,
        authorization: 'bearer ' + bearer, 'apns-topic': topic,
        'apns-id': job.id, 'apns-collapse-id': job.event_id,
        'apns-priority': '10', 'apns-push-type': 'alert',
        'apns-expiration': String(issuedAt + 3600),
      });
      let status = 0;
      let response = '';
      const timeout = setTimeout(() => {
        resolve(stream.id === undefined ? 'retry' : 'uncertain');
        stream.destroy();
      }, 7000);
      stream.setEncoding('utf8');
      stream.on('response', headers => { status = Number(headers[':status']); });
      stream.on('data', chunk => { if (response.length < 4096) response += chunk; });
      stream.on('error', () => resolve(stream.id === undefined ? 'retry' : 'uncertain'));
      stream.on('close', () => {
        clearTimeout(timeout);
        resolve(stream.id === undefined ? 'retry' : 'uncertain');
      });
      stream.on('end', () => {
        if (status === 200) return resolve('sent');
        if (status === 429 || status >= 500) return resolve('retry');
        let reason: string | undefined;
        try { reason = JSON.parse(response).reason; } catch {}
        if (status === 410 || reason === 'BadDeviceToken') return resolve('invalid');
        // Allow credential, topic, or provider configuration to recover before exhausting attempts.
        if (status === 403 || reason === 'DeviceTokenNotForTopic') return resolve('retry');
        resolve(status ? 'failed' : 'uncertain');
      });
      // iOS uses the default alert sound if this device has no custom file in Library/Sounds.
      const badge = badges.get(job.token);
      stream.end(JSON.stringify({
        aps: {
          alert: {title: 'Sightseeing Shkodra', body: 'Booking activity updated. Open Operations to view.'},
          sound: 'operations-alert.wav',
          ...(badge === undefined ? {} : {badge}),
        },
        eventId: job.event_id,
      }));
    });
  }
}

let providerToken: {keyId: string; value: string; expires: number} | undefined;
