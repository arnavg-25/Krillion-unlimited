/** Joining a room: names, capacity, rejoin. Pure. */
import {
  MAX_DISPLAY_NAME,
  ROOM_CAPACITY,
  type RoomPlayer,
  type RoomState,
} from "./types";

/** Trim, collapse spaces, drop control characters, cap the length. Empty = invalid. */
export function cleanDisplayName(raw: string): string {
  return raw
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g,
      "",
    )
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, MAX_DISPLAY_NAME)
    .trim();
}

export type JoinResult =
  | { ok: true; state: RoomState; rejoined: boolean }
  | {
      ok: false;
      error: "bad_name" | "name_taken" | "room_full" | "in_progress";
    };

/**
 * Add a player, or welcome back one who's already in (same id: their
 * name stays). New players can only join in the lobby.
 */
export function joinRoom(
  state: RoomState,
  id: string,
  rawName: string,
  now: number,
): JoinResult {
  if (state.players.some((p) => p.id === id))
    return { ok: true, state, rejoined: true };
  if (state.phase !== "lobby") return { ok: false, error: "in_progress" };
  const name = cleanDisplayName(rawName);
  if (!name) return { ok: false, error: "bad_name" };
  if (state.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
    return { ok: false, error: "name_taken" };
  if (state.players.length >= ROOM_CAPACITY[state.mode])
    return { ok: false, error: "room_full" };
  const player: RoomPlayer = { id, name, joinedAt: now };
  return {
    ok: true,
    state: { ...state, players: [...state.players, player] } as RoomState,
    rejoined: false,
  };
}

/** Leave the lobby. The host leaving hands the room to the next player in. */
export function leaveLobby(state: RoomState, id: string): RoomState {
  if (state.phase !== "lobby") return state;
  const players = state.players.filter((p) => p.id !== id);
  const hostId =
    state.hostId === id ? (players[0]?.id ?? state.hostId) : state.hostId;
  return { ...state, players, hostId } as RoomState;
}

export const isMember = (state: RoomState, id: string) =>
  state.players.some((p) => p.id === id);
