import {editorControls,editorStyles} from '@/modules/tracking/workspace-template';
import stopDesignDefaults from '@/modules/tracking/stop-design-defaults.json';

export type MapOptions={root:string;projectId:string;userId:string;initial:string;owner:boolean;route?:number;streamGps:boolean;routes:{id:number;name:string}[]};
export type ToolSession={select:(page:string)=>void};
type Runtime={
 adminShell?:ToolSession;
 app?:{state?:{map?:{remove:()=>void;invalidateSize:()=>void};mapSaveInFlight?:boolean}};
 adminMapData?:{hasChanges:boolean};adminWorkflow?:{formDirty:boolean};
};
type Libraries=Window & {
 L?:unknown;supabase?:unknown;jspdf?:unknown;
 html2canvas?:(element:HTMLElement,options:object)=>Promise<HTMLCanvasElement>;
 mountShkodraEditor?:(...args:unknown[])=>void;
};
const libraries=window as Libraries;
const scripts=new Map<string,Promise<void>>();
function script(src:string){
 if(!scripts.has(src))scripts.set(src,new Promise<void>((resolve,reject)=>{
  const element=document.createElement('script');
  element.src=src;
  element.onload=()=>resolve();
  element.onerror=()=>{scripts.delete(src);element.remove();reject(Error('Map tools unavailable'));};
  document.head.append(element);
 }));
 return scripts.get(src)!;
}
const scopeStyles=`
 :host{display:block;min-width:0;--map-height:max(460px,calc(100dvh - 245px));}
 body.admin-redesign.admin-embedded-workspace{min-height:0;overflow:visible;--ss-header-height:0px;--embedded-dock-height:0px}
 .admin-redesign .admin-layout{display:block!important;padding:0!important}
 .admin-redesign #app-nav{display:block!important;position:static!important;width:100%!important;height:auto!important;padding:6px!important;border:0!important}
 #app-nav>:not(#header-right),.admin-skip{display:none!important}
 .admin-redesign #app-nav #header-right{display:flex!important;position:static!important;margin:0!important;padding:0!important;gap:6px;flex-wrap:wrap;width:100%}
 .admin-redesign #app-nav #header-right button{min-height:44px;flex:1 1 0;width:auto;white-space:normal;padding-inline:5px;justify-content:center}
 .admin-redesign #app-nav #header-right button[hidden]{display:none!important}
 .admin-redesign.admin-embedded-workspace #workspace{height:var(--map-height)!important;min-height:0!important}
 .admin-redesign .admin-more{min-height:0}
 #map-area{isolation:isolate}
 .admin-redesign #gps-card #van-details-toggle{width:auto;padding:4px}
 .admin-redesign #gps-card .van-details-label{display:inline;font:600 11px Arial}
 .admin-redesign #app-nav #header-right{border-top:0}
 .admin-redesign #workspace #sidebar{z-index:5}
 .admin-redesign #workspace #editor{z-index:6}
 #workspace #sidebar,#workspace #editor{max-height:var(--map-height);overflow:auto;overscroll-behavior:contain}
 .admin-redesign #workspace #sidebar,.admin-redesign #workspace #editor{top:0;bottom:0}
 .admin-redesign .admin-content{min-width:0;max-width:100%}
 @media(max-width:600px){.admin-redesign #app-nav #header-right button{font-size:12px}.admin-redesign #header-right button svg{display:none}}
`;

