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
  suggest(s: { userId: string; promptSlug: string; rawInput: string }): Promise<void>;
}
