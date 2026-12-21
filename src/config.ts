/* Configuration lue une seule fois depuis l'environnement, puis passée explicitement (testable sans variables globales). */
import path from 'node:path';

export interface Config {
  port: number;
  host: string;
  /** Derrière un reverse proxy : l'adresse du visiteur est lue dans X-Forwarded-For. */
  trustProxy: boolean;
  /** URL publique sans « / » final (canonical, og:url, sitemap) ; '' si inconnue ou invalide. */
  site: string;
  publicDir: string;
}

export const LIMITS = {
  roomTtlMs: 4 * 3600e3,       // durée de vie maximale d'une salle
  maxRooms: 300,
  maxPlayers: 7,
  maxBodyBytes: 4096,
  ratePerMinute: 600,
  sweepEveryMs: 5 * 60e3,
} as const;

const SITE_RE = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i;
export const DEFAULT_PUBLIC_DIR = path.join(import.meta.dirname, '..', 'public');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const site = env.PUBLIC_URL ?? '';
  return {
    port: Number(env.PORT) || 3000,
    host: env.HOST || '127.0.0.1',
    trustProxy: env.TRUST_PROXY === '1',
    site: SITE_RE.test(site) ? site : '',
    publicDir: DEFAULT_PUBLIC_DIR,
  };
}
