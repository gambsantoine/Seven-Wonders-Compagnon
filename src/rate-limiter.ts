/* Limite de débit par adresse, sur une fenêtre fixe d'une minute. */
interface Window { n: number; reset: number }

export class RateLimiter {
  readonly hits = new Map<string, Window>();
  readonly limit: number;
  readonly windowMs: number;

  constructor(limit: number, windowMs = 60e3) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  /** Compte une requête ; renvoie true si l'adresse dépasse la limite. */
  exceeded(ip: string, now = Date.now()): boolean {
    let w = this.hits.get(ip);
    if (!w || now > w.reset) { w = { n: 0, reset: now + this.windowMs }; this.hits.set(ip, w); }
    return ++w.n > this.limit;
  }

  /** Oublie les fenêtres échues. */
  sweep(now = Date.now()): void {
    for (const [ip, w] of this.hits) if (now > w.reset) this.hits.delete(ip);
  }
}
