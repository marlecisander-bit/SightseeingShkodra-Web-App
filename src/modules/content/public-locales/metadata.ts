import 'server-only';
import { headers } from 'next/headers';
import type { Metadata } from 'next';
import { publicCopy } from './copy';
import { languageAlternates, localizedPath, publicLocale, publicLocaleHeader } from './routing';

export async function requestPublicLocale() {
  return publicLocale((await headers()).get(publicLocaleHeader));
}

export async function localizedMetadata(metadata: Metadata): Promise<Metadata> {
  const locale = await requestPublicLocale();
  const title = typeof metadata.title === 'string' ? publicCopy(locale, metadata.title) : metadata.title;
  const description = typeof metadata.description === 'string' ? publicCopy(locale, metadata.description) : metadata.description;
  const canonical = metadata.alternates?.canonical;
  const original = typeof canonical === 'string' || canonical instanceof URL ? new URL(canonical) : null;
  const url = original ? new URL(localizedPath(original.pathname, locale), original.origin).href : undefined;
  const textFields = (source: { title?: unknown; description?: unknown }) => ({
    ...(typeof source.title === 'string' && { title: publicCopy(locale, source.title) }),
    ...(typeof source.description === 'string' && { description: publicCopy(locale, source.description) }),
  });
  return {
    ...metadata, title, description,
    ...(original && { metadataBase: new URL(original.origin) }),
    ...(url && { alternates: { ...metadata.alternates, canonical: url,
      ...(original && typeof metadata.robots === 'object' && metadata.robots?.index && { languages: languageAlternates(original) }),
    } }),
    ...(metadata.openGraph && { openGraph: {
      ...metadata.openGraph, ...textFields(metadata.openGraph), url, locale: { en: 'en_GB', it: 'it_IT', de: 'de_DE', es: 'es_ES' }[locale],
    } }),
    ...(metadata.twitter && { twitter: { ...metadata.twitter, ...textFields(metadata.twitter) } }),
  };
}
