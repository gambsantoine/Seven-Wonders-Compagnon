/* Thème clair / sombre (public/theme.js, script classique du navigateur) dans un faux DOM minimal. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const FILE = require.resolve('../public/theme.js');
const G = globalThis as any;

interface EnvOptions { saved?: string | null; systemDark?: boolean; broken?: boolean; withButton?: boolean; legacyMq?: boolean }

function env({ saved = null, systemDark = false, broken = false, withButton = true, legacyMq = false }: EnvOptions = {}) {
  const store = new Map<string, string>(saved ? [['sw-theme', saved]] : []);
  const attrs: Record<string, string> = {};
  const metas = [{ c: '' }, { c: '' }].map(m => ({ setAttribute: (_k: string, v: string) => { m.c = v; }, get c() { return m.c; } }));
  type Btn = { hidden: boolean; attrs: Record<string, string>; click: () => void; setAttribute(k: string, v: string): void; addEventListener(t: string, f: () => void): void };
  const btn: Btn | null = withButton ? {
    hidden: true, attrs: {}, click: () => {},
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(_t, f) { this.click = f; },
  } : null;
  const docListeners: Record<string, () => void> = {};
  const mq: { matches: boolean; fire: () => void; addListener?: (f: () => void) => void; addEventListener?: (t: string, f: () => void) => void } = { matches: systemDark, fire: () => {} };
  if (legacyMq) mq.addListener = f => { mq.fire = f; }; else mq.addEventListener = (_t, f) => { mq.fire = f; };
  G.window = { matchMedia: () => mq };
  G.localStorage = {
    getItem: (k: string) => { if (broken) throw new Error('x'); return store.has(k) ? store.get(k) : null; },
    setItem: (k: string, v: string) => { if (broken) throw new Error('x'); store.set(k, v); },
  };
  G.document = {
    documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v; } },
    querySelectorAll: () => metas,
    getElementById: (id: string) => (id === 'theme-btn' ? btn : null),
    addEventListener: (t: string, f: () => void) => { docListeners[t] = f; },
  };
  delete require.cache[FILE];
  require(FILE);
  return { attrs, metas, btn: btn!, store, mq, ready: () => docListeners.DOMContentLoaded!() };
}
afterEach(() => { delete G.window; delete G.document; delete G.localStorage; });

test('suit le thème du système quand rien n\'est choisi', () => {
  assert.equal(env({ systemDark: false }).attrs['data-theme'], 'light');
  const e = env({ systemDark: true });
  assert.equal(e.attrs['data-theme'], 'dark');
  assert.equal(e.metas[0]!.c, '#0f1520');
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
  assert.equal(e.metas[1]!.c, '#0f1520');
  e.btn.click();
  assert.equal(e.attrs['data-theme'], 'light');
  assert.equal(e.metas[0]!.c, '#e9edf1');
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
