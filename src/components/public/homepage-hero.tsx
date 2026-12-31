import { PublicText, PublicLink } from '@/components/public/public-locale';

import { homepageHeroImages } from './homepage-hero-images';
import type { CSSProperties, ReactNode } from 'react';
import type { HeroFare } from '@/modules/content/hero-fare';
import { type WebsiteContent } from '@/modules/content/website-schema';
import styles from './homepage-hero.module.css';
export function HomepageHero({content:c,children}:{content:WebsiteContent;children?:ReactNode;fare?:HeroFare;productTitle?:string;stopCount?:number}) {
 const standard = c['hero.title'] === 'Discover Shkodra.';

 const {desktop,mobile}=homepageHeroImages(c);
 const intro = <div className={styles.intro}><p className={styles.eyebrow}><PublicText text={c['hero.eyebrow']}/></p><h1><PublicText text={standard ? "Shkodra City Tours & Hop-On Hop-Off Sightseeing" : c['hero.title']}/></h1>
   <strong className={styles.tagline}>{standard && <PublicText text={c['hero.title']}/>} <PublicText text={c['hero.emphasis']}/></strong>
   <p className={styles.subtitle}><PublicText text={c['hero.subtitle']==='Hop on. Wander off. Make it yours.' ? "Explore Shkodra, Albania, with small-group tours, multilingual audio and seasonal Hop-On Hop-Off service." : c['hero.subtitle']}/></p>
   <div className={`p-hero-actions ${styles.actions}`}>
    <PublicLink href="/tours"><PublicText text="Explore our tours"/></PublicLink>
    <PublicLink href="/route"><PublicText text="Route & Live Map"/></PublicLink>
   </div>
  </div>;
 return <section id="home-hero" className={`${styles.hero}${children ? ` ${styles.composed}` : ""}`} style={{'--hero-desktop-position':c['hero.desktopPosition'],'--hero-mobile-position':c['hero.mobilePosition'],'--hero-phone-position':c['hero.mobilePosition']==='center center'?'center 75%':c['hero.mobilePosition'],'--hero-wide-position':c['hero.desktopPosition'].replace(/ center$/, ' bottom')} as CSSProperties}>
  <div className={styles.visual}><div className={styles.media}><picture><source media="(max-width:599px)" srcSet={mobile.srcSet} sizes="100vw"/>{/* The preload uses these same candidates and complementary media queries. */}<img {...desktop} loading="eager" fetchPriority="high" alt={c['hero.alt']}/></picture></div>
  {children ? <div className={styles.layout}>{intro}{children}</div> : intro}
  </div>
 </section>;
}
