/*
 * Fichiers statiques : liste fermée, chargée une fois au démarrage (aucun accès disque à la demande).
 * La page est préparée ici : polices externes retirées, URL SEO absolues, CSP calculée sur les scripts inline.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StaticFile { buf: Buffer; type: string; cache: string; headers?: Record<string, string> }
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
/** Une seule application, une vue par adresse : chaque vue a son titre, sa description et sa règle d'indexation. */
type Tab = 'extensions' | 'icones' | 'calcul';
interface View { tab: Tab; title: string; description: string; index: boolean }
export const VIEWS: Record<string, View> = {
  '/': {
    tab: 'extensions', index: true,
    title: 'Règles de 7 Wonders et extensions | Compagnon 7 Wonders',
    description: 'Règles de 7 Wonders (2e édition) résumées : mise en place, déroulement et score du jeu de base, de Leaders, Cities, Armada et Edifice.',
  },
  '/effect': {
    tab: 'icones', index: true,
    title: 'Symboles de 7 Wonders expliqués | Compagnon 7 Wonders',
    description: 'Dictionnaire illustré des symboles et icônes des cartes 7 Wonders : ressources, science, commerce, Leaders, Cities, Armada et Edifice.',
  },
  '/calcule': {
    tab: 'calcul', index: true,
    title: 'Calcul des scores de 7 Wonders | Compagnon 7 Wonders',
    description: 'Calculez les scores de fin de partie de 7 Wonders : science et jokers, extensions, salle en ligne où chaque joueur saisit sa fiche.',
  },
  '/salle': {                    // affichage d'une salle en lecture seule (écran partagé) : éphémère, jamais indexé
    tab: 'calcul', index: false,
    title: 'Affichage de la salle | Compagnon 7 Wonders',
    description: 'Grille de calcul d’une salle en cours, en lecture seule, pour un écran partagé.',
  },
};
/** Anciennes adresses ou alias : redirection permanente vers l'adresse canonique (la requête est conservée). */
export const REDIRECTS: Record<string, string> = { '/index.html': '/', '/calculateur': '/calcule' };
const INDEXED = Object.entries(VIEWS).filter(([, v]) => v.index).map(([u]) => u);

/** Sous-dossiers d'images et de PDF ; les dossiers facultatifs (livrets, PDF) peuvent manquer. */
/* Pas « icons/ » : Apache (Plesk) réserve /icons/ pour ses propres icônes et ne transmet pas ces adresses à Node. */
const ASSET_DIRS = ['img', 'img/fiches', 'img/livret', 'pdf'];
const ASSET_NAME = /^[A-Za-z0-9_-]+\.(png|webp|pdf)$/;

const typeOf = (file: string): string => TYPES[path.extname(file)] ?? 'application/octet-stream';
const sha256 = (s: string): string => `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`;

/** Prépare index.html (sans URL canonique) et renvoie la page et la CSP qui autorise exactement ses scripts inline. */
function preparePage(publicDir: string, site: string): { html: string; csp: string } {
  let html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  html = html.replace(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\s*/g, '');            // aucune ressource externe
  if (fs.existsSync(path.join(publicDir, 'pdf'))) html = html.replace('const LOCAL=false;', 'const LOCAL=true;');   // livrets et PDF locaux
  if (site) html = html.replace('content="og-image.png"', `content="${site}/og-image.png"`);   // SEO : image absolue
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

const escAttr = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Titres des vues, lus par la page pour mettre à jour document.title quand on change d'onglet. */
function titlesJson(): string {
  const t: Partial<Record<Tab, string>> = {};
  for (const v of Object.values(VIEWS)) if (v.index) t[v.tab] = v.title;
  return `<script type="application/json" id="seo-titles">${JSON.stringify(t).replace(/</g, '\\u003c')}</script>`;
}

/** Page pour une adresse : titre, description, vue visible d'emblée, URL canonique, indexation. */
function pageFor(html: string, site: string, url: string, v: View): string {
  let out = html
    .replace(/<title>[^<]*<\/title>/, `<title>${escAttr(v.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${escAttr(v.description)}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${escAttr(v.title)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${escAttr(v.description)}`)
    .replace(/<section id="v-([a-z]+)" data-view( hidden)?>/g, (_m: string, id: string) =>
      `<section id="v-${id}" data-view${id === v.tab ? '' : ' hidden'}>`);       // la bonne vue, sans attendre le JS
  if (!v.index) out = out.replace(/(<meta name="robots" content=")[^"]*/, '$1noindex,nofollow');
  const head = [titlesJson()];
  if (site && v.index) head.push(`<link rel="canonical" href="${site}${url}">`, `<meta property="og:url" content="${site}${url}">`);
  return out.replace('</head>', head.join('\n') + '\n</head>');
}

function sitemap(site: string): string {
  const urls = INDEXED.map(u => `<url><loc>${site}${u}</loc><changefreq>monthly</changefreq></url>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`;
}

export function loadStaticSite(publicDir: string, site: string): StaticSite {
  const files = new Map<string, StaticFile>();
  const add = (url: string, buf: Buffer, type: string, cache: string): void => { files.set(url, { buf, type, cache }); };

  const { html, csp } = preparePage(publicDir, site);
  for (const [url, v] of Object.entries(VIEWS)) {
    add(url, Buffer.from(pageFor(html, site, url, v)), TYPES['.html']!, NO_CACHE);
    if (!v.index) files.get(url)!.headers = { 'X-Robots-Tag': 'noindex, nofollow' };
  }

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
