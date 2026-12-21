/* Mode production : URL publique (SEO) et reverse proxy (vraie adresse du visiteur). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './helpers.ts';

const ctx = useApp({ site: 'https://7w.exemple.fr', trustProxy: true });

test('canonical, og:url et og:image absolues', async () => {
  const r = await ctx.req('GET', '/');
  assert.ok(r.t.includes('<link rel="canonical" href="https://7w.exemple.fr/">'));
  assert.ok(r.t.includes('<meta property="og:url" content="https://7w.exemple.fr/">'));
  assert.ok(r.t.includes('content="https://7w.exemple.fr/og-image.png"'));
  assert.ok(!r.t.includes('content="og-image.png"'));
});

test('balises SEO de base présentes', async () => {
  const r = await ctx.req('GET', '/');
  assert.match(r.t, /<html lang="fr">/);
  assert.match(r.t, /<title>[^<]{20,70}<\/title>/);
  const d = /<meta name="description" content="([^"]+)">/.exec(r.t);
  assert.ok(d?.[1] && d[1].length >= 70 && d[1].length <= 200, 'description de 70 à 200 caractères');
  assert.match(r.t, /<link rel="manifest" href="manifest.webmanifest">/);
  assert.match(r.t, /<link rel="icon" href="favicon.svg"/);
  const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(r.t);
  const data = JSON.parse(ld![1]!);
  assert.equal(data['@type'], 'WebApplication');
  assert.equal(data.about.author.name, 'Antoine Bauza');
});

test('crédits des créateurs dans le footer', async () => {
  const r = await ctx.req('GET', '/');
  const foot = /<footer[\s\S]*?<\/footer>/.exec(r.t)![0];
  for (const n of ['Antoine Bauza', 'Miguel Coimbra', 'Repos Production']) assert.ok(foot.includes(n), n);
});

test('robots.txt annonce le sitemap, sitemap.xml liste la page', async () => {
  const robots = await ctx.req('GET', '/robots.txt');
  assert.match(robots.t, /Sitemap: https:\/\/7w\.exemple\.fr\/sitemap\.xml/);
  const sm = await ctx.req('GET', '/sitemap.xml');
  assert.equal(sm.s, 200);
  assert.equal(sm.h.get('content-type'), 'application/xml; charset=utf-8');
  assert.match(sm.t, /<loc>https:\/\/7w\.exemple\.fr\/<\/loc>/);
  assert.match(sm.t, /<loc>https:\/\/7w\.exemple\.fr\/effect<\/loc>/);
  assert.match(sm.t, /<loc>https:\/\/7w\.exemple\.fr\/calcule<\/loc>/);
  assert.ok(!sm.t.includes('calculateur'), 'alias non indexé');
});

test('chaque vue a sa propre URL canonique ; /calculateur pointe vers /calcule', async () => {
  const canon = async (u: string) => /<link rel="canonical" href="([^"]+)">/.exec((await ctx.req('GET', u)).t)?.[1];
  assert.equal(await canon('/'), 'https://7w.exemple.fr/');
  assert.equal(await canon('/effect'), 'https://7w.exemple.fr/effect');
  assert.equal(await canon('/calcule'), 'https://7w.exemple.fr/calcule');
  assert.equal(await canon('/calculateur'), 'https://7w.exemple.fr/calcule');
  assert.equal(await canon('/index.html'), 'https://7w.exemple.fr/');
});

test('derrière un proxy, la limite de débit suit X-Forwarded-For', async () => {
  ctx.app.limiter.hits.set('203.0.113.9', { n: 600, reset: Date.now() + 60e3 });
  assert.equal((await ctx.req('GET', '/', { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } })).s, 429);
  assert.equal((await ctx.req('GET', '/', { headers: { 'x-forwarded-for': '198.51.100.7' } })).s, 200);
  assert.equal((await ctx.req('GET', '/')).s, 200);                   // sans en-tête : adresse du socket
});
