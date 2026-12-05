/**
 * Where room state lives. Supabase in production (store-supabase.ts);
 * memory for tests and the dev-only ROOMS_DEV_MEMORY flag. Writes
 * compare-and-set on `version` so two requests can't both advance a room.
 */
import type { RoomPlayer, RoomState, VersusAnswer } from "./types";

export interface StoredRoom {
  code: string;
  version: number;
  state: RoomState;
}

/** Side effects a write carries, mirrored into the relational tables. */
export interface SaveEffects {
  /** The member list changed (RLS uses room_players). */
  players?: RoomPlayer[];
  status?: "lobby" | "playing" | "finished";
  /** A Versus round was revealed: keep its answers. */
  revealed?: { round: number; answers: Record<string, VersusAnswer> };
}

export interface RoomStore {
  /** False when the code is already taken. */
  create(code: string, state: RoomState): Promise<boolean>;
  get(code: string): Promise<StoredRoom | null>;
  /** Write if the room is still at `version`; returns the new version, or null on a conflict. */
  save(
    code: string,
    state: RoomState,
    version: number,
    effects?: SaveEffects,
  ): Promise<number | null>;
}

export function memoryStore(): RoomStore & {
  rooms: Map<string, StoredRoom>;
  answers: unknown[];
} {
  const rooms = new Map<string, StoredRoom>();
  const answers: unknown[] = [];
  const clone = <T>(v: T): T => structuredClone(v);
  return {
    rooms,
    answers,
    async create(code, state) {
      if (rooms.has(code)) return false;
      rooms.set(code, { code, version: 0, state: clone(state) });
      return true;
    },
    async get(code) {
      const r = rooms.get(code);
      return r ? clone(r) : null;
    },
    async save(code, state, version, effects) {
      const r = rooms.get(code);
      if (!r || r.version !== version) return null;
      rooms.set(code, { code, version: version + 1, state: clone(state) });
      if (effects?.revealed) answers.push(clone(effects.revealed));
      return version + 1;
    },
  };
}
