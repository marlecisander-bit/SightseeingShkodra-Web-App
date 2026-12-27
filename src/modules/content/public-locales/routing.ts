export const publicLocales = ['en', 'it', 'de', 'es'] as const;
export type PublicLocale = (typeof publicLocales)[number];
export const publicLocaleHeader = 'x-shkodra-public-locale';

export function publicLocale(value: string | null | undefined): PublicLocale {
  return publicLocales.find(locale => locale === value) ?? 'en';
}

import { tourPaths } from '../tours';

const publicPaths = new Set([
  ...tourPaths,
  '/', '/book', '/booking/manage', '/contact', '/credits', '/explore', '/faq', '/live',
  '/privacy-policy', '/route', '/terms-and-conditions', '/tour', '/your-day',
]);

export function publicPath(path: string) {
  return publicPaths.has(path) || /^\/explore\/[^/]+$/.test(path);
}

export function splitPublicPath(pathname: string | null | undefined): { locale: PublicLocale; path: string } {
  const pathnameValue = pathname ?? '';
  const [, segment, ...rest] = pathnameValue.split('/');
  const locale = publicLocale(segment);
  const path = '/' + rest.join('/');
  return locale !== 'en' && publicPath(path) ? { locale, path } : { locale: 'en', path: pathnameValue };
}

// Missing pages have no registered route. Keep the server locale for their
// header and footer without making the unknown path eligible for rewriting.
export function publicViewLocale(pathname: string, initial: PublicLocale): PublicLocale {
  const { locale, path } = splitPublicPath(pathname);
  return publicPath(path) ? locale : initial;
}

export function localizedPath(href: string, locale: PublicLocale): string {
  if (!href.startsWith('/') || href.startsWith('//')) return href;
  const suffixStart = href.search(/[?#]/);
  const pathname = suffixStart === -1 ? href : href.slice(0, suffixStart);
  const suffix = suffixStart === -1 ? '' : href.slice(suffixStart);
  const { path } = splitPublicPath(pathname);
  if (!publicPath(path)) return href;
  return (locale === 'en' ? path : '/' + locale + (path === '/' ? '' : path)) + suffix;
}

export function languageAlternates(url: URL) {
  const entries = publicLocales.map(locale => [
    locale, new URL(localizedPath(url.pathname, locale), url.origin).href,
  ]);
  return Object.fromEntries([...entries, ['x-default', new URL(localizedPath(url.pathname, 'en'), url.origin).href]]);
}
