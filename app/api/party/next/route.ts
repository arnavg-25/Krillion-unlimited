import { randomBytes } from "node:crypto";
import { z } from "zod";
import { currentPlayerId, getBank, roundSecret } from "@/lib/bank";
import { windowLimiter } from "@/lib/limit";
import { signRound } from "@/lib/round";
import { PACK_SLUGS } from "@/lib/seed/schema";

const body = z.object({
  pack: z.enum(PACK_SLUGS).nullable().optional(),
  exclude: z.array(z.string().max(80)).max(1000).default([]),
});

/** A lively table goes through a prompt every few seconds at most. */
const perPlayer = windowLimiter(120, 10 * 60_000);

/**
 * Serve the next Puffer Party prompt (text only) with an untimed party
 * token: the hidden fuse runs on the device, not here. Prompts this party
 * has seen are skipped until the pool runs dry.
 */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "bad_request" }, { status: 400 });

  const player = await currentPlayerId();
  if (!player) return Response.json({ error: "signed_out" }, { status: 401 });
  if (!perPlayer(player))
    return Response.json({ error: "rate_limited" }, { status: 429 });

  const bank = getBank();
  const pool = await bank.listPrompts(parsed.data.pack ?? undefined);
  if (pool.length === 0)
    return Response.json({ error: "empty_pack" }, { status: 404 });

  const seen = new Set(parsed.data.exclude);
  const fresh = pool.filter((p) => !seen.has(p.slug));
  const choices = fresh.length > 0 ? fresh : pool;
  const prompt = choices[Math.floor(Math.random() * choices.length)];

  const token = signRound(
    {
      p: prompt.slug,
      t: Date.now(),
      n: randomBytes(6).toString("base64url"),
      k: "party",
    },
    roundSecret(),
  );
  return Response.json({
    prompt,
    token,
    restarted: fresh.length === 0,
    practice: bank.kind === "seed",
  });
}
