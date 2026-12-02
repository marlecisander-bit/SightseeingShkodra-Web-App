import 'server-only';
import {createClient} from '@supabase/supabase-js';
import {validProductId} from '@/modules/booking/products';

export async function readDepartureRoutePin(departure: string) {
  const {PUBLIC_OPERATOR_ID, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY} = process.env;
  if (!validProductId(departure) || !PUBLIC_OPERATOR_ID || !NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SECRET_KEY) return null;
  const client = createClient(NEXT_PUBLIC_SUPABASE_URL,SUPABASE_SECRET_KEY,{
    auth:{persistSession:false,autoRefreshToken:false},
  });
  const {data,error} = await client.rpc('read_departure_route_pin_v1',{
    p_operator:PUBLIC_OPERATOR_ID,p_departure:departure,
  }).abortSignal(AbortSignal.timeout(5000));
  if (error || !Number.isSafeInteger(data?.version) || data.version<=0 || typeof data.slug!=='string') return null;
  return {version:data.version as number,slug:data.slug as string};
}
