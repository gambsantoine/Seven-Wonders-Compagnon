/* Petites briques : nettoyage des entrées, limite de débit, routes de l'API. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanExpansions, cleanName, cleanNumber, cleanShown, cleanTime, cleanValues } from '../src/sanitize.ts';
import { RateLimiter } from '../src/rate-limiter.ts';
import { parseRoute } from '../src/api.ts';
import { FIELDS } from '../src/fields.ts';

test('cleanName', () => {
  assert.equal(cleanName('  <b>Ana</b>\u0007 '), 'bAna/b');
  assert.equal(cleanName(null), '');
  assert.equal(cleanName(42), '42');
  assert.equal(cleanName('x'.repeat(40)).length, 24);
});

test('cleanNumber : 1 à 4 chiffres, signe accepté', () => {
  assert.deepEqual(['5', '-12', '9999', 7, '12345', '1.5', 'abc', '', null, {}].map(cleanNumber), ['5', '-12', '9999', '7', '', '', '', '', '', '']);
});

test('cleanValues : tous les champs connus, rien d\'autre', () => {
  const v = cleanValues({ mil: '3', evil: '1' });
  assert.deepEqual(Object.keys(v), [...FIELDS]);
  assert.equal(v.mil, '3');
  assert.equal(cleanValues('nope').coins, '');
});

test('cleanTime : borné, invalide = maintenant', () => {
  assert.equal(cleanTime(5, 1000), 5);
  assert.equal(cleanTime(-5, 1000), 0);
  assert.equal(cleanTime(1e12, 1000), 61000);
  assert.equal(cleanTime('hier', 1000), 1000);
});

test('cleanExpansions et cleanShown', () => {
  assert.deepEqual(cleanExpansions({ leaders: true, cities: 'true' }), { leaders: true, cities: false, armada: false, edifice: false });
  assert.deepEqual([3, -1, 99, 'x', 2.7].map(cleanShown), [3, 0, 30, 0, 2]);
});

test('RateLimiter : fenêtre fixe, ménage', () => {
  const l = new RateLimiter(2, 1000);
  assert.equal(l.exceeded('ip', 0), false);
  assert.equal(l.exceeded('ip', 10), false);
  assert.equal(l.exceeded('ip', 20), true);
  assert.equal(l.exceeded('ip', 1001), false, 'nouvelle fenêtre');
  l.sweep(5000);
  assert.equal(l.hits.size, 0);
  assert.equal(new RateLimiter(1).windowMs, 60e3);
  const d = new RateLimiter(1);
  d.exceeded('x'); d.sweep();
  assert.equal(d.hits.size, 1, 'fenêtre en cours conservée');
});

test('parseRoute', () => {
  assert.deepEqual(parseRoute('/api/r/ABCDE'), { kind: 'room', code: 'ABCDE' });
  assert.deepEqual(parseRoute('/api/r/ABCDE/p/ana00001'), { kind: 'player', code: 'ABCDE', id: 'ana00001' });
  assert.deepEqual(parseRoute('/api/x/ABCDE'), { kind: 'error', status: 404, error: 'not_found' });
  assert.deepEqual(parseRoute('/api/r'), { kind: 'error', status: 404, error: 'not_found' });
  assert.deepEqual(parseRoute('/api/r/ab'), { kind: 'error', status: 400, error: 'bad_code' });
  assert.deepEqual(parseRoute('/api/r/ABCDE/q/ana00001'), { kind: 'error', status: 404, error: 'not_found' });
  assert.deepEqual(parseRoute('/api/r/ABCDE/p'), { kind: 'error', status: 404, error: 'not_found' });
  assert.deepEqual(parseRoute('/api/r/ABCDE/p/A!'), { kind: 'error', status: 400, error: 'bad_id' });
  assert.deepEqual(parseRoute('/api/r/ABCDE/p/ana00001/x'), { kind: 'error', status: 404, error: 'not_found' });
});
