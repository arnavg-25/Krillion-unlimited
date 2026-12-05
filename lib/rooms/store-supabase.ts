import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { RoomStore, StoredRoom } from "./store";
import type { RoomState } from "./types";

/**
 * Rooms in Supabase, through the service-role client (RLS bypassed; the
 * API checks membership itself). room_state holds the game; rooms and
 * room_players mirror the parts members may read directly; room_answers
 * keeps every revealed Versus answer.
 */
export function supabaseStore(admin: SupabaseClient): RoomStore {
  const roomIds = new Map<string, string>();

  async function roomId(code: string): Promise<string | null> {
    const cached = roomIds.get(code);
    if (cached) return cached;
    const { data } = await admin
      .from("rooms")
      .select("id")
      .eq("code", code)
      .maybeSingle<{ id: string }>();
    if (data) roomIds.set(code, data.id);
    return data?.id ?? null;
  }

  return {
    async create(code, state: RoomState) {
      const { data, error } = await admin
        .from("rooms")
        .insert({
          code,
          mode: state.mode,
          host_id: state.hostId,
          settings: state.settings,
          status: "lobby",
        })
        .select("id")
        .single<{ id: string }>();
      if (error) {
        if (error.code === "23505") return false;
        throw error;
      }
      roomIds.set(code, data.id);
      const s = await admin
        .from("room_state")
        .insert({ room_id: data.id, version: 0, state });
      if (s.error) throw s.error;
      const p = await admin
        .from("room_players")
        .insert(
          state.players.map((pl) => ({
            room_id: data.id,
            user_id: pl.id,
            display_name: pl.name,
          })),
        );
      if (p.error) throw p.error;
      return true;
    },

    async get(code): Promise<StoredRoom | null> {
      const id = await roomId(code);
      if (!id) return null;
      const { data, error } = await admin
        .from("room_state")
        .select("version, state")
        .eq("room_id", id)
        .maybeSingle<{ version: number; state: RoomState }>();
      if (error) throw error;
      return data ? { code, version: data.version, state: data.state } : null;
    },

    async save(code, state, version, effects) {
      const id = await roomId(code);
      if (!id) return null;
      const { data, error } = await admin
        .from("room_state")
        .update({
          state,
          version: version + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("room_id", id)
        .eq("version", version)
        .select("version");
      if (error) throw error;
      if (!data || data.length === 0) return null;

      const writes: PromiseLike<{ error: unknown }>[] = [];
      if (effects?.players) {
        const ids = effects.players.map((p) => p.id);
        writes.push(
          admin.from("room_players").upsert(
            effects.players.map((p) => ({
              room_id: id,
              user_id: p.id,
              display_name: p.name,
            })),
            { onConflict: "room_id,user_id" },
          ),
        );
        writes.push(
          admin
            .from("room_players")
            .delete()
            .eq("room_id", id)
            .not(
              "user_id",
              "in",
              `(${ids.map((x) => `"${x}"`).join(",") || '""'})`,
            ),
        );
      }
      const roomPatch: Record<string, unknown> = {};
      if (effects?.status) roomPatch.status = effects.status;
      // Back in the lobby for another game: last game's answers stop being "revealed".
      if (effects?.status === "lobby") roomPatch.revealed_through = -1;
      if (effects?.players && effects.players.length)
        roomPatch.host_id = state.hostId;
      roomPatch.settings = state.settings;
      if (effects?.revealed) {
        const { round, answers } = effects.revealed;
        roomPatch.revealed_through = round;
        roomPatch.current_prompt_index = round;
        writes.push(
          admin.from("room_answers").upsert(
            Object.entries(answers).map(([userId, a]) => ({
              room_id: id,
              prompt_index: round,
              user_id: userId,
              raw_input: a.input.slice(0, 80),
              answer_id: a.answerId,
              tier: a.tier,
              points: a.points,
            })),
            { onConflict: "room_id,prompt_index,user_id" },
          ),
        );
      }
      writes.push(admin.from("rooms").update(roomPatch).eq("id", id));
      // Mirrors are best effort: the game itself already moved on in room_state.
      const results = await Promise.all(writes);
      for (const r of results)
        if (r.error) console.error("rooms mirror write failed", r.error);
      return version + 1;
    },
  };
}
