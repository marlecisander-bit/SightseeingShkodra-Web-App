import { relocalizePublicCopy } from '@/modules/content/public-locales/copy';
import { defaults, summaries, socialLocales } from '@/modules/content/public-locales/metadata-copy';
import { localizedPath, type PublicLocale } from '@/modules/content/public-locales/routing';

// Match the server's edited titles first, then the ordinary CMS translation dictionary.
export function updatePageMetadata(from: PublicLocale, to: PublicLocale) {
  function translate(value: string, rows: Record<string, Record<PublicLocale, string>>) {
    const row = Object.values(rows).find(entry => entry[from] === value);
    return row?.[to] ?? relocalizePublicCopy(value, from, to);
  }

  document.title = translate(document.title, defaults);
  for (const meta of document.head.querySelectorAll<HTMLMetaElement>(
    'meta[name="description"],meta[property="og:description"],meta[name="twitter:description"],meta[property="og:title"],meta[name="twitter:title"]'
  )) {
    const key = meta.name || meta.getAttribute('property') || '';
    meta.content = translate(meta.content, key.endsWith('title') ? defaults : summaries);
  }

  // Preserve the canonical origin and exclude transient browser query and hash state.
  const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical?.href) {
    const url = new URL(canonical.href);
    url.pathname = localizedPath(url.pathname, to);
    canonical.href = url.href;
    const social = document.head.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (social) social.content = url.pathname === '/' ? url.origin : url.href;
  }
  const locale = document.head.querySelector<HTMLMetaElement>('meta[property="og:locale"]');
  if (locale) locale.content = socialLocales[to];
}
