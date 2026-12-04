import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import React,{act} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {JSDOM} from 'jsdom';
import {adminNavigationGroups} from '../../src/modules/identity/admin-navigation-layout.ts';
registerHooks({load(url,c,next){if(url.endsWith('.module.css'))return {format:'module',source:'export default new Proxy({}, {get:(_,key)=>String(key)})',shortCircuit:true};return next(url,c);}});
const {AdminNavigation}=await import('../../src/app/admin/admin-navigation.tsx');
const props={groups:adminNavigationGroups('fixture','owner'),section:'content',account:React.createElement('a',{href:'/admin'},'Switch workspace')};
test('desktop sidebar and compact menu preserve the same role-filtered destinations',()=>{
 const dom=new JSDOM(renderToStaticMarkup(React.createElement(AdminNavigation,props))),d=dom.window.document;
 assert.equal(d.querySelectorAll('aside details.taskGroup').length,3);
 const home=d.querySelector('aside nav > a');
 assert.equal(home.textContent,'Bookings');
 assert.equal(home.getAttribute('href'),'/admin/fixture/bookings');
 assert.equal(d.querySelector('a[href="/admin/fixture/overview"]'),null);
 assert.equal(d.querySelectorAll('aside details.taskGroup[open]').length,1);
 assert.equal(d.querySelector('.taskGroup[open] summary').textContent.trim(),'Website');
 const compact=d.querySelector('nav[aria-label="Compact admin navigation"]');
 assert.equal(compact.closest('details').open,false);
 assert.equal(compact.closest('details').querySelector('summary').textContent.trim(),'Admin menu');
 assert.deepEqual([...compact.querySelectorAll('a')].map(link=>link.getAttribute('href')),
  [...d.querySelectorAll('aside nav a')].map(link=>link.getAttribute('href')));
 assert.equal(d.querySelectorAll('aside [aria-current=page]').length,1);
 assert.equal(d.querySelector('[data-pending], .navigationHint'),null,'navigation should not render a transient link indicator');
 const mapAdmin=d.querySelector('a[href="/admin/fixture/live-map"]');
 assert.equal(mapAdmin.target,'');
 assert.equal(d.querySelector('aside nav > a[href="/admin/fixture/departures"]'),null);
 assert.doesNotMatch(d.body.textContent,/Day agenda|Schedule tools/);
 assert.equal(mapAdmin.textContent,'Live Map');
 assert.equal(d.querySelector('a[href="/route"]'),null);
 assert.equal(d.querySelector('a[href*="departures?view=route"]'),null);
 assert.equal(d.querySelector('a[href*="netlify.app"]'),null);
 const booking=d.querySelector('aside nav > a[href="/admin/fixture/bookings"]');
 assert.equal(booking.textContent,'Bookings');
 assert.ok(booking.querySelector('[data-admin-icon="calendar-check"]'));
 assert.equal(booking.querySelector('[data-admin-icon="chevron-down"]'),null);
 assert.ok(!d.body.textContent.includes('Reservations'));
 const products=[...d.querySelectorAll('aside details.taskGroup')].find(x=>x.querySelector('summary').textContent.trim()==='Products');
 assert.ok(products.querySelector('summary [data-admin-icon="package"]'));
 assert.deepEqual([...products.querySelectorAll('li a')].map(x=>x.textContent),['All products','Suppliers']);
 const bookings=new JSDOM(renderToStaticMarkup(React.createElement(AdminNavigation,{...props,section:'bookings'})));
 assert.deepEqual([...bookings.window.document.querySelectorAll('[aria-current="page"]')].map(x=>x.textContent),['Bookings','Bookings']);
 bookings.window.close();
 assert.equal(d.querySelectorAll('dialog').length,0,'primary destinations do not create temporary history entries');
 dom.window.close();
});
test('same-page contexts retain filters, respect dirty state and update active selection',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/admin/fixture/content?existing=kept',pretendToBeVisual:true});const saved=new Map();
 for(const name of ['self','window','document','navigator','HTMLElement','CustomEvent','Event','Node','IS_REACT_ACT_ENVIRONMENT']){saved.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:name==='IS_REACT_ACT_ENVIRONMENT'?true:name==='self'?dom.window:dom.window[name]});}
 const {createRoot}=await import('react-dom/client'),root=createRoot(document.querySelector('#root'));
 try{
  await act(async()=>root.render(React.createElement(AdminNavigation,props)));
  const guard=e=>e.preventDefault();window.addEventListener('admin:navigate-context',guard);
  await act(async()=>document.querySelector('aside a[href$="admin-nav=faq"]').click());assert.equal(window.location.hash,'');
  window.removeEventListener('admin:navigate-context',guard);
  await act(async()=>document.querySelector('aside a[href$="admin-nav=faq"]').click());
  assert.equal(window.location.search,'?existing=kept');assert.equal(window.location.hash,'#admin-nav=faq');
  assert.match(document.querySelector('aside [aria-current=page]').textContent,/FAQ & policies/);
  assert.match(document.querySelector('.compactNavigation [aria-current=page]').textContent,/FAQ & policies/);
 }finally{await act(async()=>root.unmount());dom.window.close();for(const [name,descriptor]of saved){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}
});
