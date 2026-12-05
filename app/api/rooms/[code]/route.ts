import { connection } from "next/server";
import { normalizeCode } from "@/lib/rooms/code";
import { getRoomView } from "@/lib/rooms/service";
import {
  roomDeps,
  roomError,
  roomPlayerId,
  roomsAvailable,
  roomsOff,
} from "@/lib/rooms/server";

/**
 * The room as this player may see it. Polled by every device in the room
 * (and nudged by a Realtime ping), so it is also what moves time along:
 * pops, reveals and next prompts happen on read.
 */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/rooms/[code]">,
) {
  await connection();
  if (!roomsAvailable()) return roomsOff();
  const code = normalizeCode((await ctx.params).code);
  if (!code) return roomError("not_found");
  const me = await roomPlayerId();
  const r = await getRoomView(roomDeps(), code, me);
  if (!r.ok) return roomError(r.error);
  return Response.json(
    { view: r.view },
    { headers: { "cache-control": "no-store" } },
  );
}
