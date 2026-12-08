/**
 * Daily Dive schedule and share card (SPEC.md §5). Pure: the clock, the
 * prompt pool and past sets always come in as arguments.
 *
 *   - A "daily date" is the calendar date in America/Chicago.
 *   - Each date gets 7 daily-eligible prompts, picked by a PRNG seeded
 *     from the date, skipping anything used in the previous 60 days,
 *     spread across packs where possible, in random order.
 */
import { spreadPacks } from "@/lib/mix";
import type { TierKey } from "@/lib/tiers";

export const DAILY_SIZE = 7;
export const NO_REPEAT_DAYS = 60;
export const DAILY_TIME_ZONE = "America/Chicago";
/** Krill #1. */
export const DAILY_EPOCH = "2026-12-05";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function isDailyDate(s: unknown): s is string {
  if (typeof s !== "string" || !DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return (
    t.getUTCFullYear() === y &&
    t.getUTCMonth() === m - 1 &&
    t.getUTCDate() === d
  );
}

function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/** Whole days from a to b (b later = positive). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

const chicagoParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: DAILY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

function partsAt(now: number) {
  const parts = Object.fromEntries(
    chicagoParts.formatToParts(now).map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

/** The daily date (YYYY-MM-DD in Chicago) at this instant. */
export function chicagoDate(now: number): string {
  return partsAt(now).date;
}

/** The instant the next daily dive opens: the coming midnight in Chicago (DST-aware). */
export function nextDailyAt(now: number): number {
  const tomorrow = addDays(chicagoDate(now), 1);
  const base = toUtc(tomorrow);
  // Chicago is UTC-5 (CDT) or UTC-6 (CST); midnight is 05:00 or 06:00 UTC.
  for (const offsetHours of [5, 6]) {
    const at = base + offsetHours * 3_600_000;
    const p = partsAt(at);
    if (p.date === tomorrow && p.hour === 0) return at;
  }
  return base + 6 * 3_600_000;
}

/** Krill #N for a date (#1 = DAILY_EPOCH). Dates before the epoch have no number. */
export function dayNumber(date: string): number | null {
  const n = daysBetween(DAILY_EPOCH, date) + 1;
  return n >= 1 ? n : null;
}

/** "07:04:09": time left as a countdown, never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

// ---------------------------------------------------------------- picking

export interface DailyCandidate {
  slug: string;
  pack: string;
  difficulty: number;
}

/** FNV-1a, 32-bit. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, good enough to shuffle a prompt pool. */
export function seededRandom(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Pick the 7 prompts for a date. Same inputs → same set, whatever order the
 * pool arrives in. `lastUsed` maps slug → the latest date it appeared in a set.
 *
 *   1. Fresh = not used in the previous NO_REPEAT_DAYS days.
 *   2. Shuffle fresh with the date's seed; take one per pack first, then fill.
 *   3. Pool too small? Top up with the least recently used.
 *   4. Keep the shuffled order, spreading categories so none comes twice in a row.
 */
export function pickDailySet(
  date: string,
  pool: readonly DailyCandidate[],
  lastUsed: ReadonlyMap<string, string>,
): string[] {
  const random = seededRandom(`fathom-daily:${date}`);
  const sorted = [...pool].sort((a, b) =>
    a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0,
  );
  const cutoff = addDays(date, -NO_REPEAT_DAYS);
  const isFresh = (c: DailyCandidate) => {
    const used = lastUsed.get(c.slug);
    return used === undefined || used <= cutoff;
  };

  const order = shuffle(sorted, random);
  const fresh = order.filter(isFresh);
  const picked: DailyCandidate[] = [];
  const packs = new Set<string>();
  for (const c of fresh) {
    if (picked.length === DAILY_SIZE) break;
    if (!packs.has(c.pack)) {
      picked.push(c);
      packs.add(c.pack);
    }
  }
  for (const c of fresh) {
    if (picked.length === DAILY_SIZE) break;
    if (!picked.includes(c)) picked.push(c);
  }
  if (picked.length < DAILY_SIZE) {
    const rank = new Map(order.map((c, i) => [c.slug, i]));
    const stale = order
      .filter((c) => !picked.includes(c))
      .sort((a, b) => {
        const ua = lastUsed.get(a.slug) ?? "";
        const ub = lastUsed.get(b.slug) ?? "";
        return ua < ub
          ? -1
          : ua > ub
            ? 1
            : rank.get(a.slug)! - rank.get(b.slug)!;
      });
    for (const c of stale) {
      if (picked.length === DAILY_SIZE) break;
      picked.push(c);
    }
  }

  return spreadPacks(picked).map((c) => c.slug);
}

/**
 * Every set from DAILY_EPOCH through `through`, each picked with the sets
 * before it as history. Used when there is no database to store sets in.
 */
export function buildSchedule(
  pool: readonly DailyCandidate[],
  through: string,
): Map<string, string[]> {
  const schedule = new Map<string, string[]>();
  const lastUsed = new Map<string, string>();
  for (let date = DAILY_EPOCH; date <= through; date = addDays(date, 1)) {
    const set = pickDailySet(date, pool, lastUsed);
    schedule.set(date, set);
    for (const slug of set) lastUsed.set(slug, date);
  }
  return schedule;
}

// ---------------------------------------------------------------- share card

/** Deeper = darker. A miss is the black square. */
export const SHARE_SQUARES: Record<TierKey | "miss", string> = {
  miss: "⬛",
  plankton: "⬜",
  red_herring: "🟥",
  shoal: "🟩",
  rare_catch: "🟦",
  deep_cut: "🟪",
  leviathan: "🟨",
};

export function shareSquares(tiers: readonly (TierKey | null)[]): string {
  return tiers.map((t) => SHARE_SQUARES[t ?? "miss"]).join("");
}

/** "Krill #4 · 315/700 pts · 3,150 m", the squares, then the link. Never the words. */
export function shareText(opts: {
  number: number;
  depth: number;
  /** Most points the day allows (7 prompts × 100). */
  max?: number;
  tiers: readonly (TierKey | null)[];
  url: string;
}): string {
  const fmt = (n: number) => n.toLocaleString("en-US");
  const max = opts.max ?? opts.tiers.length * 100;
  return `Krill #${opts.number} · ${fmt(opts.depth / 10)}/${fmt(max)} pts · ${fmt(opts.depth)} m\n${shareSquares(opts.tiers)}\n${opts.url}`;
}
