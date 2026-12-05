import { z } from "zod";
import { currentPlayerId, getBank, roundSecret } from "@/lib/bank";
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
 * Score one Endless answer. All scoring happens here; the client only
 * shows what comes back. A late answer (server clock) counts as a timeout.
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

  const bank = getBank();
  const slug = round.claims.p;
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
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("rate_limited"))
      return Response.json({ error: "rate_limited" }, { status: 429 });
    throw err;
  }

  return Response.json({ reveal, practice: bank.kind === "seed" });
}
