/* Assemble le serveur HTTP à partir d'une configuration : rien n'est lu dans l'environnement ici. */
import http from 'node:http';
import type { Server } from 'node:http';
import { handleApi } from './api.ts';
import type { Config } from './config.ts';
import { LIMITS } from './config.ts';
import { redirect, securityHeaders, send, sendJson } from './http.ts';
import { RateLimiter } from './rate-limiter.ts';
import { RoomStore } from './room-store.ts';
import { loadStaticSite, REDIRECTS } from './static-files.ts';

export interface App {
  server: Server;
  store: RoomStore;
  limiter: RateLimiter;
  /** Ménage : salles expirées et compteurs de débit échus. */
  sweep(now?: number): void;
}

export function createApp(config: Config): App {
  const { files, csp } = loadStaticSite(config.publicDir, config.site);
  const headers = securityHeaders(csp);
  const store = new RoomStore({ ttlMs: LIMITS.roomTtlMs, maxRooms: LIMITS.maxRooms, maxPlayers: LIMITS.maxPlayers });
  const limiter = new RateLimiter(LIMITS.ratePerMinute);

  const clientIp = (req: http.IncomingMessage): string => {
    const forwarded = config.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0]!.trim() : '';
    return forwarded || req.socket.remoteAddress || '?';
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname.startsWith('/api/')) {
        // Seule l'API compte : une page charge ~190 images, et toute une table partage souvent la même adresse (wifi).
        if (limiter.exceeded(clientIp(req))) return sendJson(res, 429, { error: 'slow_down' }, headers);
        return await handleApi(req, res, url, { store, headers, maxBodyBytes: LIMITS.maxBodyBytes });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method' }, headers);
      const to = REDIRECTS[url.pathname];
      if (to) return redirect(res, to + url.search, headers);
      const f = files.get(url.pathname);
      if (!f) return send(res, 404, 'Introuvable', 'text/plain; charset=utf-8', headers);
      return send(res, 200, req.method === 'HEAD' ? '' : f.buf, f.type, headers, { cache: f.cache, withoutCsp: f.type === 'application/pdf', ...(f.headers ? { extra: f.headers } : {}) });
    } catch {
      if (!res.headersSent) sendJson(res, 500, { error: 'server' }, headers);
      else res.destroy();
    }
  });
  server.requestTimeout = 10e3;
  server.headersTimeout = 8e3;
  server.keepAliveTimeout = 5e3;
  server.maxHeadersCount = 40;

  return {
    server, store, limiter,
    sweep(now = Date.now()) { store.sweep(now); limiter.sweep(now); },
  };
}
