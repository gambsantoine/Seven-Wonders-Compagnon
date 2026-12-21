/* Petits outils HTTP : réponses avec en-têtes de sécurité, lecture d'un corps JSON borné. */
import type { IncomingMessage, ServerResponse } from 'node:http';

export type Headers = Record<string, string>;

export function securityHeaders(csp: string): Headers {
  return {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
}

export interface SendOptions { cache?: string; withoutCsp?: boolean; extra?: Headers }

export function send(res: ServerResponse, status: number, body: string | Buffer, type: string, base: Headers, opts: SendOptions = {}): void {
  const h: Headers = { ...base, ...opts.extra, 'Content-Type': type, 'Cache-Control': opts.cache ?? 'no-store' };
  if (opts.withoutCsp) delete h['Content-Security-Policy'];   // le lecteur PDF du navigateur n'aime pas default-src 'none'
  res.writeHead(status, h);
  res.end(body);
}

export function sendJson(res: ServerResponse, status: number, obj: unknown, base: Headers): void {
  send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8', base);
}

export type BodyResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; status: number; error: string };

/** Lit un objet JSON d'au plus `maxBytes` octets (corps vide = objet vide). */
export function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<BodyResult> {
  return new Promise(resolve => {
    let size = 0, over = false;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      if (over) return;
      size += c.length;
      if (size > maxBytes) { over = true; resolve({ ok: false, status: 413, error: 'too_large' }); }
      else chunks.push(c);
    });
    req.on('end', () => {
      if (over) return;
      try {
        const o: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (o && typeof o === 'object' && !Array.isArray(o)) resolve({ ok: true, value: o as Record<string, unknown> });
        else resolve({ ok: false, status: 400, error: 'bad_json' });
      } catch {
        resolve({ ok: false, status: 400, error: 'bad_json' });
      }
    });
    req.on('error', () => resolve({ ok: false, status: 400, error: 'bad_request' }));
  });
}

/** Redirection permanente (301). */
export function redirect(res: ServerResponse, location: string, base: Headers): void {
  res.writeHead(301, { ...base, Location: location, 'Cache-Control': 'public, max-age=86400' });
  res.end();
}
