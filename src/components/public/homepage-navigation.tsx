import type { ReactNode } from 'react';
import { PublicLink as Link, PublicText as T } from './public-locale';
import type { publicTours } from '@/modules/content/tours';
import { availabilityLabels, availabilityPresentation } from '@/modules/booking/product-availability';
import styles from './homepage-navigation.module.css';

type IconName = 'compare' | 'bus' | 'repeat' | 'compass' | 'calendar' | 'bridge' | 'map' | 'arrow';
const shapes: Record<IconName, ReactNode> = {
  compare: <><path d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4"/></>,
  bus: <><rect x="4" y="3" width="16" height="16" rx="3"/><path d="M4 12h16M8 19v2m8-2v2M8 16h.01M16 16h.01M9 6h6"/></>,
  repeat: <><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/></>,
  compass: <><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2"/></>,
  bridge: <><path d="M2 19h20M2 9h20M5 9v10m14-10v10M5 19c0-8 14-8 14 0M2 6h20"/></>,
  map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15"/></>,
  arrow: <path d="m9 6 6 6-6 6"/>,
};

function Icon({ name }: { name: IconName }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shapes[name]}</svg>;
}

function IconBadge({ name }: { name: IconName }) {
  return <span className={styles.iconBadge}><Icon name={name}/></span>;
}
function Arrow() {
  return <span className={styles.arrow}><Icon name="arrow"/></span>;
}

export function TourNavigation({ tours }: { tours: ReturnType<typeof publicTours> }) {
  if (!tours.length) return null;
  return <div className={"p-container " + styles.tourNav}>
    <Link className={styles.compare} href="/tours">
      <IconBadge name="compare"/>
      <span className={styles.copy}><span className={styles.title}><T text="Compare Shkodra tours"/></span>
        <span className={styles.subtitle}><T text="Find the right tour for you"/></span></span>
      <Arrow/>
    </Link>
    <div className={styles.tourList}>
      {tours.map(({ tour, product }) => {
        const status = availabilityPresentation(product);
        const available = status.state === 'available';
        return <Link className={styles.tour} key={tour.path} href={tour.path}>
          <IconBadge name={product.mode === 'whole_day' ? 'repeat' : 'bus'}/>
          <span className={styles.copy}>
            <span className={styles.title}><T text={tour.title}/></span>
            <span className={styles.status} data-available={available}>
              <span className={styles.dot} aria-hidden="true"/>
              <T text={available ? availabilityLabels.available : status.reopening || availabilityLabels[status.state]}/>
            </span>
          </span>
          <Arrow/>
        </Link>;
      })}
    </div>
  </div>;
}

const discoveryItems = [
  { href: '/explore', title: 'Explore Shkodra', subtitle: 'Attractions & landmarks', icon: 'compass' },
  { href: '/explore#one-day', title: 'One day in Shkodra', subtitle: 'Suggested itinerary', icon: 'calendar' },
  { href: '/explore/bridge', title: 'Mesi Bridge', subtitle: 'Historic landmark', icon: 'bridge' },
  { href: '/route', title: 'Route & Live Map', subtitle: 'Stops & vehicle location', icon: 'map' },
] as const;

export function DiscoveryNavigation({ bridge }: { bridge: boolean }) {
  return <section className={"p-container p-section " + styles.discoverySection}>
    <h2><T text="Things to do in Shkodra"/></h2>
    <div className={styles.discoveryGrid}>
      {discoveryItems.filter(item => item.href !== '/explore/bridge' || bridge).map(item =>
        <Link key={item.href} href={item.href} className={styles.tile}>
          <span className={styles.tileTop}><IconBadge name={item.icon}/><Arrow/></span>
          <span className={styles.copy}><span className={styles.title}><T text={item.title}/></span>
            <span className={styles.subtitle}><T text={item.subtitle}/></span></span>
        </Link>)}
    </div>
  </section>;
}
