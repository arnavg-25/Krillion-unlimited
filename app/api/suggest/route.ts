import { z } from "zod";
import { currentPlayerId, getBank, roundSecret } from "@/lib/bank";
import { MAX_INPUT_LENGTH } from "@/lib/match";
import { verifyRound } from "@/lib/round";

const body = z.object({
  token: z.string().max(512),
  input: z.string().trim().min(1).max(MAX_INPUT_LENGTH),
});

/** "Think this should count?" Queues a rejected answer for admin review. */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const player = await currentPlayerId();
  if (!player) return Response.json({ error: "signed_out" }, { status: 401 });

  // Accept suggestions for any round served in the last few minutes.
  const round = verifyRound(parsed.data.token, roundSecret(), Date.now());
  if (!round.ok && round.reason !== "expired") return Response.json({ error: "bad_round" }, { status: 409 });
  if (!round.ok) return Response.json({ error: "round_expired" }, { status: 409 });

  await getBank().suggest({ userId: player, promptSlug: round.claims.p, rawInput: parsed.data.input });
  return Response.json({ ok: true });
}
