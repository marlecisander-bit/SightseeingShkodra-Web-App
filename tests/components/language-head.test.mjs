import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { updatePageMetadata } from '../../src/components/public/update-page-metadata.ts';
import { defaults, summaries } from '../../src/modules/content/public-locales/metadata-copy.ts';

test('language changes retain canonical origin and match server SEO copy in every locale', () => {
  const dom = new JSDOM('<head><title></title><link rel="canonical" href="https://example.org/explore"><meta name="description"><meta property="og:title"><meta property="og:url"><meta property="og:locale"><meta name="twitter:description"></head>');
  const prior = globalThis.document;
  try {
    const doc = globalThis.document = dom.window.document;
    const title = defaults['Explore Shkodra | Sightseeing Shkodra'];
    const description = summaries['Discover published visitor guides to Shkodra and its surroundings.'];
    doc.title = title.en;
    doc.querySelector('[property="og:title"]').content = title.en;
    for (const el of doc.querySelectorAll('meta[name]')) el.content = description.en;
    let from = 'en';
    for (const to of ['it','de','es','en']) {
      updatePageMetadata(from,to);
      const expected='https://example.org'+(to==='en'?'':'/'+to)+'/explore';
      assert.equal(doc.title,title[to]);
      assert.equal(doc.querySelector('[property="og:title"]').content,title[to]);
      assert.equal(doc.querySelector('link').href,expected);
      assert.equal(doc.querySelector('[property="og:url"]').content,expected);
      for (const el of doc.querySelectorAll('meta[name]')) assert.equal(el.content,description[to]);
      from=to;
    }
  } finally {
    dom.window.close();
    if (prior===undefined) delete globalThis.document;
    else globalThis.document=prior;
  }
});
