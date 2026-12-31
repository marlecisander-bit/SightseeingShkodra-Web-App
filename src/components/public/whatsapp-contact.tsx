'use client';
import { PublicText, usePublicCopy } from '@/components/public/public-locale';
import {useEffect,useRef,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {usePathname} from 'next/navigation';
import {splitPublicPath} from '@/modules/content/public-locales/routing';
import {whatsappDock} from '@/modules/content/whatsapp';
import styles from './whatsapp-contact.module.css';

const subscribe=()=>()=>{};
const editorialControls='[data-public-action-card],.p-visit-links a,.p-faq summary,.p-guidance summary,.p-guidance a,.p-guide-story .p-button,.p-visit-panel > a,.p-visit-questions > a';
const bookingControls='.p-booking-action,.p-transaction-action,[data-product-booking]';
export function WhatsAppContact({href,label,desktop,mobile,excludePaths=[]}:{href:string|null;label:string;desktop:boolean;mobile:boolean;excludePaths?:string[]}){
  const publicT = usePublicCopy();
 const mounted=useSyncExternalStore(subscribe,()=>true,()=>false);
 const path=splitPublicPath(usePathname()).path,link=useRef<HTMLAnchorElement>(null);
 const excluded=excludePaths.some(p=>path===p||path.startsWith(p+'/'));
 useEffect(()=>{
  const node=link.current;if(!node||!href||excluded)return;
  let frame=0;
  const measure=()=>{
   frame=0;
   node.style.visibility='';
   const phoneHero=window.matchMedia('(max-width:599px), (max-width:900px) and (max-height:500px) and (orientation:landscape) and (pointer:coarse)').matches&&!!document.querySelector('#home-hero #experiences');
   const heroControls=phoneHero?'#home-hero [data-public-experience-selector] button,#home-hero [data-product-details]>summary,#home-hero [data-all-amenities],#home-hero [data-mobile-amenities] button,[role="tooltip"]':'';
   const footerLinks=window.matchMedia('(max-width:767px)').matches?'.p-global-footer a':'';
   const rect=node.getBoundingClientRect();
   const viewportHeight=document.documentElement.clientHeight;
   // Keep editorial links, booking controls and mobile footer links reachable.
   const blockers=Array.from(document.querySelectorAll([bookingControls,heroControls,footerLinks,editorialControls].filter(Boolean).join(','))).filter(element=>{
    const position=getComputedStyle(element).position;
    return element.matches(editorialControls)||element.matches('[data-product-booking],.p-global-footer a')||(phoneHero&&element.matches(heroControls))||position==='fixed'||position==='sticky';
   }).map(element=>element.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0&&r.bottom>0&&r.top<viewportHeight&&rect.left<r.right+12&&rect.right>r.left-12).sort((a,b)=>b.top-a.top);
   // Keep the fixed bottom anchor; never move the contact up the page.
   node.style.visibility=whatsappDock(rect,blockers,(document.querySelector('.p-header')?.getBoundingClientRect().bottom??0)+8)===null?'hidden':'';
  };
  const queue=()=>{if(!frame)frame=requestAnimationFrame(measure);};
  const carouselScroll=(event:Event)=>{if(window.matchMedia('(max-width:599px), (max-width:900px) and (max-height:500px) and (orientation:landscape) and (pointer:coarse)').matches&&event.target instanceof Element&&event.target.closest('#home-hero'))queue();};
  document.addEventListener('scroll',carouselScroll,true);
  const resize=new ResizeObserver(queue);resize.observe(document.body);
  const mutation=new MutationObserver(queue);mutation.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open','class','hidden','data-visible-count']});
  window.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue);window.visualViewport?.addEventListener('resize',queue);queue();
  return()=>{document.removeEventListener('scroll',carouselScroll,true);cancelAnimationFrame(frame);resize.disconnect();mutation.disconnect();window.removeEventListener('scroll',queue);window.removeEventListener('resize',queue);window.visualViewport?.removeEventListener('resize',queue);};
 },[href,excluded,path,desktop,mobile,label,mounted]);
 if(!href||excluded||!desktop&&!mobile)return null;
 const contact=<aside aria-label={publicT("Contact us")}><a ref={link} className={styles.contact} data-desktop={desktop} data-mobile={mobile} href={href} target="_blank" rel="noopener noreferrer" aria-label={[label && publicT(label), publicT("Contact Sightseeing Shkodra on WhatsApp")].filter(Boolean).join(" — ")} title={publicT("Chat with us on WhatsApp")}>
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
  {label&&<span><PublicText text={label}/></span>}
 </a></aside>;
 // Preserve the published link in server HTML; escape page containers after hydration.
 return mounted?createPortal(contact,document.body):contact;
}
