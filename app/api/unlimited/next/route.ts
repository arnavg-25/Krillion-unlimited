import { randomBytes } from "node:crypto";
import { z } from "zod";
import { currentPlayerId, getBank, roundSecret } from "@/lib/bank";
import { signRound } from "@/lib/round";
import { PACK_SLUGS } from "@/lib/seed/schema";

const body = z.object({
  pack: z.enum(PACK_SLUGS).nullable().optional(),
  exclude: z.array(z.string().max(80)).max(1000).default([]),
});

/**
 * Serve the next Unlimited prompt (text only, never answers) with a signed
 * round token. The client sends the slugs it has already seen; once the
 * pool is exhausted the server starts it over and says so.
 */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const player = await currentPlayerId();
  if (!player) return Response.json({ error: "signed_out" }, { status: 401 });

  const bank = getBank();
  const pool = await bank.listPrompts(parsed.data.pack ?? undefined);
  if (pool.length === 0) return Response.json({ error: "empty_pack" }, { status: 404 });

  const seen = new Set(parsed.data.exclude);
  const fresh = pool.filter((p) => !seen.has(p.slug));
  const restarted = fresh.length === 0;
  const choices = restarted ? pool : fresh;
  const prompt = choices[Math.floor(Math.random() * choices.length)];

  const token = signRound({ p: prompt.slug, t: Date.now(), n: randomBytes(6).toString("base64url") }, roundSecret());
  return Response.json({ prompt, token, restarted, remaining: choices.length - 1, practice: bank.kind === "seed" });
}
