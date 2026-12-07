import {revalidatePath} from 'next/cache';
import {hasPermission} from '@/modules/identity/roles';
import {readClosureCalendar,readMonthClosures,saveOperationsClosure} from '@/modules/operations/closures';
import {createClient} from '@supabase/supabase-js';
import {authorizeStaff, AuthorizationError, type Membership} from '@/modules/identity/authorization';
import {canonicalAdminOrigin} from '@/modules/identity/admin-origin';
import {readDailyDepartureBoard} from '@/modules/dashboard/daily-departures-server';

import {isOperationsDate,readOperationsDay,readOperationsMonth} from '@/modules/operations/day-manifest';
import {liveOperationsPushEnabled} from '@/modules/operations/live-push';

export const runtime = 'nodejs';
const headers = {'Cache-Control':'private, no-store'};
const respond = (data:unknown,status=200) => Response.json(data,{status,headers});

function clients(request:Request) {
  const {OPERATIONS_TEST_ENABLED, NEXT_PUBLIC_SUPABASE_URL:url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publicKey, SUPABASE_SECRET_KEY:secret} = process.env;
  if (!url || !publicKey || !secret) return null;
  const isolated = OPERATIONS_TEST_ENABLED==='true' && !process.env.VERCEL_ENV &&
    ['127.0.0.1','localhost','[::1]'].includes(new URL(url).hostname);
  const live = process.env.VERCEL_ENV==='production' && process.env.APP_ENV==='production' &&
    new URL(request.url).origin===canonicalAdminOrigin && new URL(url).origin==='https://ybngoppqqiohcduojfyg.supabase.co';
  if (!isolated && !live) return null;
  const options={auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input:RequestInfo|URL,init?:RequestInit)=>fetch(input,{...init,cache:'no-store'})}};
  return {url,publicKey,options,isolated,service:createClient(url,secret,options)};
}

async function readInput(request:Request) {
  const reader=request.body?.getReader();
  if(!reader) return null;
  const decoder=new TextDecoder();
  let size=0,text='';
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done) return JSON.parse(text+decoder.decode());
      size+=value.length;
      if(size>4096){void reader.cancel().catch(()=>{});return null;}
      text+=decoder.decode(value,{stream:true});
    }
  } catch {return null;} finally {reader.releaseLock();}
}

async function owner(config:NonNullable<ReturnType<typeof clients>>,token:string) {
  const operator=process.env.PUBLIC_OPERATOR_ID??'';
  if (!token || token.length>8192) throw new AuthorizationError('UNAUTHENTICATED');
  const userClient=createClient(config.url,config.publicKey,{
    ...config.options,accessToken:async()=>token,
  });
  // The verified user JWT and existing staff row use the same authorization rules as the website.
  const authClient=createClient(config.url,config.publicKey,config.options);
  const context=await authorizeStaff({
    async getVerifiedUser(){const {data,error}=await authClient.auth.getUser(token);return error?null:data.user;},
    async getMembership(user,op){
      const {data,error}=await userClient.from('staff_profiles').select('id,operator_id,auth_user_id,role,is_active')
        .eq('auth_user_id',user).eq('operator_id',op).maybeSingle();
      if(error)throw error;
      return data as Membership|null;
    },
  },operator,'bookings.read');
  if(context.role!=='owner')throw new AuthorizationError('FORBIDDEN');
  return context;
}

function errorResponse(error:unknown) {
  return error instanceof AuthorizationError
    ? respond({message:'Owner access is required.'},error.code==='UNAUTHENTICATED'?401:error.code==='FORBIDDEN'?403:503)
    : respond({message:'Operations is temporarily unavailable.'},503);
}

