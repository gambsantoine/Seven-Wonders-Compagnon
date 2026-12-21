/* API des salles et fichiers statiques, testés par HTTP. Les tests d'un même fichier s'enchaînent dans l'ordre. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { FIELDS } from '../src/fields.ts';
import { LIMITS } from '../src/config.ts';
import type { Room } from '../src/room-store.ts';
import { K1, K2, K3, ROOT, saturate, useApp } from './helpers.ts';
import type { Req } from './helpers.ts';

const score = createRequire(import.meta.url)('../public/score.js');
const ctx = useApp();
const req: Req = (...a) => ctx.req(...a);
const rooms = () => ctx.app.store.rooms;
const room = (code: string): Room => rooms().get(code)!;
const ROOM_TTL = LIMITS.roomTtlMs;

const HAS_PDF = fs.existsSync(path.join(ROOT, 'public', 'pdf'));

test('les champs du serveur sont ceux du calcul (score.js)', () => {
  assert.deepEqual(score.FIELDS.map((f: string[]) => f[0]), [...FIELDS]);
});

test('page servie avec CSP, sans police externe, avec le client de salle', async () => {
  const r = await req('GET', '/');
  assert.equal(r.s, 200);
  const csp = r.h.get('content-security-policy') ?? '';
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self' 'sha256-/);
  assert.match(csp, /manifest-src 'self'/);
  assert.equal(r.h.get('x-content-type-options'), 'nosniff');
  assert.equal(r.h.get('x-frame-options'), 'DENY');
  assert.ok(r.t.includes('/room-client.js'));
  assert.ok(r.t.includes('<script src="score.js">'));
  assert.ok(!/fonts\.googleapis/.test(r.t));
  assert.ok(r.t.includes('const LOCAL=' + HAS_PDF + ';'));
});

test('sans PUBLIC_URL : ni canonical ni sitemap, robots.txt minimal', async () => {
  const r = await req('GET', '/');
  assert.ok(!r.t.includes('rel="canonical"'));
  assert.ok(r.t.includes('content="og-image.png"'));
  assert.equal((await req('GET', '/sitemap.xml')).s, 404);
  const robots = await req('GET', '/robots.txt');
  assert.equal(robots.s, 200);
  assert.match(robots.t, /Disallow: \/api\//);
  assert.ok(!robots.t.includes('Sitemap:'));
});

test('icônes, manifest, thème et calcul servis avec le bon type', async () => {
  const want = {
    '/favicon.svg': 'image/svg+xml', '/favicon.ico': 'image/png', '/icon-192.png': 'image/png', '/icon-512.png': 'image/png',
    '/apple-touch-icon.png': 'image/png', '/og-image.png': 'image/png', '/manifest.webmanifest': 'application/manifest+json',
    '/theme.js': 'text/javascript; charset=utf-8', '/score.js': 'text/javascript; charset=utf-8',
  };
  for (const [u, type] of Object.entries(want)) {
    const r = await req('GET', u);
    assert.equal(r.s, 200, u);
    assert.equal(r.h.get('content-type'), type, u);
  }
  const m = JSON.parse((await req('GET', '/manifest.webmanifest')).t);
  assert.equal(m.name, 'Compagnon 7 Wonders');
  for (const i of m.icons) assert.equal((await req('GET', '/' + i.src)).s, 200, i.src);
});

test('HEAD renvoie les en-têtes sans corps', async () => {
  const r = await req('HEAD', '/');
  assert.equal(r.s, 200);
  assert.equal(r.t, '');
});

test('fichiers hors liste et traversées de chemin refusés', async () => {
  for (const u of ['/server.ts', '/src/app.ts', '/package.json', '/public/package.json', '/test/api.test.ts', '/img/../server.js', '/%2e%2e/server.js', '/img/', '/img/x.png', '/icons/b-wood.png', '/public/index.html', '/..%2fserver.js', '/.env', '/Dockerfile'])
    assert.equal((await req('GET', u)).s, 404, u);
  assert.equal((await req('GET', '/img/b-wood.png')).s, 200);
  assert.equal((await req('GET', '/img/fiches/f-sev-002.webp')).s, 200);
  if (HAS_PDF) {
    assert.equal((await req('GET', '/img/livret/base-1.webp')).s, 200);
    const pdf = await req('GET', '/pdf/livret-leaders.pdf');
    assert.equal(pdf.s, 200);
    assert.equal(pdf.h.get('content-type'), 'application/pdf');
    assert.equal(pdf.h.get('content-security-policy'), null);
  }
  assert.equal((await req('GET', '/pdf/../server.js')).s, 404);
});

/* ---------- Cycle de vie d'une salle ---------- */

