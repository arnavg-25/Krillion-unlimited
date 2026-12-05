import { randomBytes } from "node:crypto";
import { z } from "zod";
import { currentPlayerId, getBank, roundSecret } from "@/lib/bank";
import { AlreadyPlayedError } from "@/lib/bank/types";
import { dailyState, loadDaily } from "@/lib/daily-server";
import { DAILY_SIZE, dayNumber } from "@/lib/daily";
import { ANSWER_MS, GRACE_MS, READ_MS, signRound } from "@/lib/round";

const body = z.object({
  /** Practice mode only: how many dives this browser has finished today. */
  index: z.number().int().min(0).max(DAILY_SIZE).default(0),
});

/**
 * Serve the player's next unplayed daily prompt with a round token.
 *
 * The clock starts the first time a prompt is served and is stored, so a
 * refresh resumes it rather than restarting it (elapsedMs tells the client
 * how far in it is). A prompt whose window closed while the player was away
 * is scored as a miss and the next one is served.
 */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const player = await currentPlayerId();
  if (!player) return Response.json({ error: "signed_out" }, { status: 401 });

  const bank = getBank();
  const practice = bank.kind === "seed";

  for (let attempt = 0; attempt <= DAILY_SIZE; attempt++) {
    const now = Date.now();
    const ctx = await loadDaily(bank, player, now);
    if (!ctx) return Response.json({ error: "no_set" }, { status: 503 });

    const played = new Set(ctx.plays.map((p) => p.slug));
    const index = practice ? parsed.data.index : ctx.set.findIndex((c) => !played.has(c.slug));
    if (index < 0 || index >= ctx.set.length) {
      return Response.json({ done: true, state: dailyState(ctx, bank, now) });
    }

    const prompt = ctx.set[index];
    const startedAt = await bank.startDailyPrompt(player, ctx.date, prompt.slug);
    const elapsedMs = Math.max(0, now - startedAt);

    if (elapsedMs > READ_MS + ANSWER_MS + GRACE_MS) {
      try {
        await bank.recordPlay({
          userId: player,
          promptSlug: prompt.slug,
          answerId: null,
          rawInput: "",
          tier: null,
          points: 0,
          mode: "daily",
          dailyDate: ctx.date,
        });
      } catch (err) {
        if (!(err instanceof AlreadyPlayedError)) throw err;
      }
      continue;
    }

    const token = signRound(
      { p: prompt.slug, t: startedAt, n: randomBytes(6).toString("base64url"), d: ctx.date },
      roundSecret(),
    );
    return Response.json({
      done: false,
      prompt,
      token,
      elapsedMs,
      index,
      size: ctx.set.length,
      number: dayNumber(ctx.date),
      date: ctx.date,
      practice,
    });
  }
  return Response.json({ error: "server_error" }, { status: 500 });
}
