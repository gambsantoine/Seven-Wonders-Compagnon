'use strict';
/* Mode production : PUBLIC_URL (SEO) et TRUST_PROXY (vraie IP derrière Traefik). Process séparé : variables lues au chargement. */
process.env.PUBLIC_URL = 'https://7w.exemple.fr';
process.env.TRUST_PROXY = '1';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');
const { server, hits, SITE } = require('../server.js');

let req;
before(async () => { ({ req } = await start(server)); });
after(() => server.close());

test('PUBLIC_URL valide est retenue', () => assert.equal(SITE, 'https://7w.exemple.fr'));

test('canonical, og:url et og:image absolues', async () => {
  const r = await req('GET', '/');
  assert.ok(r.t.includes('<link rel="canonical" href="https://7w.exemple.fr/">'));
  assert.ok(r.t.includes('<meta property="og:url" content="https://7w.exemple.fr/">'));
  assert.ok(r.t.includes('content="https://7w.exemple.fr/og-image.png"'));
  assert.ok(!r.t.includes('content="og-image.png"'));
});

test('balises SEO de base présentes', async () => {
  const r = await req('GET', '/');
  assert.match(r.t, /<html lang="fr">/);
  assert.match(r.t, /<title>[^<]{20,70}<\/title>/);
  const d = /<meta name="description" content="([^"]+)">/.exec(r.t);
  assert.ok(d && d[1].length >= 70 && d[1].length <= 200, 'description de 70 à 200 caractères');
  assert.match(r.t, /<link rel="manifest" href="manifest.webmanifest">/);
  assert.match(r.t, /<link rel="icon" href="favicon.svg"/);
  const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(r.t);
  const data = JSON.parse(ld[1]);
  assert.equal(data['@type'], 'WebApplication');
  assert.equal(data.about.author.name, 'Antoine Bauza');
});

test('crédits des créateurs dans le footer', async () => {
  const r = await req('GET', '/');
  const foot = /<footer[\s\S]*?<\/footer>/.exec(r.t)[0];
  for (const n of ['Antoine Bauza', 'Miguel Coimbra', 'Repos Production']) assert.ok(foot.includes(n), n);
});

test('robots.txt annonce le sitemap, sitemap.xml liste la page', async () => {
  const robots = await req('GET', '/robots.txt');
  assert.match(robots.t, /Sitemap: https:\/\/7w\.exemple\.fr\/sitemap\.xml/);
  const sm = await req('GET', '/sitemap.xml');
  assert.equal(sm.s, 200);
  assert.equal(sm.h.get('content-type'), 'application/xml; charset=utf-8');
  assert.match(sm.t, /<loc>https:\/\/7w\.exemple\.fr\/<\/loc>/);
});

test('derrière un proxy, la limite de débit suit X-Forwarded-For', async () => {
  hits.set('203.0.113.9', { n: 600, reset: Date.now() + 60e3 });
  assert.equal((await req('GET', '/', { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } })).s, 429);
  assert.equal((await req('GET', '/', { headers: { 'x-forwarded-for': '198.51.100.7' } })).s, 200);
  assert.equal((await req('GET', '/')).s, 200);                       // sans en-tête : adresse du socket
});