test('création de salle : le créateur est chef, doublon refusé', async () => {
  let r = await req('POST', '/api/r/ABCDE', { me: 'host0001', key: K1, body: { exp: { leaders: true, evil: true } } });
  assert.equal(r.s, 201);
  assert.ok(r.j.created <= Date.now());
  r = await req('GET', '/api/r/ABCDE');
  assert.equal(r.j.room.host, 'host0001');
  assert.equal(r.j.room.shown, 0);
  assert.deepEqual(r.j.room.exp, { leaders: true, cities: false, armada: false, edifice: false });
  assert.deepEqual(r.j.players, []);
  assert.equal((await req('POST', '/api/r/ABCDE', { me: 'other001', key: K2, body: {} })).s, 409);
  assert.ok(!JSON.stringify(r.j).includes(K1), 'la clé ne doit jamais sortir');
});

test('création avec extensions absentes ou invalides : tout à false', async () => {
  assert.equal((await req('POST', '/api/r/EXPNO', { me: 'host0001', key: K1, body: { exp: 'nope' } })).s, 201);
  assert.deepEqual((await req('GET', '/api/r/EXPNO')).j.room.exp, { leaders: false, cities: false, armada: false, edifice: false });
});

test('identité invalide ou code invalide refusés', async () => {
  assert.equal((await req('POST', '/api/r/ZZZZZ', { me: 'X', key: K1, body: {} })).s, 400);
  assert.equal((await req('POST', '/api/r/ZZZZZ', { me: 'host0001', key: 'court', body: {} })).s, 400);
  assert.equal((await req('GET', '/api/r/ab')).s, 400);
  assert.equal((await req('GET', '/api/r/abcde')).s, 400);            // minuscules refusées
  assert.equal((await req('GET', '/api/r/NOPE9')).s, 404);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/X', { me: 'host0001', key: K1, body: {} })).s, 400);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/host0001', { me: 'host0001', key: 'court', body: {} })).s, 400);
  assert.equal((await req('PUT', '/api/r/NOPE9/p/host0001', { me: 'host0001', key: K1, body: {} })).s, 404);
});

test('un joueur s\'inscrit lui-même, valeurs nettoyées', async () => {
  const r = await req('PUT', '/api/r/ABCDE/p/host0001', { me: 'host0001', key: K1, body: { name: '<b>Ana\u0007</b>' + 'x'.repeat(50), v: { mil: '5', coins: '12', adj: '-3', wonder: '<script>', guild: '99999', evil: '1', civil: 7 }, t: 5 } });
  assert.equal(r.s, 200);
  const p = (await req('GET', '/api/r/ABCDE')).j.players[0];
  assert.ok(p.name.length <= 24 && !/[<>\u0007]/.test(p.name));
  assert.equal(p.v.mil, '5'); assert.equal(p.v.adj, '-3'); assert.equal(p.v.wonder, ''); assert.equal(p.v.guild, ''); assert.equal(p.v.civil, '7');
  assert.ok(!('evil' in p.v));
  assert.deepEqual(Object.keys(p.v), FIELDS);
  assert.equal(p.t, 5);
});

