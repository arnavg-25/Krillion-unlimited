import "server-only";

/**
 * Best-effort fixed-window counter, per server instance. A brake on
 * scripted use of endpoints that answer questions about the answer bank,
 * not a security boundary: a determined caller spread across instances
 * gets further. Durable limits belong in the database.
 */
export function windowLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { n: number; resetAt: number }>();
  return function allow(key: string, now = Date.now()): boolean {
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { n: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.n += 1;
    return entry.n <= limit;
  };
}
