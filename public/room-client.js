'use strict';
/* Petit adaptateur : donne à la page la même interface « base partagée » que l'artefact Claude,
   mais en parlant au serveur de salles (server.ts et src/). Aucune dépendance. */
(function () {
  if (window.claude && window.claude.use) return;           // dans l'artefact Claude, la base native est utilisée
  const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const rnd = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(x => ALPHA[x % 36]).join(''); };
  let KEY;                                                     // secret de cet appareil, jamais affiché, jamais partagé
  try { KEY = localStorage.getItem('sw-key'); if (!/^[a-z0-9]{24}$/.test(KEY || '')) { KEY = rnd(24); localStorage.setItem('sw-key', KEY); } } catch (e) { KEY = rnd(24); }
  const me = () => { try { return localStorage.getItem('sw-me') || ''; } catch (e) { return ''; } };
  const err = s => { const e = new Error('http ' + s); e.code = [400, 403, 409, 413].includes(s) ? 'invalid_argument' : [429, 503].includes(s) ? 'quota_exceeded' : 'unavailable'; return e; };

  async function call(method, url, body, who) {
    const r = await fetch(url, { method, cache: 'no-store', headers: { 'content-type': 'application/json', 'x-me': who || me(), 'x-key': KEY }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.status === 404 && method === 'GET') return null;
    if (!r.ok) throw err(r.status);
    return r.json();
  }

  /* Une boucle de consultation par salle, partagée par tous les abonnés (1,5 s en avant-plan, 5 s en arrière-plan). */
  const polls = new Map();
  function watcher(code) {
    let w = polls.get(code);
    if (w) return w;
    w = { code, room: new Set(), players: new Set(), v: 0, fails: 0, timer: 0, busy: false };
    w.poll = async function () {
      if (w.busy) return; w.busy = true;
      try {
        const s = await call('GET', '/api/r/' + code + '?v=' + w.v);
        w.fails = 0;
        if (s === null) { w.v = 0; w.room.forEach(cb => cb({ exists: false, metadata: { fromCache: false }, data: () => undefined })); }
        else if (!s.same) {
          w.v = s.v;
          w.room.forEach(cb => cb({ exists: true, metadata: { fromCache: false }, data: () => s.room }));
          const docs = s.players.map(p => ({ id: p.id, data: () => ({ name: p.name, v: p.v, t: p.t, manual: p.manual, owner: p.owner }) }));
          w.players.forEach(cb => cb({ docs, size: docs.length }));
        }
      } catch (e) {
        if (++w.fails === 3) { const x = new Error('offline'); x.code = 'unavailable'; w.errs.forEach(f => f(x)); }
      } finally { w.busy = false; }
    };
    w.errs = new Set();
    w.loop = function () { clearTimeout(w.timer); w.timer = setTimeout(async () => { await w.poll(); if (w.room.size + w.players.size) w.loop(); }, document.hidden ? 5000 : 1500); };
    polls.set(code, w);
    return w;
  }
  function subscribe(code, kind, cb, onErr) {
    const w = watcher(code); w[kind].add(cb); if (onErr) w.errs.add(onErr);
    w.v = 0; w.poll().then(() => w.loop());
    return () => { w[kind].delete(cb); if (onErr) w.errs.delete(onErr); if (!w.room.size && !w.players.size) { clearTimeout(w.timer); polls.delete(code); } };
  }
  const poke = code => { const w = polls.get(code); if (w) { w.v = 0; w.poll(); } };
  document.addEventListener('visibilitychange', () => polls.forEach(w => { if (!document.hidden) { clearTimeout(w.timer); w.poll().then(() => w.loop()); } }));

  const parse = p => { const a = p.split('/'); return { code: a[1], id: a[3], player: a.length === 4 }; };
  function doc(path) {
    const { code, id, player } = parse(path);
    return {
      async get() { const s = await call('GET', '/api/r/' + code); return s ? { exists: true, data: () => s.room } : { exists: false, data: () => undefined }; },
      async set(d) {
        if (player) { await call('PUT', '/api/r/' + code + '/p/' + id, d); }
        else { await call('POST', '/api/r/' + code, { exp: d.exp, name: d.name }, d.host); }
        poke(code);
      },
      async update(p) { await call('PATCH', '/api/r/' + code, p); poke(code); },
      async delete() { await call('DELETE', '/api/r/' + code + '/p/' + id); poke(code); },
      onSnapshot(cb, onErr) { return subscribe(code, 'room', cb, onErr); },
    };
  }
  function collection(path) {
    const { code } = parse(path);
    return {
      async get() { const s = await call('GET', '/api/r/' + code); const docs = (s ? s.players : []).map(p => ({ id: p.id, data: () => ({ name: p.name, v: p.v, t: p.t, manual: p.manual, owner: p.owner }) })); return { docs, size: docs.length }; },
      onSnapshot(cb, onErr) { return subscribe(code, 'players', cb, onErr); },
    };
  }
  window.SW_DB = { doc, collection };
})();
