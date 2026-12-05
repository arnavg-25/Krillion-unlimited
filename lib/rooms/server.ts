import "server-only";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { getBank, supabaseConfigured } from "@/lib/bank";
import {
  getSupabaseAdminClient,
  getSupabaseServerClient,
} from "@/lib/supabase/server";
import { ERROR_STATUS, type RoomDeps, type RoomError } from "./service";
import { memoryStore, type RoomStore } from "./store";
import { supabaseStore } from "./store-supabase";

/**
 * Rooms need Supabase: a room is shared between devices, so it has to
 * live somewhere every request can reach. ROOMS_DEV_MEMORY=1 keeps rooms
 * in this dev server's memory instead, for local screenshots and e2e
 * only; it is ignored in production.
 */
function devMemory(): boolean {
  return (
    process.env.ROOMS_DEV_MEMORY === "1" &&
    process.env.NODE_ENV !== "production" &&
    !supabaseConfigured()
  );
}

export function roomsAvailable(): boolean {
  return supabaseConfigured() || devMemory();
}

const holder = globalThis as typeof globalThis & {
  __fathomRoomStore?: RoomStore;
};

function store(): RoomStore {
  if (holder.__fathomRoomStore) return holder.__fathomRoomStore;
  holder.__fathomRoomStore = supabaseConfigured()
    ? supabaseStore(getSupabaseAdminClient())
    : memoryStore();
  return holder.__fathomRoomStore;
}

async function notify(code: string, version: number) {
  if (!supabaseConfigured()) return;
  try {
    const channel = getSupabaseAdminClient().channel(`room:${code}`);
    await channel.httpSend("sync", { v: version }, { timeout: 2_000 });
  } catch {
    // The ping only speeds things up; clients poll anyway.
  }
}

export function roomDeps(): RoomDeps {
  return {
    store: store(),
    bank: getBank(),
    now: Date.now,
    random: Math.random,
    notify,
  };
}

const DEV_COOKIE = "fathom_dev_player";

/** Who's asking: the Supabase (anonymous) user, or a dev cookie in memory mode. */
export async function roomPlayerId(): Promise<string | null> {
  if (supabaseConfigured()) {
    const { data } = await (await getSupabaseServerClient()).auth.getUser();
    return data.user?.id ?? null;
  }
  if (!devMemory()) return null;
  const jar = await cookies();
  const existing = jar.get(DEV_COOKIE)?.value;
  if (existing && /^[0-9a-f-]{36}$/.test(existing)) return existing;
  const id = randomUUID();
  jar.set(DEV_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
  return id;
}

export const roomsOff = () =>
  Response.json({ error: "rooms_need_supabase" }, { status: 503 });

export const roomError = (error: RoomError) =>
  Response.json({ error }, { status: ERROR_STATUS[error] });
