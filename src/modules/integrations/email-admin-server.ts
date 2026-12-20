import 'server-only';
import { withOperatorService } from '../identity/operator-service';
import { emailAdminStatus, deliveryGroups, emailEvents } from './email-admin-status';
import type { WorkerEvidence } from './email-worker-heartbeat';

const deliveryStates: readonly string[] = ['attention','delivered','delivery_delayed','bounced','suppressed','complained','accepted','processing','failed','uncertain'];

export function emailHistorySearch(delivery?: string, recipient?: string, booking?: string) {
  const reference = typeof booking === 'string' ? booking.trim() : '';
  const invalidReference = reference !== '' && !/^SS-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reference);
  const status = delivery && (deliveryStates.includes(delivery) || delivery === 'pending') ? delivery : undefined;
  const recipientType = recipient === 'customer' || recipient === 'owner' ? recipient : undefined;
  return {
    booking: reference,
    invalidReference,
    status,
    recipient: recipientType,
    active: !invalidReference && Boolean(reference || status || recipientType),
  };
}

export async function getEmailAdmin(operatorId: string, filter?: string, recipient?: string, run = withOperatorService, booking?:string) {
  return run(operatorId, 'integrations.manage', async client => {
    const config = emailAdminStatus(operatorId);
    const heartbeat = await client.from('email_worker_status').select('started_at,finished_at,last_success_at,status,processed').eq('operator_id',operatorId).maybeSingle();
    const base = () => client.from('notification_deliveries').select('id,booking_id,booking_reference,event_type,recipient_type,status,attempt_count,created_at,updated_at,recipient_email,provider,provider_reference,sent_at,last_error_code,provider_status,provider_updated_at,provider_reason,delivery_state,provider_checked_at,provider_check_count')
      .eq('operator_id', operatorId).in('recipient_type', ['customer','owner']);
    const search = emailHistorySearch(filter, recipient, booking);
    const history = () => {
      let query = base().order('created_at', {ascending:false}).limit(100);
      if (search.status === 'pending') query = query.in('status', deliveryGroups.pending);
      else if (search.status === 'attention') query = query.in('delivery_state',['failed','uncertain','bounced','suppressed','complained']);
      else if (search.status) query = query.eq('delivery_state', search.status);
      if (search.booking) query = query.eq('booking_reference', 'SS-' + search.booking.slice(3).toLowerCase());
      if (search.recipient) query = query.eq('recipient_type', search.recipient);
      return query;
    };
    const count = async (states: string[], event?: string) => {
      let query = client.from('notification_deliveries').select('id',{count:'exact',head:true}).eq('operator_id',operatorId).in('recipient_type',['customer','owner']).in(states===deliveryGroups.failed?'delivery_state':'status',states===deliveryGroups.failed?['failed','uncertain','bounced','suppressed','complained']:states);
      if(event) query=query.eq('event_type',event);
      const result=await query; if(result.error) throw Error('Email activity unavailable'); return result.count ?? 0;
    };
    const [rows, accepted, failed, pending, events, queueFailures] = await Promise.all([
      search.active ? history() : {data:[],error:null}, base().eq('status','accepted').order('sent_at',{ascending:false}).limit(1),
      base().in('delivery_state',['failed','uncertain','bounced','suppressed','complained']).order('updated_at',{ascending:false}).limit(1),
      count(deliveryGroups.pending),
      Promise.all(emailEvents.map(async event=>({...event,pending:await count(deliveryGroups.pending,event.type),sent:await count(deliveryGroups.sent,event.type),failed:await count(deliveryGroups.failed,event.type)}))),
      count(['failed','uncertain']),
    ]);
    if(rows.error || accepted.error || failed.error) throw Error('Email activity unavailable');
    const ids=[...new Set((rows.data??[]).filter(r=>r.status==='failed'||r.status==='uncertain').map(r=>r.booking_id))];
    const health=await client.rpc('email_delivery_health_v1',{p_operator_id:operatorId});
    const deliveryIds=(rows.data??[]).map(row=>row.id);
    const providerEvents=deliveryIds.length?await client.from('email_provider_events').select('delivery_id,kind,event_at,created_at,reason,source').eq('operator_id',operatorId).in('delivery_id',deliveryIds).order('event_at',{ascending:false}).limit(500):{data:[],error:null};
    const bookings=ids.length?await client.from('bookings').select('id').eq('operator_id',operatorId).eq('status','confirmed').in('id',ids):{data:[],error:null};
    if(bookings.error) throw Error('Email activity unavailable');
    return {queueFailures,health:health.error?null:health.data as {providerFailures:number;delayed:number;missingOutcome:number;oldestPending:string|null;lastProviderEvent:string|null}|null,providerEvents:providerEvents.error?[]:providerEvents.data??[],config,heartbeat:heartbeat.error?null:heartbeat.data as WorkerEvidence|null,heartbeatAvailable:!heartbeat.error,rows:rows.data??[],events,pending,lastAccepted:accepted.data?.[0]?.sent_at??accepted.data?.[0]?.updated_at??null,lastFailed:failed.data?.[0]?.updated_at??null,resendable:(bookings.data??[]).map(b=>b.id)};
  });
}
