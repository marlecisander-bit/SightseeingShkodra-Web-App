import type { PublicLocale } from './routing';
export type CopyRow = readonly [italian: string, german: string, spanish: string];
type Dictionary = Readonly<Record<string, CopyRow>>;
// Server rendering and metadata need synchronous lookups. English clients
// already have the source strings, so leave both dictionaries out of their bundle.
let dictionaries: Dictionary[] = [];
if (typeof window === 'undefined') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  dictionaries = [require('./editorial-copy').editorialCopy, require('./interface-copy').interfaceCopy];
}

let pending: Promise<void> | undefined;
export function loadPublicCopy() {
  if (dictionaries.length) return;
  return pending ??= Promise.all([import('./editorial-copy'), import('./interface-copy')])
    .then(([editorial, ui]) => { dictionaries = [editorial.editorialCopy, ui.interfaceCopy]; })
    .catch(error => { pending = undefined; throw error; });
}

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
