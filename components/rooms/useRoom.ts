"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ApiError, ensurePlayer, postJson } from "@/lib/api";
import { localStore } from "@/lib/local-store";
import type { RoomView } from "@/lib/rooms/view";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const supabaseOn = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

/** The name you play under, remembered across rooms. */
export const nameStore = localStore<string>("fathom:name", "");
export function useStoredName() {
  return useSyncExternalStore(
    nameStore.subscribe,
    nameStore.get,
    nameStore.getServer,
  );
}

export type RoomStatus = "loading" | "ok" | "not_found" | "off" | "offline";

/** How often to ask when nothing pings us: fast mid-game, slow in the lobby. */
function pollMs(view: RoomView | null): number {
  // Hidden mid-party still checks often: it could be your turn.
  if (
    typeof document !== "undefined" &&
    document.visibilityState === "hidden"
  ) {
    return view?.mode === "party" && view.phase === "playing" ? 1_500 : 5_000;
  }
  if (!view) return 2_000;
  if (view.phase === "lobby") return 2_000;
  if (view.phase === "finished") return 4_000;
  return view.mode === "party" ? 800 : 1_000;
}

/**
 * One room, kept fresh: polls the server (which also moves the game's
 * clock along) and, with Supabase, refreshes the moment anyone acts.
 * `at` is when the view arrived, on this device's clock, so countdowns
 * run from "ms left" and never from the server's wall clock.
 */
export function useRoom(code: string) {
  const [view, setView] = useState<RoomView | null>(null);
  const [at, setAt] = useState(0);
  const [status, setStatus] = useState<RoomStatus>("loading");
  const version = useRef(-1);
  const viewRef = useRef<RoomView | null>(null);

  const accept = useCallback((v: RoomView) => {
    // An older answer that arrived late never rolls the room back.
    if (v.version < version.current) return;
    version.current = v.version;
    viewRef.current = v;
    setView(v);
    setAt(Date.now());
    setStatus("ok");
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/rooms/${code}`, { cache: "no-store" });
      if (res.status === 404) return setStatus("not_found");
      if (res.status === 503) return setStatus("off");
      if (!res.ok)
        return setStatus((s) =>
          s === "ok" ? "offline" : s === "loading" ? "offline" : s,
        );
      const data = (await res.json()) as { view: RoomView };
      accept(data.view);
    } catch {
      setStatus("offline");
    }
  }, [code, accept]);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    const loop = async () => {
      await refresh();
      if (!stopped) timer = window.setTimeout(loop, pollMs(viewRef.current));
    };
    void ensurePlayer()
      .catch(() => {})
      .finally(loop);
    const wake = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [refresh]);

  // Supabase Realtime: a "something changed" ping, so nobody waits for the next poll.
  useEffect(() => {
    if (!supabaseOn) return;
    const sb = getSupabaseBrowserClient();
    const channel = sb
      .channel(`room:${code}`)
      .on("broadcast", { event: "sync" }, ({ payload }) => {
        const v = (payload as { v?: number } | undefined)?.v ?? Infinity;
        if (v > version.current) void refresh();
      })
      .subscribe();
    return () => {
      void sb.removeChannel(channel);
    };
  }, [code, refresh]);

  const act = useCallback(
    async (action: string, body: object = {}) => {
      const res = await postJson<{ view: RoomView }>(
        `/api/rooms/${code}/${action}`,
        body,
      );
      accept(res.view);
      return res.view;
    },
    [code, accept],
  );

  return { view, at, status, act, refresh };
}

/** Ticks while `on`, for countdowns. 0 until the first tick (render stays pure). */
export function useNow(on: boolean, ms = 250): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return;
    const tick = () => setNow(Date.now());
    const first = window.requestAnimationFrame(tick);
    const id = window.setInterval(tick, ms);
    return () => {
      window.cancelAnimationFrame(first);
      window.clearInterval(id);
    };
  }, [on, ms]);
  return now;
}

/** Ms left on a server countdown, counted on this device. */
export function leftFrom(
  leftMs: number | null,
  at: number,
  now: number,
): number {
  if (leftMs === null) return 0;
  if (now === 0 || at === 0) return leftMs;
  return Math.max(0, leftMs - (now - at));
}

export const ROOM_ERRORS: Record<string, string> = {
  not_found: "No room with that code. Check the letters.",
  in_progress:
    "That room's mid-game. You can hop in when it's back in the lobby.",
  name_taken: "Someone in there already has that name. Add an initial?",
  room_full: "That room's full.",
  bad_name: "Pick a name first.",
  too_few: "You need at least two people.",
  not_host: "Only the host can do that.",
  rate_limited: "Easy there. Try again in a moment.",
  offline: "Lost the line to shore. Check your connection.",
  rooms_need_supabase: "Rooms aren't switched on yet on this server.",
  empty_pack: "Those categories ran dry. Pick more.",
  busy: "The room's busy. Try again.",
  not_an_answer: "Not an answer. Keep fishing.",
};

export const errorText = (e: unknown) =>
  (e instanceof ApiError && ROOM_ERRORS[e.code]) ||
  "Something went wrong. Try again.";
