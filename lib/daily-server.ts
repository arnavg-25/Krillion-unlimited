import "server-only";

import type { Bank, PromptCard } from "@/lib/bank";
import type { DailyPlay } from "@/lib/bank/types";
import { chicagoDate, dayNumber, nextDailyAt } from "@/lib/daily";
import type { TierKey } from "@/lib/tiers";

/** One finished dive on the results screen. Only played prompts are ever sent. */
export interface DailyResult {
  index: number;
  slug: string;
  text: string;
  packName: string;
  input: string;
  answer: string | null;
  tier: TierKey | null;
  points: number;
}

export interface DailyState {
  date: string;
  number: number | null;
  size: number;
  results: DailyResult[];
  done: boolean;
  /** When the next daily opens (ms since epoch). */
  nextAt: number;
  practice: boolean;
}

export interface DailyContext {
  date: string;
  set: PromptCard[];
  plays: DailyPlay[];
}

/** Today's set and this player's plays on it. Null when no set can be made. */
export async function loadDaily(
  bank: Bank,
  player: string,
  now: number,
): Promise<DailyContext | null> {
  const date = chicagoDate(now);
  const set = await bank.getDailySet(date);
  if (!set) return null;
  const plays = await bank.getDailyPlays(player, date);
  return { date, set, plays };
}

export function dailyResults(ctx: DailyContext): DailyResult[] {
  const bySlug = new Map(ctx.plays.map((p) => [p.slug, p]));
  return ctx.set.flatMap((card, index): DailyResult[] => {
    const play = bySlug.get(card.slug);
    return play
      ? [
          {
            index,
            slug: card.slug,
            text: card.text,
            packName: card.packName,
            input: play.input,
            answer: play.answer,
            tier: play.tier,
            points: play.points,
          },
        ]
      : [];
  });
}

export function dailyState(
  ctx: DailyContext,
  bank: Bank,
  now: number,
): DailyState {
  const results = dailyResults(ctx);
  return {
    date: ctx.date,
    number: dayNumber(ctx.date),
    size: ctx.set.length,
    results,
    done: results.length === ctx.set.length,
    nextAt: nextDailyAt(now),
    practice: bank.kind === "seed",
  };
}
