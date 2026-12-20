'use strict';
/*
 * Compagnon 7 Wonders : serveur de salles, volontairement minuscule.
 * - Aucune dépendance (modules Node intégrés uniquement), aucun compte, aucun mot de passe.
 * - Tout vit en mémoire : redémarrer le serveur efface tout. Rien n'est écrit sur le disque.
 * - Une salle vit au maximum 4 heures après sa création, puis disparaît.
 * - Seuls les fichiers de ./public listés au démarrage sont servis (pas d'accès au disque à la demande).
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';          // mettre 0.0.0.0 pour écouter partout
const TRUST_PROXY = process.env.TRUST_PROXY === '1';   // 1 derrière un reverse proxy (lit X-Forwarded-For)
const SITE = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(process.env.PUBLIC_URL || '') ? process.env.PUBLIC_URL : '';   // URL publique (SEO : canonical, sitemap)
const ROOM_TTL = 4 * 3600e3;                           // durée de vie maximale d'une salle
const MAX_ROOMS = 300, MAX_PLAYERS = 7, MAX_BODY = 4096, RATE_PER_MIN = 600;

/* Champs du calcul : doit rester identique à FIELDS de public/index.html (vérifié par test.js). */
const FIELDS = ['mil', 'coins', 'wonder', 'civil', 'commerce', 'guild', 'compass', 'tablet', 'gear', 'wild', 'sciplus',
  'leaders', 'cities', 'debt', 'fleet', 'naval', 'island', 'edifice', 'adj'];
const EXT = ['leaders', 'cities', 'armada', 'edifice'];

/* ---------- Fichiers statiques : liste fermée, chargée une fois ---------- */
const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };
const files = new Map();
function addFile(url, buf, type, cache) { files.set(url, { buf, type, cache }); }
function loadStatic() {
  let html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
  html = html.replace(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\s*/g, '');   // aucune ressource externe
  if (fs.existsSync(path.join(PUB, 'pdf'))) html = html.replace('const LOCAL=false;', 'const LOCAL=true;');      // version serveur : livrets et PDF locaux
  if (SITE) {                                                                  // SEO : URL absolues si l'adresse publique est connue
    html = html.replace('content="og-image.png"', 'content="' + SITE + '/og-image.png"')
      .replace('</head>', '<link rel="canonical" href="' + SITE + '/">\n<meta property="og:url" content="' + SITE + '/">\n</head>');
  }
  const hashes = [];
  html = html.replace(/<script>([\s\S]*?)<\/script>/g, (m, code) => {
    hashes.push("'sha256-" + crypto.createHash('sha256').update(code).digest('base64') + "'");
    return '<script src="/room-client.js"></script>' + m;
  });
  const csp = ["default-src 'none'", "script-src 'self' " + hashes.join(' '), "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:", "manifest-src 'self'", "connect-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"].join('; ');
  const page = Buffer.from(html);
  addFile('/', page, TYPES['.html'], 'no-cache'); addFile('/index.html', page, TYPES['.html'], 'no-cache');
  addFile('/room-client.js', fs.readFileSync(path.join(PUB, 'room-client.js')), TYPES['.js'], 'no-cache');
  for (const f of ['theme.js', 'score.js', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'og-image.png', 'manifest.webmanifest']) {
    const fp = path.join(PUB, f);
    if (fs.existsSync(fp)) addFile('/' + f, fs.readFileSync(fp), TYPES[path.extname(f)], f.endsWith('.js') ? 'no-cache' : 'public, max-age=86400');
  }
  if (files.has('/icon-192.png')) addFile('/favicon.ico', files.get('/icon-192.png').buf, 'image/png', 'public, max-age=86400');
  addFile('/robots.txt', Buffer.from('User-agent: *\nAllow: /\nDisallow: /api/\n' + (SITE ? 'Sitemap: ' + SITE + '/sitemap.xml\n' : '')), TYPES['.txt'], 'public, max-age=3600');
  if (SITE) addFile('/sitemap.xml', Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' + SITE + '/</loc><changefreq>monthly</changefreq></url></urlset>\n'), TYPES['.xml'], 'public, max-age=3600');
  for (const sub of ['icons', 'icons/fiches', 'icons/livret', 'pdf']) {            // listes fermées, une seule fois
    const dir = path.join(PUB, sub);
    if (!fs.existsSync(dir)) continue;   // dossiers facultatifs (livrets, PDF) : absents du dépôt public
    for (const f of fs.readdirSync(dir)) {
      const m = /^[A-Za-z0-9_-]+\.(png|webp|pdf)$/.exec(f);
      if (m) addFile('/' + sub + '/' + f, fs.readFileSync(path.join(dir, f)), TYPES['.' + m[1]], 'public, max-age=86400');
    }
  }
  return csp;
}
const CSP = loadStatic();
const SEC = {
  'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

/* ---------- Salles en mémoire ---------- */
const rooms = new Map();
const clean = {
  name: s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 24),
  num: s => (typeof s === 'string' || typeof s === 'number') && /^-?\d{1,4}$/.test(String(s)) ? String(s) : '',
  v(o) { const r = {}; o = o && typeof o === 'object' ? o : {}; for (const k of FIELDS) r[k] = clean.num(o[k]); return r; },
  t(n) { n = Math.trunc(Number(n)); const now = Date.now(); return Number.isFinite(n) ? Math.min(Math.max(n, 0), now + 60000) : now; },
  exp(o) { const r = {}; o = o && typeof o === 'object' ? o : {}; for (const k of EXT) r[k] = o[k] === true; return r; },
  shown: n => { n = Math.trunc(Number(n)); return Number.isFinite(n) ? Math.min(Math.max(n, 0), 30) : 0; },
};
const RE = { code: /^[A-Z0-9]{4,6}$/, id: /^[a-z0-9]{6,16}$/, key: /^[a-z0-9]{16,64}$/ };
const sameKey = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const alive = r => r && Date.now() < r.created + ROOM_TTL;
const snapshot = r => ({
  v: r.v,
  room: { host: r.host, exp: r.exp, shown: r.shown, created: r.created },
  players: [...r.players].map(([id, p]) => ({ id, name: p.name, v: p.v, t: p.t, manual: p.manual, owner: p.owner })),
});
const isHost = (r, me, key) => me === r.host && sameKey(key, r.hostKey);
const isMember = (r, me, key) => r.players.has(me) && sameKey(key, r.players.get(me).key);

/* ---------- Réponses ---------- */
function send(res, code, body, type, cache, noCsp) {
  const h = { ...SEC, 'Content-Type': type, 'Cache-Control': cache || 'no-store' };
  if (noCsp) delete h['Content-Security-Policy'];            // le lecteur PDF du navigateur n'aime pas default-src 'none'
  res.writeHead(code, h);
  res.end(body);
}
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), 'application/json; charset=utf-8');
const fail = (res, code, error) => json(res, code, { error });