export async function GET(request:Request) {
  const config=clients(request);
  if(!config)return respond({message:'Unavailable'},404);
  try {
    const context=await owner(config,request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]??'');
    const query=new URL(request.url).searchParams;
    if(query.has('booking')) {
      const bookingId=query.get('booking')??'';
      if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(bookingId)) {
        return respond({message:'Invalid booking.'},400);
      }
      const {data:booking,error:bookingError}=await config.service.from('bookings')
        .select('order_id,booking_reference,status').eq('operator_id',context.operatorId).eq('id',bookingId).maybeSingle();
      if(bookingError)throw bookingError;
      if(!booking)return respond({message:'Booking unavailable.'},404);
      const {data:order,error:orderError}=await config.service.from('orders')
        .select('customer_id').eq('operator_id',context.operatorId).eq('id',booking.order_id).maybeSingle();
      if(orderError)throw orderError;
      if(!order)return respond({message:'Booking unavailable.'},404);
      const {data:contact,error:contactError}=await config.service.from('customers')
        .select('name,email,phone').eq('operator_id',context.operatorId).eq('id',order.customer_id).maybeSingle();
      if(contactError)throw contactError;
      return respond({reference:booking.booking_reference,status:booking.status,contact});
    }
    if(query.get('view')==='closures') {
      const date=query.get('date')??'';
      if(!isOperationsDate(date))return respond({message:'Invalid service date.'},400);
      const calendar=await readClosureCalendar(config.service,context,date);
      return respond({editable:calendar.editable,schedules:calendar.schedules.map(({id,title,stamp,closed,slots})=>({id,title,stamp,closed,slots}))});
    }
    if(query.get('view')==='month') {
      const monthStart=query.get('date')??'';
      if(!monthStart.endsWith('-01')||!isOperationsDate(monthStart))return respond({message:'Invalid service month.'},400);
      const [month,closures]=await Promise.all([
        readOperationsMonth(config.service,context,monthStart),
        readMonthClosures(config.service,context,monthStart).catch(()=>null),
      ]);
      return month?respond({...month,closures}):respond({message:'Booking indicators are temporarily unavailable.'},503);
    }
    if(query.get('view')==='day') {
      const date=query.get('date')??'';
      if(!isOperationsDate(date))return respond({message:'Invalid service date.'},400);
      const board=await readOperationsDay(config.service,context,date,new Date(),query.get('includeClosed')==='1');
      return board?respond(board):respond({message:'Bookings are temporarily unavailable.'},503);
    }
    if(query.get('view')==='today') {
      if(query.get('includeManifest')==='1') {
        const board=await readOperationsDay(config.service,context,undefined,new Date(),true);
        return board?respond(board):respond({message:'Departures are unavailable.'},503);
      }
      const board=await readDailyDepartureBoard(config.service,context,new Date());
      return board?respond({date:board.date,timezone:board.timezone,departures:board.departures}):respond({message:'Departures are unavailable.'},503);
    }
    const before=query.get('before');
    const id=query.get('event');
    let events=config.service.from('operations_booking_events')
      .select('id,sequence,booking_id,kind,occurred_at,changes,registry:booking_record_registry!inner()')
      .eq('operator_id',context.operatorId)
      .eq('registry.operator_id',context.operatorId)
      .is('registry.deleted_at',null);
    if(id) {
      if(!/^[0-9a-f-]{36}$/i.test(id))return respond({message:'Invalid event.'},400);
      events=events.eq('id',id);
    } else if(before) {
      if(!/^[1-9]\d{0,14}$/.test(before))return respond({message:'Invalid page.'},400);
      events=events.lt('sequence',Number(before));
    }
    const {data,error}=await events.order('sequence',{ascending:false}).limit(id?1:101);
    if(error)throw error;
    const items=data.slice(0,100).map(item=>({...item,adminPath:`/admin/${context.operatorId}/bookings?booking=${item.booking_id}`}));
    return respond({items,next:data.length>100?String(items.at(-1)?.sequence):null});
  } catch(error) {return errorResponse(error);}
}

export async function POST(request:Request) {
  const config=clients(request);
  if(!config)return respond({message:'Unavailable'},404);
  try {
    const input=await readInput(request);
    if(input?.action==='signin'||input?.action==='refresh') {
      const client=createClient(config.url,config.publicKey,config.options);
      const result=input.action==='signin'&&typeof input.email==='string'&&typeof input.password==='string'
        ? await client.auth.signInWithPassword({email:input.email,password:input.password})
        : input.action==='refresh'&&typeof input.refreshToken==='string'
          ? await client.auth.refreshSession({refresh_token:input.refreshToken}) : null;
      if(!result?.data.session||result.error)return respond({message:'Sign in with your staff account.'},401);
      const session=result.data.session;
      await owner(config,session.access_token);
      return respond({accessToken:session.access_token,refreshToken:session.refresh_token,userId:session.user.id});
    }
    if(input?.action==='setClosure') {
      const context=await owner(config,request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]??'');
      if(!hasPermission(context.role,'schedule.manage'))throw new AuthorizationError('FORBIDDEN');
      const {date,schedule,stamp,time,closed,confirmed}=input;
      if(typeof date!=='string'||!isOperationsDate(date)||
        typeof schedule!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(schedule)||
        typeof stamp!=='string'||!Number.isFinite(Date.parse(stamp))||
        (time!==undefined&&(typeof time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)))||
        !['true','false'].includes(closed)||!['true','false'].includes(confirmed)) {
        return respond({message:'Invalid calendar change.'},400);
      }
      const outcome=await saveOperationsClosure(config.service,context,{date,schedule,stamp,time,closed:closed==='true',confirmed:confirmed==='true'});
      if(outcome.status!==200)return respond({message:outcome.message},outcome.status);
      revalidatePath('/','layout');
      return respond({ok:true});
    }
    if (!config.isolated && !liveOperationsPushEnabled() && input?.action !== 'unregister') return respond({message:'Device registration is unavailable.'},404);
    const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]??'';
    const context=await owner(config,token);
    if(!['register','unregister','updateBadge'].includes(input?.action)||typeof input.token!=='string'||!/^[a-f0-9]{32,256}$/.test(input.token)) {
      return respond({message:'Invalid device.'},400);
    }
    const devices=()=>config.service.from('operations_devices');
    const scope={operator_id:context.operatorId,staff_id:context.staffProfileId,token:input.token};
    if(input.action==='updateBadge') {
      const {sequence,unread}=input;
      if(typeof sequence!=='string'||!/^\d{1,15}$/.test(sequence)||
        typeof unread!=='string'||!/^\d{1,9}$/.test(unread)||Number(unread)>Number(sequence)) {
        return respond({message:'Invalid badge count.'},400);
      }
      const {data,error}=await devices().update({
        badge_sequence:Number(sequence), badge_unread:Number(unread),
      }).match({...scope,enabled:true}).select('id').maybeSingle();
      if(error)throw error;
      return data?respond({ok:true}):respond({message:'Device registration is unavailable.'},404);
    }
    const update=()=>devices().update({enabled:input.action==='register'}).match(scope).select('id').maybeSingle();
    const existing=await update();
    if(existing.error)throw existing.error;
    if(input.action==='register'&&!existing.data) {
      const inserted=await devices().insert(scope);
      if(inserted.error && !(inserted.error.code==='23505'&&(await update()).data))return respond({message:'Device registration was refused.'},409);
    }
    return respond({ok:true});
  } catch(error) {return errorResponse(error);}
}
