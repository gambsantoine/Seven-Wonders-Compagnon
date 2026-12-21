/*
 * Règles métier des salles, sans HTTP : chaque opération renvoie un statut et un corps.
 * - Le créateur est le chef ; s'il quitte la salle, le premier membre qui agit reprend la main.
 * - Chacun n'écrit que sur son propre joueur (clé secrète de l'appareil), sauf le chef.
 * - Une salle vit au plus `ttlMs` après sa création.
 */
import crypto from 'node:crypto';
import type { Expansions, Values } from './fields.ts';
import { cleanExpansions, cleanName, cleanRoomName, cleanShown, cleanTime, cleanValues } from './sanitize.ts';

export interface Player {
  name: string;
  v: Values;
  t: number;
  manual: boolean;             // ajouté à la main par le chef
  owner: string;               // identifiant de l'appareil qui a réclamé un joueur ajouté par le chef
  key: string | null;          // secret de l'appareil propriétaire ; null = pas encore réclamé
}

export interface Room {
  v: number;                   // version, incrémentée à chaque écriture (interrogation légère)
  name: string;                // nom facultatif choisi par le chef (« Soirée chez Paul »)
  host: string;
  hostKey: string;
  exp: Expansions;
  shown: number;
  created: number;
  players: Map<string, Player>;
}

/** Appareil qui fait la demande : identifiant public et clé secrète. */
export interface Caller { me: string; key: string }

export interface Outcome { status: number; body: unknown }

export interface StoreLimits { ttlMs: number; maxRooms: number; maxPlayers: number }

type Body = Record<string, unknown>;

const done = (status = 200): Outcome => ({ status, body: { ok: true } });
const refuse = (status: number, error: string): Outcome => ({ status, body: { error } });

/** Comparaison de secrets à temps constant. */
export function sameKey(a: unknown, b: unknown): boolean {
  return typeof a === 'string' && typeof b === 'string' && a.length === b.length
    && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/** Vue publique d'une salle : les clés secrètes ne sortent jamais. */
export function snapshot(r: Room) {
  return {
    v: r.v,
    room: { name: r.name, host: r.host, exp: r.exp, shown: r.shown, created: r.created },
    players: [...r.players].map(([id, p]) => ({ id, name: p.name, v: p.v, t: p.t, manual: p.manual, owner: p.owner })),
  };
}

export class RoomStore {
  readonly rooms = new Map<string, Room>();
  readonly limits: StoreLimits;
  readonly now: () => number;

  constructor(limits: StoreLimits, now: () => number = Date.now) {
    this.limits = limits;
    this.now = now;
  }

  /** Salle vivante, ou undefined (une salle expirée est oubliée au passage). */
  find(code: string): Room | undefined {
    const r = this.rooms.get(code);
    if (r && this.now() < r.created + this.limits.ttlMs) return r;
    this.rooms.delete(code);
    return undefined;
  }

  read(code: string, knownVersion: string | null): Outcome {
    const r = this.find(code);
    if (!r) return refuse(404, 'no_room');
    if (knownVersion === String(r.v)) return { status: 200, body: { v: r.v, same: true } };
    return { status: 200, body: snapshot(r) };
  }

  create(code: string, who: Caller, body: Body): Outcome {
    if (this.find(code)) return refuse(409, 'exists');
    if (this.rooms.size >= this.limits.maxRooms) return refuse(503, 'busy');
    const created = this.now();
    this.rooms.set(code, { v: 1, name: cleanRoomName(body.name), host: who.me, hostKey: who.key, exp: cleanExpansions(body.exp), shown: 0, created, players: new Map() });
    return { status: 201, body: { ok: true, created } };
  }

  /** Nom, extensions et étape affichée : chef seulement (ou relais si le chef a quitté). */
  update(code: string, who: Caller, body: Body): Outcome {
    const r = this.find(code);
    if (!r) return refuse(404, 'no_room');
    if (!this.isHost(r, who)) {
      const hostGone = !r.players.has(r.host);
      if (!hostGone || !sameKey(who.key, r.players.get(who.me)?.key)) return refuse(403, 'not_host');
      r.host = who.me; r.hostKey = who.key;
    }
    if (body.name !== undefined) r.name = cleanRoomName(body.name);
    if (body.exp !== undefined) r.exp = cleanExpansions(body.exp);
    if (body.shown !== undefined) r.shown = cleanShown(body.shown);
    r.v++;
    return done();
  }

  /** Crée ou modifie un joueur selon qui écrit (lui-même, le chef, ou quelqu'un qui réclame un nom libre). */
  putPlayer(code: string, id: string, who: Caller, body: Body): Outcome {
    const r = this.find(code);
    if (!r) return refuse(404, 'no_room');
    const host = this.isHost(r, who), cur = r.players.get(id);
    const fields = { name: cleanName(body.name), v: cleanValues(body.v), t: cleanTime(body.t, this.now()) };

    if (!cur) {
      if (r.players.size >= this.limits.maxPlayers) return refuse(409, 'full');
      if (body.manual === true) {                                       // ajouté à la main : chef seulement
        if (!host) return refuse(403, 'forbidden');
        r.players.set(id, { ...fields, manual: true, owner: '', key: null });
      } else {                                                          // inscription : l'id est celui de l'appareil
        if (id !== who.me) return refuse(403, 'forbidden');
        r.players.set(id, { ...fields, manual: false, owner: '', key: who.key });
      }
    } else if (cur.manual && !cur.key && body.owner === who.me && !host) {   // réclame un nom laissé libre par le chef
      Object.assign(cur, fields, { owner: who.me, key: who.key });
    } else if (host || sameKey(who.key, cur.key)) {                    // propriétaire ou chef
      Object.assign(cur, fields);
    } else {
      return refuse(403, 'forbidden');
    }
    r.v++;
    return done();
  }

  /** Retire un joueur : lui-même ou le chef. Retirer un absent ne fait rien. */
  removePlayer(code: string, id: string, who: Caller): Outcome {
    const r = this.find(code);
    if (!r) return refuse(404, 'no_room');
    const cur = r.players.get(id);
    if (!cur) return done();
    if (!this.isHost(r, who) && !sameKey(who.key, cur.key)) return refuse(403, 'forbidden');
    r.players.delete(id);
    r.v++;
    return done();
  }

  /** Oublie les salles expirées. */
  sweep(now = this.now()): void {
    for (const [code, r] of this.rooms) if (now >= r.created + this.limits.ttlMs) this.rooms.delete(code);
  }

  private isHost(r: Room, who: Caller): boolean {
    return who.me === r.host && sameKey(who.key, r.hostKey);
  }
}
