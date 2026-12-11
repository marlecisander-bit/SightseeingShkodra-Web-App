import type { CopyRow } from './copy';

export function copyRows(text: string): Readonly<Record<string, CopyRow>> {
  return Object.fromEntries(text.trim().split('\n').map(line => {
    const [source, italian, german, spanish] = line.split('¦');
    return [source, [italian, german, spanish] satisfies CopyRow];
  }));
}
