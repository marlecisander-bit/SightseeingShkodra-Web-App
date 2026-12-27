import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { publicLocales, localizedPath } from '../../src/modules/content/public-locales/routing.ts';
import { summaries } from '../../src/modules/content/public-locales/metadata-copy.ts';

const guidance = JSON.parse(readFileSync(new URL('../../src/components/public/visitor-guidance.json', import.meta.url), 'utf8'));

test('visitor guidance keeps the same public destinations in each language', () => {
  for (const page of Object.values(guidance)) {
    for (const locale of publicLocales) {
      const { sections, links } = page[locale];
      assert.equal(sections.length, page.en.sections.length);
      assert.deepEqual(links.map(([path]) => path), page.en.links.map(([path]) => path));
      for (const [path, label] of links) {
        assert.ok(label.trim());
        assert.equal(localizedPath(path, locale), (locale === 'en' ? '' : '/' + locale) + path);
      }
      for (const [title, body] of sections) assert.ok(title.trim() && body.trim());
    }
  }
});

test('route and FAQ descriptions are distinct in every supported language', () => {
  const descriptions = [
    summaries['Follow the van, find published stops and check scheduled departures.'],
    summaries['Answers about booking, boarding, ticket inclusions and live tracking.'],
  ].flatMap(row => publicLocales.map(locale => row[locale]));
  assert.equal(new Set(descriptions).size, descriptions.length);
  for (const text of descriptions) assert.ok(text.length >= 70 && text.length <= 160);
});
