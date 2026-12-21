/* Lecture de la configuration depuis l'environnement. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PUBLIC_DIR, LIMITS, loadConfig } from '../src/config.ts';

test('valeurs par défaut sûres : écoute locale, pas de proxy, pas d\'URL publique', () => {
  assert.deepEqual(loadConfig({}), { port: 3000, host: '127.0.0.1', trustProxy: false, site: '', publicDir: DEFAULT_PUBLIC_DIR });
});

test('variables reconnues', () => {
  const c = loadConfig({ PORT: '8080', HOST: '0.0.0.0', TRUST_PROXY: '1', PUBLIC_URL: 'https://7w.exemple.fr:8443' });
  assert.equal(c.port, 8080);
  assert.equal(c.host, '0.0.0.0');
  assert.equal(c.trustProxy, true);
  assert.equal(c.site, 'https://7w.exemple.fr:8443');
});

test('valeurs invalides ignorées', () => {
  assert.equal(loadConfig({ PORT: 'abc' }).port, 3000);
  assert.equal(loadConfig({ TRUST_PROXY: 'true' }).trustProxy, false);
  for (const bad of ['javascript:alert(1)', 'https://7w.exemple.fr/', 'https://x.fr/"><script>', 'ftp://x.fr', 'x.fr'])
    assert.equal(loadConfig({ PUBLIC_URL: bad }).site, '', bad);
});

test('sans argument : lit process.env', () => {
  assert.equal(typeof loadConfig().port, 'number');
});

test('une salle vit 4 heures', () => assert.equal(LIMITS.roomTtlMs, 4 * 3600e3));
