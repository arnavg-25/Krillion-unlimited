import { z } from "zod";
import { windowLimiter } from "@/lib/limit";
import { createRoom } from "@/lib/rooms/service";
import {
  roomDeps,
  roomError,
  roomPlayerId,
  roomsAvailable,
  roomsOff,
} from "@/lib/rooms/server";
import { PACK_SLUGS } from "@/lib/seed/schema";

const body = z.object({
  mode: z.enum(["party", "versus"]),
  name: z.string().max(64),
  settings: z
    .object({
      lives: z.number().int().min(1).max(5).optional(),
      rounds: z.union([z.literal(3), z.literal(5), z.literal(7)]).optional(),
      goal: z.enum(["deep", "shallow"]).optional(),
      packs: z.array(z.enum(PACK_SLUGS)).max(PACK_SLUGS.length).optional(),
    })
    .default({}),
});

const creates = windowLimiter(12, 10 * 60_000);

/** Open a private room; the creator is its host. */
export async function POST(request: Request) {
  if (!roomsAvailable()) return roomsOff();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "bad_request" }, { status: 400 });
  const me = await roomPlayerId();
  if (!me) return Response.json({ error: "signed_out" }, { status: 401 });
  if (!creates(me))
    return Response.json({ error: "rate_limited" }, { status: 429 });

  const r = await createRoom(roomDeps(), {
    mode: parsed.data.mode,
    hostId: me,
    name: parsed.data.name,
    settings: parsed.data.settings,
  });
  if (!r.ok) return roomError(r.error);
  return Response.json({ code: r.code, view: r.view });
}
