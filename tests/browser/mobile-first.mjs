import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright-core';

const origin = new URL(process.env.PUBLIC_MOBILE_TEST_ORIGIN || 'http://127.0.0.1:3000').origin;
// This suite exercises existing, credential-free preview fixtures only.
// Never use it to submit real reservations or perform production actions.
assert.match(new URL(origin).hostname, /^(127\.0\.0\.1|localhost)$/);
const locales = ['en', 'it', 'de', 'es'];
const devices = [
  { width: 320, height: 568 }, { width: 375, height: 667 },
  { width: 390, height: 844 }, { width: 412, height: 915 },
  { width: 430, height: 932 }, { width: 768, height: 1024 },
  { width: 1024, height: 768 }, { width: 844, height: 390 },
  { width: 1440, height: 900 },
];
const paths = ['/', '/explore', '/tours', '/tours/panoramic-city-tour',
  '/tours/hop-on-hop-off', '/faq', '/contact', '/book', '/route',
  '/booking/manage', '/your-day', '/privacy-policy', '/terms-and-conditions'];
const localized = (path, locale) => locale === 'en' ? path : '/' + locale + (path === '/' ? '' : path);

async function inspect(page, viewport, label) {
  const result = await page.evaluate(() => {
    const root = document.documentElement;
    const cards = [...document.querySelectorAll('main [data-public-action-card]')].map(node => {
      const r = node.getBoundingClientRect();
      return { text: node.textContent.trim(), left: r.left, right: r.right, height: r.height, width: r.width };
    }).filter(r => r.width && r.height);
    return { width: root.clientWidth, scrollWidth: root.scrollWidth,
      main: !!document.querySelector('main'), viewport: document.querySelector('meta[name=viewport]')?.content, cards };
  });
  assert.ok(result.main, label + ': main missing');
  assert.match(result.viewport || '', /width=device-width/, label + ': viewport');
  assert.ok(result.width <= viewport.width + 1, label + ': expanded layout viewport ' + result.width);
  assert.ok(result.scrollWidth <= result.width + 2, label + ': document overflow ' + JSON.stringify(result));
  for (const card of result.cards) {
    assert.ok(card.text && card.height >= 44 && card.left >= -1 && card.right <= result.width + 1,
      label + ': undersized/clipped navigation card ' + JSON.stringify(card));
  }
}
async function localOnly(context) {
  await context.route('**/*', route => {
    const request = route.request();
    // External maps, analytics, APIs and all mutations are excluded.
    return new URL(request.url()).origin === origin && ['GET', 'HEAD', 'OPTIONS'].includes(request.method())
      ? route.continue() : route.abort();
  });
}
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(name + ': responsive public templates and touch controls', { timeout: 12 * 60_000 }, async t => {
    const browser = await engine.launch();
    try {
      for (const viewport of devices) {
        await t.test(viewport.width + 'x' + viewport.height, async () => {
          const phone = viewport.width < 600 || viewport.height < 500;
          const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: phone, hasTouch: viewport.width < 1100, serviceWorkers: 'block' });
          await localOnly(context);
          const page = await context.newPage();
          const errors = [];
          page.on('pageerror', error => errors.push(error.message));
          try {
            for (const locale of locales) {
              const visit = async (path) => {
                const label = name + ' ' + viewport.width + 'x' + viewport.height + ' ' + locale + ' ' + path;
                const response = await page.goto(origin + localized(path, locale), { waitUntil: 'domcontentloaded' });
                assert.equal(response?.status(), 200, label);
                await page.locator('main').first().waitFor({ state: 'attached' });
                await page.evaluate(() => document.fonts.ready);
                assert.equal(await page.locator('html').getAttribute('lang'), locale, label);
                await inspect(page, viewport, label);
              };
              for (const path of paths) {
                await visit(path);
                if (path === '/explore') {
                  const links = await page.locator('main a[href]').evaluateAll(nodes => [...new Set(nodes
                    .map(a => a.pathname).filter(p => /^(\/(it|de|es))?\/explore\/[^/]+$/.test(p)))]);
                  assert.ok(links.length, 'No preview destination guides');
                  // Every available guide in all four locales at compact and standard phone widths.
                  if ([320,390].includes(viewport.width)) {
                    for (const url of links) await visit(url.replace(/^\/(it|de|es)(?=\/)/, ''));
                    await visit('/explore');
                  }
                  const menu = page.locator('.p-menu-toggle');
                  if (await menu.isVisible()) {
                    await menu.click();
                    await page.locator('.p-navigation.is-open').waitFor({ state: 'visible' });
                    await inspect(page, viewport, name + ' open menu ' + locale);
                    await menu.click();
                    await page.locator('.p-navigation.is-open').waitFor({ state: 'hidden' });
                  }
                }
                if (path === '/route') {
                  // Existing isolated route demo is required; an empty map is not a pass.
                  await page.locator('.leaflet-marker-icon').first().waitFor({ state: 'visible' });
                  const controls = page.locator('main[data-route-explorer] nav button');
                  assert.equal(await controls.count(), 3);
                  for (const button of await controls.all()) {
                    const box = await button.boundingBox();
                    assert.ok(box && box.height >= 44 && box.x >= -1 && box.x + box.width <= viewport.width + 1);
                  }
                  await controls.last().click();
                  await inspect(page, viewport, name + ' map ' + locale);
                }
              }
            }
            assert.deepEqual(errors, [], 'Uncaught page errors');
          } finally { await context.close(); }
        });
      }
    } finally { await browser.close(); }
  });
}