export async function mountEditor(host:HTMLElement,options:MapOptions,signal:AbortSignal,onView:(view:string)=>void,changeRoute:(url:URL)=>void){
 const root=host.shadowRoot??host.attachShadow({mode:'open'});
 root.replaceChildren();
 const vendor='/live-map-workspace/vendor/';
 const styles=editorStyles.map(href=>new Promise<void>((resolve,reject)=>{
  const link=document.createElement('link');
  link.rel='stylesheet';link.href=href;link.onload=()=>resolve();link.onerror=reject;root.append(link);
 }));
 const base=document.createElement('style');base.textContent=scopeStyles;
 const body=document.createElement('body');body.className='admin-redesign';
 // Only repository-owned static markup enters this template. Map data and route
 // names are assigned through DOM properties, never interpolated into HTML.
 body.innerHTML=editorControls.replace('<!-- PUBLISHED_ROUTE_TOOLS -->','<div id="route-picker"></div>');
 root.append(base,body);
 const runtime:Runtime={};
 const timers=new Set<number>(),frames=new Set<number>(),streams=new Set<EventSource>(),observers=new Set<MutationObserver>();
 const clear=(id:number)=>{window.clearTimeout(id);timers.delete(id);};
 const later=(fn:()=>void,ms:number,...args:[])=>{
  if(signal.aborted)return 0;
  const id=window.setTimeout(()=>{timers.delete(id);fn(...args);},ms);
  timers.add(id);return id;
 };
 const repeat=(fn:()=>void,ms:number)=>{
  if(signal.aborted)return 0;
  const id=window.setInterval(()=>{if(!document.hidden)fn();},ms);timers.add(id);return id;
 };
 const frame=(fn:FrameRequestCallback)=>{
  if(signal.aborted)return 0;
  const id=requestAnimationFrame(t=>{frames.delete(id);fn(t);});frames.add(id);return id;
 };
 class Stream extends EventSource{
  constructor(url:string){signal.throwIfAborted();super(url);streams.add(this);}
  close(){streams.delete(this);super.close();}
 }
 class Observer extends MutationObserver{
  constructor(callback:MutationCallback){super(callback);observers.add(this);}
 }
 const resize=new ResizeObserver(()=>runtime.app?.state?.map?.invalidateSize());
 signal.addEventListener('abort',()=>{
  resize.disconnect();observers.forEach(o=>o.disconnect());streams.forEach(s=>s.close());
  timers.forEach(clear);frames.forEach(id=>cancelAnimationFrame(id));
  runtime.app?.state?.map?.remove();root.replaceChildren();
 },{once:true});
 await Promise.all([...styles,script(vendor+'leaflet/leaflet.js').then(()=>script(vendor+'geoman.js')),script(vendor+'supabase.js'),script('/live-map-editor.js')]);
 signal.throwIfAborted();
 const picker=root.getElementById('route-picker')!;
 const select=document.createElement('select');
 let loaded=false;
 function fill(items:MapOptions['routes']){
  select.replaceChildren(new Option('Current project draft',''));
  for(const route of items)select.add(new Option(route.name+' · v'+route.id,String(route.id),false,route.id===options.route));
  select.disabled=false;loaded=true;
 }
 if(options.owner){
  const label=document.createElement('label');
  picker.className='native-route-picker';select.id='native-route-select';label.htmlFor=select.id;
  label.textContent='Route to edit';picker.append(label,select);
  if(options.routes.length)fill(options.routes);
  if(options.route){
   const link=document.createElement('a');link.id='native-season-route';
   link.href=options.root.replace(/live-map$/,'seasons')+'?route='+options.route;
   link.textContent='Season activation';picker.append(link);
  }
 }
 const onMapView=(page:string)=>{
  if(signal.aborted)return;
  onView(page);
  if(page!=='routes'||loaded||!options.owner||select.disabled)return;
  select.disabled=true;select.replaceChildren(new Option('Loading routes…',''));
  fetch(options.root+'/workspace/routes',{signal,cache:'no-store'}).then(async r=>{
   if(!r.ok)throw Error('Unavailable');fill(await r.json());
  }).catch(()=>{select.disabled=false;select.replaceChildren(new Option('Routes unavailable. Reopen Routes to retry.',''));});
 };
 const listen=(target:EventTarget)=>(type:string,handler:EventListener,opts?:boolean|AddEventListenerOptions)=>
   target.addEventListener(type,handler,{...(typeof opts==='boolean'?{capture:opts}:opts),signal});
 const dom={
  body,head:document.head,readyState:'loading',get hidden(){return document.hidden||signal.aborted;},
  getElementById:root.getElementById.bind(root),querySelector:root.querySelector.bind(root),querySelectorAll:root.querySelectorAll.bind(root),
  createElement:document.createElement.bind(document),createElementNS:document.createElementNS.bind(document),
  addEventListener:listen(root),dispatchEvent:root.dispatchEvent.bind(root)
 };
 document.addEventListener('visibilitychange',()=>root.dispatchEvent(new Event('visibilitychange')),{signal});
 window.addEventListener('admin:before-navigation',event=>{
  if(runtime.app?.state?.mapSaveInFlight){event.preventDefault();return;}
  if((runtime.adminMapData?.hasChanges||runtime.adminWorkflow?.formDirty)&&!confirm('Discard unsaved map changes?'))event.preventDefault();
 },{signal});
 const scope=Object.assign(runtime,{
  L:libraries.L,supabase:libraries.supabase,crypto,navigator,location,open:window.open.bind(window),confirm:window.confirm.bind(window),
  scrollTo:()=>host.scrollIntoView({block:'nearest'}),addEventListener:listen(window),setInterval:repeat,setTimeout:later,
  stopDesignDefaults,onMapView,changeRoute,
  liveMapWorkspace:{streamGps:options.streamGps,workspaceProjectId:options.projectId,editorUserId:options.userId,
   initialPage:['routes','stops','map','more','export','pois'].includes(options.initial)?options.initial:'map',routeVersion:options.route,
   scopeDraftPath:options.route?options.root+'/workspace/version/'+options.route:undefined,
   workspaceDataPath:options.root+'/workspace/data/'},
  captureMap:(el:HTMLElement,opts:object)=>libraries.html2canvas!(el,opts)
 });
 Object.defineProperty(scope,'jspdf',{get:()=>libraries.jspdf});
 const request=(input:RequestInfo|URL,init?:RequestInit)=>fetch(input,{...init,signal:init?.signal?AbortSignal.any([signal,init.signal]):signal});
 libraries.mountShkodraEditor!(scope,dom,libraries.L,request,Stream,later,clear,repeat,clear,frame,Observer);
 dom.readyState='complete';
 root.dispatchEvent(new Event('DOMContentLoaded'));
 resize.observe(host);
 if(!runtime.adminShell)throw Error('Map controls unavailable');
 return runtime.adminShell;
}