test('horodatage : futur borné, invalide remplacé par maintenant, nom vide accepté', async () => {
  await req('PUT', '/api/r/ABCDE/p/host0001', { me: 'host0001', key: K1, body: { name: null, v: null, t: Date.now() + 10 * 3600e3 } });
  let p = (await req('GET', '/api/r/ABCDE')).j.players[0];
  assert.ok(p.t <= Date.now() + 60000);
  assert.equal(p.name, '');
  const before = Date.now();
  await req('PUT', '/api/r/ABCDE/p/host0001', { me: 'host0001', key: K1, body: { name: 'Ana', v: { mil: '5' }, t: 'hier' } });
  p = (await req('GET', '/api/r/ABCDE')).j.players[0];
  assert.ok(p.t >= before);
  assert.equal(p.name, 'Ana');
});

test('on ne peut pas écrire à la place de quelqu\'un d\'autre', async () => {
  assert.equal((await req('PUT', '/api/r/ABCDE/p/host0001', { me: 'other001', key: K2, body: { name: 'pirate', v: {} } })).s, 403);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/host0001', { me: 'host0001', key: K2, body: { name: 'pirate', v: {} } })).s, 403);   // bonne identité, mauvaise clé
  assert.equal((await req('PUT', '/api/r/ABCDE/p/victim001', { me: 'other001', key: K2, body: { name: 'x', v: {} } })).s, 403);       // id ≠ identité
  assert.equal((await req('DELETE', '/api/r/ABCDE/p/host0001', { me: 'other001', key: K2 })).s, 403);
});

test('le chef ajoute des joueurs à la main, pas les autres', async () => {
  assert.equal((await req('PUT', '/api/r/ABCDE/p/mslot0001', { me: 'other001', key: K2, body: { name: 'Faux', manual: true, v: {} } })).s, 403);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/mslot0001', { me: 'host0001', key: K1, body: { name: 'Marie', manual: true, v: { mil: '3' } } })).s, 200);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/mslot0002', { me: 'host0001', key: K1, body: { name: 'Paul', manual: true, v: {} } })).s, 200);
  const pl = (await req('GET', '/api/r/ABCDE')).j.players;
  assert.equal(pl.find((p: any) => p.id === 'mslot0001').manual, true);
  assert.equal(pl.find((p: any) => p.id === 'mslot0001').owner, '');
});

test('le chef modifie un joueur ajouté à la main', async () => {
  assert.equal((await req('PUT', '/api/r/ABCDE/p/mslot0001', { me: 'host0001', key: K1, body: { name: 'Marie', v: { mil: '8' } } })).s, 200);
  assert.equal((await req('GET', '/api/r/ABCDE')).j.players.find((p: any) => p.id === 'mslot0001').v.mil, '8');
});

test('un joueur choisit un nom libre, puis il est le seul (avec le chef) à pouvoir l\'écrire', async () => {
  assert.equal((await req('PUT', '/api/r/ABCDE/p/mslot0001', { me: 'other001', key: K2, body: { name: 'Marie', v: {}, owner: 'other001', manual: true } })).s, 200);
  const p = (await req('GET', '/api/r/ABCDE')).j.players.find((x: any) => x.id === 'mslot0001');
  assert.equal(p.owner, 'other001');
  assert.equal((await req('PUT', '/api/r/ABCDE/p/mslot0001', { me: 'third001', key: K3, body: { name: 'Vol', v: {}, owner: 'third001', manual: true } })).s, 403);   // déjà pris
  assert.equal((await req('PUT', '/api/r/ABCDE/p/mslot0001', { me: 'other001', key: K2, body: { name: 'Marie', v: { civil: '4' } } })).s, 200);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/mslot0001', { me: 'host0001', key: K1, body: { name: 'Marie', v: { civil: '5' } } })).s, 200);   // le chef garde la main
});

test('limite de 7 joueurs', async () => {
  for (let i = 0; i < 4; i++) assert.equal((await req('PUT', '/api/r/ABCDE/p/fill000' + i, { me: 'fill000' + i, key: K3, body: { name: 'f' + i, v: {} } })).s, 200);
  assert.equal((await req('GET', '/api/r/ABCDE')).j.players.length, 7);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/late0001', { me: 'late0001', key: K3, body: { name: 'late', v: {} } })).s, 409);
});

