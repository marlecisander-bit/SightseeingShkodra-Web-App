import type { ReactNode } from 'react';
import { PublicLink } from './public-locale';
import styles from './action-card.module.css';

export type ActionIcon = 'home' | 'compare' | 'bus' | 'map' | 'pin' | 'compass' | 'calendar' | 'help' | 'mail' | 'ticket' | 'star' | 'external' | 'arrow';
const paths: Record<ActionIcon, string> = {
  home: 'm3 10 9-7 9 7v10h-6v-7H9v7H3V10Z',
  compare: 'M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4',
  bus: 'M4 12h16M8 19v2m8-2v2M8 16h.01M16 16h.01M9 6h6M7 3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15',
  pin: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0ZM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  compass: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-5.5-3.5-2 5-5 2 2-5 5-2Z',
  calendar: 'M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9a3 3 0 1 1 4 2.8c-1 .5-1 1.2-1 2.2M12 17h.01',
  mail: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm-2 2 9 6 9-6',
  ticket: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6Zm12 0v2m0 3v2m0 3v2',
  star: 'm12 3 2.7 5.5 6.1.9-4.4 4.2 1.1 6.1-5.5-2.9-5.5 2.9 1.1-6.1-4.4-4.2 6.1-.9L12 3Z',
  external: 'M13 5h6v6m0-6-9 9m7-1v6H5V7h6',
  arrow: 'm9 6 6 6-6 6',
};

export function ActionIconGraphic({ name }: { name: ActionIcon }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]}/></svg>;
}

export function actionIconForPath(href: string): ActionIcon {
  if (href === '/') return 'home';
  if (href.startsWith('/route')) return 'map';
  if (href.startsWith('/explore/stop-1')) return 'pin';
  if (href.startsWith('/explore')) return 'compass';
  if (href.startsWith('/booking') || href.startsWith('/book')) return 'ticket';
  if (href.startsWith('/faq')) return 'help';
  if (href.startsWith('/tours')) return 'compare';
  return 'arrow';
}

export function ActionCardGrid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}

export function ActionCard({ href, label, icon, subtitle, highlight = false, thumbnail, target, rel, ariaLabel }: {
  href: string; label: ReactNode; icon: ActionIcon; subtitle?: ReactNode; highlight?: boolean; thumbnail?: ReactNode;
  target?: '_blank'; rel?: string; ariaLabel?: string;
}) {
  const internal = href.startsWith('/') && !href.startsWith('//');
  const content = <>
    {thumbnail ? <div className={styles.thumbnail}>{thumbnail}</div> :
      <span className={styles.badge}><ActionIconGraphic name={icon}/></span>}
    <span className={styles.copy}><span className={styles.label}>{label}</span>
      {subtitle && <span className={styles.subtitle}>{subtitle}</span>}</span>
    <span className={styles.arrow}><ActionIconGraphic name={internal ? 'arrow' : 'external'}/></span>
  </>;
  const props = { 'data-public-action-card': '', className: styles.card, 'data-highlight': highlight || undefined, target, rel, 'aria-label': ariaLabel };
  return internal ? <PublicLink href={href} prefetch={false} {...props}>{content}</PublicLink> : <a href={href} {...props}>{content}</a>;
}
