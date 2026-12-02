'use server';

import {revalidatePath} from 'next/cache';
import {createSessionClient} from '@/modules/identity/supabase-server';
import {validProductId} from '@/modules/booking/products';

export async function advanceDeparture(operator: string, departure: string, state: string, form: FormData) {
  if (!validProductId(operator) || !validProductId(departure) ||
      !['boarding','underway','completed'].includes(state) || form.get('confirm')!=='yes') {
    return {error:'Check the departure and try again.'};
  }
  const client = await createSessionClient();
  const {error} = await client.rpc('advance_assigned_departure_v1', {
    p_operator:operator,p_departure:departure,p_state:state,
  });
  if (error) return {error:'The departure could not be updated. Check your connection and refresh before retrying.'};
  revalidatePath(`/admin/${operator}/driver`);
}

export async function scanDeparturePass(operator:string, departure:string, form:FormData) {
  const ticket=form.get('ticket');
  if (!validProductId(operator) || !validProductId(departure) ||
      typeof ticket!=='string' || !/^[a-f0-9]{64}$/i.test(ticket.trim())) {
    return {error:'Enter a valid ticket code.'};
  }
  const client=await createSessionClient();
  const {data,error}=await client.rpc('scan_assigned_departure_pass_v1',{
    p_operator:operator,p_departure:departure,p_token:ticket.trim().toLowerCase(),
  });
  if(error) return {error:'Check-in was not confirmed. Check your connection and retry.'};
  if(data==='ALREADY_CHECKED_IN') return {error:'This party is already checked in.'};
  if(data!=='CHECKED_IN') return {error:'This ticket is unavailable for this departure.'};
  revalidatePath(`/admin/${operator}/driver`);
}

export async function assignDriver(operator:string, departure:string, form:FormData) {
  const driver=form.get('driver');
  if (!validProductId(operator) || !validProductId(departure) || !validProductId(driver)) {
    return {error:'Enter the driver account ID.'};
  }
  const client=await createSessionClient();
  const {error}=await client.rpc('assign_departure_driver_v1',{
    p_operator:operator,p_departure:departure,p_driver:driver,
  });
  if(error) return {error:'Assignment was not saved. Check the driver account and departure.'};
  revalidatePath(`/admin/${operator}`,'layout');
}

export async function reportDepartureIssue(operator:string, departure:string, request:string, form:FormData) {
  const message=form.get('message');
  if(!validProductId(operator) || !validProductId(departure) || !validProductId(request) ||
    typeof message!=='string' || !message.trim() || message.length>250) {
    return {error:'Enter a brief issue description.'};
  }
  const client=await createSessionClient();
  const {error}=await client.rpc('report_assigned_departure_issue_v1',{
    p_operator:operator,p_departure:departure,p_request:request,p_message:message,
  });
  if(error) return {error:'The report was not confirmed. Check your connection and retry.'};
  revalidatePath(`/admin/${operator}`,'layout');
}
