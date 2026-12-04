import { describe, expect, it } from "vitest";
import { toAnswerRows, validateSeedFiles } from "@/lib/seed/validate";

/** A valid 40-answer prompt: 1 gem + 2 red herrings + 5/8/14/10. */
function makePrompt(overrides: Record<string, unknown> = {}) {
  const words = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix} ${String.fromCharCode(97 + i)}${i}`);
  return {
    slug: "test-prompt",
    text: "Name a test thing",
    difficulty: 2,
    gem: "Gemstone",
    redHerrings: ["Herring one", "Herring two"],
    tiers: {
      plankton: words("plank", 5),
      shoal: words("shoal", 8),
      rare_catch: words("rare", 14),
      deep_cut: words("deep", 10),
    },
    ...overrides,
  };
}

const file = (prompts: unknown[], name = "food-drink-1.json", pack = "food-drink") => ({
  name,
  data: { pack, prompts },
});

const messages = (issues: { message: string }[]) => issues.map((i) => i.message).join("\n");

describe("validateSeedFiles", () => {
  it("accepts a well-formed file with no errors", () => {
    const report = validateSeedFiles([file([makePrompt()])]);
    expect(messages(report.errors)).toBe("");
    expect(report.prompts).toHaveLength(1);
    expect(report.prompts[0].answers).toHaveLength(40);
  });

  it("flattens tiers, gem and red herrings into rows", () => {
    const report = validateSeedFiles([file([makePrompt({ aliases: { Gemstone: ["gem stone rock"] } })])]);
    const rows = report.prompts[0].answers;
    expect(rows.filter((r) => r.isGem)).toEqual([
      { canonical: "Gemstone", seedTier: "leviathan", isGem: true, isRedHerring: false, aliases: ["gem stone rock"] },
    ]);
    expect(rows.filter((r) => r.isRedHerring).map((r) => r.seedTier)).toEqual(["red_herring", "red_herring"]);
  });

  it("rejects schema problems", () => {
    expect(validateSeedFiles([file([makePrompt({ difficulty: 4 })])]).errors.length).toBeGreaterThan(0);
    expect(validateSeedFiles([file([makePrompt({ redHerrings: [] })])]).errors.length).toBeGreaterThan(0);
    expect(validateSeedFiles([file([makePrompt({ redHerrings: ["a1", "b2", "c3", "d4"] })])]).errors.length).toBeGreaterThan(0);
    expect(validateSeedFiles([file([makePrompt({ slug: "Not Kebab" })])]).errors.length).toBeGreaterThan(0);
    expect(validateSeedFiles([file([makePrompt({ extra: true })])]).errors.length).toBeGreaterThan(0);
    expect(validateSeedFiles([file([makePrompt()], "food-drink-1.json", "cooking")]).errors.length).toBeGreaterThan(0);
  });

  it("requires exactly one gem (the schema allows only a single string)", () => {
    expect(validateSeedFiles([file([makePrompt({ gem: ["a", "b"] })])]).errors.length).toBeGreaterThan(0);
    expect(validateSeedFiles([file([makePrompt({ gem: undefined })])]).errors.length).toBeGreaterThan(0);
  });

  it("enforces the minimum and maximum answer counts", () => {
    const short = makePrompt({ tiers: { plankton: ["a1", "b2", "c3"], shoal: [], rare_catch: [], deep_cut: ["d4"] } });
    expect(messages(validateSeedFiles([file([short])]).errors)).toMatch(/only 7 answers/);
  });

  it("rejects answers that collide after normalizing", () => {
    const p = makePrompt();
    (p.tiers as Record<string, string[]>).deep_cut.push("The Plank A0");
    expect(messages(validateSeedFiles([file([p])]).errors)).toMatch(/same answer to the matcher/);
  });

  it("rejects aliases that collide with another answer or point nowhere", () => {
    const collide = makePrompt({ aliases: { Gemstone: ["plank a0"] } });
    expect(messages(validateSeedFiles([file([collide])]).errors)).toMatch(/collides with "plank a0"/);
    const orphan = makePrompt({ aliases: { Nope: ["x"] } });
    expect(messages(validateSeedFiles([file([orphan])]).errors)).toMatch(/not an answer/);
  });

  it("warns about redundant aliases instead of failing", () => {
    const report = validateSeedFiles([file([makePrompt({ aliases: { Gemstone: ["GEMSTONE!"] } })])]);
    expect(report.errors).toHaveLength(0);
    expect(messages(report.warnings)).toMatch(/redundant/);
  });

  it("rejects duplicate slugs and duplicate prompt text across files", () => {
    const report = validateSeedFiles([
      file([makePrompt()]),
      file([makePrompt({ text: "Name a TEST thing!" })], "food-drink-2.json"),
    ]);
    expect(messages(report.errors)).toMatch(/slug also used/);
    expect(messages(report.errors)).toMatch(/same prompt text/);
  });

  it("checks the file name against the pack", () => {
    expect(messages(validateSeedFiles([file([makePrompt()], "music-1.json")]).errors)).toMatch(/pack is "food-drink"/);
    expect(messages(validateSeedFiles([file([makePrompt()], "food.json")]).errors)).toMatch(/<pack>-<n>\.json/);
  });

  it("caps a file at 10 prompts", () => {
    const prompts = Array.from({ length: 11 }, (_, i) => makePrompt({ slug: `p-${i}`, text: `Name thing ${i}` }));
    expect(validateSeedFiles([file(prompts)]).errors.length).toBeGreaterThan(0);
  });

  it("warns when the tier distribution drifts from the guide", () => {
    const p = makePrompt({
      tiers: {
        plankton: Array.from({ length: 12 }, (_, i) => `plank ${i}x`),
        shoal: ["s1x"],
        rare_catch: Array.from({ length: 6 }, (_, i) => `rare ${i}x`),
        deep_cut: Array.from({ length: 18 }, (_, i) => `deep ${i}x`),
      },
    });
    const report = validateSeedFiles([file([p])]);
    expect(report.errors).toHaveLength(0);
    expect(messages(report.warnings)).toMatch(/plankton/);
  });

  it("warns about answers within typo distance of each other", () => {
    const p = makePrompt();
    (p.tiers as Record<string, string[]>).deep_cut.push("Mario", "Maria");
    expect(messages(validateSeedFiles([file([p])]).warnings)).toMatch(/"Mario" and "Maria"/);
  });
});

describe("toAnswerRows", () => {
  it("defaults missing aliases to an empty list", () => {
    const rows = toAnswerRows({ ...makePrompt(), aliases: {}, dailyEligible: true } as never);
    expect(rows.every((r) => Array.isArray(r.aliases))).toBe(true);
  });
});
