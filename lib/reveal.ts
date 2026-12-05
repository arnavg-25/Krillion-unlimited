/**
 * Build the reveal for one submission (SPEC.md §2 round flow, step 4).
 * Pure: answers, crowd counts and the match come in; the payload the
 * client shows goes out. Only this payload ever leaves the server, and
 * only after the player has answered.
 */
import { matchAnswer, buildAnswerIndex, MAX_INPUT_LENGTH } from "@/lib/match";
import { CROWD_MIN_PLAYS, scoreAnswer } from "@/lib/scoring";
import type { TierKey } from "@/lib/tiers";

export interface RevealAnswer {
  id: number;
  canonical: string;
  seedTier: TierKey;
  isGem: boolean;
  isRedHerring: boolean;
  aliases: readonly string[];
}

export interface CrowdStats {
  /** Valid plays on this prompt. */
  total: number;
  /** answer id → valid plays */
  byAnswer: ReadonlyMap<number, number>;
}

export type Outcome =
  "matched" | "no_match" | "ambiguous" | "empty" | "timeout";

export interface Reveal {
  outcome: Outcome;
  input: string;
  /** Canonical answer the input matched, if any. */
  answer: string | null;
  answerId: number | null;
  tier: TierKey | null;
  points: number;
  depth: number;
  /** Share of players who gave this answer, whole percent; null until the crowd is big enough. */
  sharePct: number | null;
  crowdPlays: number;
  /** Five most common answers: crowd counts once there are enough plays, curated plankton before that. */
  common: { answer: string; pct: number | null }[];
  commonSource: "crowd" | "chart";
  gem: string;
}

/**
 * A typed answer that isn't on the chart doesn't end the round: the
 * player is told "not an answer" and keeps going until the timer runs
 * out. Returns why it didn't count, or null when it should be scored
 * (a match, a pass with nothing typed, or a timeout).
 */
export function needsRetry(opts: {
  answers: readonly RevealAnswer[];
  input: string;
  timedOut: boolean;
}): "not_an_answer" | "ambiguous" | null {
  if (opts.timedOut) return null;
  const input = opts.input.trim().slice(0, MAX_INPUT_LENGTH);
  if (!input) return null;
  const result = matchAnswer(input, buildAnswerIndex(opts.answers));
  if (result.matched) return null;
  return result.reason === "ambiguous" ? "ambiguous" : "not_an_answer";
}

export function buildReveal(opts: {
  answers: readonly RevealAnswer[];
  stats: CrowdStats;
  input: string;
  timedOut: boolean;
}): Reveal {
  const { answers, stats, timedOut } = opts;
  const input = opts.input.trim().slice(0, MAX_INPUT_LENGTH);
  const byId = new Map(answers.map((a) => [a.id, a]));
  const gem = answers.find((a) => a.isGem)?.canonical ?? "";

  let outcome: Outcome = "timeout";
  let matched: RevealAnswer | null = null;
  if (!timedOut) {
    const result = matchAnswer(input, buildAnswerIndex(answers));
    if (result.matched) {
      matched = byId.get(result.answerId) ?? null;
      outcome = matched ? "matched" : "no_match";
    } else {
      outcome = result.reason;
    }
  }

  const answerPlays = matched ? (stats.byAnswer.get(matched.id) ?? 0) : 0;
  const score = scoreAnswer(matched, { answerPlays, promptPlays: stats.total });
  const crowdReady = stats.total >= CROWD_MIN_PLAYS;

  let common: Reveal["common"];
  let commonSource: Reveal["commonSource"];
  if (crowdReady) {
    commonSource = "crowd";
    common = [...stats.byAnswer.entries()]
      .filter(([id]) => byId.has(id))
      .sort(
        (a, b) =>
          b[1] - a[1] ||
          byId.get(a[0])!.canonical.localeCompare(byId.get(b[0])!.canonical),
      )
      .slice(0, 5)
      .map(([id, n]) => ({
        answer: byId.get(id)!.canonical,
        pct: Math.round((n / stats.total) * 100),
      }));
  } else {
    commonSource = "chart";
    common = answers
      .filter((a) => a.seedTier === "plankton" && !a.isGem && !a.isRedHerring)
      .slice(0, 5)
      .map((a) => ({ answer: a.canonical, pct: null }));
  }

  return {
    outcome,
    input,
    answer: matched?.canonical ?? null,
    answerId: matched?.id ?? null,
    tier: score.tier,
    points: score.points,
    depth: score.depth,
    sharePct:
      matched && crowdReady
        ? Math.round((answerPlays / stats.total) * 100)
        : null,
    crowdPlays: stats.total,
    common,
    commonSource,
    gem,
  };
}
