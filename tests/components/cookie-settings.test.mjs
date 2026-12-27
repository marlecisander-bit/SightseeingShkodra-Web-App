import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { CookieSettingsButton, PublicAnalytics } from '../../src/components/public/analytics.tsx';
import { consentKey } from '../../src/modules/analytics/browser.ts';

test('both analytics choices dismiss the panel and remain editable after navigation', async () => {
  const { window } = new JSDOM('<div id="app"></div>', { url: 'https://example.org/contact' });
  Object.assign(globalThis, { window, self: window, document: window.document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.querySelector('#app'));
  const find = selector => document.querySelector(selector);
  async function render(key, enabled = true) {
    await act(() => root.render(h(PathnameContext.Provider, { value: '/contact' },
      h(PublicAnalytics, { enabled, key }, h('footer', null, h(CookieSettingsButton))))));
    await act(() => new Promise(resolve => setTimeout(resolve, 10)));
  }
  try {
    await render('disabled', false);
    assert.equal(find('aside,button'), null);
    for (const choice of ['granted', 'denied']) {
      localStorage.clear();
      await render(choice);
      assert.ok(find('aside'));
      await act(() => find(choice === 'granted' ? 'aside button' : 'aside button:nth-of-type(2)').click());
      assert.equal(localStorage.getItem(consentKey), choice);
      assert.equal(find('aside'), null);
      await render(choice + '-return');
      assert.equal(find('aside'), null);
      await act(() => find('footer button').click());
      assert.equal(document.activeElement, find('aside'));
      await act(() => find('aside button:last-child').click());
      assert.equal(find('aside'), null);
      assert.equal(localStorage.getItem(consentKey), choice);
    }
  } finally {
    await act(() => root.unmount());
    window.close();
  }
});
