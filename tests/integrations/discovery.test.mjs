import test from 'node:test';
import assert from 'node:assert/strict';
import { publicTours, tourPaths } from '../../src/modules/content/tours.ts';
import { localizedPath, publicLocales, splitPublicPath } from '../../src/modules/content/public-locales/routing.ts';
import { publicCopy } from '../../src/modules/content/public-locales/copy.ts';

const city = {id:'a',slug:'sightseeing-tour-loop',mode:'selected_departure',minutes:120,active:true,card:{enabled:true}};
const day = {...city,id:'b',slug:'hop-on-hop-off-daily-ticket',active:false};
test('publication is distinct from activation and never rewrites the catalog',()=>{
  const result = publicTours([day,city,{...city,slug:'future'}]);
  assert.deepEqual(result.map(x=>x.product.id),['a','b']);
  assert.equal(result[1].product,day);
  assert.equal(day.active,false);
  assert.deepEqual(publicTours([{...city,minutes:90},{...day,card:{enabled:false}}]),[]);
  assert.deepEqual(publicTours([{...city,active:false},{...day,active:true,mode:'whole_day'}]).map(x=>x.product.id),['b','a']);
});
test('all discovery paths and tour summaries round-trip in each language',()=>{
  for (const locale of publicLocales) {
    for (const path of tourPaths) assert.deepEqual(splitPublicPath(localizedPath(path,locale)),{path,locale});
    if(locale!=='en') for(const {tour} of publicTours([city,day])) {
      for(const value of [tour.title,tour.full,tour.summary]) assert.notEqual(publicCopy(locale,value),value);
    }
  }
  assert.equal(localizedPath('/tours/private','it'),'/tours/private');
});

import { showTourSamples } from '../../src/modules/public-preview/tours.ts';
test('only credential-free non-indexed previews can display sample copy',()=>{
  const preview={VERCEL_ENV:'preview'};
  assert.equal(showTourSamples(preview),true);
  for(const env of [{},{VERCEL_ENV:'production'},{VERCEL_ENV:'development'}]) assert.equal(showTourSamples(env),false);
  for (const key of ['NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SECRET_KEY','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','SITE_INDEXING_ENABLED','APP_ENV']) {
    assert.equal(showTourSamples({...preview,[key]:key==='APP_ENV'?'production':'true'}),false);
  }
});
