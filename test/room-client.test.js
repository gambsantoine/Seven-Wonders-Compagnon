'use strict';
/* Client de salle (public/room-client.js) branché sur le vrai serveur, dans un faux navigateur minimal. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { start } = require('./helpers');
const { server, rooms, hits } = require('../server.js');

const FILE = path.join(__dirname, '..', 'public', 'room-client.js');
const realFetch = globalThis.fetch;
let base;

function storage(init = {}, broken = false) {
  const m = new Map(Object.entries(init));
  return {
    getItem: k => { if (broken) throw new Error('bloqué'); return m.has(k) ? m.get(k) : null; },
    setItem: (k, v) => { if (broken) throw new Error('bloqué'); m.set(k, String(v)); },
    map: m,
  };
}
/* Charge une copie neuve du client avec un faux window/document/localStorage. */
function load({ ls = storage(), win = {}, fetchImpl } = {}) {
  const listeners = {};
  globalThis.window = win;
  globalThis.localStorage = ls;
  globalThis.document = { hidden: false, addEventListener: (t, f) => { listeners[t] = f; } };
  globalThis.fetch = fetchImpl || ((u, o) => realFetch(base + u, o));
  delete require.cache[FILE];
  require(FILE);
  return { db: win.SW_DB, ls, listeners };
}
const wait = (cond, ms = 4000) => new Promise((res, rej) => {
  const t0 = Date.now();
  (function loop() { if (cond()) return res(); if (Date.now() - t0 > ms) return rej(new Error('délai dépassé')); setTimeout(loop, 20); })();
});

before(async () => { ({ base } = await start(server)); });
after(() => { server.close(); globalThis.fetch = realFetch; delete globalThis.window; delete globalThis.document; delete globalThis.localStorage; });

test('dans l\'artefact Claude, le client ne s\'installe pas', () => {
  const { db } = load({ win: { claude: { use: () => {} } } });
  assert.equal(db, undefined);
});

test('clé d\'appareil : créée une fois, réutilisée, jamais invalide', () => {
  const ls = storage();
  load({ ls });
  const k = ls.map.get('sw-key');
  assert.match(k, /^[a-z0-9]{24}$/);
  load({ ls });
  assert.equal(ls.map.get('sw-key'), k);
  const bad = storage({ 'sw-key': 'TROP-COURT' });
  load({ ls: bad });
  assert.match(bad.map.get('sw-key'), /^[a-z0-9]{24}$/);
});

test('sans localStorage (navigation privée) le client fonctionne quand même', async () => {
  const { db } = load({ ls: storage({}, true) });
  assert.equal(typeof db.doc, 'function');
  assert.equal((await db.doc('rooms/NOPE1').get()).exists, false);   // identité vide, lecture seule possible
});

test('cycle complet d\'une salle : création, joueur, mise à jour, lecture, retrait', async () => {
  const { db } = load({ ls: storage({ 'sw-me': 'cli00001' }) });
  await db.doc('rooms/CLI01').set({ host: 'cli00001', exp: { leaders: true } });
  const room = await db.doc('rooms/CLI01').get();
  assert.equal(room.exists, true);
  assert.equal(room.data().host, 'cli00001');
  assert.equal(room.data().exp.leaders, true);

  await db.doc('rooms/CLI01/players/cli00001').set({ name: 'Ana', v: { mil: '4' }, t: 1 });
  await db.doc('rooms/CLI01').update({ shown: 2 });
  let col = await db.collection('rooms/CLI01/players').get();
  assert.equal(col.size, 1);
  assert.deepEqual(col.docs[0].data(), { name: 'Ana', v: col.docs[0].data().v, t: 1, manual: false, owner: '' });
  assert.equal(col.docs[0].data().v.mil, '4');
  assert.equal((await db.doc('rooms/CLI01').get()).data().shown, 2);

  await db.doc('rooms/CLI01/players/cli00001').delete();
  col = await db.collection('rooms/CLI01/players').get();
  assert.equal(col.size, 0);
  assert.deepEqual((await db.collection('rooms/NOPE2/players').get()).docs, []);
});

