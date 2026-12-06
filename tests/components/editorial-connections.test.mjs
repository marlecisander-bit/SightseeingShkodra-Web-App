import {registerHooks} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {JSDOM} from 'jsdom';
import {initialWebsiteContent as initial,editableWebsiteSections} from '../../src/modules/content/website-schema.ts';
import {editorialMetadata} from '../../src/modules/content/seo.ts';
import {emptyHomepage} from '../../src/modules/content/homepage.ts';
import {bookingEmailTemplate} from '../../src/modules/integrations/booking-email-template.ts';
registerHooks({load(url,context,next){if(url.endsWith('.module.css'))return {format:'module',source:'export default {}',shortCircuit:true};return next(url,context);}});
const {BookingProvider}=await import('../../src/components/public/booking.tsx');
const {HomepageView}=await import('../../src/components/public/homepage-view.tsx');
const {RouteJourney}=await import('../../src/components/public/route-journey.tsx');
const {ExploreView}=await import('../../src/components/public/editorial-pages.tsx');
const h=React.createElement,render=(component,props)=>renderToStaticMarkup(h(BookingProvider,{preview:true},h(component,props)));
const home={...emptyHomepage('ready'),product:{id:'test',slug:'test',title:'Synthetic ticket',description:'Authoritative product description',inclusions:'Synthetic inclusions',stops:[]}};
const c={...initial,...Object.fromEntries(editableWebsiteSections.flatMap(s=>s.fields).filter(f=>f.key.startsWith('labels.')||/^(homeRoute|routePage)\./.test(f.key)&&f.kind==='text').map(f=>[f.key,'Edited '+f.key])),'homeRoute.title':'Visit {count} stops'};
const planner={date:'2030-06-01',title:'Test',times:[],fares:[],stops:[{id:'stable-stop',label:'Synthetic boarding'}]};
const place={id:'new-place',slug:'new-place',name:'Synthetic place',text:'Story',detail:'Detail',image:'/images/lake.webp',alt:'Synthetic photo',link:'/explore/new-place',aliases:[],showOnPage:true,stopId:'stable-stop'};
test('real public components consume edited route presentation, labels and canonical product copy',()=>{
 const reviews={reviews:[{id:'review',author:'Synthetic',rating:5,body:'Isolated review',source:'Test',original_url:'https://example.invalid/review'}],settings:{display_limit:3,google_reviews_url:'https://example.invalid/reviews',leave_review_url:'https://example.invalid/write'}};
 const html=render(HomepageView,{home,content:c,planner,places:[],reviews});
 for(const key of ['homeRoute.eyebrow','homeRoute.text','homeRoute.action','labels.originalReview','labels.reviews','labels.leaveReview'])assert.ok(html.includes(c[key]),key);
 assert.ok(html.includes('Visit 1 stop'));assert.equal(html.includes(home.product.description),false);
 const route=render(RouteJourney,{content:c,initial:planner,places:[place]});for(const key of ['routePage.eyebrow','routePage.title','routePage.text','routePage.departures','routePage.stops'])assert.ok(route.includes(c[key]),key);
 assert.ok(render(ExploreView,{c,places:[place]}).includes(c['labels.guide']));
 const hidden=render(HomepageView,{home,content:{...c,'intro.showOnHomepage':'false'},planner,places:[],reviews});
 assert.equal(hidden.includes('id="home-ticket"'),false);assert.equal(hidden.includes(home.product.description),false);
});
test('Explore attraction pins prefer published Maps links, then coordinates, then a local search', () => {
 const custom='https://maps.app.goo.gl/Test123';
 const places=[
  {...place, name:'Custom attraction', mapsUrl:custom, lat:42, lng:19},
  {...place, id:'coordinates', name:'Coordinate attraction', lat:42, lng:19},
  {...place, id:'search', name:'Search attraction'},
 ];
 const {window}=new JSDOM(render(ExploreView,{c,places}));
 try {
  const pins=[...window.document.querySelectorAll('.p-guide-map-pin')];
  assert.equal(pins.length,3);
  assert.equal(pins[0].href,custom);
  assert.equal(new URL(pins[1].href).searchParams.get('query'),'42,19');
  assert.equal(new URL(pins[2].href).searchParams.get('query'),'Search attraction, Shkodra, Albania');
  for (const [index,pin] of pins.entries()) {
   assert.equal(pin.target,'_blank');
   assert.equal(pin.getAttribute('aria-label'),`Open ${places[index].name} in Google Maps`);
  }
 } finally {window.close();}
});
test('all four page SEO owners supply title, description and social image without changing robots',()=>{
 for(const prefix of ['bookPage','routePage','faqPage','explorePage']){const data={...initial,[prefix+'.seoTitle']:'Edited title',[prefix+'.seoDescription']:'Edited description',[prefix+'.seoImage']:'/images/castle.webp',[prefix+'.seoAlt']:'Edited alt'};const meta=editorialMetadata('/test',prefix,data,false);assert.equal(meta.title,'Edited title');assert.equal(meta.description,'Edited description');assert.deepEqual(meta.openGraph.images,[{url:'/images/castle.webp',alt:'Edited alt'}]);assert.equal(meta.robots.index,false);}
});
test('obsolete intro controls stay stored but are not editable; email renders the saved meeting commitment safely',()=>{
 const keys=editableWebsiteSections.flatMap(s=>s.fields.map(f=>f.key));for(const key of ['intro.eyebrow','intro.title','intro.showOnHomepage','tourPage.includedTitle','intro.text','intro.link','intro.linkLabel','how.title','nav.mobileMap','nav.mobileBook','footer.line1']){assert.ok(key in initial);assert.equal(keys.includes(key),false,key);}
 assert.equal(keys.includes('hero.amenities'),false);
 const b={reference:'TEST',status:'confirmed',name:'Synthetic',createdAt:'2030-01-01',currency:'EUR',total:1000,paymentStatuses:[],items:[{title:'Synthetic ticket',description:'Saved <email copy>',guests:1}],meetingPoint:{name:'Saved <meeting>',directions:'Bring <ticket>',url:'https://maps.app.goo.gl/Test123',label:'Open meeting point in Google Maps',stopId:null}};
 const email=bookingEmailTemplate('BOOKING_CREATED','customer',b,{version:2,from:'test@example.invalid',replyTo:'test@example.invalid',owner:'test@example.invalid',siteUrl:'https://example.invalid',testRecipient:null},'operator','booking');
 assert.ok(email.html.includes('About your ticket'));assert.ok(email.html.includes('Saved &lt;email copy&gt;'));assert.ok(email.text.includes('Saved <email copy>'));assert.ok(email.html.includes('Saved &lt;meeting&gt;'));assert.ok(email.html.includes(b.meetingPoint.url));assert.equal(email.html.includes('rssrPnaBYZVWp316A'),false);assert.ok(email.text.includes('Bring <ticket>'));
});
