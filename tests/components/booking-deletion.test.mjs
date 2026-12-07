import {registerHooks} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {JSDOM} from 'jsdom';
import {hasPermission} from '../../src/modules/identity/roles.ts';
registerHooks({load(url,context,next){if(url.endsWith('.module.css'))return {format:'module',source:'export default {}',shortCircuit:true};return next(url,context);}});
const {BookingDeletionForm}=await import('../../src/app/admin/booking-deletion-form.tsx');
test('only owner receives permanent deletion permission',()=>{assert(hasPermission('owner','bookings.delete'));for(const role of ['admin','operations','content_editor',null,'unknown'])assert.equal(hasPermission(role,'bookings.delete'),false);});
test('permanent deletion uses one dialog without a typed matching step',()=>{
 const html=renderToStaticMarkup(React.createElement(BookingDeletionForm,{
  reference:'SS-TEST',name:'Fixture Guest',departure:'8 December · 11:00',seats:2,passengers:3,financial:true,action:async()=>{},
 }));
 const d=new JSDOM(html).window.document;
 assert.equal(d.querySelectorAll('dialog').length,1);
 assert.equal(d.querySelectorAll('dialog button[type="submit"]').length,1);
 assert.equal(d.querySelectorAll('input:not([type="hidden"]),textarea').length,0);
 assert.equal(d.querySelector('[name=confirm]').value,'yes');
 assert.match(d.body.textContent,/Fixture Guest.*SS-TEST/);
 assert.match(d.body.textContent,/3 passengers/);
 assert.match(d.body.textContent,/Any occupied seats will be released/);
 assert.match(d.body.textContent,/does not issue a refund/);
 assert.match(d.body.textContent,/cannot be undone/);
 assert(!d.querySelector('form').getAttribute('action'));
});
