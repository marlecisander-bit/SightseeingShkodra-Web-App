import 'server-only';
import { defaults, summaries, socialLocales } from './metadata-copy';
import { getWebsitePublication } from '../website-server';
import { headers } from 'next/headers';
import type { Metadata } from 'next';
import { publicCopy } from './copy';
import { languageAlternates, localizedPath, publicLocale, publicLocaleHeader } from './routing';

export async function requestPublicLocale() {
  return publicLocale((await headers()).get(publicLocaleHeader));
}

export async function localizedMetadata(metadata: Metadata): Promise<Metadata> {
  const locale = await requestPublicLocale();
  const customTitle = typeof metadata.title === 'string' && Object.hasOwn(defaults, metadata.title)
    ? defaults[metadata.title as keyof typeof defaults][locale] : undefined;
  const title = customTitle ?? (typeof metadata.title === 'string' ? publicCopy(locale, metadata.title) : metadata.title);
  const summary = typeof metadata.description === 'string' && Object.hasOwn(summaries, metadata.description)
    ? summaries[metadata.description as keyof typeof summaries][locale] : undefined;
  const description = summary ?? (typeof metadata.description === 'string' ? publicCopy(locale, metadata.description) : metadata.description);
  const canonical = metadata.alternates?.canonical;
  const original = typeof canonical === 'string' || canonical instanceof URL ? new URL(canonical) : null;
  const url = original ? new URL(localizedPath(original.pathname, locale), original.origin).href : undefined;
  let fallbackImages: { url: string; alt: string }[] | undefined;
  if (original && ['/contact', '/privacy-policy', '/terms-and-conditions'].includes(original.pathname)
      && !metadata.openGraph?.images) {
    const { content, published } = await getWebsitePublication();
    const image = content['hero.desktop'] || content['seo.image'];
    if (published && image) {
      fallbackImages = [{ url: new URL(image, original.origin).href,
        alt: publicCopy(locale, content['hero.desktop'] ? content['hero.alt'] : content['seo.alt']) }];
    }
  }
  const textFields = (source: { title?: unknown; description?: unknown }) => ({
    ...(typeof source.title === 'string' && { title: source.title === metadata.title && customTitle ? customTitle : publicCopy(locale, source.title) }),
    ...(typeof source.description === 'string' && { description: source.description === metadata.description && summary ? summary : publicCopy(locale, source.description) }),
  });
  return {
    ...metadata, title, description,
    ...(original && { metadataBase: new URL(original.origin) }),
    ...(url && { alternates: { ...metadata.alternates, canonical: url,
      ...(original && typeof metadata.robots === 'object' && metadata.robots?.index && { languages: languageAlternates(original) }),
    } }),
    ...(metadata.openGraph && { openGraph: {
      ...metadata.openGraph, ...(fallbackImages && { images: fallbackImages }), ...textFields(metadata.openGraph), url, locale: socialLocales[locale],
    } }),
    ...(metadata.twitter && { twitter: { ...metadata.twitter, ...textFields(metadata.twitter) } }),
  };
}
