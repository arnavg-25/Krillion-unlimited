import { randomBytes } from "node:crypto";
import { z } from "zod";
import { currentPlayerId, getBank, roundSecret } from "@/lib/bank";
import { inPacks, pickNext } from "@/lib/mix";
import { signRound } from "@/lib/round";
import { PACK_SLUGS } from "@/lib/seed/schema";

const body = z.object({
  packs: z.array(z.enum(PACK_SLUGS)).max(PACK_SLUGS.length).default([]),
  lastPack: z.string().max(40).nullable().optional(),
  exclude: z.array(z.string().max(80)).max(1000).default([]),
});

/**
 * Serve the next Endless prompt (text only, never answers) with a signed
 * round token. Prompts come from the picked categories, mixed: never the
 * same category twice in a row. The client sends the slugs it has already
 * seen; once they run out the server starts over and says so.
 */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const player = await currentPlayerId();
  if (!player) return Response.json({ error: "signed_out" }, { status: 401 });

  const bank = getBank();
  const pool = inPacks(await bank.listPrompts(), parsed.data.packs);
  const next = pickNext(pool, { seen: parsed.data.exclude, lastPack: parsed.data.lastPack }, Math.random);
  if (!next) return Response.json({ error: "empty_pack" }, { status: 404 });
  const { prompt, restarted } = next;

  const token = signRound({ p: prompt.slug, t: Date.now(), n: randomBytes(6).toString("base64url") }, roundSecret());
  return Response.json({ prompt, token, restarted, practice: bank.kind === "seed" });
}
