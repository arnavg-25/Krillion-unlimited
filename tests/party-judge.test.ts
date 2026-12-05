import { describe, expect, it } from "vitest";
import { judgePartyAnswer } from "@/lib/party-judge";
import type { CrowdStats, RevealAnswer } from "@/lib/reveal";

const answers: RevealAnswer[] = [
  { id: 1, canonical: "Spaghetti", seedTier: "plankton", isGem: false, isRedHerring: false, aliases: [] },
  { id: 2, canonical: "Orecchiette", seedTier: "rare_catch", isGem: false, isRedHerring: false, aliases: [] },
  { id: 3, canonical: "Sorprese", seedTier: "deep_cut", isGem: true, isRedHerring: false, aliases: [] },
  { id: 4, canonical: "Ramen", seedTier: "plankton", isGem: false, isRedHerring: true, aliases: ["ramen noodles"] },
];
const none: CrowdStats = { total: 0, byAnswer: new Map() };

describe("judgePartyAnswer", () => {
  it("passes a valid answer with its tier and points", () => {
    expect(judgePartyAnswer({ answers, stats: none, input: " orecchiette ", used: [] })).toEqual({
      result: "valid",
      answerId: 2,
      answer: "Orecchiette",
      tier: "rare_catch",
      points: 60,
    });
    expect(judgePartyAnswer({ answers, stats: none, input: "sorprese", used: [] })).toMatchObject({
      tier: "leviathan",
      points: 100,
    });
    expect(judgePartyAnswer({ answers, stats: none, input: "Ramen noodles", used: [] })).toMatchObject({
      tier: "red_herring",
    });
  });

  it("matches loosely, like every other mode", () => {
    expect(judgePartyAnswer({ answers, stats: none, input: "spagetti", used: [] })).toMatchObject({ answerId: 1 });
  });

  it("refuses a repeat, even spelled differently", () => {
    expect(judgePartyAnswer({ answers, stats: none, input: "Spagetti", used: [1] })).toEqual({
      result: "repeat",
      answerId: 1,
      answer: "Spaghetti",
    });
  });

  it("refuses blanks and answers off the chart", () => {
    expect(judgePartyAnswer({ answers, stats: none, input: "   ", used: [] })).toEqual({ result: "invalid", reason: "empty" });
    expect(judgePartyAnswer({ answers, stats: none, input: "Tacos", used: [] })).toEqual({
      result: "invalid",
      reason: "no_match",
    });
  });

  it("uses the crowd once there are enough plays", () => {
    const crowd: CrowdStats = { total: 100, byAnswer: new Map([[2, 40]]) };
    // 40% of plays → plankton on the ladder, clamped one step from the rare_catch seed → shoal.
    expect(judgePartyAnswer({ answers, stats: crowd, input: "orecchiette", used: [] })).toMatchObject({
      tier: "shoal",
      points: 30,
    });
  });
});
