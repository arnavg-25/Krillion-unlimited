import { describe, expect, it } from "vitest";
import {
  addDays,
  buildSchedule,
  chicagoDate,
  DAILY_EPOCH,
  DAILY_SIZE,
  dayNumber,
  daysBetween,
  formatCountdown,
  isDailyDate,
  nextDailyAt,
  NO_REPEAT_DAYS,
  pickDailySet,
  shareSquares,
  shareText,
  type DailyCandidate,
} from "@/lib/daily";

const PACKS = ["food", "film", "music", "sport", "geo", "science", "history", "brands", "games", "random"];

/** `perPack` prompts in each of 10 packs, difficulties cycling 1–3. */
function makePool(perPack: number): DailyCandidate[] {
  return PACKS.flatMap((pack) =>
    Array.from({ length: perPack }, (_, i) => ({ slug: `${pack}-${i}`, pack, difficulty: (i % 3) + 1 })),
  );
}

describe("dates", () => {
  it("adds days and counts between dates across months and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-12-05", "2027-02-03")).toBe(60);
  });

  it("validates YYYY-MM-DD", () => {
    expect(isDailyDate("2026-12-05")).toBe(true);
    expect(isDailyDate("2026-02-30")).toBe(false);
    expect(isDailyDate("2026-1-5")).toBe(false);
    expect(isDailyDate(20261205)).toBe(false);
  });

  it("uses the Chicago calendar date, not UTC", () => {
    // 03:00 UTC on Dec 6 is still 21:00 on Dec 5 in Chicago (CST, UTC-6).
    expect(chicagoDate(Date.UTC(2026, 11, 6, 3))).toBe("2026-12-05");
    expect(chicagoDate(Date.UTC(2026, 11, 6, 6))).toBe("2026-12-06");
    // Summer (CDT, UTC-5): midnight is 05:00 UTC.
    expect(chicagoDate(Date.UTC(2027, 6, 4, 4, 59))).toBe("2027-07-03");
    expect(chicagoDate(Date.UTC(2027, 6, 4, 5))).toBe("2027-07-04");
  });

  it("finds the next Chicago midnight in winter, summer and across DST changes", () => {
    expect(nextDailyAt(Date.UTC(2026, 11, 6, 3))).toBe(Date.UTC(2026, 11, 6, 6));
    expect(nextDailyAt(Date.UTC(2027, 6, 4, 12))).toBe(Date.UTC(2027, 6, 5, 5));
    // Spring forward on 2027-03-14: the day before is CST, the next midnight is CDT.
    expect(nextDailyAt(Date.UTC(2027, 2, 13, 20))).toBe(Date.UTC(2027, 2, 14, 6));
    expect(nextDailyAt(Date.UTC(2027, 2, 14, 20))).toBe(Date.UTC(2027, 2, 15, 5));
    // Fall back on 2027-11-07.
    expect(nextDailyAt(Date.UTC(2027, 10, 7, 20))).toBe(Date.UTC(2027, 10, 8, 6));
  });

  it("numbers dives from the epoch", () => {
    expect(dayNumber(DAILY_EPOCH)).toBe(1);
    expect(dayNumber(addDays(DAILY_EPOCH, 3))).toBe(4);
    expect(dayNumber(addDays(DAILY_EPOCH, -1))).toBeNull();
  });

  it("formats a countdown", () => {
    expect(formatCountdown(0)).toBe("00:00:00");
    expect(formatCountdown(-5)).toBe("00:00:00");
    expect(formatCountdown(999)).toBe("00:00:01");
    expect(formatCountdown(7 * 3_600_000 + 4 * 60_000 + 9_000)).toBe("07:04:09");
  });
});