test('extensions et étape affichée : chef seulement, bornées', async () => {
  assert.equal((await req('PATCH', '/api/r/ABCDE', { me: 'other001', key: K2, body: { shown: 3 } })).s, 403);
  assert.equal((await req('PATCH', '/api/r/ABCDE', { me: 'host0001', key: K1, body: { shown: 3, exp: { armada: true } } })).s, 200);
  const r = (await req('GET', '/api/r/ABCDE')).j.room;
  assert.equal(r.shown, 3); assert.equal(r.exp.armada, true); assert.equal(r.exp.leaders, false);
  await req('PATCH', '/api/r/ABCDE', { me: 'host0001', key: K1, body: { shown: 99999 } });
  assert.equal((await req('GET', '/api/r/ABCDE')).j.room.shown, 30);
  await req('PATCH', '/api/r/ABCDE', { me: 'host0001', key: K1, body: { shown: -4 } });
  assert.equal((await req('GET', '/api/r/ABCDE')).j.room.shown, 0);
  await req('PATCH', '/api/r/ABCDE', { me: 'host0001', key: K1, body: { shown: 'abc' } });
  assert.equal((await req('GET', '/api/r/ABCDE')).j.room.shown, 0);
  assert.equal((await req('PATCH', '/api/r/NOPE9', { me: 'host0001', key: K1, body: {} })).s, 404);
});

test('interrogation légère : même version = réponse courte, chaque écriture incrémente', async () => {
  const v = (await req('GET', '/api/r/ABCDE')).j.v;
  assert.deepEqual((await req('GET', '/api/r/ABCDE?v=' + v)).j, { v, same: true });
  await req('PATCH', '/api/r/ABCDE', { me: 'host0001', key: K1, body: { shown: 1 } });
  const after = (await req('GET', '/api/r/ABCDE?v=' + v)).j;
  assert.equal(after.v, v + 1);
  assert.ok(after.players);
});

test('le chef retire un joueur ; retirer un absent est sans effet', async () => {
  assert.equal((await req('DELETE', '/api/r/ABCDE/p/fill0000', { me: 'host0001', key: K1 })).s, 200);
  assert.equal((await req('GET', '/api/r/ABCDE')).j.players.some((p: any) => p.id === 'fill0000'), false);
  assert.equal((await req('DELETE', '/api/r/ABCDE/p/fill0000', { me: 'host0001', key: K1 })).s, 200);
});

test('un joueur peut se retirer lui-même', async () => {
  assert.equal((await req('DELETE', '/api/r/ABCDE/p/fill0001', { me: 'fill0001', key: K3 })).s, 200);
  assert.equal((await req('GET', '/api/r/ABCDE')).j.players.some((p: any) => p.id === 'fill0001'), false);
});

test('le chef quitte : un membre reprend la main, un inconnu non', async () => {
  assert.equal((await req('DELETE', '/api/r/ABCDE/p/host0001', { me: 'host0001', key: K1 })).s, 200);
  assert.equal((await req('PATCH', '/api/r/ABCDE', { me: 'stranger1', key: K3, body: { shown: 2 } })).s, 403);
  assert.equal((await req('PATCH', '/api/r/ABCDE', { me: 'fill0002', key: K3, body: { shown: 2 } })).s, 200);
  const room = (await req('GET', '/api/r/ABCDE')).j.room;
  assert.equal(room.host, 'fill0002');
  assert.equal(room.shown, 2);
  assert.equal((await req('PATCH', '/api/r/ABCDE', { me: 'host0001', key: K1, body: { shown: 1 } })).s, 403);   // l'ancien chef n'est plus chef
});

