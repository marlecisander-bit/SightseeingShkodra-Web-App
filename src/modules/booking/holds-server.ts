import { passengerCount } from "./passengers";
import 'server-only';
import { createClient } from '@supabase/supabase-js';

import type { Hold, CreateHoldRequest } from './contracts';
export type { Hold } from './contracts';
export class HoldError extends Error {
  constructor(public readonly code: 'ADULT_REQUIRED' | 'INVALID_REQUEST' | 'NOT_FOUND' | 'CONFLICT' | 'SOLD_OUT' | 'HOLD_EXISTS' | 'RATE_LIMITED' | 'UNAVAILABLE') { super(code); }
}
function inventoryClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new HoldError('UNAVAILABLE');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store', signal: AbortSignal.timeout(10000) }) } });
}
async function call(name: string, args: Record<string, unknown>): Promise<Hold> {
  try {
    const { data, error } = await inventoryClient().rpc(name, args);
    if (error) {
      const codes: Record<string, ConstructorParameters<typeof HoldError>[0]> = {
        'PT422':'ADULT_REQUIRED', 'PT409': 'HOLD_EXISTS', 'PT429': 'RATE_LIMITED', '22023': 'INVALID_REQUEST', '22P02': 'INVALID_REQUEST', P0002: 'NOT_FOUND', '23505': 'CONFLICT', P0001: 'SOLD_OUT',
      };
      throw new HoldError(codes[error.code] ?? 'UNAVAILABLE');
    }
    if (!data?.id) throw new HoldError('UNAVAILABLE');
    // Never return the private session key or internal order/request metadata.
    return { reservationSnapshot:data.reservation_snapshot?{mode:data.reservation_snapshot.mode,minutes:data.reservation_snapshot.minutes,start:data.reservation_snapshot.start,end:data.reservation_snapshot.end}:undefined,passengerSnapshot:data.passenger_snapshot, id: data.id, departure_id: data.departure_id, quantity: data.quantity, status: data.status, expires_at: data.expires_at };
  } catch (error) { if (error instanceof HoldError) throw error; throw new HoldError('UNAVAILABLE'); }
}
export async function allowCheckoutSession(operatorId: string, networkKey: string) {
  const { data, error } = await inventoryClient().rpc('throttle_checkout_session_v1', {
    p_operator: operatorId, p_network_key: networkKey,
  });
  if (error || typeof data !== 'boolean') throw new HoldError('UNAVAILABLE');
  return data;
}

// Trusted server callers must derive sessionKey from a secure server-issued session.
export function createCheckoutHold(input: CreateHoldRequest & { productId: string }, networkKey: string) {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 2147483647) throw new HoldError('INVALID_REQUEST');
  if(input.passengers){try{if(passengerCount(input.passengers)!==input.quantity)throw Error();}catch{throw new HoldError(input.passengers.adult<1&&(input.passengers.child>0||input.passengers.infant>0)?'ADULT_REQUIRED':'INVALID_REQUEST');}}
  return call('create_public_checkout_hold_v1', {
    p_operator_id: input.operatorId,
    p_departure_id: input.departureId,
    p_session_key: input.sessionKey,
    p_request_id: input.requestId,
    p_quantity: input.quantity,
    p_counts: input.passengers ?? { adult: input.quantity, child: 0, infant: 0 },
    p_product: input.productId,
    p_network_key: networkKey,
  });
}
export function readHold(operatorId: string, holdId: string, sessionKey: string) {
  return call('manage_hold_v1', { p_operator_id: operatorId, p_hold_id: holdId, p_session_key: sessionKey, p_release: false });
}
export function releaseHold(operatorId: string, holdId: string, sessionKey: string) {
  return call('manage_hold_v1', { p_operator_id: operatorId, p_hold_id: holdId, p_session_key: sessionKey, p_release: true });
}
