'use strict';
/* Thème clair / sombre (public/theme.js) dans un faux DOM minimal. */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'public', 'theme.js');

function env({ saved = null, systemDark = false, broken = false, withButton = true, legacyMq = false } = {}) {
  const store = new Map(saved ? [['sw-theme', saved]] : []);
  const attrs = {}, metas = [{ c: '' }, { c: '' }].map(m => ({ setAttribute: (k, v) => { m.c = v; }, get c() { return m.c; } }));
  const btn = withButton ? { hidden: true, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { this.click = f; } } : null;
  const docListeners = {}, mq = { matches: systemDark };
  if (legacyMq) mq.addListener = f => { mq.fire = f; }; else mq.addEventListener = (t, f) => { mq.fire = f; };
  globalThis.window = { matchMedia: () => mq };
  globalThis.localStorage = {
    getItem: k => { if (broken) throw new Error('x'); return store.has(k) ? store.get(k) : null; },
    setItem: (k, v) => { if (broken) throw new Error('x'); store.set(k, v); },
  };
  globalThis.document = {
    documentElement: { setAttribute: (k, v) => { attrs[k] = v; } },
    querySelectorAll: () => metas,
    getElementById: id => (id === 'theme-btn' ? btn : null),
    addEventListener: (t, f) => { docListeners[t] = f; },
  };
  delete require.cache[FILE];
  require(FILE);
  return { attrs, metas, btn, store, mq, ready: () => docListeners.DOMContentLoaded() };
}
afterEach(() => { delete globalThis.window; delete globalThis.document; delete globalThis.localStorage; });

test('suit le thème du système quand rien n\'est choisi', () => {
  assert.equal(env({ systemDark: false }).attrs['data-theme'], 'light');
  const e = env({ systemDark: true });
  assert.equal(e.attrs['data-theme'], 'dark');
  assert.equal(e.metas[0].c, '#0f1520');
});

test('le choix mémorisé l\'emporte sur le système ; valeur inconnue ignorée', () => {
  assert.equal(env({ saved: 'light', systemDark: true }).attrs['data-theme'], 'light');
  assert.equal(env({ saved: 'dark' }).attrs['data-theme'], 'dark');
  assert.equal(env({ saved: 'violet', systemDark: true }).attrs['data-theme'], 'dark');
});

test('le bouton apparaît, bascule et mémorise', () => {
  const e = env({ systemDark: false });
  e.ready();
  assert.equal(e.btn.hidden, false);
  assert.equal(e.btn.attrs['aria-label'], 'Passer en thème sombre');
  e.btn.click();
  assert.equal(e.attrs['data-theme'], 'dark');
  assert.equal(e.store.get('sw-theme'), 'dark');
  assert.equal(e.btn.attrs['aria-label'], 'Passer en thème clair');
  assert.equal(e.metas[1].c, '#0f1520');
  e.btn.click();
  assert.equal(e.attrs['data-theme'], 'light');
  assert.equal(e.metas[0].c, '#e9edf1');
});

test('changement du thème système suivi seulement sans choix manuel', () => {
  const e = env({ systemDark: false });
  e.mq.matches = true; e.mq.fire();
  assert.equal(e.attrs['data-theme'], 'dark');
  const f = env({ saved: 'light', legacyMq: true });
  f.mq.matches = true; f.mq.fire();
  assert.equal(f.attrs['data-theme'], 'light');
});

test('sans bouton ni stockage, rien ne casse', () => {
  const e = env({ withButton: false, broken: true, systemDark: true });
  e.ready();
  assert.equal(e.attrs['data-theme'], 'dark');
  const f = env({ broken: true });
  f.ready(); f.btn.click();                                           // le stockage refuse : le thème change quand même pour la page en cours
  assert.equal(f.attrs['data-theme'], 'dark');
});