function readJson(req, res) {
  return new Promise(resolve => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { fail(res, 413, 'too_large'); req.destroy(); resolve(null); } else chunks.push(c); });
    req.on('end', () => { if (size > MAX_BODY) return; try { const o = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); resolve(o && typeof o === 'object' && !Array.isArray(o) ? o : (fail(res, 400, 'bad_json'), null)); } catch { fail(res, 400, 'bad_json'); resolve(null); } });
    req.on('error', () => resolve(null));
  });
}

/* ---------- Limite de débit par adresse ---------- */
const hits = new Map();
function limited(ip) {
  const now = Date.now(); let h = hits.get(ip);
  if (!h || now > h.reset) { h = { n: 0, reset: now + 60000 }; hits.set(ip, h); }
  return ++h.n > RATE_PER_MIN;
}
const clientIp = req => (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';

/* ---------- API ---------- */
async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean);              // ['api','r',CODE,('p',ID)]
  if (parts[1] !== 'r' || parts.length < 3 || parts.length > 5) return fail(res, 404, 'not_found');
  const code = parts[2], me = String(req.headers['x-me'] || ''), key = String(req.headers['x-key'] || '');
  if (!RE.code.test(code)) return fail(res, 400, 'bad_code');
  const m = req.method;

  if (parts.length === 3) {
    if (m === 'GET') {
      const r = rooms.get(code); if (!alive(r)) { rooms.delete(code); return fail(res, 404, 'no_room'); }
      if (url.searchParams.get('v') === String(r.v)) return json(res, 200, { v: r.v, same: true });
      return json(res, 200, snapshot(r));
    }
    if (!RE.id.test(me) || !RE.key.test(key)) return fail(res, 400, 'bad_identity');
    if (m === 'POST') {                                                 // création : le créateur devient le chef
      const old = rooms.get(code); if (old && alive(old)) return fail(res, 409, 'exists');
      if (rooms.size >= MAX_ROOMS) return fail(res, 503, 'busy');
      const b = await readJson(req, res); if (!b) return;
      const r = { v: 1, host: me, hostKey: key, exp: clean.exp(b.exp), shown: 0, created: Date.now(), players: new Map() };
      rooms.set(code, r); return json(res, 201, { ok: true, created: r.created });
    }
    if (m === 'PATCH') {                                                // extensions et étape affichée : chef seulement
      const r = rooms.get(code); if (!alive(r)) return fail(res, 404, 'no_room');
      const b = await readJson(req, res); if (!b) return;
      const hostGone = !r.players.has(r.host);
      if (isHost(r, me, key)) { /* chef */ }
      else if (hostGone && isMember(r, me, key)) { r.host = me; r.hostKey = key; }   // le chef a quitté : relais par un membre
      else return fail(res, 403, 'not_host');
      if (b.exp !== undefined) r.exp = clean.exp(b.exp);
      if (b.shown !== undefined) r.shown = clean.shown(b.shown);
      r.v++; return json(res, 200, { ok: true });
    }
    return fail(res, 405, 'method');
  }

  if (parts[3] !== 'p' || parts.length !== 5) return fail(res, 404, 'not_found');
  const id = parts[4]; if (!RE.id.test(id)) return fail(res, 400, 'bad_id');
  const r = rooms.get(code); if (!alive(r)) return fail(res, 404, 'no_room');
  if (!RE.id.test(me) || !RE.key.test(key)) return fail(res, 400, 'bad_identity');
  const host = isHost(r, me, key), cur = r.players.get(id);

  if (m === 'DELETE') {
    if (!cur) return json(res, 200, { ok: true });
    if (!(host || sameKey(key, cur.key))) return fail(res, 403, 'forbidden');
    r.players.delete(id); r.v++; return json(res, 200, { ok: true });
  }
  if (m === 'PUT') {
    const b = await readJson(req, res); if (!b) return;
    const name = clean.name(b.name), v = clean.v(b.v), t = clean.t(b.t);
    if (!cur) {
      if (r.players.size >= MAX_PLAYERS) return fail(res, 409, 'full');
      if (b.manual === true) {                                          // joueur ajouté à la main : chef seulement
        if (!host) return fail(res, 403, 'forbidden');
        r.players.set(id, { name, v, t, manual: true, owner: '', key: null });
      } else {                                                          // joueur qui s'inscrit lui-même : id = son identifiant
        if (id !== me) return fail(res, 403, 'forbidden');
        r.players.set(id, { name, v, t, manual: false, owner: '', key });
      }
    } else if (cur.manual && !cur.key && b.owner === me && !host) {     // un joueur choisit un nom laissé libre par le chef
      Object.assign(cur, { name, v, t, owner: me, key });
    } else if (host || sameKey(key, cur.key)) {                         // propriétaire ou chef
      Object.assign(cur, { name, v, t });
    } else return fail(res, 403, 'forbidden');
    r.v++; return json(res, 200, { ok: true });
  }
  return fail(res, 405, 'method');
}

