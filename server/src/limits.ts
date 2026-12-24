/** Allows `limit` uses per key in each window. */
export class RateLimit {
  #limit: number;
  #windowMs: number;
  #uses = new Map<string, { count: number; resetAt: number }>();

  constructor(limit: number, windowMs: number) {
    this.#limit = limit;
    this.#windowMs = windowMs;
  }

  take(key: string, now = Date.now()): boolean {
    if (this.#uses.size > 10_000) {
      for (const [k, use] of this.#uses) if (use.resetAt <= now) this.#uses.delete(k);
    }
    const use = this.#uses.get(key);
    if (!use || use.resetAt <= now) {
      this.#uses.set(key, { count: 1, resetAt: now + this.#windowMs });
      return true;
    }
    use.count++;
    return use.count <= this.#limit;
  }
}
