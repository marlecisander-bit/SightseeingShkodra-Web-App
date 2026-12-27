import { splitPublicPath } from '../content/public-locales/routing';
import { tourPaths } from '../content/tours';
export const measurementId = 'G-TYPP062HC7';
export const consentKey = 'ss-analytics-consent-v1';
type AnalyticsWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
function analyticsLocation(path: string) {
  const origin = location.hostname === 'www.sightseeingshkodra.com'
    ? 'https://www.sightseeingshkodra.com' : 'https://sightseeingshkodra.app';
  return origin + path;
}
export function analyticsAllowedPath(input: string) {
  const {path} = splitPublicPath(input);
  if (tourPaths.includes(path)) return true;
  return ['/', '/book', '/route', '/explore', '/faq', '/privacy-policy', '/terms-and-conditions', '/credits'].includes(path) || /^\/explore\/[a-z0-9-]+$/.test(path);
}
export function hasConsent() {
  try { return localStorage.getItem(consentKey) === 'granted'; } catch { return false; }
}
export function trackBookingEvent(name: 'view_item' | 'begin_checkout' | 'purchase' | 'booking_cancelled' | 'booking_modified', key: string, amount?: number, currency = 'EUR') {
  if (typeof window === 'undefined' || !hasConsent()) return;
  const w = window as AnalyticsWindow;
  if (!w.gtag || !(analyticsAllowedPath(location.pathname) || location.pathname === '/booking/manage')) return;
  const eventPath = location.pathname;
  // Persist only a digest of the opaque action identity; never store credentials here.
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)).then(buffer => {
    if (!hasConsent()) return;
    const id = Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');
    const marker = `ss-ga:${name}:${id}`;
    try {
      if (localStorage.getItem(marker)) return;
      localStorage.setItem(marker, '1');
    } catch { return; } // Fail closed when durable retry protection is unavailable.
    w.gtag?.('event', name, {
      send_to: measurementId,
      page_location: analyticsLocation(eventPath),
      page_referrer: '', page_title: 'Sightseeing Shkodra',
      ...(amount !== undefined && Number.isFinite(amount) ? { value: amount / 100, currency } : {}),
      ...(name === 'purchase' ? { transaction_id: id, payment_type: 'pay_at_meeting_point' } : {}),
      ...(name === 'view_item' || name === 'begin_checkout' || name === 'purchase' ? { items: [{ item_id: 'shkodra-sightseeing-ticket', item_name: 'Shkodra sightseeing ticket' }] } : {}),
    });
  }).catch(() => {});
}
export function initializeAnalytics() {
  const w = window as AnalyticsWindow;
  if (w.gtag) return;
  w.dataLayer = w.dataLayer || [];
  // gtag.js recognizes commands by the Arguments object supplied by Google's snippet.
  // eslint-disable-next-line prefer-rest-params -- A rest array is ignored by the Google tag.
  w.gtag = function () { w.dataLayer?.push(arguments); };
  w.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  w.gtag('js', new Date());
  w.gtag('config', measurementId, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false, page_location: analyticsLocation(location.pathname), page_referrer: '', page_title: 'Sightseeing Shkodra' });
}
export function trackPage(path: string) {
  if (!hasConsent() || !analyticsAllowedPath(path)) return;
  (window as AnalyticsWindow).gtag?.('event', 'page_view', { send_to: measurementId, page_location: analyticsLocation(path), page_referrer: '', page_title: 'Sightseeing Shkodra' });
}

export function analyticsSessionIdentity() {
  try { const existing = sessionStorage.getItem('ss-ga-session'); if (existing) return existing; const id = crypto.randomUUID(); sessionStorage.setItem('ss-ga-session', id); return id; } catch { return 'unavailable'; }
}
