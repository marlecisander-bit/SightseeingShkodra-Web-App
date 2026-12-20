import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,createRequire} from 'node:module';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
registerHooks({load(url,c,next){if(url.endsWith('.module.css'))return {format:'module',source:'export default {}',shortCircuit:true};return next(url,c);}});
const require=createRequire(import.meta.url);let navigated=[];
const navPath=require.resolve('next/navigation');const nav=require('next/navigation');require.cache[navPath].exports={...nav,useRouter:()=>({push:url=>navigated.push(url)})};
const linkPath=require.resolve('next/link');require('next/link');require.cache[linkPath].exports=function MockLink({children,href,prefetch,...props}){void prefetch;return React.createElement('a',{href,...props},children);};
const {NotificationBell,NotificationCenter,NotificationContext}=await import('../../src/app/admin/notifications.tsx');
const op='10000000-0000-4000-8000-000000000001';
const notification=i=>({id:String(i),notification_id:String(i),read_at:null,created_at:new Date(2030,0,1,12,i).toISOString(),notification:{id:String(i),type:['booking_created','booking_modified','booking_cancelled'][i%3],title:['New booking','Booking modified','Booking cancelled'][i%3],message:`Booking SS-${i} - 2 guests / 2 seats - 2030-01-02 11:00 - EUR 20.00. Details at processing time.`,booking_id:'10000000-0000-4000-8000-000000000050',severity:'info',event_at:'2030-01-01T12:00:00Z'}});
async function harness(rows,run,center=false){
 const dom=new JSDOM('<button id="outside">Outside</button><div id="root"></div>',{url:'http://localhost/admin',pretendToBeVisual:true}),saved=new Map();
 for(const name of ['window','document','navigator','HTMLElement','Element','Node','Event','MouseEvent','KeyboardEvent','IS_REACT_ACT_ENVIRONMENT']){saved.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:name==='IS_REACT_ACT_ENVIRONMENT'?true:dom.window[name]});}
 const {createRoot}=await import('react-dom/client');const root=createRoot(document.querySelector('#root'));let setRows,fail=false,calls=[],loads=0,queries=[];navigated=[];
 let readers=0;
 const watchInbox=()=>{readers++;return ()=>{readers--;};};
 function App(){const [items,setItems]=React.useState(rows);setRows=setItems;const request=React.useCallback(async(query='')=>{loads++;queries.push(query);return query.includes('settings')?{history:[],devices:[],preferences:[],publicKey:'',workerEnabled:false,configured:false,pushEnabled:false,paused:true,canManageEmail:false}:{items:[],unread:0,next:null};},[]);return React.createElement(NotificationContext.Provider,{value:{watchInbox,operator:op,inbox:{items,unread:items.filter(i=>!i.read_at).length,next:null},error:'',connection:'Live',version:0,refresh:async()=>{},request,mutate:async action=>{calls.push(action);if(fail)throw Error('Synthetic failure');setItems(old=>old.map(i=>action.id==='all'||i.id===action.id?{...i,read_at:new Date().toISOString()}:i));return {ok:true};}}},React.createElement(center?NotificationCenter:NotificationBell));}
 const click=async el=>act(async()=>{el.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true,cancelable:true}));});
 try{await act(async()=>root.render(React.createElement(App)));await run({dom,click,update:async items=>act(async()=>setRows(items)),fail:()=>{fail=true;},calls,queries,get readers(){return readers;},get loads(){return loads;}});}finally{await act(async()=>root.unmount());dom.window.close();for(const [name,value]of saved)if(value)Object.defineProperty(globalThis,name,value);else delete globalThis[name];}
}
test('badge is hidden at zero, exact at one and capped at 9+; opening never mutates or loads settings',async()=>{await harness([],async h=>{const bell=document.querySelector('[aria-haspopup="dialog"]');assert(!bell.querySelector('span'));await h.update([notification(1)]);assert.equal(bell.querySelector('span').textContent,'1');await h.update(Array.from({length:12},(_,i)=>notification(i)));assert.equal(bell.querySelector('span').textContent,'9+');await h.click(bell);assert.equal(document.querySelectorAll('[role="dialog"] li').length,5);assert.equal(h.calls.length,0);assert.equal(h.loads,0);assert.equal(document.activeElement.getAttribute('role'),'dialog');});});
test('mark all succeeds without deleting rows; failed updates retain unread count and show error',async()=>{await harness([notification(1),notification(2)],async h=>{await h.click(document.querySelector('[aria-haspopup="dialog"]'));const all=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Mark all as read');h.fail();await h.click(all);assert.equal(document.querySelector('[aria-haspopup="dialog"]').getAttribute('aria-label'),'Notifications, 2 unread');assert(document.querySelector('[role="alert"]'));});await harness([notification(1)],async h=>{await h.click(document.querySelector('[aria-haspopup="dialog"]'));await h.click(Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Mark all as read'));assert.equal(document.querySelectorAll('li').length,1);assert.equal(document.querySelector('[aria-haspopup="dialog"]').getAttribute('aria-label'),'Notifications, 0 unread');});});
test('live refresh while open deduplicates notifications and Escape restores bell focus',async()=>{await harness([notification(1)],async h=>{const bell=document.querySelector('[aria-haspopup="dialog"]');await h.click(bell);await h.update([notification(2),notification(1),notification(2)]);assert.equal(document.querySelectorAll('li').length,2);assert(document.querySelector('[role="dialog"]'));await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));assert(!document.querySelector('[role="dialog"]'));assert.equal(document.activeElement,bell);});});
test('row navigation marks only that receipt read and preserves booking target; failure does not navigate',async()=>{await harness([notification(1)],async h=>{await h.click(document.querySelector('[aria-haspopup="dialog"]'));await h.click(document.querySelector('li a'));assert.equal(h.calls[0].id,'1');assert.equal(navigated[0],`/admin/${op}/bookings?booking=10000000-0000-4000-8000-000000000050`);});await harness([notification(1)],async h=>{h.fail();await h.click(document.querySelector('[aria-haspopup="dialog"]'));await h.click(document.querySelector('li a'));assert.equal(navigated.length,0);assert(document.querySelector('[role="alert"]'));});});
test('empty and invalid-destination states remain safe; outside pointer closes the panel',async()=>{await harness([],async h=>{await h.click(document.querySelector('[aria-haspopup="dialog"]'));assert(document.body.textContent.includes("You're all caught up!"));assert(!document.querySelector('[role="dialog"] a'));});await harness([{...notification(1),notification:{...notification(1).notification,booking_id:'missing'}}],async h=>{await h.click(document.querySelector('[aria-haspopup="dialog"]'));assert(document.body.textContent.includes('Booking destination unavailable'));assert(!document.querySelector('li a'));await act(async()=>document.querySelector('#outside').dispatchEvent(new Event('pointerdown',{bubbles:true})));assert(!document.querySelector('[role="dialog"]'));});});

test('alert setup comes first, the list is bounded and clear never requests delivery history',async()=>harness(Array.from({length:12},(_,i)=>notification(i)),async h=>{
 assert.deepEqual(h.queries,['&settings=1']);assert.equal(document.querySelectorAll('li a').length,5);
 assert(document.querySelector('.center')===null||document.body.textContent.indexOf('Booking alerts on this device')<document.body.textContent.indexOf('Recent alerts'));
 assert(!document.body.textContent.includes('Recent push deliveries'));assert(![...document.querySelectorAll('button')].some(b=>b.textContent==='Load more'));
 await h.click([...document.querySelectorAll('button')].find(b=>b.textContent==='Clear list'));assert.equal(h.calls[0].kind,'dismiss');assert(Number.isFinite(Date.parse(h.calls[0].before)));
},true));

test('inbox details are requested only while the bell is open',async()=>{
 await harness([],async h=>{
  const bell=document.querySelector('button[aria-haspopup="dialog"]');
  assert.equal(h.readers,0);
  await h.click(bell);
  assert.equal(h.readers,1);
  await h.click(bell);
  assert.equal(h.readers,0);
 });
});
