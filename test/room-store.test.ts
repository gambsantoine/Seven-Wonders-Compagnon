/* Règles métier des salles, sans HTTP, avec une horloge contrôlée. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomStore, sameKey, snapshot } from '../src/room-store.ts';
import type { Caller } from '../src/room-store.ts';

const HOUR = 3600e3;
const host: Caller = { me: 'host0001', key: 'a'.repeat(24) };
const ana: Caller = { me: 'ana00001', key: 'b'.repeat(24) };
const bob: Caller = { me: 'bob00001', key: 'c'.repeat(24) };

function setup(maxRooms = 10) {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => { t += ms; } };
  const store = new RoomStore({ ttlMs: 4 * HOUR, maxRooms, maxPlayers: 3 }, clock.now);
  return { store, clock };
}

test('création : chef, extensions nettoyées, doublon refusé', () => {
  const { store } = setup();
  assert.deepEqual(store.create('ROOM1', host, { exp: { cities: true, evil: true } }), { status: 201, body: { ok: true, created: 1_000_000 } });
  const r = store.find('ROOM1')!;
  assert.equal(r.host, 'host0001');
  assert.deepEqual(r.exp, { leaders: false, cities: true, armada: false, edifice: false });
  assert.equal(store.create('ROOM1', ana, {}).status, 409);
});

test('cycle de vie : la salle vit exactement 4 heures', () => {
  const { store, clock } = setup();
  store.create('ROOM1', host, {});
  clock.advance(4 * HOUR - 1);
  assert.equal(store.read('ROOM1', null).status, 200);
  clock.advance(1);
  assert.deepEqual(store.read('ROOM1', null), { status: 404, body: { error: 'no_room' } });
  assert.equal(store.rooms.has('ROOM1'), false, 'oubliée dès la première lecture après expiration');
  assert.equal(store.create('ROOM1', ana, {}).status, 201, 'le code redevient libre');
});

test('toutes les opérations refusent une salle absente ou expirée', () => {
  const { store } = setup();
  assert.equal(store.update('NOPE1', host, {}).status, 404);
  assert.equal(store.putPlayer('NOPE1', 'host0001', host, {}).status, 404);
  assert.equal(store.removePlayer('NOPE1', 'host0001', host).status, 404);
});

test('limite de salles', () => {
  const { store } = setup(2);
  store.create('ROOM1', host, {}); store.create('ROOM2', host, {});
  assert.deepEqual(store.create('ROOM3', host, {}), { status: 503, body: { error: 'busy' } });
});

test('lecture légère : version inchangée = réponse courte', () => {
  const { store } = setup();
  store.create('ROOM1', host, {});
  assert.deepEqual(store.read('ROOM1', '1'), { status: 200, body: { v: 1, same: true } });
  store.update('ROOM1', host, { shown: 2 });
  assert.equal((store.read('ROOM1', '1').body as { v: number }).v, 2);
});

test('joueurs : inscription, propriété, limite', () => {
  const { store } = setup();
  store.create('ROOM1', host, {});
  assert.equal(store.putPlayer('ROOM1', 'ana00001', ana, { name: ' Ana ', v: { mil: '3' }, t: 5 }).status, 200);
  const p = store.find('ROOM1')!.players.get('ana00001')!;
  assert.equal(p.name, 'Ana');
  assert.equal(p.v.mil, '3');
  assert.equal(p.key, ana.key);
  assert.equal(store.putPlayer('ROOM1', 'ana00001', bob, { name: 'Pirate' }).status, 403);
  assert.equal(store.putPlayer('ROOM1', 'ana00001', host, { name: 'Ana (chef)' }).status, 200, 'le chef peut corriger');
  assert.equal(store.putPlayer('ROOM1', 'zzz00001', bob, {}).status, 403, 'id différent de l\'appareil');
  store.putPlayer('ROOM1', 'bob00001', bob, {});
  store.putPlayer('ROOM1', 'host0001', host, {});
  assert.deepEqual(store.putPlayer('ROOM1', 'late0001', { me: 'late0001', key: 'd'.repeat(24) }, {}), { status: 409, body: { error: 'full' } });
});

test('nom ajouté par le chef puis réclamé par un joueur', () => {
  const { store } = setup();
  store.create('ROOM1', host, {});
  assert.equal(store.putPlayer('ROOM1', 'slot0001', ana, { manual: true }).status, 403, 'seul le chef ajoute à la main');
  assert.equal(store.putPlayer('ROOM1', 'slot0001', host, { name: 'Marie', manual: true }).status, 200);
  assert.equal(store.putPlayer('ROOM1', 'slot0001', ana, { name: 'Marie', owner: 'ana00001' }).status, 200);
  const p = store.find('ROOM1')!.players.get('slot0001')!;
  assert.equal(p.owner, 'ana00001');
  assert.equal(p.key, ana.key);
  assert.equal(store.putPlayer('ROOM1', 'slot0001', bob, { owner: 'bob00001' }).status, 403, 'déjà réclamé');
});

test('retrait : soi-même ou le chef ; absent = sans effet', () => {
  const { store } = setup();
  store.create('ROOM1', host, {});
  store.putPlayer('ROOM1', 'ana00001', ana, {});
  store.putPlayer('ROOM1', 'bob00001', bob, {});
  assert.equal(store.removePlayer('ROOM1', 'ana00001', bob).status, 403);
  assert.equal(store.removePlayer('ROOM1', 'ana00001', ana).status, 200);
  assert.equal(store.removePlayer('ROOM1', 'bob00001', host).status, 200);
  const v = store.find('ROOM1')!.v;
  assert.equal(store.removePlayer('ROOM1', 'bob00001', host).status, 200);
  assert.equal(store.find('ROOM1')!.v, v, 'pas de nouvelle version si rien ne change');
});

test('le chef a quitté : un membre reprend la main, pas un inconnu', () => {
  const { store } = setup();
  store.create('ROOM1', host, {});
  store.putPlayer('ROOM1', 'host0001', host, {});                     // le chef est présent tant que son joueur existe
  store.putPlayer('ROOM1', 'ana00001', ana, {});
  assert.equal(store.update('ROOM1', ana, { shown: 1 }).status, 403, 'le chef est encore là');
  store.removePlayer('ROOM1', 'host0001', host);
  assert.equal(store.update('ROOM1', bob, { shown: 1 }).status, 403, 'non membre');
  assert.equal(store.update('ROOM1', ana, { shown: 4, exp: { armada: true } }).status, 200);
  const r = store.find('ROOM1')!;
  assert.equal(r.host, 'ana00001');
  assert.equal(r.shown, 4);
  assert.equal(r.exp.armada, true);
});

test('snapshot : jamais de clé secrète', () => {
  const { store } = setup();
  store.create('ROOM1', host, {});
  store.putPlayer('ROOM1', 'ana00001', ana, { name: 'Ana' });
  const s = JSON.stringify(snapshot(store.find('ROOM1')!));
  assert.ok(!s.includes(host.key) && !s.includes(ana.key));
});

test('ménage : seules les salles expirées partent', () => {
  const { store, clock } = setup();
  store.create('OLD01', host, {});
  clock.advance(3 * HOUR);
  store.create('NEW01', host, {});
  clock.advance(HOUR);
  store.sweep();
  assert.deepEqual([...store.rooms.keys()], ['NEW01']);
});

test('nom de salle : facultatif, nettoyé, modifiable par le chef seulement', () => {
  const { store } = setup();
  store.create('ROOM1', host, { name: '  Soirée   chez <Paul>  ' });
  assert.equal(store.find('ROOM1')!.name, 'Soirée chez Paul');
  store.create('ROOM2', host, {});
  assert.equal(store.find('ROOM2')!.name, '');
  store.create('ROOM3', host, { name: 'x'.repeat(80) });
  assert.equal(store.find('ROOM3')!.name.length, 40);
  store.putPlayer('ROOM1', 'host0001', host, {});
  store.putPlayer('ROOM1', 'ana00001', ana, {});
  assert.equal(store.update('ROOM1', ana, { name: 'Pirate' }).status, 403);
  assert.equal(store.update('ROOM1', host, { name: 'Tournoi' }).status, 200);
  assert.equal((snapshot(store.find('ROOM1')!).room as { name: string }).name, 'Tournoi');
});

test('sameKey : comparaison stricte', () => {
  assert.equal(sameKey('abc', 'abc'), true);
  assert.equal(sameKey('abc', 'abd'), false);
  assert.equal(sameKey('abc', 'abcd'), false);
  assert.equal(sameKey('abc', null), false);
  assert.equal(sameKey(undefined, undefined), false);
});

test('horloge par défaut : Date.now', () => {
  const store = new RoomStore({ ttlMs: HOUR, maxRooms: 1, maxPlayers: 1 });
  const before = Date.now();
  assert.ok((store.create('ROOM1', host, {}).body as { created: number }).created >= before);
});