describe("pickDailySet", () => {
  const pool = makePool(43);

  it("picks 7 distinct prompts, one per pack when it can", () => {
    const set = pickDailySet("2026-12-05", pool, new Map());
    expect(set).toHaveLength(DAILY_SIZE);
    expect(new Set(set).size).toBe(DAILY_SIZE);
    const packs = set.map((slug) => pool.find((p) => p.slug === slug)!.pack);
    expect(new Set(packs).size).toBe(DAILY_SIZE);
  });

  it("is deterministic for a date, whatever order the pool arrives in", () => {
    const a = pickDailySet("2026-12-05", pool, new Map());
    const b = pickDailySet("2026-12-05", [...pool].reverse(), new Map());
    expect(b).toEqual(a);
    expect(pickDailySet("2026-12-06", pool, new Map())).not.toEqual(a);
  });

  it("comes in a random order: not easy to hard every day, never a category twice in a row", () => {
    let sorted = 0;
    for (let d = 0; d < 20; d++) {
      const set = pickDailySet(addDays("2026-12-09", d), pool, new Map());
      const items = set.map((slug) => pool.find((p) => p.slug === slug)!);
      const diffs = items.map((p) => p.difficulty);
      if (diffs.every((x, i) => i === 0 || diffs[i - 1] <= x)) sorted++;
      expect(items.some((p, i) => i > 0 && items[i - 1].pack === p.pack)).toBe(false);
    }
    expect(sorted).toBeLessThan(5);
  });

  it("skips prompts used within the last 60 days and allows them after", () => {
    const date = "2027-03-01";
    const recent = new Map(pool.filter((p) => p.pack !== "food").map((p) => [p.slug, addDays(date, -10)]));
    const set = pickDailySet(date, pool, recent);
    expect(set.every((slug) => slug.startsWith("food-"))).toBe(true);

    const old = new Map(pool.map((p) => [p.slug, addDays(date, -NO_REPEAT_DAYS)]));
    expect(pickDailySet(date, pool, old)).toEqual(pickDailySet(date, pool, new Map()));
  });

  it("tops up with the least recently used when the fresh pool runs dry", () => {
    const small = makePool(1); // 10 prompts
    const date = "2027-01-01";
    const lastUsed = new Map(small.map((p, i) => [p.slug, addDays(date, -(i + 1))]));
    // Nothing is fresh, so the 7 used longest ago come back.
    const set = pickDailySet(date, small, lastUsed);
    expect(set).toHaveLength(DAILY_SIZE);
    const chosen = new Set(set);
    for (const p of small.slice(DAILY_SIZE)) expect(chosen.has(p.slug)).toBe(true);
  });

  it("returns what it can when the whole pool is under 7", () => {
    expect(pickDailySet("2027-01-01", makePool(1).slice(0, 4), new Map())).toHaveLength(4);
  });
});

describe("buildSchedule", () => {
  it("never repeats a prompt within 60 days with a 430-prompt pool", () => {
    const pool = makePool(43);
    const through = addDays(DAILY_EPOCH, 200);
    const schedule = buildSchedule(pool, through);
    expect(schedule.size).toBe(201);
    const seenOn = new Map<string, string>();
    for (const [date, set] of schedule) {
      expect(set).toHaveLength(DAILY_SIZE);
      for (const slug of set) {
        const prev = seenOn.get(slug);
        if (prev) expect(daysBetween(prev, date)).toBeGreaterThanOrEqual(NO_REPEAT_DAYS);
        seenOn.set(slug, date);
      }
    }
  });

  it("matches picking each day by hand", () => {
    const pool = makePool(43);
    const schedule = buildSchedule(pool, addDays(DAILY_EPOCH, 2));
    const day1 = pickDailySet(DAILY_EPOCH, pool, new Map());
    expect(schedule.get(DAILY_EPOCH)).toEqual(day1);
    const used = new Map(day1.map((s) => [s, DAILY_EPOCH]));
    expect(schedule.get(addDays(DAILY_EPOCH, 1))).toEqual(pickDailySet(addDays(DAILY_EPOCH, 1), pool, used));
  });
});

describe("share card", () => {
  it("maps tiers to squares, deeper = darker, misses black", () => {
    expect(shareSquares(["plankton", "shoal", "rare_catch", "red_herring", "deep_cut", null, "leviathan"])).toBe(
      "⬜🟩🟦🟥🟪⬛🟨",
    );
  });

  it("builds the share text without any answers", () => {
    const text = shareText({
      number: 4,
      depth: 3150,
      tiers: ["plankton", "shoal", "rare_catch", "red_herring", "deep_cut", null, "leviathan"],
      url: "https://fathom.example/daily",
    });
    expect(text).toBe("Krill #4 · 315/700 pts · 3,150 m\n⬜🟩🟦🟥🟪⬛🟨\nhttps://fathom.example/daily");
  });
});
