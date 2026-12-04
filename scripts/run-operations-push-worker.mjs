import { createClient } from '@supabase/supabase-js';
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { connect } from 'node:http2';
import { setTimeout as delay } from 'node:timers/promises';

const {OPERATIONS_TEST_ENABLED, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY,
  OPERATIONS_APNS_KEY_FILE, OPERATIONS_APNS_KEY_ID, OPERATIONS_APNS_TEAM_ID} = process.env;
if (OPERATIONS_TEST_ENABLED!=='true' || process.env.VERCEL_ENV ||
    !NEXT_PUBLIC_SUPABASE_URL || !['localhost','127.0.0.1','[::1]'].includes(new URL(NEXT_PUBLIC_SUPABASE_URL).hostname) ||
    !SUPABASE_SECRET_KEY || !OPERATIONS_APNS_KEY_FILE || !OPERATIONS_APNS_KEY_ID || !OPERATIONS_APNS_TEAM_ID) {
    throw new Error('Isolated Supabase and server-side APNs sandbox configuration are required.');
}

const key = createPrivateKey(readFileSync(OPERATIONS_APNS_KEY_FILE));
const client = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY,
  {auth:{persistSession:false,autoRefreshToken:false}});
const topic = 'com.sightseeingshkodra.operations';
let providerToken, issuedAt=0, connection;
let stopped=false;
for (const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{stopped=true;});
const encode = object=>Buffer.from(JSON.stringify(object)).toString('base64url');

function credentials() {
  const now=Math.floor(Date.now()/1000);
  if(!providerToken || now-issuedAt>=45*60) {
    const message=encode({alg:'ES256',kid:OPERATIONS_APNS_KEY_ID})+'.'+encode({iss:OPERATIONS_APNS_TEAM_ID,iat:now});
    providerToken=message+'.'+sign('sha256',Buffer.from(message),{key,dsaEncoding:'ieee-p1363'}).toString('base64url');
    issuedAt=now;
  }
  return providerToken;
}

function connectSandbox() {
  if(connection&&!connection.closed&&!connection.destroyed)return connection;
  const session=connect('https://api.sandbox.push.apple.com');
  session.on('error',()=>session.destroy());
  session.on('goaway',()=>session.close());
  connection=session;
  return session;
}

function deliver(job) {
  return new Promise(resolve=>{
    let req;
    try {
      req=connectSandbox().request({
        ':method':'POST',':path':'/3/device/'+job.token,
        authorization:'bearer '+credentials(),
        'apns-topic':topic,'apns-id':job.id,'apns-collapse-id':job.event_id,
        'apns-priority':'10','apns-push-type':'alert','apns-expiration':String(Math.floor(Date.now()/1000)+3600),
      });
    } catch { resolve('retry');return; }
    let status=0,body='';
    req.setTimeout(10000,()=>{const result=req.id===undefined?'retry':'uncertain';req.destroy();resolve(result);});
    req.setEncoding('utf8');
    req.on('response',headers=>{status=Number(headers[':status']);});
    req.on('data',chunk=>{if(body.length<4096)body+=chunk;});
    req.on('error',()=>resolve(req.id===undefined?'retry':'uncertain'));
    req.on('end',()=>{
      if(status===200)return resolve('sent');
      if(status>=500||status===429)return resolve('retry');
      let reason;
      try{reason=JSON.parse(body).reason;}catch{}
      if(status===410 || reason==='BadDeviceToken') return resolve('invalid');
      resolve(status?'failed':'uncertain');
    });
    // The lock-screen payload contains only generic text and a random event identifier.
    req.end(JSON.stringify({aps:{alert:{title:'Sightseeing Shkodra',body:'Booking activity updated. Open Operations to view.'},sound:'default'},eventId:job.event_id}));
  });
}

while(!stopped) {
  const {data,error}=await client.rpc('operations_claim_push');
  if(error) {console.error('Operations queue unavailable. Retrying.');await delay(3000);continue;}
  await Promise.all(data.map(async job=>{
    const result=await deliver(job);
    const done=await client.rpc('operations_finish_push',{p_id:job.id,p_lease:job.lease,p_result:result});
    if(done.error) console.error('Delivery outcome could not be recorded.');
    else console.log(new Date().toISOString(),job.event_id,result);
  }));
  await delay(1000);
}
connection?.close();
