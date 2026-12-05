import { describe, expect, it } from "vitest";
import { buildReveal, needsRetry, type RevealAnswer } from "@/lib/reveal";

const answers: RevealAnswer[] = [
  {
    id: 1,
    canonical: "Spaghetti",
    seedTier: "plankton",
    isGem: false,
    isRedHerring: false,
    aliases: [],
  },
  {
    id: 2,
    canonical: "Lasagna",
    seedTier: "plankton",
    isGem: false,
    isRedHerring: false,
    aliases: ["Lasagne"],
  },
  {
    id: 3,
    canonical: "Orecchiette",
    seedTier: "rare_catch",
    isGem: false,
    isRedHerring: false,
    aliases: [],
  },
  {
    id: 4,
    canonical: "Carbonara",
    seedTier: "red_herring",
    isGem: false,
    isRedHerring: true,
    aliases: [],
  },
  {
    id: 5,
    canonical: "Su filindeu",
    seedTier: "leviathan",
    isGem: true,
    isRedHerring: false,
    aliases: [],
  },
  {
    id: 6,
    canonical: "Penne",
    seedTier: "shoal",
    isGem: false,
    isRedHerring: false,
    aliases: [],
  },
];
const empty = { total: 0, byAnswer: new Map<number, number>() };

describe("buildReveal", () => {
  it("scores a seed-tier match and shows the chart's usual suspects before crowd data exists", () => {
    const r = buildReveal({
      answers,
      stats: empty,
      input: "  orecchiete ",
      timedOut: false,
    });
    expect(r).toMatchObject({
      outcome: "matched",
      answer: "Orecchiette",
      tier: "rare_catch",
      points: 60,
      depth: 600,
    });
    expect(r.sharePct).toBeNull();
    expect(r.commonSource).toBe("chart");
    expect(r.common.map((c) => c.answer)).toEqual(["Spaghetti", "Lasagna"]);
    expect(r.gem).toBe("Su filindeu");
  });

  it("matches aliases and the gem", () => {
    expect(
      buildReveal({ answers, stats: empty, input: "lasagne", timedOut: false })
        .answer,
    ).toBe("Lasagna");
    expect(
      buildReveal({
        answers,
        stats: empty,
        input: "su filindeu",
        timedOut: false,
      }).tier,
    ).toBe("leviathan");
  });

  it("gives nothing for a timeout even if the text would match", () => {
    const r = buildReveal({
      answers,
      stats: empty,
      input: "Spaghetti",
      timedOut: true,
    });
    expect(r).toMatchObject({
      outcome: "timeout",
      answer: null,
      tier: null,
      points: 0,
    });
  });

  it("reports unmatched and empty input", () => {
    expect(
      buildReveal({ answers, stats: empty, input: "ravioli", timedOut: false })
        .outcome,
    ).toBe("no_match");
    expect(
      buildReveal({ answers, stats: empty, input: "   ", timedOut: false })
        .outcome,
    ).toBe("empty");
  });

  it("uses crowd share and the top five once a prompt has 30+ plays", () => {
    const byAnswer = new Map([
      [1, 20],
      [2, 10],
      [6, 6],
      [3, 3],
      [4, 1],
    ]);
    const r = buildReveal({
      answers,
      stats: { total: 40, byAnswer },
      input: "penne",
      timedOut: false,
    });
    expect(r.commonSource).toBe("crowd");
    expect(r.common).toEqual([
      { answer: "Spaghetti", pct: 50 },
      { answer: "Lasagna", pct: 25 },
      { answer: "Penne", pct: 15 },
      { answer: "Orecchiette", pct: 8 },
      { answer: "Carbonara", pct: 3 },
    ]);
    expect(r.sharePct).toBe(15);
    // 15% share → shoal, which is the seed tier anyway.
    expect(r.tier).toBe("shoal");
  });
});

describe("needsRetry", () => {
  const answers = [
    {
      id: 1,
      canonical: "Football toss",
      seedTier: "rare_catch" as const,
      isGem: false,
      isRedHerring: false,
      aliases: ["Football throw"],
    },
    {
      id: 2,
      canonical: "Pac-Man",
      seedTier: "plankton" as const,
      isGem: false,
      isRedHerring: false,
      aliases: [],
    },
  ];
  it("lets a miss-typed or unknown answer try again", () => {
    expect(needsRetry({ answers, input: "zzzz qqq", timedOut: false })).toBe(
      "not_an_answer",
    );
  });
  it("scores matches, passes and timeouts", () => {
    expect(
      needsRetry({ answers, input: "throw football", timedOut: false }),
    ).toBeNull();
    expect(needsRetry({ answers, input: "  ", timedOut: false })).toBeNull();
    expect(needsRetry({ answers, input: "zzzz", timedOut: true })).toBeNull();
  });
});
