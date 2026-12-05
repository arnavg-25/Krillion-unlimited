import { z } from "zod";
import { currentPlayerId, getBank, roundSecret } from "@/lib/bank";
import { MAX_INPUT_LENGTH } from "@/lib/match";
import { windowLimiter } from "@/lib/limit";
import { judgePartyAnswer } from "@/lib/party-judge";
import { PARTY_TOKEN_MS, verifyPartyToken } from "@/lib/round";

const body = z.object({
  token: z.string().max(512),
  input: z
    .string()
    .max(MAX_INPUT_LENGTH * 2)
    .default(""),
  used: z.array(z.number().int().nonnegative()).max(500).default([]),
});

/**
 * Checks allowed per party prompt. A table rarely needs more than a few
 * dozen; the cap keeps the endpoint from being used to read out the
 * answer bank. Per server instance: a best-effort brake, not a lock.
 */
const MAX_CHECKS_PER_PROMPT = 80;
/** And per player across prompts, so fetching fresh prompts doesn't reset the brake. */
const perPlayer = windowLimiter(400, 10 * 60_000);
const checks = new Map<string, { n: number; until: number }>();

function spend(nonce: string, now: number): boolean {
  if (checks.size > 5_000) {
    for (const [k, v] of checks) if (v.until < now) checks.delete(k);
  }
  const entry = checks.get(nonce) ?? { n: 0, until: now + PARTY_TOKEN_MS };
  entry.n += 1;
  checks.set(nonce, entry);
  return entry.n <= MAX_CHECKS_PER_PROMPT;
}

/**
 * Judge one Puffer Party answer. The server decides valid / repeat /
 * off the chart and the tier; the device only moves the puffer. Party
 * answers aren't recorded as plays: a table's rapid-fire answers would
 * skew the crowd rarity every other mode relies on.
 */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "bad_request" }, { status: 400 });

  const player = await currentPlayerId();
  if (!player) return Response.json({ error: "signed_out" }, { status: 401 });

  const now = Date.now();
  const token = verifyPartyToken(parsed.data.token, roundSecret(), now);
  if (!token.ok)
    return Response.json({ error: `round_${token.reason}` }, { status: 409 });
  if (!spend(token.claims.n, now) || !perPlayer(player, now)) {
    return Response.json({ error: "rate_limited" }, { status: 429 });
  }

  const bank = getBank();
  const slug = token.claims.p;
  const [answers, stats] = await Promise.all([
    bank.getAnswers(slug),
    bank.getStats(slug),
  ]);
  if (!answers)
    return Response.json({ error: "unknown_prompt" }, { status: 404 });

  return Response.json({
    verdict: judgePartyAnswer({
      answers,
      stats,
      input: parsed.data.input,
      used: parsed.data.used,
    }),
  });
}
