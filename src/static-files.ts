/*
 * Fichiers statiques : liste fermée, chargée une fois au démarrage (aucun accès disque à la demande).
 * La page est préparée ici : polices externes retirées, URL SEO absolues, CSP calculée sur les scripts inline.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StaticFile { buf: Buffer; type: string; cache: string }
export interface StaticSite { files: Map<string, StaticFile>; csp: string }

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};
const NO_CACHE = 'no-cache', ONE_DAY = 'public, max-age=86400', ONE_HOUR = 'public, max-age=3600';

/** Fichiers à la racine de public/ (hors page) ; absents = ignorés. */
const ROOT_FILES = ['room-client.js', 'theme.js', 'score.js', 'favicon.svg', 'icon-192.png', 'icon-512.png',
  'apple-touch-icon.png', 'og-image.png', 'manifest.webmanifest'];
/** Sous-dossiers d'images et de PDF ; les dossiers facultatifs (livrets, PDF) peuvent manquer. */
const ASSET_DIRS = ['icons', 'icons/fiches', 'icons/livret', 'pdf'];
const ASSET_NAME = /^[A-Za-z0-9_-]+\.(png|webp|pdf)$/;

const typeOf = (file: string): string => TYPES[path.extname(file)] ?? 'application/octet-stream';
const sha256 = (s: string): string => `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`;

/** Prépare index.html et renvoie la page et la CSP qui autorise exactement ses scripts inline. */
function preparePage(publicDir: string, site: string): { html: string; csp: string } {
  let html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  html = html.replace(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\s*/g, '');            // aucune ressource externe
  if (fs.existsSync(path.join(publicDir, 'pdf'))) html = html.replace('const LOCAL=false;', 'const LOCAL=true;');   // livrets et PDF locaux
  if (site) {                                                                                  // SEO : URL absolues
    html = html.replace('content="og-image.png"', `content="${site}/og-image.png"`)
      .replace('</head>', `<link rel="canonical" href="${site}/">\n<meta property="og:url" content="${site}/">\n</head>`);
  }
  const hashes: string[] = [];
  html = html.replace(/<script>([\s\S]*?)<\/script>/g, (whole: string, code: string) => {
    hashes.push(sha256(code));
    return '<script src="/room-client.js"></script>' + whole;                                  // le client de salle passe avant
  });
  const csp = [
    "default-src 'none'", `script-src 'self' ${hashes.join(' ')}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
    "manifest-src 'self'", "connect-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; ');
  return { html, csp };
}

function robots(site: string): string {
  return 'User-agent: *\nAllow: /\nDisallow: /api/\n' + (site ? `Sitemap: ${site}/sitemap.xml\n` : '');
}

function sitemap(site: string): string {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    + `<url><loc>${site}/</loc><changefreq>monthly</changefreq></url></urlset>\n`;
}

export function loadStaticSite(publicDir: string, site: string): StaticSite {
  const files = new Map<string, StaticFile>();
  const add = (url: string, buf: Buffer, type: string, cache: string): void => { files.set(url, { buf, type, cache }); };

  const { html, csp } = preparePage(publicDir, site);
  const page = Buffer.from(html);
  add('/', page, TYPES['.html']!, NO_CACHE);
  add('/index.html', page, TYPES['.html']!, NO_CACHE);

  for (const f of ROOT_FILES) {
    const fp = path.join(publicDir, f);
    if (fs.existsSync(fp)) add('/' + f, fs.readFileSync(fp), typeOf(f), f.endsWith('.js') ? NO_CACHE : ONE_DAY);
  }
  const icon = files.get('/icon-192.png');
  if (icon) add('/favicon.ico', icon.buf, icon.type, ONE_DAY);
  add('/robots.txt', Buffer.from(robots(site)), TYPES['.txt']!, ONE_HOUR);
  if (site) add('/sitemap.xml', Buffer.from(sitemap(site)), TYPES['.xml']!, ONE_HOUR);

  for (const sub of ASSET_DIRS) {
    const dir = path.join(publicDir, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (ASSET_NAME.test(f)) add(`/${sub}/${f}`, fs.readFileSync(path.join(dir, f)), typeOf(f), ONE_DAY);
    }
  }
  return { files, csp };
}
