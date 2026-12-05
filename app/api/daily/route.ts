import { currentPlayerId, getBank } from "@/lib/bank";
import { dailyState, loadDaily } from "@/lib/daily-server";

/**
 * Today's Daily Dive for this player: the dive number, what they've played
 * so far (prompts they haven't reached stay hidden) and when the next one opens.
 */
export async function POST() {
  const player = await currentPlayerId();
  if (!player) return Response.json({ error: "signed_out" }, { status: 401 });

  const bank = getBank();
  const now = Date.now();
  const ctx = await loadDaily(bank, player, now);
  if (!ctx) return Response.json({ error: "no_set" }, { status: 503 });
  return Response.json(dailyState(ctx, bank, now));
}
