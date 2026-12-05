import { describe, expect, it } from "vitest";
import {
  buildAnswerIndex,
  damerauLevenshtein,
  fuzzyThreshold,
  matchAnswer,
  matchKey,
  normalize,
  type AnswerEntry,
} from "@/lib/match";

const pasta: AnswerEntry[] = [
  { id: 1, canonical: "Spaghetti" },
  { id: 2, canonical: "Penne" },
  {
    id: 3,
    canonical: "Fettuccine Alfredo",
    aliases: ["Alfredo", "Fettucine Alfredo"],
  },
  { id: 4, canonical: "Taco" },
  { id: 5, canonical: "Tomato" },
  { id: 6, canonical: "Glass" },
  { id: 7, canonical: "Nachos" },
];

const bands: AnswerEntry[] = [
  { id: 10, canonical: "The Beatles", aliases: ["Fab Four"] },
  { id: 11, canonical: "Pokémon" },
  { id: 12, canonical: "Spider-Man" },
  { id: 13, canonical: "McDonald's" },
  { id: 14, canonical: "Mötley Crüe" },
  { id: 15, canonical: "Guns N' Roses" },
  { id: 16, canonical: "Simon & Garfunkel" },
];

const short: AnswerEntry[] = [
  { id: 20, canonical: "car" },
  { id: 21, canonical: "bus" },
];

const expectMatch = (input: string, entries: AnswerEntry[], id: number) => {
  const result = matchAnswer(input, buildAnswerIndex(entries));
  expect(result, `"${input}"`).toMatchObject({ matched: true, answerId: id });
  return result;
};

const expectReject = (
  input: string,
  entries: AnswerEntry[],
  reason?: string,
) => {
  const result = matchAnswer(input, buildAnswerIndex(entries));
  expect(result.matched, `"${input}"`).toBe(false);
  if (reason) expect(result).toMatchObject({ reason });
  return result;
};

describe("normalize", () => {
  it("lowercases, trims and collapses whitespace", () => {
    expect(normalize("  Big   MAC  ")).toBe("big mac");
  });

  it("strips diacritics via NFKD", () => {
    expect(normalize("Pokémon")).toBe("pokemon");
    expect(normalize("Crème Brûlée")).toBe("creme brulee");
    expect(normalize("Mötley Crüe")).toBe("motley crue");
  });

  it("folds letters NFKD leaves alone", () => {
    expect(normalize("Straße")).toBe("strasse");
    expect(normalize("Ærø")).toBe("aero");
  });

  it("decomposes compatibility forms (full-width, ligatures)", () => {
    expect(normalize("Ｐｏｋｅｍｏｎ")).toBe("pokemon");
    expect(normalize("ﬁsh")).toBe("fish");
  });

  it("drops apostrophes and turns other punctuation into spaces", () => {
    expect(normalize("McDonald's")).toBe("mcdonalds");
    expect(normalize("Spider-Man!")).toBe("spider man");
    expect(normalize("U.S.A.")).toBe("u s a");
  });

  it("strips a single leading article", () => {
    expect(normalize("The Beatles")).toBe("beatles");
    expect(normalize("a bug's life")).toBe("bugs life");
    expect(normalize("An Officer")).toBe("officer");
  });

  it("keeps an article that is the whole answer or part of a word", () => {
    expect(normalize("The")).toBe("the");
    expect(normalize("Theory")).toBe("theory");
    expect(normalize("Anchovy")).toBe("anchovy");
  });

  it("returns empty for punctuation-only input", () => {
    expect(normalize("  ?!  ")).toBe("");
  });
});

describe("matchKey", () => {
  it("removes spaces so spacing and hyphen variants agree", () => {
    expect(matchKey("Spider-Man")).toBe(matchKey("spiderman"));
    expect(matchKey("spider man")).toBe("spiderman");
  });

  it("keeps C, C# and C++ apart by spelling out a # or + after a letter", () => {
    expect(matchKey("C")).toBe("c");
    expect(matchKey("C#")).toBe("csharp");
    expect(matchKey("c sharp")).toBe("csharp");
    expect(matchKey("C++")).toBe("cplusplus");
    expect(matchKey("Disney+")).toBe(matchKey("Disney Plus"));
    expect(matchKey("F#")).not.toBe(matchKey("F"));
  });

  it("leaves a # or + that does not follow a letter as punctuation", () => {
    expect(matchKey("#1 Hit")).toBe("1hit");
    expect(matchKey("1+1")).toBe("11");
  });
});

