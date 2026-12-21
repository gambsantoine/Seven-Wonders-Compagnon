/* Nettoyage des entrées venant du réseau : tout ce qui n'est pas attendu est ramené à une valeur sûre. */
import { EXPANSIONS, FIELDS } from './fields.ts';
import type { Expansions, Values } from './fields.ts';

const asRecord = (o: unknown): Record<string, unknown> => (o && typeof o === 'object' ? o as Record<string, unknown> : {});

/** Pseudo : sans caractères de contrôle ni chevrons, 24 caractères au plus. */
export const cleanName = (s: unknown): string =>
  String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 24);

/** Nom de salle (facultatif) : mêmes règles que le pseudo, 40 caractères au plus. */
export const cleanRoomName = (s: unknown): string =>
  String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);

/** Entier de 1 à 4 chiffres (signe accepté), en texte ; sinon ''. */
export const cleanNumber = (s: unknown): string =>
  (typeof s === 'string' || typeof s === 'number') && /^-?\d{1,4}$/.test(String(s)) ? String(s) : '';

/** Uniquement les champs connus, chacun nettoyé. */
export function cleanValues(o: unknown): Values {
  const src = asRecord(o);
  return Object.fromEntries(FIELDS.map(k => [k, cleanNumber(src[k])])) as Values;
}

/** Horodatage client : borné entre 0 et maintenant + 1 min ; invalide = maintenant. */
export function cleanTime(n: unknown, now: number): number {
  const x = Math.trunc(Number(n));
  return Number.isFinite(x) ? Math.min(Math.max(x, 0), now + 60e3) : now;
}

/** Extensions : seul `true` active ; les clés inconnues sont ignorées. */
export function cleanExpansions(o: unknown): Expansions {
  const src = asRecord(o);
  return Object.fromEntries(EXPANSIONS.map(k => [k, src[k] === true])) as Expansions;
}

/** Étape affichée du calcul : entier entre 0 et 30. */
export function cleanShown(n: unknown): number {
  const x = Math.trunc(Number(n));
  return Number.isFinite(x) ? Math.min(Math.max(x, 0), 30) : 0;
}

export const PATTERNS = {
  code: /^[A-Z0-9]{4,6}$/,
  id: /^[a-z0-9]{6,16}$/,
  key: /^[a-z0-9]{16,64}$/,
} as const;
