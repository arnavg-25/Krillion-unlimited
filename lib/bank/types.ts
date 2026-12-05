import type { CrowdStats, RevealAnswer } from "@/lib/reveal";
import type { TierKey } from "@/lib/tiers";

/** What a client may see about a prompt before answering. */
export interface PromptCard {
  slug: string;
  text: string;
  pack: string;
  packName: string;
}

export interface PlayRecord {
  userId: string;
  promptSlug: string;
  answerId: number | null;
  rawInput: string;
  tier: TierKey | null;
  points: number;
  /** Defaults to "unlimited". Daily plays carry their daily date. */
  mode?: "unlimited" | "daily";
  dailyDate?: string;
}

/** A finished daily dive, as the results screen shows it. */
export interface DailyPlay {
  slug: string;
  input: string;
  /** Canonical answer matched, if any. */
  answer: string | null;
  tier: TierKey | null;
  points: number;
}

/** Thrown by recordPlay when this daily prompt already has a play. */
export class AlreadyPlayedError extends Error {
  constructor() {
    super("already_played");
  }
}

/**
 * Server-only source of prompts and answers. Two implementations:
 * Supabase (real play, crowd stats) and the seed files (no keys yet,
 * nothing persisted).
 */
export interface Bank {
  kind: "supabase" | "seed";
  listPrompts(pack?: string): Promise<PromptCard[]>;
  getPrompt(slug: string): Promise<PromptCard | null>;
  getAnswers(slug: string): Promise<RevealAnswer[] | null>;
  getStats(slug: string): Promise<CrowdStats>;
  recordPlay(play: PlayRecord): Promise<void>;
  /** The 7 prompts for a daily date, in order; created on first use. Null if the pool can't fill a set. */
  getDailySet(date: string): Promise<PromptCard[] | null>;
  /** This player's daily plays for a date. The practice bank keeps none. */
  getDailyPlays(userId: string, date: string): Promise<DailyPlay[]>;
  /**
   * When this player was first shown this daily prompt (ms since epoch),
   * recording now if it's the first time. The practice bank can't remember: now.
   */
  startDailyPrompt(userId: string, date: string, slug: string): Promise<number>;
  suggest(s: {
    userId: string;
    promptSlug: string;
    rawInput: string;
  }): Promise<void>;
}
