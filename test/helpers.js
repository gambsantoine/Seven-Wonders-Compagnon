'use strict';
/* Outils partagés par les tests : démarrage du serveur sur un port libre et requêtes HTTP. */
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const K1 = 'a'.repeat(24), K2 = 'b'.repeat(24), K3 = 'c'.repeat(24);

async function start(server) {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  async function req(method, url, { me, key, body, raw, headers } = {}) {
    const r = await fetch(base + url, {
      method,
      headers: { 'x-me': me || '', 'x-key': key || '', 'content-type': 'application/json', ...headers },
      body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
    });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    return { s: r.status, j, t, h: r.headers };
  }
  return { base, req };
}

module.exports = { ROOT, K1, K2, K3, start };
