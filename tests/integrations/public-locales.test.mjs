import assert from 'node:assert/strict';
import test from 'node:test';
import { languageAlternates, localizedPath, publicLocales, publicViewLocale, splitPublicPath } from '../../src/modules/content/public-locales/routing.ts';
import { formatPublicCopy, publicCopy, relocalizePublicCopy } from '../../src/modules/content/public-locales/copy.ts';
import { publicLegalCopy } from '../../src/modules/content/public-locales/legal-copy.ts';
import { bookingMoney, passengerCaption } from '../../src/components/public/booking-presentation.ts';

test('locales preserve public route identity, query and fragment, including tokens kept in the fragment', () => {
  for (const locale of publicLocales) {
    const path = localizedPath('/it/booking/manage?ref=example#token=fixture', locale);
    assert.equal(path, (locale === 'en' ? '' : '/' + locale) + '/booking/manage?ref=example#token=fixture');
    assert.deepEqual(splitPublicPath(path.split('?')[0]), { locale, path: '/booking/manage' });
    assert.equal(localizedPath('/de/explore/lake#details', locale), (locale === 'en' ? '' : '/' + locale) + '/explore/lake#details');
    assert.equal(localizedPath('/admin/overview', locale), '/admin/overview');
    assert.equal(localizedPath('/api/public/availability', locale), '/api/public/availability');
    assert.equal(localizedPath('//example.test/book', locale), '//example.test/book');
  }
  assert.equal(localizedPath('/de', 'en'), '/');
  assert.equal(localizedPath('/#route', 'es'), '/es#route');
  assert.deepEqual(splitPublicPath('/it/admin'), { locale: 'en', path: '/it/admin' });
});

test('English and unknown CMS revisions fall back without losing whitespace', () => {
  assert.equal(publicCopy('it', 'Book your day'), 'Prenota la tua giornata');
  assert.equal(publicCopy('de', 'Route & Live Map'), 'Route und Live-Karte');
  assert.equal(publicCopy('es', ' Close '), ' Cerrar ');
  assert.equal(publicCopy('de', 'A new published field'), 'A new published field');
  assert.equal(publicCopy('en', 'Book your day'), 'Book your day');
  assert.equal(relocalizePublicCopy('Prenota la tua giornata', 'it', 'es'), 'Reserva tu día');
});

test('localizes prices, passenger captions and live stop labels without changing authoritative values', () => {
  assert.equal(bookingMoney(1050, 'EUR'), '€10.50');
  assert.match(bookingMoney(1050, 'EUR', false, 'de'), /10,50\s*€/);
  assert.equal(passengerCaption('child', 2, 'it'), '2 Bambini');
  assert.equal(formatPublicCopy('es', 'At stop: {stop}', { stop: 'Shiroka' }), 'En la parada: Shiroka');
  assert.equal(publicLegalCopy('it', 'Terms and Conditions\n\nUnknown updated term'), 'Termini e condizioni\n\nUnknown updated term');
});


test('hreflang gives all equivalent shareable paths plus the original English default', () => {
  const origin = 'https://www.sightseeingshkodra.com';
  assert.deepEqual(languageAlternates(new URL(origin + '/explore/lake')), {
    en: origin + '/explore/lake',
    it: origin + '/it/explore/lake',
    de: origin + '/de/explore/lake',
    es: origin + '/es/explore/lake',
    'x-default': origin + '/explore/lake',
  });
});

test('missing pages retain their request locale without authorizing new localized paths', () => {
  assert.equal(publicViewLocale('/it/missing-example', 'it'), 'it');
  assert.equal(localizedPath('/it/missing-example', 'es'), '/it/missing-example');
  assert.equal(publicViewLocale('/de/contact', 'it'), 'de');
  assert.equal(publicViewLocale('/contact', 'it'), 'en');
  assert.equal(localizedPath('/it/admin', 'es'), '/it/admin');
});

test('tour search snippets and reboarding guidance are distinct in every public language',async()=>{
  const {defaults,summaries}=await import('../../src/modules/content/public-locales/metadata-copy.ts');
  const {sampleTourCopy}=await import('../../src/modules/content/tours.ts');
  for(const tour of sampleTourCopy){
    assert.equal(new Set(publicLocales.map(locale=>defaults[tour.full][locale])).size,4);
    assert.equal(new Set(publicLocales.map(locale=>summaries[tour.summary][locale])).size,4);
  }
  for(const locale of publicLocales){
    assert.match(defaults['Compare Shkodra tours'][locale],/Shkodra|Scutari/);
    const titles=sampleTourCopy.map(tour=>defaults[tour.full][locale]);
    assert.notEqual(titles[0],titles[1]);
    assert.match(titles[1],/Hop-On Hop-Off/);
    if(locale!=='en')for(const question of ['Where do Shkodra city tours start?','Can I get off and rejoin the tour later?']){
      assert.notEqual(publicCopy(locale,question),question);
    }
  }
});


test('paused hop-on hop-off snippets reflect the published reopening without promising bookings', async () => {
  const { summaries, tourSearchSummary } = await import('../../src/modules/content/public-locales/metadata-copy.ts');
  const { availabilityPresentation } = await import('../../src/modules/booking/product-availability.ts');
  const original = 'Explore at your own pace. Leave the vehicle at designated stops and rejoin a later service on the same operating day. Check the last departure before getting off.';
  const april = tourSearchSummary(original, availabilityPresentation({active:false, mode:'whole_day'}));
  const generic = tourSearchSummary(original, availabilityPresentation({active:false,mode:'whole_day',availability:{state:'seasonal_break',reopening:{precision:'month',value:'2027-05'}}}));
  assert.equal(tourSearchSummary(original, availabilityPresentation({active:true,mode:'whole_day'})), original);
  assert.equal(tourSearchSummary(original, availabilityPresentation({active:false,mode:'whole_day',availability:{state:'sold_out'}})), original);
  for (const locale of publicLocales) {
    assert.match(summaries[april][locale], /2027/);
    assert.doesNotMatch(summaries[generic][locale], /2027/);
    assert.notEqual(summaries[april][locale], summaries[generic][locale]);
  }
});