describe("damerauLevenshtein", () => {
  it.each([
    ["", "", 0],
    ["abc", "", 3],
    ["", "abc", 3],
    ["kitten", "sitting", 3],
    ["spagetti", "spaghetti", 1],
    ["ab", "ba", 1], // transposition
    ["penne", "pnene", 1],
    ["ca", "abc", 2], // unrestricted DL (OSA would give 3)
    ["cat", "car", 1],
  ])("%s → %s = %i", (a, b, expected) => {
    expect(damerauLevenshtein(a, b)).toBe(expected);
    expect(damerauLevenshtein(b, a)).toBe(expected);
  });
});

describe("fuzzyThreshold", () => {
  it("follows the spec bands", () => {
    expect(fuzzyThreshold(3)).toBe(0);
    expect(fuzzyThreshold(4)).toBe(1);
    expect(fuzzyThreshold(6)).toBe(1);
    expect(fuzzyThreshold(7)).toBe(2);
    expect(fuzzyThreshold(20)).toBe(2);
  });
});

describe("matchAnswer: exact", () => {
  it("matches canonical answers regardless of case and spacing", () => {
    expect(expectMatch("  SPAGHETTI ", pasta, 1)).toMatchObject({
      method: "exact",
      distance: 0,
    });
  });

  it('treats "The Beatles" and "beatles" as the same', () => {
    expectMatch("beatles", bands, 10);
    expectMatch("The Beatles", bands, 10);
    expectMatch("the beatles", bands, 10);
  });

  it('treats "Pokémon" and "pokemon" as the same', () => {
    expectMatch("pokemon", bands, 11);
    expectMatch("POKÉMON", bands, 11);
  });

  it("matches aliases to their answer", () => {
    expectMatch("alfredo", pasta, 3);
    expectMatch("fab four", bands, 10);
  });

  it("ignores punctuation and spacing differences", () => {
    expectMatch("spiderman", bands, 12);
    expectMatch("spider man", bands, 12);
    expectMatch("mcdonalds", bands, 13);
    expectMatch("Motley Crue", bands, 14);
    expectMatch("guns n roses", bands, 15);
    expectMatch("Simon and Garfunkel", bands, 16);
  });

  it("rejects empty and whitespace-only input", () => {
    expectReject("", pasta, "empty");
    expectReject("   ", pasta, "empty");
    expectReject("!!", pasta, "empty");
  });
});

describe("matchAnswer: plurals", () => {
  it('strips a trailing "s" when the singular exists', () => {
    expect(expectMatch("tacos", pasta, 4)).toMatchObject({ method: "plural" });
  });

  it('strips a trailing "es" when the singular exists', () => {
    expectMatch("tomatoes", pasta, 5);
    expectMatch("glasses", pasta, 6);
  });

  it("accepts the singular of a plural canonical answer", () => {
    expectMatch("nacho", pasta, 7);
  });

  it("does not strip when no such singular exists", () => {
    expectReject("buss", short);
  });
});