/* ---------- Serveur ---------- */
const server = http.createServer(async (req, res) => {
  try {
    if (limited(clientIp(req))) return fail(res, 429, 'slow_down');
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'method');
    const f = files.get(url.pathname);
    if (!f) return send(res, 404, 'Introuvable', 'text/plain; charset=utf-8');
    return send(res, 200, req.method === 'HEAD' ? '' : f.buf, f.type, f.cache, f.type === 'application/pdf');
  } catch (e) {
    if (!res.headersSent) fail(res, 500, 'server');
    else res.destroy();
  }
});
server.requestTimeout = 10000; server.headersTimeout = 8000; server.keepAliveTimeout = 5000; server.maxHeadersCount = 40;

/* Ménage périodique : salles expirées (4 h) et compteurs de débit échus. */
function sweep(now = Date.now()) {
  for (const [c, r] of rooms) if (now >= r.created + ROOM_TTL) rooms.delete(c);
  for (const [ip, h] of hits) if (now > h.reset) hits.delete(ip);
}
setInterval(sweep, 5 * 60e3).unref();

if (require.main === module) server.listen(PORT, HOST, () => console.log('Compagnon 7 Wonders sur http://' + HOST + ':' + PORT));
module.exports = { server, FIELDS, rooms, hits, sweep, ROOM_TTL, SITE };
