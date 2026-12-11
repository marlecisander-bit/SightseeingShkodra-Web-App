import type { PublicLocale } from './routing';
import { interfaceCopy } from './interface-copy';
import { editorialCopy } from './editorial-copy';

export type CopyRow = readonly [italian: string, german: string, spanish: string];
const dictionaries = [editorialCopy, interfaceCopy];
const column = { it: 0, de: 1, es: 2 } as const;

export function publicCopy(locale: PublicLocale, source: string): string {
  if (locale === 'en' || !source.trim()) return source;
  const key = source.trim().replace(/\s+/g, ' ');
  for (const dictionary of dictionaries) {
    const row = Object.hasOwn(dictionary, key) ? dictionary[key] : undefined;
    if (row?.[column[locale]]) return source.replace(source.trim(), () => row[column[locale]]);
  }
  return source;
}

export function formatPublicCopy(locale: PublicLocale, source: string, values: Record<string, string | number>) {
  return publicCopy(locale, source).replace(/\{(\w+)\}/g, (marker, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : marker);
}

export function relocalizePublicCopy(source: string, from: PublicLocale, to: PublicLocale) {
  if (from === 'en') return publicCopy(to, source);
  for (const dictionary of dictionaries) {
    const match = Object.entries(dictionary).find(([, translations]) => translations[column[from]] === source);
    if (match) return publicCopy(to, match[0]);
  }
  return publicCopy(to, source);
}
