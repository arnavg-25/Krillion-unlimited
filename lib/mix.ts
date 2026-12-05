/**
 * Prompt mixing (every mode): random order, categories spread out, never
 * the same category twice in a row when another is available. Pure: the
 * random source comes in.
 */

export interface Mixable {
  slug: string;
  pack: string;
}

const pickOne = <T,>(items: readonly T[], random: () => number): T =>
  items[Math.min(items.length - 1, Math.floor(random() * items.length))];

/** Only the chosen categories; none chosen (or none known) means all of them. */
export function inPacks<T extends Mixable>(pool: readonly T[], packs: readonly string[]): T[] {
  if (packs.length === 0) return [...pool];
  const chosen = new Set(packs);
  const out = pool.filter((p) => chosen.has(p.pack));
  return out.length > 0 ? out : [...pool];
}

/**
 * The next prompt: a random category first (so a big category doesn't
 * crowd out a small one), never `lastPack` again if another has prompts
 * left, then a random unseen prompt from it. Once everything has been
 * seen, the pool starts over (`restarted`).
 */
export function pickNext<T extends Mixable>(
  pool: readonly T[],
  opts: { seen?: Iterable<string>; lastPack?: string | null },
  random: () => number,
): { prompt: T; restarted: boolean } | null {
  if (pool.length === 0) return null;
  const seen = new Set(opts.seen ?? []);
  let candidates = pool.filter((p) => !seen.has(p.slug));
  const restarted = candidates.length === 0;
  if (restarted) candidates = [...pool];

  const byPack = new Map<string, T[]>();
  for (const p of candidates) byPack.set(p.pack, [...(byPack.get(p.pack) ?? []), p]);
  let packs = [...byPack.keys()].sort();
  if (packs.length > 1 && opts.lastPack) packs = packs.filter((k) => k !== opts.lastPack);
  const pack = pickOne(packs, random);
  return { prompt: pickOne(byPack.get(pack)!, random), restarted };
}

/** `count` distinct prompts in random order, categories spread, no category twice in a row where avoidable. */
export function pickSet<T extends Mixable>(
  pool: readonly T[],
  count: number,
  opts: { exclude?: Iterable<string> },
  random: () => number,
): T[] {
  const out: T[] = [];
  const seen = new Set(opts.exclude ?? []);
  const fresh = pool.filter((p) => !seen.has(p.slug));
  const source = fresh.length >= count ? fresh : [...pool];
  const used = new Set<string>();
  while (out.length < Math.min(count, source.length)) {
    const next = pickNext(source, { seen: used, lastPack: out.at(-1)?.pack ?? null }, random);
    if (!next || next.restarted) break;
    out.push(next.prompt);
    used.add(next.prompt.slug);
  }
  return spreadPacks(out);
}

/**
 * Reorder so no two neighbours share a category where that's possible,
 * keeping the original order otherwise (greedy: take the earliest item
 * that differs from the last one placed, preferring the most crowded category).
 */
export function spreadPacks<T extends Mixable>(items: readonly T[]): T[] {
  const left = [...items];
  const out: T[] = [];
  while (left.length > 0) {
    const last = out.at(-1)?.pack;
    const counts = new Map<string, number>();
    for (const it of left) counts.set(it.pack, (counts.get(it.pack) ?? 0) + 1);
    let bestIdx = -1;
    for (let i = 0; i < left.length; i++) {
      if (left[i].pack === last) continue;
      if (bestIdx === -1 || counts.get(left[i].pack)! > counts.get(left[bestIdx].pack)!) bestIdx = i;
    }
    if (bestIdx === -1) bestIdx = 0;
    out.push(left.splice(bestIdx, 1)[0]);
  }
  return out;
}

/** True when some category appears twice in a row. */
export function hasBackToBack(items: readonly Mixable[]): boolean {
  return items.some((it, i) => i > 0 && items[i - 1].pack === it.pack);
}
