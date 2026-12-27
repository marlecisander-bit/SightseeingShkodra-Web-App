'use client';
import { PublicText, usePublicCopy } from '@/components/public/public-locale';
import { splitPublicPath } from '@/modules/content/public-locales/routing';
import Script from 'next/script';
import { PublicLink as Link } from '@/components/public/public-locale';
import { usePathname } from 'next/navigation';
import { createContext, useContext, type ReactNode, useEffect, useRef, useState } from 'react';
import { analyticsSessionIdentity, analyticsAllowedPath, consentKey, initializeAnalytics, measurementId, trackBookingEvent, trackPage } from '@/modules/analytics/browser';
const CookieSettings = createContext<(() => void) | null>(null);

export function CookieSettingsButton() {
  const open = useContext(CookieSettings);
  return open ? <button type="button" className="p-cookie-settings" onClick={open}>
    <PublicText text="Analytics cookie settings" />
  </button> : null;
}

export function PublicAnalytics({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return enabled ? <ConsentControls>{children}</ConsentControls> : children;
}

function ConsentControls({ children }: { children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const publicT = usePublicCopy();
  const path = usePathname();
  const [consent, setConsent] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [settings, setSettings] = useState(false);
  const lastPage = useRef('');
  useEffect(() => { const timer = setTimeout(() => { try { setConsent(localStorage.getItem(consentKey) ?? 'unknown'); } catch { setConsent('unknown'); } }, 0); return () => clearTimeout(timer); }, []);
  useEffect(() => {
    if (consent !== 'granted' || !loaded || !analyticsAllowedPath(path)) { lastPage.current = ''; return; }
    if (lastPage.current === path) return;
    lastPage.current = path;
    trackPage(path);
    if (splitPublicPath(path).path === '/book') trackBookingEvent('begin_checkout', 'checkout:' + analyticsSessionIdentity());
  }, [path, consent, loaded]);
  useEffect(() => {
    if (settings) panel.current?.focus({ preventScroll: true });
  }, [settings]);
  function close() {
    setSettings(false);
    trigger.current?.focus({ preventScroll: true });
  }
  function choose(value: 'granted' | 'denied') {
    if (value === consent) return close();
    try { localStorage.setItem(consentKey, value); } catch {
      // Never enable tracking without a saved grant.
      if (consent === 'granted') {
        // A full store may still allow deleting the previous grant.
        try { localStorage.removeItem(consentKey); } catch { return; }
        window.location.reload();
        return;
      }
      setConsent('denied');
      setSettings(false);
      return;
    }
    // Reload drops queued events and the loaded tag when consent is withdrawn.
    setSettings(false);
    setConsent(value);
    if (consent === 'granted') window.location.reload();
  }
  const decided = consent === 'granted' || consent === 'denied';
  return <CookieSettings.Provider value={decided ? () => {
    trigger.current = document.activeElement as HTMLElement;
    setSettings(true);
  } : null}>
    {children}
    {consent === 'granted' && (analyticsAllowedPath(path) || path === '/booking/manage') && <Script id="ss-google-analytics" src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`} strategy="afterInteractive" onLoad={() => { initializeAnalytics(); setLoaded(true); window.dispatchEvent(new Event("ss-analytics-ready")); }} />}
    {consent && (!decided || settings) && <aside ref={panel} tabIndex={-1} onKeyDown={event => { if (settings && event.key === 'Escape') close(); }} className="p-analytics-consent" aria-label={publicT("Analytics privacy settings")}>
      <p><PublicText text={"Allow optional Google Analytics cookies to help us understand website visits and bookings? Your choice does not affect booking. "}/><Link href="/privacy-policy"><PublicText text={"Privacy policy"}/></Link></p><button className="p-button" onClick={() => choose('granted')}><PublicText text={"Allow analytics"}/></button> <button className="p-button" onClick={() => choose('denied')}><PublicText text={"Decline analytics"}/></button>
      {settings && <button type="button" className="p-text-button" onClick={close}><PublicText text="Close" /></button>}
    </aside>}
  </CookieSettings.Provider>;
}