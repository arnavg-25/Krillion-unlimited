import { z } from "zod";
import { currentPlayerId, getBank, roundSecret } from "@/lib/bank";
import { AlreadyPlayedError } from "@/lib/bank/types";
import { isDailyDate } from "@/lib/daily";
import { MAX_INPUT_LENGTH } from "@/lib/match";
import { windowLimiter } from "@/lib/limit";
import { buildReveal, needsRetry } from "@/lib/reveal";
import { verifyRound } from "@/lib/round";

/** "Not an answer" tries are free, but not unlimited: a brake on reading out the bank. */
const tries = windowLimiter(40, 60_000);

const body = z.object({
  token: z.string().max(512),
  input: z
    .string()
    .max(MAX_INPUT_LENGTH * 2)
    .default(""),
  timedOut: z.boolean().default(false),
});

/**
 * Score one daily answer. One play per prompt per player (the database's
 * unique index backs this up); a late answer on the server clock is a miss.
 */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "bad_request" }, { status: 400 });

  const player = await currentPlayerId();
  if (!player) return Response.json({ error: "signed_out" }, { status: 401 });

  const round = verifyRound(parsed.data.token, roundSecret(), Date.now());
  if (!round.ok)
    return Response.json({ error: `round_${round.reason}` }, { status: 409 });
  const date = round.claims.d;
  if (!isDailyDate(date))
    return Response.json({ error: "not_daily" }, { status: 400 });

  const bank = getBank();
  const slug = round.claims.p;
  const set = await bank.getDailySet(date);
  const index = set?.findIndex((c) => c.slug === slug) ?? -1;
  if (!set || index < 0)
    return Response.json({ error: "not_in_set" }, { status: 409 });

  const [answers, stats] = await Promise.all([
    bank.getAnswers(slug),
    bank.getStats(slug),
  ]);
  if (!answers)
    return Response.json({ error: "unknown_prompt" }, { status: 404 });

  const timedOut = parsed.data.timedOut || round.late;
  const retry = needsRetry({ answers, input: parsed.data.input, timedOut });
  if (retry) {
    if (!tries(player))
      return Response.json({ error: "rate_limited" }, { status: 429 });
    // Nothing is recorded: the round goes on.
    return Response.json({ retry });
  }

  const reveal = buildReveal({
    answers,
    stats,
    input: parsed.data.input,
    timedOut,
  });

  try {
    await bank.recordPlay({
      userId: player,
      promptSlug: slug,
      answerId: reveal.answerId,
      rawInput: reveal.input,
      tier: reveal.tier,
      points: reveal.points,
      mode: "daily",
      dailyDate: date,
    });
  } catch (err) {
    if (err instanceof AlreadyPlayedError)
      return Response.json({ error: "already_played" }, { status: 409 });
    const message = err instanceof Error ? err.message : "";
    if (message.includes("rate_limited"))
      return Response.json({ error: "rate_limited" }, { status: 429 });
    throw err;
  }

  return Response.json({
    reveal,
    index,
    size: set.length,
    practice: bank.kind === "seed",
  });
}
