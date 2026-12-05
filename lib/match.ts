/**
 * Answer matching (SPEC.md §2). Pure: no I/O, no globals, fully tested.
 *
 *   1. Normalize (case, Unicode NFKD, diacritics, punctuation, leading
 *      article, whitespace; a # or + right after a letter is spelled out),
 *      then compare on a space-free key so
 *      "Spider-Man", "spider man" and "Spiderman" are the same answer.
 *   2. Exact match against canonical answers and aliases, with a simple
 *      plural strip/add only when that form exists in the answer set.
 *   3. Loose match: same words in any order, common synonyms folded
 *      ("throw" = "toss"), filler words ("game", "the", "of") dropped, so
 *      "football throw" finds "Football toss" and "Kong Donkey" still lands.
 *   4. Fuzzy fallback with Damerau-Levenshtein: ≤1 edit for 4–6 chars,
 *      ≤2 for 7+, never under 4 chars.
 *   5. If two different answers fit equally well, reject rather than guess.
 */

export const MAX_INPUT_LENGTH = 80;

export interface AnswerEntry {
  id: number;
  canonical: string;
  aliases?: readonly string[];
}

export interface AnswerIndex {
  /** match key → answer ids that produce it (more than one = ambiguous data) */
  readonly byKey: ReadonlyMap<string, readonly number[]>;
  /** loose key (words sorted, synonyms folded, filler dropped) → answer ids */
  readonly byLoose: ReadonlyMap<string, readonly number[]>;
}

export type MatchResult =
  | {
      matched: true;
      answerId: number;
      method: "exact" | "plural" | "loose" | "fuzzy";
      distance: number;
    }
  | {
      matched: false;
      reason: "empty" | "no_match" | "ambiguous";
      candidates: number[];
    };

/** Letters NFKD does not decompose into a base letter + mark. */
const SPECIAL_LETTERS: Record<string, string> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  ł: "l",
  đ: "d",
  ð: "d",
  þ: "th",
  ı: "i",
};

const LEADING_ARTICLE = /^(?:the|a|an) (?=\S)/;

/**
 * Human-readable normalized form: lowercase, no diacritics, punctuation
 * turned into spaces (apostrophes dropped), leading the/a/an removed,
 * whitespace collapsed.
 */
