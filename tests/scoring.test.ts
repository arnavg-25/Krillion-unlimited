import { describe, expect, it } from "vitest";
import {
  CROWD_LADDER,
  CROWD_MIN_PLAYS,
  clampToSeed,
  observedTier,
  scoreAnswer,
  seedOnLadder,
  totalPoints,
  type ScoredAnswer,
} from "@/lib/scoring";
import type { TierKey } from "@/lib/tiers";

const answer = (seedTier: TierKey, flags: Partial<ScoredAnswer> = {}): ScoredAnswer => ({
  seedTier,
  isGem: false,
  isRedHerring: false,
  ...flags,
});

const counts = (answerPlays: number, promptPlays: number) => ({ answerPlays, promptPlays });

describe("scoreAnswer: misses", () => {
  it("gives 0 points and no tier for a timeout or invalid answer", () => {
    expect(scoreAnswer(null, counts(0, 0))).toEqual({ tier: null, points: 0, depth: 0, source: "none" });
    expect(scoreAnswer(null, counts(10, 500))).toMatchObject({ tier: null, points: 0 });
  });
});

describe("scoreAnswer: curated overrides", () => {
  it("always scores the gem as Leviathan, even if everyone says it", () => {
    const gem = answer("leviathan", { isGem: true });
    expect(scoreAnswer(gem, counts(0, 0))).toMatchObject({ tier: "leviathan", points: 100, depth: 1000, source: "gem" });
    expect(scoreAnswer(gem, counts(900, 1000))).toMatchObject({ tier: "leviathan", points: 100 });
  });

  it("uses the gem flag even if the seed tier says otherwise", () => {
    expect(scoreAnswer(answer("plankton", { isGem: true }), counts(0, 0)).tier).toBe("leviathan");
  });

  it("always scores a red herring as Red Herring, at any share", () => {
    const rh = answer("red_herring", { isRedHerring: true });
    expect(scoreAnswer(rh, counts(0, 0))).toMatchObject({ tier: "red_herring", points: 15, depth: 150, source: "red_herring" });
    expect(scoreAnswer(rh, counts(1, 1000)).tier).toBe("red_herring");
    expect(scoreAnswer(rh, counts(600, 1000)).tier).toBe("red_herring");
  });

  it("lets the gem flag win if both flags are set", () => {
    expect(scoreAnswer(answer("deep_cut", { isGem: true, isRedHerring: true }), counts(0, 0)).tier).toBe("leviathan");
  });
});

describe("scoreAnswer: seed tier below the crowd threshold", () => {
  it.each(["plankton", "shoal", "rare_catch", "deep_cut"] as const)("keeps seed %s under 30 plays", (seed) => {
    expect(scoreAnswer(answer(seed), counts(29, 29))).toMatchObject({ tier: seed, source: "seed" });
    expect(scoreAnswer(answer(seed), counts(0, 0))).toMatchObject({ tier: seed, source: "seed" });
  });

  it("switches to the crowd at exactly 30 plays", () => {
    expect(CROWD_MIN_PLAYS).toBe(30);
    // seed deep_cut, but everyone said it: crowd says plankton, clamped one step to rare_catch
    expect(scoreAnswer(answer("deep_cut"), counts(29, 29)).tier).toBe("deep_cut");
    expect(scoreAnswer(answer("deep_cut"), counts(30, 30))).toMatchObject({ tier: "rare_catch", source: "crowd" });
  });

  it("maps the spec's points for each seed tier", () => {
    const points = (t: TierKey) => scoreAnswer(answer(t), counts(0, 0)).points;
    expect([points("plankton"), points("shoal"), points("rare_catch"), points("deep_cut")]).toEqual([10, 30, 60, 85]);
  });
});

describe("observedTier: share thresholds", () => {
  it.each([
    [20, 100, "plankton"], // exactly 20%
    [19, 100, "shoal"],
    [7, 100, "shoal"], // exactly 7%
    [6, 100, "rare_catch"],
    [2, 100, "rare_catch"], // exactly 2%
    [1, 100, "deep_cut"],
    [0, 100, "deep_cut"],
    [100, 100, "plankton"],
    [6, 30, "plankton"], // 0.2 exactly at the minimum sample
    [7, 1000, "deep_cut"], // 0.7%
    [70, 1000, "shoal"], // 7.0%
    [69, 1000, "rare_catch"],
  ] as const)("%i of %i → %s", (a, p, tier) => {
    expect(observedTier(a, p)).toBe(tier);
  });

  it("is exact at boundaries where floating point would wobble", () => {
    // 0.07 * 300 = 21.000000000000004 in floating point
    expect(observedTier(21, 300)).toBe("shoal");
    expect(observedTier(20, 300)).toBe("rare_catch");
  });
});

