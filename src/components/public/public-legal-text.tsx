'use client';

import { publicLegalCopy } from '@/modules/content/public-locales/legal-copy';
import { usePublicLocale } from './public-locale';

export function PublicLegalText({ text }: { text: string }) {
  return publicLegalCopy(usePublicLocale(), text);
}
