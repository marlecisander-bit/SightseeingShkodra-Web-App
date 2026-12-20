'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import styles from './live-map.module.css';
import type {ToolSession,MapOptions} from './mount-editor';

const sections=[['map','Live tracking'],['routes','Routes'],['stops','Stops'],['more','Map settings']];
export function MapPanel(props:MapOptions){
 const {root,owner,initial}=props;
 const router=useRouter();
 const host=useRef<HTMLDivElement>(null);
 const editor=useRef<ToolSession|null>(null);
 const [active,setActive]=useState(initial);
 const [status,setStatus]=useState('loading');
 const [attempt,setAttempt]=useState(0);
 const config=useRef(props);
 useEffect(()=>{
  const container=host.current!;
  const lifetime=new AbortController();
  const update=(page:string)=>{
   if(lifetime.signal.aborted)return;
   setActive(page);
   const url=new URL(location.href);
   if(page==='map')url.searchParams.delete('view');else url.searchParams.set('view',page);
   if(url.href!==location.href)history.replaceState(null,'',url);
  };
  import('./mount-editor').then(({mountEditor})=>mountEditor(container,config.current,lifetime.signal,update,url=>router.push(url.pathname+url.search)))
   .then(instance=>{if(!lifetime.signal.aborted){editor.current=instance;setStatus('ready');}})
   .catch(()=>{if(!lifetime.signal.aborted){lifetime.abort();setStatus('error');}});
  return ()=>{lifetime.abort();editor.current=null;};
 },[attempt,router]);
 return <>
  <nav className={styles.tools} aria-label="Live Map tools">
   {sections.map(([key,label])=><button key={key} type="button" disabled={status!=='ready'}
     aria-pressed={active===key||(key==='more'&&['export','pois'].includes(active))}
     onClick={()=>editor.current?.select(key)}>{label}</button>)}
   <Link prefetch={false} href={root+'?view=hours'}>Operating hours</Link>
   {owner&&<Link prefetch={false} href={root.replace(/live-map$/,'live-operations')}>Live Operations</Link>}
  </nav>
  {status==='loading'&&<p role="status" aria-busy="true">Loading Live Map…</p>}
  {status==='error'&&<p role="alert">Live Map could not load. <button type="button" onClick={()=>{setStatus('loading');setAttempt(a=>a+1);}}>Try again</button></p>}
  <div className={styles.editorHost} ref={host} aria-label="Live Map editor" role="region"/>
 </>;
}
