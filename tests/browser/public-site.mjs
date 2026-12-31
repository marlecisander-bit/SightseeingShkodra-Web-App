import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const origin = new URL(process.env.PUBLIC_TEST_ORIGIN || 'http://localhost:3000').origin;
const head = page => page.evaluate(() => ({
  language: document.documentElement.lang,
  title: document.title,
  canonical: document.querySelector('link[rel="canonical"]')?.href,
  fields: ['description','og:title','og:description','og:url','og:locale','twitter:title','twitter:description']
    .map(key => document.querySelector('meta[name="'+key+'"],meta[property="'+key+'"]')?.content)
}));

for (const mobile of [false,true]) {
  test(mobile ? 'Phone public workflows' : 'Desktop public workflows', async t => {
    const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
    try {
      const context = await browser.newContext({
        viewport:mobile ? {width:390,height:844} : {width:1440,height:900},
        deviceScaleFactor:mobile ? 2 : 1, hasTouch:mobile
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const visit = async path => {
        const response = await page.goto(origin+path,{waitUntil:'domcontentloaded'});
        assert.equal(response.status(),200);
        await page.waitForLoadState('load');
      };
      const activate = target => mobile ? target.tap() : target.click();
      for (const path of ['/','/explore','/faq','/book','/route']) {
        await t.test('Language switch matches direct navigation at '+path, async () => {
          await visit(path);
          const selector = page.locator('.p-language select:visible').first();
          const marker = page.locator('.leaflet-marker-icon').filter({hasText:/^3/}).first();
          if (path==='/route') {
            await activate(marker);
            assert.equal(await page.locator(".leaflet-control-zoom").count(),0);
            await page.locator('#stop-heading').waitFor();
          }
          const tomorrow = path==='/book' ? await page.getByText('Tomorrow',{exact:true}).first().elementHandle() : null;
          if (tomorrow) await activate(tomorrow);
          const original = await page.locator('main').first().elementHandle();
          for (const lang of ['it','de','es','en']) {
            await selector.selectOption(lang);
            await page.waitForFunction(l => document.documentElement.lang === l,lang);
            const expected = (lang==='en' ? '' : '/'+lang)+(path==='/' ? '' : path);
            assert.equal(new URL(page.url()).pathname,expected||'/');
            assert.ok(await original.evaluate(el=>el.isConnected));
            if (tomorrow) assert.equal(await tomorrow.getAttribute('aria-pressed'),'true');
            if (path==='/route') assert.ok(await page.locator('#stop-heading').isVisible());
            const actual = await head(page);
            const reference = await page.context().newPage();
            try {
              await reference.goto(origin+expected,{waitUntil:'domcontentloaded'});
              assert.deepEqual(actual,await head(reference));
            } finally {await reference.close();}
          }
          if (path==='/route') {
            await page.keyboard.press('Escape');
            await page.locator('#stop-heading').waitFor({state:'hidden'});
            await marker.focus();
            await page.keyboard.press('Space');
            await page.locator('#stop-heading').waitFor();
            await page.keyboard.press('Escape');
            await page.locator('#stop-heading').waitFor({state:'hidden'});
            assert.ok(await marker.evaluate(el=>document.activeElement===el));
          }
          if (path==='/faq') {
            await activate(page.locator('main details summary').first());
            await page.locator('main details[open]').first().waitFor();
          }
        });
      }
      assert.deepEqual(errors,[]);
    } finally {await browser.close();}
  });
}
test('published destinations, active booking and live timetable stay connected',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try {
  const page=await browser.newPage();
  const visit=async path=>{
   const response=await page.goto(origin+path,{waitUntil:'domcontentloaded'});
   assert.equal(response.status(),200,path);
   assert.equal(new URL(page.url()).pathname,path);
   const title=await page.locator('h1').first().innerText();
   assert.ok(title.trim(),path);
   return title.trim();
  };
  await visit('/explore');
  const links=await page.locator('main a[href]').evaluateAll(nodes=>[...new Set(nodes
   .filter(a=>a.origin===location.origin&&a.pathname.startsWith('/explore/')).map(a=>a.pathname))]);
  assert.ok(links.length,'No published destinations linked');
  for(const path of links)await visit(path);
  const tour=await visit('/book');
  await visit('/');
  assert.ok((await page.locator('body').innerText()).includes(tour),'Active tour missing from home');
  const [schedule]=await Promise.all([
   page.waitForResponse(response=>new URL(response.url()).pathname==='/api/public/route-schedule'),
   visit('/route')
  ]);
  assert.equal(schedule.status(),200);
  const data=await schedule.json();
  assert.ok(data.slug && Array.isArray(data.slots));
  await page.locator('.leaflet-marker-icon').first().waitFor();
 } finally {await browser.close();}
});

test('public action cards remain localized, accessible and contained on phones and desktops', async () => {
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try {
  for (const width of [390,1440]) {
   const page=await browser.newPage({viewport:{width,height:900}});
   try {
    for (const locale of ['en','it','de','es']) {
     const prefix=locale==='en'?'':'/'+locale;
     const response=await page.goto(origin+prefix+'/explore',{waitUntil:'domcontentloaded'});
     assert.equal(response.status(),200);
     const cards=page.locator('main [data-public-action-card]');
     assert.ok(await cards.count()>1,'Missing destination/navigation cards');
     const links=await cards.evaluateAll(nodes=>nodes.map(a=>({
      href:a.getAttribute('href'),height:a.getBoundingClientRect().height,
      left:a.getBoundingClientRect().left,right:a.getBoundingClientRect().right,
      label:a.textContent.trim(),viewport:document.documentElement.clientWidth
     })));
     assert.ok(links.some(a=>a.href===prefix+'/tours'));
     for(const card of links){
      assert.ok(card.label && card.height>=44,JSON.stringify(card));
      assert.ok(card.left>=-1 && card.right<=card.viewport+1,JSON.stringify(card));
      assert.ok(card.href?.startsWith(prefix+'/'),JSON.stringify(card));
     }
    }
   } finally {await page.close();}
  }
 } finally {await browser.close();}
});