export function normalize(raw: string): string {
  let s = raw
    .slice(0, MAX_INPUT_LENGTH * 2)
    .normalize("NFKD")
    .toLowerCase();
  s = s.replace(/\p{M}+/gu, "");
  s = s.replace(/[ßæœøłđðþı]/g, (ch) => SPECIAL_LETTERS[ch] ?? ch);
  s = s.replace(/&/g, " and ");
  // "C#", "C++", "A+": a sharp or plus straight after a letter is part of the name.
  s = s
    .replace(/(?<=\p{L})#/gu, " sharp")
    .replace(/(?<=\p{L})(\+{1,2})/gu, (m) => " plus".repeat(m.length));
  // Apostrophes join words ("McDonald's" → "mcdonalds"); other punctuation separates.
  s = s.replace(/['’‘`´ʼ]/g, "");
  s = s.replace(/[^\p{L}\p{N}]+/gu, " ");
  s = s.trim().replace(/\s+/g, " ");
  s = s.replace(LEADING_ARTICLE, "");
  return s;
}

/** The comparison key: normalized with spaces removed. */
export function matchKey(raw: string): string {
  return normalize(raw).replace(/ /g, "");
}

/** Words that mean the same thing in an answer. */
const SYNONYMS: Record<string, string> = {
  throw: "toss",
  throwing: "toss",
  tossing: "toss",
  chuck: "toss",
  hoops: "hoop",
  basket: "hoop",
  bball: "basketball",
  footy: "football",
  mr: "mister",
  st: "saint",
  dr: "doctor",
  mt: "mount",
  colour: "color",
  grey: "gray",
};
/** Words that don't change which answer you meant. */
const FILLER = new Set(["the", "a", "an", "of", "game", "games", "and"]);

/**
 * Order-free key: normalized words, synonyms folded, filler dropped, a
 * trailing plural s trimmed, sorted. Empty when nothing meaningful is left.
 */
export function looseKey(raw: string): string {
  const words = normalize(raw)
    .split(" ")
    .map((w) => SYNONYMS[w] ?? w)
    .filter((w) => w && !FILLER.has(w))
    .map((w) =>
      w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w,
    );
  return words.sort().join(" ");
}

function add(map: Map<string, number[]>, key: string, id: number) {
  if (!key) return;
  const ids = map.get(key);
  if (!ids) map.set(key, [id]);
  else if (!ids.includes(id)) ids.push(id);
}

export function buildAnswerIndex(entries: readonly AnswerEntry[]): AnswerIndex {
  const byKey = new Map<string, number[]>();
  const byLoose = new Map<string, number[]>();
  for (const entry of entries) {
    for (const form of [entry.canonical, ...(entry.aliases ?? [])]) {
      add(byKey, matchKey(form), entry.id);
      add(byLoose, looseKey(form), entry.id);
    }
  }
  return { byKey, byLoose };
}

/** Singular/plural variants of a key, tried only if they exist in the index. */
function pluralVariants(key: string): string[] {
  const out: string[] = [];
  if (key.length > 3 && key.endsWith("es")) out.push(key.slice(0, -2));
  if (key.length > 2 && key.endsWith("s") && !key.endsWith("ss"))
    out.push(key.slice(0, -1));
  out.push(`${key}s`, `${key}es`);
  return out;
}

/** Allowed edit distance for a fuzzy match, by the shorter string's length. */
export function fuzzyThreshold(length: number): number {
  if (length < 4) return 0;
  if (length <= 6) return 1;
  return 2;
}

/**
 * Unrestricted Damerau-Levenshtein distance (insert, delete, substitute,
 * transpose adjacent), over Unicode code points.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const s = Array.from(a);
  const t = Array.from(b);
  const n = s.length;
  const m = t.length;
  if (n === 0) return m;
  if (m === 0) return n;

  const INF = n + m;
  const lastRow = new Map<string, number>();
  // (n+2) x (m+2) matrix with a sentinel border.
  const d: number[][] = Array.from({ length: n + 2 }, () =>
    new Array<number>(m + 2).fill(0),
  );
  d[0][0] = INF;
  for (let i = 0; i <= n; i++) {
    d[i + 1][0] = INF;
    d[i + 1][1] = i;
  }
  for (let j = 0; j <= m; j++) {
    d[0][j + 1] = INF;
    d[1][j + 1] = j;
  }

  for (let i = 1; i <= n; i++) {
    let lastMatchCol = 0;
    for (let j = 1; j <= m; j++) {
      const i1 = lastRow.get(t[j - 1]) ?? 0;
      const j1 = lastMatchCol;
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      if (cost === 0) lastMatchCol = j;
      d[i + 1][j + 1] = Math.min(
        d[i][j] + cost, // substitute / match
        d[i + 1][j] + 1, // insert
        d[i][j + 1] + 1, // delete
        d[i1][j1] + (i - i1 - 1) + 1 + (j - j1 - 1), // transpose
      );
    }
    lastRow.set(s[i - 1], i);
  }
  return d[n + 1][m + 1];
}

function codePointLength(s: string): number {
  return Array.from(s).length;
}

export function matchAnswer(input: string, index: AnswerIndex): MatchResult {
  const key = matchKey(input.slice(0, MAX_INPUT_LENGTH));
  if (!key) return { matched: false, reason: "empty", candidates: [] };

  // 1. Exact.
  const exact = index.byKey.get(key);
  if (exact) {
    return exact.length === 1
      ? { matched: true, answerId: exact[0], method: "exact", distance: 0 }
      : { matched: false, reason: "ambiguous", candidates: [...exact] };
  }

  // 2. Plural strip/add, only onto forms that exist.
  const pluralIds = new Set<number>();
  for (const variant of pluralVariants(key)) {
    for (const id of index.byKey.get(variant) ?? []) pluralIds.add(id);
  }
  if (pluralIds.size === 1) {
    return {
      matched: true,
      answerId: [...pluralIds][0],
      method: "plural",
      distance: 0,
    };
  }
  if (pluralIds.size > 1) {
    return { matched: false, reason: "ambiguous", candidates: [...pluralIds] };
  }

  // 3. Loose: word order, synonyms and filler don't matter.
  const loose = looseKey(input.slice(0, MAX_INPUT_LENGTH));
  const looseIds =
    loose.replace(/ /g, "").length >= 3 ? index.byLoose.get(loose) : undefined;
  if (looseIds) {
    return looseIds.length === 1
      ? { matched: true, answerId: looseIds[0], method: "loose", distance: 0 }
      : { matched: false, reason: "ambiguous", candidates: [...looseIds] };
  }

  // 4. Fuzzy. Never under 4 characters, on either side.
  const inputLength = codePointLength(key);
  if (inputLength < 4)
    return { matched: false, reason: "no_match", candidates: [] };

  const best = new Map<number, number>(); // answerId → closest distance
  const scan = (
    probe: string,
    keys: ReadonlyMap<string, readonly number[]>,
    squash: boolean,
  ) => {
    const probeLength = codePointLength(probe);
    if (probeLength < 4) return;
    for (const [rawKey, ids] of keys) {
      const candidateKey = squash ? rawKey.replace(/ /g, "") : rawKey;
      const candidateLength = codePointLength(candidateKey);
      const limit = fuzzyThreshold(Math.min(probeLength, candidateLength));
      if (limit === 0 || Math.abs(candidateLength - probeLength) > limit)
        continue;
      const distance = damerauLevenshtein(probe, candidateKey);
      if (distance > limit) continue;
      for (const id of ids) {
        const prev = best.get(id);
        if (prev === undefined || distance < prev) best.set(id, distance);
      }
    }
  };
  scan(key, index.byKey, false);
  // A typo on top of reordered or swapped words ("fooball throw").
  if (best.size === 0) scan(loose.replace(/ /g, ""), index.byLoose, true);

  if (best.size === 0)
    return { matched: false, reason: "no_match", candidates: [] };
  // 5. Two different answers within distance: don't guess.
  if (best.size > 1)
    return {
      matched: false,
      reason: "ambiguous",
      candidates: [...best.keys()],
    };
  const [[answerId, distance]] = [...best];
  return { matched: true, answerId, method: "fuzzy", distance };
}