test('erreurs HTTP traduites en codes compris par la page', async () => {
  const { db } = load({ ls: storage({ 'sw-me': 'cli00002' }) });
  await assert.rejects(db.doc('rooms/CLI01').update({ shown: 1 }), e => e.code === 'invalid_argument');           // 403 : pas chef
  await assert.rejects(db.doc('rooms/CLI01').set({ host: 'cli00002' }), e => e.code === 'invalid_argument');      // 409 : existe déjà
  for (const ip of ['127.0.0.1', '::ffff:127.0.0.1', '::1']) hits.set(ip, { n: 600, reset: Date.now() + 60e3 });
  await assert.rejects(db.doc('rooms/CLI01').update({ shown: 1 }), e => e.code === 'quota_exceeded');            // 429
  hits.clear();
  const down = load({ ls: storage({ 'sw-me': 'cli00002' }), fetchImpl: async () => new Response('{}', { status: 500 }) });
  await assert.rejects(down.db.doc('rooms/CLI01').update({ shown: 1 }), e => e.code === 'unavailable' && e.message === 'http 500');
});

test('abonnements : la page reçoit salle et joueurs, puis seulement les changements', async () => {
  const { db, listeners } = load({ ls: storage({ 'sw-me': 'cli00003' }) });
  await db.doc('rooms/SUB01').set({ host: 'cli00003', exp: {} });
  const roomSnaps = [], playerSnaps = [];
  const offRoom = db.doc('rooms/SUB01').onSnapshot(s => roomSnaps.push(s));
  const offPlayers = db.collection('rooms/SUB01/players').onSnapshot(s => playerSnaps.push(s));
  await wait(() => roomSnaps.length >= 1 && playerSnaps.length >= 1);
  assert.equal(roomSnaps[0].exists, true);
  assert.equal(roomSnaps[0].data().host, 'cli00003');
  assert.equal(roomSnaps[0].metadata.fromCache, false);

  const n = playerSnaps.length;
  await db.doc('rooms/SUB01/players/cli00003').set({ name: 'Zoé', v: {}, t: 2 });   // poke immédiat
  await wait(() => playerSnaps.length > n && playerSnaps.at(-1).size === 1);
  assert.equal(playerSnaps.at(-1).docs[0].data().name, 'Zoé');

  document.hidden = true; listeners.visibilitychange();                            // onglet masqué : rien à faire
  document.hidden = false; listeners.visibilitychange();                           // retour : relecture immédiate
  await new Promise(r => setTimeout(r, 100));

  rooms.delete('SUB01');                                                           // salle disparue (expirée)
  db.doc('rooms/SUB01').get();
  await wait(() => roomSnaps.at(-1).exists === false, 5000);
  assert.equal(roomSnaps.at(-1).data(), undefined);
  offRoom(); offPlayers();
});

test('connexion perdue : erreur « unavailable » après 3 échecs', async () => {
  let fail = false;
  const { db } = load({ ls: storage({ 'sw-me': 'cli00004' }), fetchImpl: (u, o) => fail ? Promise.reject(new Error('réseau')) : realFetch(base + u, o) });
  await db.doc('rooms/OFF01').set({ host: 'cli00004', exp: {} });
  let err = null;
  fail = true;
  const off = db.doc('rooms/OFF01').onSnapshot(() => {}, e => { err = e; });
  await wait(() => err, 8000);
  assert.equal(err.code, 'unavailable');
  assert.equal(err.message, 'offline');
  off();
});

test('se désabonner d\'une partie garde la boucle pour l\'autre', async () => {
  const { db } = load({ ls: storage({ 'sw-me': 'cli00005' }) });
  await db.doc('rooms/UNS01').set({ host: 'cli00005', exp: {} });
  const a = [], b = [];
  const offA = db.doc('rooms/UNS01').onSnapshot(s => a.push(s));
  const offB = db.collection('rooms/UNS01/players').onSnapshot(s => b.push(s));
  await wait(() => a.length && b.length);
  offA();
  const n = b.length;
  await db.doc('rooms/UNS01/players/cli00005').set({ name: 'x', v: {}, t: 1 });
  await wait(() => b.length > n);
  offB();
});