test('corps trop gros, JSON invalide, mauvaises méthodes et routes', async () => {
  assert.equal((await req('PUT', '/api/r/ABCDE/p/fill0002', { me: 'fill0002', key: K3, raw: '{"name":"' + 'a'.repeat(6000) + '"}' })).s, 413);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/fill0002', { me: 'fill0002', key: K3, raw: '{pas du json' })).s, 400);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/fill0002', { me: 'fill0002', key: K3, raw: '[1,2]' })).s, 400);
  assert.equal((await req('PUT', '/api/r/ABCDE/p/fill0002', { me: 'fill0002', key: K3, raw: '' })).s, 200);   // corps vide = objet vide
  assert.equal((await req('POST', '/')).s, 405);
  assert.equal((await req('GET', '/api/autre')).s, 404);
  assert.equal((await req('GET', '/api/r')).s, 404);
  assert.equal((await req('GET', '/api/r/ABCDE/x/fill0002')).s, 404);
  assert.equal((await req('GET', '/api/r/ABCDE/p/bad!')).s, 400);
  assert.equal((await req('GET', '/api/r/ABCDE/p/fill0002', { me: 'fill0002', key: K3 })).s, 405);
  assert.equal((await req('DELETE', '/api/r/ABCDE', { me: 'fill0002', key: K3 })).s, 405);
  assert.equal((await req('PATCH', '/api/r/ABCDE', { me: 'fill0002', key: K3, raw: '{x' })).s, 400);
  assert.equal((await req('POST', '/api/r/NEWRM', { me: 'host0001', key: K1, raw: '{x' })).s, 400);
});

test('une salle disparaît après 4 heures', async () => {
  assert.equal(ROOM_TTL, 4 * 3600e3);
  room('ABCDE').created = Date.now() - ROOM_TTL + 60e3;            // encore 1 minute
  assert.equal((await req('GET', '/api/r/ABCDE')).s, 200);
  room('ABCDE').created = Date.now() - ROOM_TTL - 1000;
  assert.equal((await req('GET', '/api/r/ABCDE')).s, 404);
  assert.equal(rooms().has('ABCDE'), false);
  assert.equal((await req('POST', '/api/r/ABCDE', { me: 'new00001', key: K2, body: {} })).s, 201);   // le code redevient libre
});

test('une salle expirée refuse aussi les écritures', async () => {
  room('ABCDE').created = Date.now() - ROOM_TTL - 1000;
  assert.equal((await req('PUT', '/api/r/ABCDE/p/new00001', { me: 'new00001', key: K2, body: { name: 'x', v: {} } })).s, 404);
  assert.equal((await req('PATCH', '/api/r/ABCDE', { me: 'new00001', key: K2, body: { shown: 1 } })).s, 404);
});

test('ménage périodique : salles expirées et compteurs échus supprimés', () => {
  const now = Date.now();
  const hits = ctx.app.limiter.hits;
  rooms().set('OLD01', { created: now - ROOM_TTL - 1, players: new Map() } as Room);
  rooms().set('NEW01', { created: now, players: new Map() } as Room);
  hits.set('1.2.3.4', { n: 5, reset: now - 1 });
  hits.set('5.6.7.8', { n: 5, reset: now + 60e3 });
  ctx.app.sweep(now);
  assert.equal(rooms().has('OLD01'), false);
  assert.equal(rooms().has('NEW01'), true);
  assert.equal(hits.has('1.2.3.4'), false);
  assert.equal(hits.has('5.6.7.8'), true);
  rooms().delete('NEW01'); hits.delete('5.6.7.8');
  ctx.app.sweep();                                                      // sans argument : maintenant
});

test('limite de salles', async () => {
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let created = 0, busy = false;
  for (let i = 0; i < 400 && !busy; i++) {
    const code = alpha.charAt(i % 24) + alpha.charAt((i / 24 | 0) % 24) + 'XYZ' + (i % 10);
    const r = await req('POST', '/api/r/' + code, { me: 'many0001', key: K1, body: {} });
    if (r.s === 503) busy = true; else if (r.s === 201) created++;
  }
  assert.ok(busy && created <= 300);
});

