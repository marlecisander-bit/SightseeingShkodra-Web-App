import test from 'node:test';import assert from 'node:assert/strict';import {registerHooks} from 'node:module';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {JSDOM} from 'jsdom';
registerHooks({load(url,c,next){if(url.endsWith('.module.css'))return {format:'module',source:'export default {}',shortCircuit:true};return next(url,c);}});
const {BookingProvider}=await import('../../src/components/public/booking.tsx');const {ExploreView}=await import('../../src/components/public/editorial-pages.tsx');const {initialWebsiteContent}=await import('../../src/modules/content/website-schema.ts');
test('the first Explore image is eager/high-priority while later images remain lazy with unchanged responsive sizing',()=>{const places=['centre','castle'].map(id=>({id,name:id,tag:'Synthetic destination',image:`/images/${id}.webp`,alt:`${id} fixture`,text:'Synthetic content',detail:'',link:`/explore/${id}`}));const html=renderToStaticMarkup(React.createElement(BookingProvider,null,React.createElement(ExploreView,{c:initialWebsiteContent,places})));const dom=new JSDOM(html);try{const images=dom.window.document.querySelectorAll('article img');assert.equal(images.length,2);assert.equal(images[0].loading??images[0].getAttribute('loading'),'eager');assert.equal(images[0].getAttribute('fetchPriority'),'high');assert.equal(images[1].getAttribute('loading'),'lazy');assert.equal(images[1].getAttribute('fetchPriority'),null);
// Next.js prefixes lazy image sizes with auto. Their fallback must match the eager image.
const sizes=images[0].getAttribute('sizes');
assert.ok(sizes && !sizes.startsWith('auto'));
assert.equal(images[1].getAttribute('sizes'),'auto, '+sizes);
assert.equal(images[0].getAttribute('alt'),'centre fixture');}finally{dom.window.close();}});