describe("clampToSeed: at most one tier from the seed", () => {
  it("never moves more than one step", () => {
    for (const seed of CROWD_LADDER) {
      for (const observed of CROWD_LADDER) {
        const result = CROWD_LADDER.indexOf(clampToSeed(observed, seed));
        expect(Math.abs(result - CROWD_LADDER.indexOf(seed))).toBeLessThanOrEqual(1);
      }
    }
  });

  it("keeps the observed tier when it is within one step", () => {
    expect(clampToSeed("shoal", "plankton")).toBe("shoal");
    expect(clampToSeed("rare_catch", "deep_cut")).toBe("rare_catch");
    expect(clampToSeed("rare_catch", "rare_catch")).toBe("rare_catch");
  });

  it("pulls far observations back toward the seed", () => {
    expect(clampToSeed("deep_cut", "plankton")).toBe("shoal");
    expect(clampToSeed("plankton", "deep_cut")).toBe("rare_catch");
    expect(clampToSeed("plankton", "rare_catch")).toBe("shoal");
    expect(clampToSeed("deep_cut", "shoal")).toBe("rare_catch");
  });
});

describe("scoreAnswer: crowd-shifted tiers", () => {
  it("rewards a seeded-obvious answer that the crowd rarely gives, by one step", () => {
    expect(scoreAnswer(answer("plankton"), counts(1, 200))).toMatchObject({
      tier: "shoal",
      points: 30,
      source: "crowd",
      observedTier: "deep_cut",
    });
  });

  it("demotes a seeded deep cut that turns out to be common, by one step", () => {
    expect(scoreAnswer(answer("deep_cut"), counts(50, 200))).toMatchObject({
      tier: "rare_catch",
      points: 60,
      observedTier: "plankton",
    });
  });

  it("uses the observed tier when the crowd agrees within one step", () => {
    expect(scoreAnswer(answer("shoal"), counts(10, 100)).tier).toBe("shoal");
    expect(scoreAnswer(answer("shoal"), counts(25, 100)).tier).toBe("plankton");
    expect(scoreAnswer(answer("rare_catch"), counts(1, 100)).tier).toBe("deep_cut");
  });

  it("gives depth at 10 m per point", () => {
    expect(scoreAnswer(answer("deep_cut"), counts(1, 1000))).toMatchObject({ points: 85, depth: 850 });
  });
});

describe("scoreAnswer: bad or odd input", () => {
  it("treats negative, fractional and non-finite counts safely", () => {
    expect(scoreAnswer(answer("shoal"), counts(-5, -5)).source).toBe("seed");
    expect(scoreAnswer(answer("shoal"), counts(Number.NaN, Number.POSITIVE_INFINITY)).source).toBe("seed");
    expect(scoreAnswer(answer("shoal"), counts(3.9, 29.9)).source).toBe("seed");
  });

  it("caps answer plays at the prompt total", () => {
    expect(scoreAnswer(answer("plankton"), counts(500, 100)).tier).toBe("plankton");
  });

  it("maps curated-only seeds without their flag onto the ladder", () => {
    expect(seedOnLadder("leviathan")).toBe("deep_cut");
    expect(seedOnLadder("red_herring")).toBe("plankton");
    expect(scoreAnswer(answer("leviathan"), counts(0, 0))).toMatchObject({ tier: "deep_cut", points: 85 });
  });
});

describe("totals", () => {
  it("a perfect 7-prompt daily is 700 points = 7,000 m", () => {
    const gem = answer("leviathan", { isGem: true });
    const run = Array.from({ length: 7 }, () => scoreAnswer(gem, counts(0, 0)));
    expect(totalPoints(run)).toBe(700);
    expect(run.reduce((d, s) => d + s.depth, 0)).toBe(7000);
  });

  it("misses add nothing", () => {
    expect(totalPoints([scoreAnswer(null, counts(0, 0)), { points: 30 }])).toBe(30);
  });
});
