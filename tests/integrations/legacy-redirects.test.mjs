import assert from 'node:assert/strict';
import {test} from 'node:test';

test('retired public pages have exact permanent replacements without redirect chains', async () => {
 const {default:nextConfig}=await import('../../next.config.ts');
 const redirects=(await nextConfig.redirects()).filter(rule=>!rule.has);
 const expected=[
  {source:'/tickets',destination:'/book',permanent:true},
  {source:'/mes-bridge-shkodra',destination:'/explore/bridge',permanent:true},
  {source:'/behind-the-gold-leaf-the-venetian-soul-of-shkodra',destination:'/explore/venetian-mask-factory',permanent:true},
  {source:'/mappa_percorso',destination:'/it/route',permanent:true},
  {source:'/rozafa-castle-shkodra',destination:'/explore/castle',permanent:true},
  {source:'/shiroke-lake-shkodra',destination:'/explore/lake',permanent:true},
  {source:'/shkodra-a-symphony-of-faith-and-harmony-discover-local-culture',destination:'/explore/centre',permanent:true},
  {source:'/shkodra-historical-center',destination:'/explore/centre',permanent:true},
  {source:'/the-stone-backbone-of-history-unveiling-the-secrets-of-ura-e-mesit',destination:'/explore/bridge',permanent:true},
  {source:'/the-stone-queen-rozafa-castle-and-the-legend-of-the-living-wall',destination:'/explore/castle',permanent:true},
  {source:'/travel-guide',destination:'/explore',permanent:true},
  {source:'/unlocking-the-past-shkodras-essential-museums',destination:'/explore/marubi-national-museum-of-photography',permanent:true},
 ];
 const bySource=(a,b)=>a.source.localeCompare(b.source);
 assert.deepEqual(redirects.sort(bySource),expected.sort(bySource));
 const sources=new Set(redirects.map(r=>r.source));
 for(const r of redirects){assert.ok(!r.source.includes(':')&&!r.source.includes('*'));assert.ok(!sources.has(r.destination));}
 for(const path of ['/booking/manage','/book','/tickets/reservation/token','/api/public/checkout','/admin','/route','/wp-content/uploads/*','/*','/coming-soon','/shkodra-the-capital-of-a-thousand-punchlines','/the-eugene-pittard-exhibition-in-shkodra'])assert.ok(!sources.has(path));
});
