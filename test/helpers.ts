/* Outils partagés : application de test sur un port libre, requêtes HTTP, identités factices. */
import { after, before } from 'node:test';
import path from 'node:path';
import { createApp } from '../src/app.ts';
import type { App } from '../src/app.ts';
import { DEFAULT_PUBLIC_DIR } from '../src/config.ts';
import type { Config } from '../src/config.ts';

export const ROOT = path.join(import.meta.dirname, '..');
export const K1 = 'a'.repeat(24), K2 = 'b'.repeat(24), K3 = 'c'.repeat(24);

export function testConfig(over: Partial<Config> = {}): Config {
  return { port: 0, host: '127.0.0.1', trustProxy: false, site: '', publicDir: DEFAULT_PUBLIC_DIR, ...over };
}

export interface Reply { s: number; j: any; t: string; h: globalThis.Headers }
export interface ReqOptions { me?: string; key?: string; body?: unknown; raw?: string; headers?: Record<string, string> }
export type Req = (method: string, url: string, opts?: ReqOptions) => Promise<Reply>;

export function makeReq(base: string): Req {
  return async (method, url, { me, key, body, raw, headers } = {}) => {
    const init: RequestInit = { method, headers: { 'x-me': me ?? '', 'x-key': key ?? '', 'content-type': 'application/json', ...headers } };
    const payload = raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body);
    if (payload !== undefined) init.body = payload;
    const r = await fetch(base + url, init);
    const t = await r.text();
    let j: any = null;
    try { j = JSON.parse(t); } catch { /* pas du JSON */ }
    return { s: r.status, j, t, h: r.headers };
  };
}

/** Démarre une application pour la durée du fichier de test. */
export function useApp(over: Partial<Config> = {}) {
  const ctx = {} as { app: App; base: string; req: Req };
  before(async () => {
    ctx.app = createApp(testConfig(over));
    await new Promise<void>(r => ctx.app.server.listen(0, '127.0.0.1', r));
    const addr = ctx.app.server.address();
    ctx.base = 'http://127.0.0.1:' + (typeof addr === 'object' && addr ? addr.port : 0);
    ctx.req = makeReq(ctx.base);
  });
  after(() => { ctx.app.server.close(); });
  return ctx;
}

/** Sature la limite de débit pour les adresses locales. */
export function saturate(app: App): void {
  for (const ip of ['127.0.0.1', '::ffff:127.0.0.1', '::1']) app.limiter.hits.set(ip, { n: app.limiter.limit, reset: Date.now() + 60e3 });
}