describe("matchAnswer: fuzzy", () => {
  it('matches "spagetti" to spaghetti', () => {
    expect(expectMatch("spagetti", pasta, 1)).toMatchObject({
      method: "fuzzy",
      distance: 1,
    });
  });

  it("allows 2 edits for 7+ characters", () => {
    expectMatch("spagheti", pasta, 1); // 1 edit
    expectMatch("spgahetti", pasta, 1); // transposition
    expectMatch("spahgeti", pasta, 1); // 2 edits
  });

  it("allows only 1 edit for 4–6 characters", () => {
    expectMatch("pene", pasta, 2); // 1 edit from "penne"
    expectReject("pnn", pasta); // too short to fuzz at all
    expectReject("pinna", pasta); // 2 edits from "penne", over the limit
  });

  it("uses the alias list for fuzzy matching too", () => {
    expectMatch("alfedo", pasta, 3);
  });

  it('never fuzzy-matches strings under 4 characters ("cat" is not "car")', () => {
    expectReject("cat", short, "no_match");
    expectReject("buz", short, "no_match");
  });

  it("does not fuzz a 4+ char input onto a short answer", () => {
    expectReject("carp", short, "no_match"); // 1 edit from "car", but "car" is under 4
    // With a 4-char neighbour, only that one counts: no ambiguity with "car".
    expectMatch("carz", short.concat([{ id: 22, canonical: "card" }]), 22);
    // A plural of a short answer is still fine: that's a plural, not a fuzzy match.
    expect(expectMatch("cars", short, 20)).toMatchObject({ method: "plural" });
  });

  it("rejects instead of guessing when two answers are within distance", () => {
    const entries: AnswerEntry[] = [
      { id: 30, canonical: "Mario" },
      { id: 31, canonical: "Maria" },
    ];
    const result = expectReject("marib", entries, "ambiguous");
    expect(result).toMatchObject({
      candidates: expect.arrayContaining([30, 31]),
    });
  });

  it("still matches when only one answer is within distance", () => {
    const entries: AnswerEntry[] = [
      { id: 30, canonical: "Mario" },
      { id: 32, canonical: "Luigi" },
    ];
    expectMatch("mairo", entries, 30);
  });

  it("does not count one answer twice through its aliases", () => {
    expectMatch("fettucini alfredo", pasta, 3);
  });

  it("returns no_match for unrelated input", () => {
    expectReject("lasagna", pasta, "no_match");
  });
});

describe("matchAnswer: data and input edge cases", () => {
  it("reports ambiguity when two answers share a key", () => {
    const entries: AnswerEntry[] = [
      { id: 40, canonical: "Seven Up" },
      { id: 41, canonical: "7 Up", aliases: ["seven-up"] },
    ];
    expectReject("sevenup", entries, "ambiguous");
  });

  it("caps very long input", () => {
    expectReject("spaghetti".repeat(50), pasta);
  });

  it("is deterministic and does not mutate the index", () => {
    const index = buildAnswerIndex(pasta);
    const size = index.byKey.size;
    expect(matchAnswer("spagetti", index)).toEqual(
      matchAnswer("spagetti", index),
    );
    expect(index.byKey.size).toBe(size);
  });
});

describe("loose matching", () => {
  const arcade: AnswerEntry[] = [
    { id: 1, canonical: "Football toss", aliases: ["QB toss"] },
    { id: 2, canonical: "Pop-A-Shot", aliases: ["Basketball hoops"] },
    { id: 3, canonical: "Donkey Kong" },
    { id: 4, canonical: "The Simpsons Arcade Game" },
  ];
  const index = buildAnswerIndex(arcade);
  const hit = (input: string) => matchAnswer(input, index);

  it("folds synonyms: throw is toss", () => {
    expect(hit("football throw")).toMatchObject({
      matched: true,
      answerId: 1,
      method: "loose",
    });
    expect(hit("Throwing football")).toMatchObject({
      matched: true,
      answerId: 1,
    });
  });

  it("ignores word order and filler words", () => {
    expect(hit("kong donkey")).toMatchObject({ matched: true, answerId: 3 });
    expect(hit("football toss game")).toMatchObject({
      matched: true,
      answerId: 1,
    });
    expect(hit("simpsons arcade")).toMatchObject({
      matched: true,
      answerId: 4,
    });
    expect(hit("basketball hoop")).toMatchObject({
      matched: true,
      answerId: 2,
    });
  });

  it("still forgives a typo on top", () => {
    expect(hit("fooball throw")).toMatchObject({
      matched: true,
      answerId: 1,
      method: "fuzzy",
    });
  });

  it("doesn't invent answers from filler alone", () => {
    expect(hit("the game")).toMatchObject({ matched: false });
    expect(hit("football")).toMatchObject({ matched: false });
  });
});
