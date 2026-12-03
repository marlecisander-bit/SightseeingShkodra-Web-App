import Link from 'next/link';
import {hasPermission,type StaffRole} from '@/modules/identity/roles';
import styles from './departure-agenda.module.css';

export function ScheduleViewNav({operatorId,role,view,date,schedule,product}:{operatorId:string;role:StaffRole;view:string;date?:string;schedule?:string;product?:string}) {
 const root=`/admin/${encodeURIComponent(operatorId)}`;
 const links=[['agenda','Day'],['week','Week'],['calendar','Month']];
 return <nav className={styles.viewTabs} aria-label="Schedule view">
  {links.map(([mode,label])=>{
   const query=new URLSearchParams({view:mode,...(date?{date}:{}),...(schedule?{schedule}:{}),...(product?{product}:{})});
   return <Link key={mode} prefetch={false} aria-current={view===mode?'page':undefined} href={`${root}/departures?${query}`}>{label}</Link>;
  })}
  {hasPermission(role,'tracking.manage')&&<Link prefetch={false} aria-current={view==='live'?'page':undefined} href={root+'/live-map'+(date?`?${new URLSearchParams({date,...(schedule?{schedule}:{}),...(product?{product}:{})})}`:'')}>Live</Link>}
 </nav>;
}