test('limite de débit : 429 au-delà de 600 requêtes d\'API par minute', async () => {
  saturate(ctx.app);
  const r = await req('GET', '/api/r/NOPE9');
  assert.equal(r.s, 429);
  assert.equal(r.j.error, 'slow_down');
  ctx.app.limiter.hits.clear();
  assert.equal((await req('GET', '/api/r/NOPE9')).s, 404);
});

test('les fichiers statiques ne comptent pas dans la limite (une table partage souvent la même adresse)', async () => {
  saturate(ctx.app);
  for (const u of ['/', '/effect', '/img/b-wood.png', '/score.js']) assert.equal((await req('GET', u)).s, 200, u);
  ctx.app.limiter.hits.clear();
});

test('chaque vue a sa page : bon titre, bonne description, bonne vue visible', async () => {
  const want: Record<string, [string, string]> = {
    '/': ['Règles de 7 Wonders', 'v-extensions'],
    '/effect': ['Symboles de 7 Wonders', 'v-icones'],
    '/calcule?room=ABCDE': ['Calcul des scores', 'v-calcul'],
    '/salle?room=ABCDE': ['Affichage de la salle', 'v-calcul'],
  };
  const titles = new Set<string>(), descs = new Set<string>();
  for (const [u, [title, view]] of Object.entries(want)) {
    const r = await req('GET', u);
    assert.equal(r.s, 200, u);
    const t = /<title>([^<]+)<\/title>/.exec(r.t)![1]!, d = /<meta name="description" content="([^"]+)">/.exec(r.t)![1]!;
    assert.ok(t.startsWith(title), u + ' : ' + t);
    assert.ok(t.length <= 60, u + ' : titre de 60 caractères au plus');
    assert.ok(d.length >= 70 && d.length <= 160, u + ' : description de 70 à 160 caractères');
    titles.add(t); descs.add(d);
    const shown = [...r.t.matchAll(/<section id="(v-[a-z]+)" data-view>/g)].map(m => m[1]);
    assert.deepEqual(shown, [view], u + ' : une seule vue visible sans JS');
  }
  assert.equal(titles.size, 4, 'titres tous différents');
  assert.equal(descs.size, 4, 'descriptions toutes différentes');
  assert.equal((await req('GET', '/calcule/')).s, 404, 'pas de variante avec / final (chemins relatifs cassés)');
  assert.equal((await req('GET', '/effects')).s, 404);
});

test('/salle n\'est jamais indexé, les autres vues si', async () => {
  const tv = await req('GET', '/salle?room=ABCDE');
  assert.equal(tv.h.get('x-robots-tag'), 'noindex, nofollow');
  assert.match(tv.t, /<meta name="robots" content="noindex,nofollow">/);
  const calc = await req('GET', '/calcule');
  assert.equal(calc.h.get('x-robots-tag'), null);
  assert.match(calc.t, /<meta name="robots" content="index,follow">/);
});

test('anciennes adresses : redirection 301 en gardant la requête', async () => {
  const r = await fetch(ctx.base + '/calculateur?room=ABCDE', { redirect: 'manual' });
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), '/calcule?room=ABCDE');
  const i = await fetch(ctx.base + '/index.html', { redirect: 'manual' });
  assert.equal(i.status, 301);
  assert.equal(i.headers.get('location'), '/');
});

test('titres des vues fournis à la page (onglets)', async () => {
  const r = await req('GET', '/');
  const t = JSON.parse(/<script type="application\/json" id="seo-titles">([^<]+)<\/script>/.exec(r.t)![1]!);
  assert.deepEqual(Object.keys(t).sort(), ['calcul', 'extensions', 'icones']);
});

test('liens de la page : onglets en vraies adresses, lien de salle en ?room=', async () => {
  const r = await req('GET', '/');
  assert.ok(r.t.includes('<a href="/effect" data-tab="icones">'));
  assert.ok(r.t.includes('<a href="/calcule" data-tab="calcul">'));
  assert.ok(r.t.includes("'/calcule?room='"));
  assert.ok(r.t.includes("u.get('room')||u.get('salle')"), 'les anciens liens ?salle= marchent encore');
});
