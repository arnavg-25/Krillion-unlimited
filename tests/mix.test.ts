import { describe, expect, it } from "vitest";
import { seededRandom } from "@/lib/daily";
import { hasBackToBack, inPacks, pickNext, pickSet, spreadPacks } from "@/lib/mix";

const PACKS = ["food", "geo", "music", "sports", "tv"];
const pool = PACKS.flatMap((pack) => Array.from({ length: 6 }, (_, i) => ({ slug: `${pack}-${i}`, pack })));

describe("inPacks", () => {
  it("keeps the chosen categories, or all of them when none are chosen", () => {
    expect(inPacks(pool, ["geo", "tv"]).every((p) => p.pack === "geo" || p.pack === "tv")).toBe(true);
    expect(inPacks(pool, [])).toHaveLength(pool.length);
    expect(inPacks(pool, ["nonsense"])).toHaveLength(pool.length);
  });
});

describe("pickNext", () => {
  it("never repeats the last category while others have prompts", () => {
    const random = seededRandom("next");
    let last: string | null = null;
    const seen: string[] = [];
    for (let i = 0; i < 25; i++) {
      const r: { prompt: { slug: string; pack: string } } = pickNext(pool, { seen, lastPack: last }, random)!;
      expect(r.prompt.pack).not.toBe(last);
      expect(seen).not.toContain(r.prompt.slug);
      seen.push(r.prompt.slug);
      last = r.prompt.pack;
    }
  });

  it("mixes categories instead of draining one first", () => {
    const random = seededRandom("spread");
    const seen: string[] = [];
    let last: string | null = null;
    for (let i = 0; i < 10; i++) {
      const r: { prompt: { slug: string; pack: string } } = pickNext(pool, { seen, lastPack: last }, random)!;
      seen.push(r.prompt.slug);
      last = r.prompt.pack;
    }
    const counts = PACKS.map((p) => seen.filter((s) => s.startsWith(p)).length);
    expect(Math.max(...counts)).toBeLessThanOrEqual(4);
    expect(counts.filter((n) => n > 0).length).toBeGreaterThanOrEqual(4);
  });

  it("starts over once everything has been seen", () => {
    const r = pickNext(pool, { seen: pool.map((p) => p.slug) }, seededRandom("x"))!;
    expect(r.restarted).toBe(true);
  });

  it("allows the same category when it's the only one", () => {
    const one = inPacks(pool, ["geo"]);
    const r = pickNext(one, { lastPack: "geo" }, seededRandom("y"))!;
    expect(r.prompt.pack).toBe("geo");
  });
});

describe("pickSet", () => {
  it("returns distinct prompts in a mixed order", () => {
    for (const seed of ["a", "b", "c", "d"]) {
      const set = pickSet(pool, 7, {}, seededRandom(seed));
      expect(set).toHaveLength(7);
      expect(new Set(set.map((p) => p.slug)).size).toBe(7);
      expect(hasBackToBack(set)).toBe(false);
    }
  });

  it("avoids excluded prompts while it can", () => {
    const exclude = pool.slice(0, 20).map((p) => p.slug);
    const set = pickSet(pool, 5, { exclude }, seededRandom("e"));
    expect(set.every((p) => !exclude.includes(p.slug))).toBe(true);
  });
});

describe("spreadPacks", () => {
  it("breaks up runs where possible", () => {
    const items = ["a", "a", "a", "b", "b", "c"].map((pack, i) => ({ slug: `${i}`, pack }));
    expect(hasBackToBack(spreadPacks(items))).toBe(false);
  });
  it("keeps everything even when a run can't be avoided", () => {
    const items = ["a", "a", "a", "b"].map((pack, i) => ({ slug: `${i}`, pack }));
    expect(spreadPacks(items)).toHaveLength(4);
  });
});
