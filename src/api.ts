/*
 * Routes de l'API des salles :
 *   GET    /api/r/:code[?v=n]     lire (réponse courte si la version n'a pas changé)
 *   POST   /api/r/:code           créer (le créateur devient le chef)
 *   PATCH  /api/r/:code           extensions et étape affichée (chef)
 *   PUT    /api/r/:code/p/:id     créer ou modifier un joueur
 *   DELETE /api/r/:code/p/:id     retirer un joueur
 * Identité : en-têtes X-Me (identifiant public) et X-Key (secret de l'appareil).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readJsonBody, sendJson } from './http.ts';
import type { Headers } from './http.ts';
import type { Caller, Outcome, RoomStore } from './room-store.ts';
import { PATTERNS } from './sanitize.ts';

type Route =
  | { kind: 'room'; code: string }
  | { kind: 'player'; code: string; id: string }
  | { kind: 'error'; status: number; error: string };

export function parseRoute(pathname: string): Route {
  const parts = pathname.split('/').filter(Boolean);                  // ['api','r',CODE,('p',ID)]
  const [, scope, code, sub, id] = parts;
  if (scope !== 'r' || code === undefined || parts.length > 5) return { kind: 'error', status: 404, error: 'not_found' };
  if (!PATTERNS.code.test(code)) return { kind: 'error', status: 400, error: 'bad_code' };
  if (parts.length === 3) return { kind: 'room', code };
  if (sub !== 'p' || id === undefined) return { kind: 'error', status: 404, error: 'not_found' };
  if (!PATTERNS.id.test(id)) return { kind: 'error', status: 400, error: 'bad_id' };
  return { kind: 'player', code, id };
}

const callerOf = (req: IncomingMessage): Caller | null => {
  const me = String(req.headers['x-me'] ?? ''), key = String(req.headers['x-key'] ?? '');
  return PATTERNS.id.test(me) && PATTERNS.key.test(key) ? { me, key } : null;
};

const refused = (status: number, error: string): Outcome => ({ status, body: { error } });
const BAD_IDENTITY = refused(400, 'bad_identity');
const BAD_METHOD = refused(405, 'method');

export interface ApiDeps { store: RoomStore; headers: Headers; maxBodyBytes: number }

export async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL, deps: ApiDeps): Promise<void> {
  const out = await route(req, url, deps);
  sendJson(res, out.status, out.body, deps.headers);
  if (out.status === 413) req.destroy();                               // inutile de lire la suite d'un corps trop gros
}

async function route(req: IncomingMessage, url: URL, { store, maxBodyBytes }: ApiDeps): Promise<Outcome> {
  const r = parseRoute(url.pathname);
  if (r.kind === 'error') return refused(r.status, r.error);
  const m = req.method;

  if (r.kind === 'room' && m === 'GET') return store.read(r.code, url.searchParams.get('v'));
  if (r.kind === 'room' && m !== 'POST' && m !== 'PATCH') return BAD_METHOD;
  if (r.kind === 'player' && m !== 'PUT' && m !== 'DELETE') return BAD_METHOD;

  const who = callerOf(req);
  if (!who) return BAD_IDENTITY;
  if (r.kind === 'player' && m === 'DELETE') return store.removePlayer(r.code, r.id, who);

  const body = await readJsonBody(req, maxBodyBytes);
  if (!body.ok) return refused(body.status, body.error);
  if (r.kind === 'player') return store.putPlayer(r.code, r.id, who, body.value);
  return m === 'POST' ? store.create(r.code, who, body.value) : store.update(r.code, who, body.value);
}
