"use client";

import type { DailyResult, DailyState } from "@/lib/daily-server";
import { localStore } from "@/lib/local-store";
import type { TierKey } from "@/lib/tiers";

export type { DailyResult, DailyState };

/**
 * Practice waters (no Supabase) can't keep daily progress on the server,
 * so this browser keeps it. With Supabase on, the server's plays win.
 */
export const practiceDailyStore = localStore<{
  date: string;
  results: DailyResult[];
}>("fathom:daily", {
  date: "",
  results: [],
});

/** Server state with practice progress folded in. */
export function withPracticeProgress(state: DailyState): DailyState {
  if (!state.practice) return state;
  const local = practiceDailyStore.get();
  const results = local.date === state.date ? local.results : [];
  return { ...state, results, done: results.length >= state.size };
}

/**
 * On-screen squares for the share card: deeper = darker, a miss is ink.
 * The copied text uses the emoji squares from lib/daily.ts.
 */
export const TILE_BG: Record<TierKey | "miss", string> = {
  miss: "bg-ink",
  plankton: "bg-paper",
  red_herring: "bg-coral",
  shoal: "bg-foam",
  rare_catch: "bg-kelp",
  deep_cut: "bg-deep",
  leviathan: "bg-buoy",
};

export const totalDepth = (results: readonly DailyResult[]) =>
  results.reduce((sum, r) => sum + r.points * 10, 0);
