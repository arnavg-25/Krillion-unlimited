import { z } from "zod";
import { windowLimiter } from "@/lib/limit";
import { MAX_INPUT_LENGTH } from "@/lib/match";
import { normalizeCode } from "@/lib/rooms/code";
import {
  answerRoom,
  backToLobby,
  joinRoomAs,
  leaveRoom,
  startRoom,
  updateSettings,
  type RoomResult,
} from "@/lib/rooms/service";
import {
  roomDeps,
  roomError,
  roomPlayerId,
  roomsAvailable,
  roomsOff,
} from "@/lib/rooms/server";
import { PACK_SLUGS } from "@/lib/seed/schema";

const bodies = {
  join: z.object({ name: z.string().max(64) }),
  leave: z.object({}),
  start: z.object({}),
  again: z.object({}),
  settings: z.object({
    lives: z.number().int().min(1).max(5).optional(),
    rounds: z.union([z.literal(3), z.literal(5), z.literal(7)]).optional(),
    goal: z.enum(["deep", "shallow"]).optional(),
    packs: z.array(z.enum(PACK_SLUGS)).max(PACK_SLUGS.length).optional(),
  }),
  answer: z.object({
    input: z.string().max(MAX_INPUT_LENGTH * 2),
    /** party: promptSeq; versus: round */
    at: z.number().int().nonnegative(),
  }),
};
type Action = keyof typeof bodies;

/** Answers are the endpoint that reads the bank: keep them to a human pace. */
const answers = windowLimiter(90, 60_000);
const actions = windowLimiter(60, 60_000);

/** Everything a player does in a room: join, leave, settings, start, answer, again. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/rooms/[code]/[action]">,
) {
  if (!roomsAvailable()) return roomsOff();
  const params = await ctx.params;
  const code = normalizeCode(params.code);
  if (!code || !(params.action in bodies)) return roomError("not_found");
  const action = params.action as Action;
  const raw = await request.json().catch(() => ({}));

  const me = await roomPlayerId();
  if (!me) return Response.json({ error: "signed_out" }, { status: 401 });
  if (!(action === "answer" ? answers : actions)(me)) {
    return Response.json({ error: "rate_limited" }, { status: 429 });
  }

  const deps = roomDeps();
  let r: RoomResult;
  switch (action) {
    case "join": {
      const b = bodies.join.safeParse(raw);
      if (!b.success)
        return Response.json({ error: "bad_request" }, { status: 400 });
      r = await joinRoomAs(deps, code, me, b.data.name);
      break;
    }
    case "settings": {
      const b = bodies.settings.safeParse(raw);
      if (!b.success)
        return Response.json({ error: "bad_request" }, { status: 400 });
      r = await updateSettings(deps, code, me, b.data);
      break;
    }
    case "answer": {
      const b = bodies.answer.safeParse(raw);
      if (!b.success)
        return Response.json({ error: "bad_request" }, { status: 400 });
      r = await answerRoom(deps, code, me, b.data.input, b.data.at);
      break;
    }
    case "leave":
      r = await leaveRoom(deps, code, me);
      break;
    case "start":
      r = await startRoom(deps, code, me);
      break;
    case "again":
      r = await backToLobby(deps, code, me);
      break;
  }
  if (!r.ok) return roomError(r.error);
  return Response.json({ view: r.view });
}
