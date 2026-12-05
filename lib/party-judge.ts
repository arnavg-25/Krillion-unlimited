/**
 * Judge one Puffer Party answer (SPEC.md §5). Pure: the server gathers the
 * prompt's answers and crowd counts, this decides. A valid answer passes
 * the puffer; a repeat or anything off the chart doesn't.
 */
import { buildAnswerIndex, matchAnswer, MAX_INPUT_LENGTH } from "@/lib/match";
import type { CrowdStats, RevealAnswer } from "@/lib/reveal";
import { scoreAnswer } from "@/lib/scoring";
import type { TierKey } from "@/lib/tiers";

export type PartyVerdict =
  | {
      result: "valid";
      answerId: number;
      answer: string;
      tier: TierKey;
      points: number;
    }
  /** Someone already said it on this prompt. */
  | { result: "repeat"; answerId: number; answer: string }
  | { result: "invalid"; reason: "empty" | "no_match" | "ambiguous" };

export function judgePartyAnswer(opts: {
  answers: readonly RevealAnswer[];
  stats: CrowdStats;
  input: string;
  /** Answer ids already said on this prompt. */
  used: readonly number[];
}): PartyVerdict {
  const input = opts.input.trim().slice(0, MAX_INPUT_LENGTH);
  const match = matchAnswer(input, buildAnswerIndex(opts.answers));
  if (!match.matched) return { result: "invalid", reason: match.reason };
  const answer = opts.answers.find((a) => a.id === match.answerId);
  if (!answer) return { result: "invalid", reason: "no_match" };
  if (opts.used.includes(answer.id))
    return { result: "repeat", answerId: answer.id, answer: answer.canonical };
  const score = scoreAnswer(answer, {
    answerPlays: opts.stats.byAnswer.get(answer.id) ?? 0,
    promptPlays: opts.stats.total,
  });
  // A matched answer always has a tier; the guard keeps the type honest.
  if (!score.tier) return { result: "invalid", reason: "no_match" };
  return {
    result: "valid",
    answerId: answer.id,
    answer: answer.canonical,
    tier: score.tier,
    points: score.points,
  };
}
