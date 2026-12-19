'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { publicCopy, formatPublicCopy, relocalizePublicCopy } from '@/modules/content/public-locales/copy';
import { bookingMoney, passengerCaption } from './booking-presentation';
import type { PassengerKey } from '@/modules/booking/passengers';
import { localizedPath, publicLocales, publicViewLocale, splitPublicPath, type PublicLocale } from '@/modules/content/public-locales/routing';

const Locale = createContext<PublicLocale | null>(null);
const changeEvent = 'shkodra:locale';
const languages: Record<PublicLocale, string> = { en: 'English', it: 'Italiano', de: 'Deutsch', es: 'Español' };

function subscribe(notify: () => void) {
  window.addEventListener(changeEvent, notify);
  window.addEventListener('popstate', notify);
  return () => {
    window.removeEventListener(changeEvent, notify);
    window.removeEventListener('popstate', notify);
  };
}

export function PublicLocaleProvider({ initial, children }: { initial: PublicLocale; children: ReactNode }) {
  const pathname = usePathname();
  const locale = useSyncExternalStore(subscribe,
    () => publicViewLocale(window.location.pathname || pathname, initial), () => initial);
  useEffect(() => {
    document.documentElement.lang = locale;
    return () => { document.documentElement.lang = 'en'; };
  }, [locale]);
  return <Locale.Provider value={locale}>{children}</Locale.Provider>;
}

export function usePublicLocale() {
  return useContext(Locale) ?? 'en';
}

export function usePublicCopy() {
  const locale = usePublicLocale();
  return (text: string, values?: Record<string, string | number>) =>
    values ? formatPublicCopy(locale, text, values) : publicCopy(locale, text);
}

export function PublicText({ text }: { text: ReactNode }) {
  const t = usePublicCopy();
  return typeof text === 'string' ? t(text) : text;
}

export function PublicMoney({ amount, currency }: { amount: number; currency: string }) {
  return bookingMoney(amount, currency, false, usePublicLocale());
}

export function PublicPassenger({ category, quantity }: { category: PassengerKey; quantity: number }) {
  return passengerCaption(category, quantity, usePublicLocale());
}

export function PublicDate({ value, options }: { value: string; options: Intl.DateTimeFormatOptions }) {
  const locale = usePublicLocale();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, options).format(date);
}

export function PublicLink({ href, ...props }: ComponentProps<typeof Link>) {
  const locale = usePublicLocale();
  return <Link {...props} href={typeof href === 'string' ? localizedPath(href, locale) :
    { ...href, pathname: href.pathname ? localizedPath(href.pathname, locale) : href.pathname }} />;
}

export function PublicAnchor({ href, ...props }: ComponentProps<'a'>) {
  const locale = usePublicLocale();
  return <a {...props} href={href ? localizedPath(href, locale) : href} />;
}

export function PublicLanguageSelector({ fallback }: { fallback?: ReactNode } = {}) {
  const locale = useContext(Locale);
  const pointerSelection = useRef(false);
  const t = usePublicCopy();
  if (!locale) return fallback ?? null;
  return <label className="p-language">
    <select aria-label={t('Website language')} value={locale}
      onPointerDown={() => { pointerSelection.current = true; }}
      onKeyDown={() => { pointerSelection.current = false; }}
      onBlur={() => { pointerSelection.current = false; }}
      onChange={event => {
        const selector = event.currentTarget;
        const next = selector.value as PublicLocale;
        if (pointerSelection.current) selector.blur();
        const { pathname, search, hash } = window.location;
        // Retain the current history entry, checkout dialog state and live map instance.
        replacePublicLanguage(pathname + search + hash, next);
      }}>
      {publicLocales.map(code => (
        <option value={code} key={code} lang={code} aria-label={languages[code]}>
          {code.toUpperCase()}
        </option>
      ))}
    </select>
  </label>;
}

export function replacePublicLanguage(href: string, locale: PublicLocale) {
  const previous = splitPublicPath(window.location.pathname).locale;
  if (previous !== locale) {
    document.title = relocalizePublicCopy(document.title, previous, locale);
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = relocalizePublicCopy(description.content, previous, locale);
  }
  window.history.replaceState(window.history.state, '', localizedPath(href, locale));
  window.dispatchEvent(new Event(changeEvent));
}
