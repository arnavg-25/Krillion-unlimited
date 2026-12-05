/**
 * Tier assignment (SPEC.md §2). Pure: the server gathers counts, this
 * decides the tier. The client never calls this to award points.
 *
 *   gem          → leviathan (always)
 *   red herring  → red_herring (always)
 *   plays < 30   → seed tier
 *   otherwise    → tier observed from the answer's share of plays,
 *                  clamped to at most one step from the seed tier.
 */
import { TIERS, depthMeters, type TierKey } from "@/lib/tiers";

/** Below this many valid plays on a prompt, the curated seed tier stands. */
export const CROWD_MIN_PLAYS = 30;

/** Crowd tiers, shallow → deep. Gems and red herrings are curated-only. */
export const CROWD_LADDER = [
  "plankton",
  "shoal",
  "rare_catch",
  "deep_cut",
] as const;
export type CrowdTier = (typeof CROWD_LADDER)[number];

/** Share thresholds as whole percentages so boundaries are exact (no float error). */
const SHARE_PERCENT = { plankton: 20, shoal: 7, rare_catch: 2 } as const;

export interface ScoredAnswer {
  /** Curated tier from the seed data. */
  seedTier: TierKey;
  isGem: boolean;
  isRedHerring: boolean;
}

export interface CrowdCounts {
  /** Valid plays of this answer on this prompt. */
  answerPlays: number;
  /** Total valid plays on this prompt. */
  promptPlays: number;
}

export type ScoreSource = "gem" | "red_herring" | "seed" | "crowd" | "none";

export interface Score {
  /** null = timeout or not on the chart */
  tier: TierKey | null;
  points: number;
  depth: number;
  source: ScoreSource;
  /** Crowd tier before clamping toward the seed (crowd source only). */
  observedTier?: CrowdTier;
}

const NOT_ON_THE_CHART: Score = {
  tier: null,
  points: 0,
  depth: 0,
  source: "none",
};

function score(
  tier: TierKey,
  source: ScoreSource,
  observedTier?: CrowdTier,
): Score {
  const points = TIERS[tier].points;
  return {
    tier,
    points,
    depth: depthMeters(points),
    source,
    ...(observedTier ? { observedTier } : {}),
  };
}

function wholeCount(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * Seed tier on the crowd ladder. A non-flagged answer seeded as a curated-only
 * tier is bad data (scripts/validate-seed.ts rejects it); treat it as the
 * nearest crowd tier rather than failing a live round.
 */
export function seedOnLadder(seedTier: TierKey): CrowdTier {
  if (seedTier === "leviathan") return "deep_cut";
  if (seedTier === "red_herring") return "plankton";
  return seedTier;
}

/** Tier the crowd alone would give, from this answer's share of plays. */
export function observedTier(
  answerPlays: number,
  promptPlays: number,
): CrowdTier {
  const a = wholeCount(answerPlays);
  const p = wholeCount(promptPlays);
  if (p === 0) return "deep_cut";
  // share >= X%  ⇔  a * 100 >= X * p
  if (a * 100 >= SHARE_PERCENT.plankton * p) return "plankton";
  if (a * 100 >= SHARE_PERCENT.shoal * p) return "shoal";
  if (a * 100 >= SHARE_PERCENT.rare_catch * p) return "rare_catch";
  return "deep_cut";
}

/** Move `observed` toward `seed` so it is at most one ladder step away. */
export function clampToSeed(observed: CrowdTier, seed: CrowdTier): CrowdTier {
  const o = CROWD_LADDER.indexOf(observed);
  const s = CROWD_LADDER.indexOf(seed);
  const clamped = Math.min(Math.max(o, s - 1), s + 1);
  return CROWD_LADDER[clamped];
}

/**
 * Score one submission. Pass `null` for a timeout or an unmatched answer.
 * Counts are the prompt's valid plays as the server sees them for this round.
 */
export function scoreAnswer(
  answer: ScoredAnswer | null,
  counts: CrowdCounts,
): Score {
  if (!answer) return NOT_ON_THE_CHART;
  if (answer.isGem) return score("leviathan", "gem");
  if (answer.isRedHerring) return score("red_herring", "red_herring");

  const seed = seedOnLadder(answer.seedTier);
  const promptPlays = wholeCount(counts.promptPlays);
  if (promptPlays < CROWD_MIN_PLAYS) return score(seed, "seed");

  const answerPlays = Math.min(wholeCount(counts.answerPlays), promptPlays);
  const observed = observedTier(answerPlays, promptPlays);
  return score(clampToSeed(observed, seed), "crowd", observed);
}

/** Sum of a run's points, for totals. */
export function totalPoints(scores: readonly Pick<Score, "points">[]): number {
  return scores.reduce((sum, s) => sum + s.points, 0);
}
