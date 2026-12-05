"use client";

import { useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CategoryPicker } from "@/components/game/CategoryPicker";
import { OceanBackdrop } from "@/components/ocean/OceanBackdrop";
import { ArrowLeft, CopyBoxes, ShareUp, Tick } from "@/components/ui/icons";
import { MuteToggle } from "@/components/ui/MuteToggle";
import { preloadSounds } from "@/lib/sound";
import { MIN_ROOM_PLAYERS, type RoomMode } from "@/lib/rooms/types";
import type { RoomView } from "@/lib/rooms/view";
import { PartyRoom } from "./PartyRoom";
import { GoalPicker, LivesStepper, RoundsPicker } from "./settings";
import { errorText, nameStore, useRoom, useStoredName } from "./useRoom";
import { VersusRoom } from "./VersusRoom";

export type Act = (action: string, body?: object) => Promise<RoomView>;

const MODE_NAME: Record<RoomMode, string> = {
  party: "Puffer Party",
  versus: "Versus",
};

/** One private room, from the lobby through every game played in it. */
export function RoomClient({
  code,
  packs,
}: {
  code: string;
  packs: { slug: string; name: string }[];
}) {
  const { view, at, status, act } = useRoom(code);
  const reduced = Boolean(useReducedMotion());
  const router = useRouter();
  useEffect(() => preloadSounds(), []);

  const inGame = Boolean(
    view?.me && view.phase !== "lobby" && view.phase !== "finished",
  );

  return (
    <div className="relative flex min-h-dvh flex-col">
      <OceanBackdrop depth={view?.mode === "versus" ? 0.45 : 0.25} />
      <main className="relative z-10 mx-auto flex w-full max-w-[520px] flex-1 flex-col px-5">
        <header className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),14px)] pb-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 font-pixel text-sm text-foam hover:text-paper"
            onClick={(e) => {
              if (
                inGame &&
                !window.confirm(
                  "Leave the game? You can come back with the room link.",
                )
              ) {
                e.preventDefault();
              }
            }}
          >
            <ArrowLeft size={14} />
            Menu
          </Link>
          <span className="ml-auto font-pixel text-sm text-foam">
            {view ? `${MODE_NAME[view.mode]} · ` : ""}
            <span className="text-paper">{code}</span>
          </span>
          <MuteToggle />
        </header>

        {status === "offline" && view ? (
          <p
            className="mb-2 border-2 border-ink bg-ink px-3 py-1.5 text-sm font-semibold text-coral"
            role="status"
          >
            Reconnecting…
          </p>
        ) : null}

        {!view ? (
          <Gone status={status} />
        ) : !view.me ? (
          <JoinRoom view={view} act={act} />
        ) : view.phase === "lobby" ? (
          <Lobby
            view={view}
            packs={packs}
            act={act}
            onLeave={async () => {
              if (
                view.me === view.hostId &&
                view.players.length > 1 &&
                !window.confirm("Leave the room? It passes to the next player.")
              )
                return;
              await act("leave").catch(() => null);
              router.push(view.mode === "party" ? "/party" : "/versus");
            }}
          />
        ) : view.mode === "party" ? (
          <PartyRoom view={view} at={at} act={act} reduced={reduced} />
        ) : (
          <VersusRoom view={view} at={at} act={act} reduced={reduced} />
        )}
      </main>
    </div>
  );
}

function Gone({ status }: { status: string }) {
  if (status === "loading") {
    return (
      <p className="mt-10 font-pixel text-sm text-foam" role="status">
        Finding the room…
      </p>
    );
  }
  const text =
    status === "not_found"
      ? {
          h: "No room here",
          p: "That code doesn't match an open room. Check the letters with whoever sent it.",
        }
      : status === "off"
        ? {
            h: "Rooms aren't switched on yet",
            p: "This server isn't connected to the online database rooms need.",
          }
        : {
            h: "Can't reach the room",
            p: "Check your connection. This page keeps trying.",
          };
  return (
    <div className="paper mt-10 p-5" role="alert">
      <h1 className="text-2xl font-bold">{text.h}</h1>
      <p className="mt-2">{text.p}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/party" className="btn btn-paper">
          Puffer Party
        </Link>
        <Link href="/versus" className="btn btn-paper">
          Versus
        </Link>
      </div>
    </div>
  );
}

/** Someone followed the link: a name and they're in. */
function JoinRoom({ view, act }: { view: RoomView; act: Act }) {
  const name = useStoredName();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const host =
    view.players.find((p) => p.id === view.hostId)?.name ?? "Someone";
  const open = view.phase === "lobby";

  return (
    <section aria-labelledby="join-title" className="pt-6">
      <h1
        id="join-title"
        className="text-[2.25rem] leading-none font-extrabold text-paper"
      >
        {host}&apos;s room
      </h1>
      <p className="mt-3 text-lg text-foam">
        {MODE_NAME[view.mode]} · {view.players.length} in so far:{" "}
        <span className="text-paper">
          {view.players.map((p) => p.name).join(", ")}
        </span>
      </p>
      {open ? (
        <form
          className="mt-8"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await act("join", { name });
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label htmlFor="join-name" className="font-pixel text-sm text-paper">
            Your name
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="join-name"
              className="field min-w-0 flex-1"
              value={name}
              onChange={(e) => nameStore.set(e.target.value.slice(0, 16))}
              placeholder="What friends call you"
              maxLength={16}
              autoComplete="nickname"
              autoCapitalize="words"
              enterKeyHint="go"
            />
            <button
              type="submit"
              className="btn btn-coral min-w-[6.5rem] shrink-0"
              disabled={busy || !name.trim()}
            >
              {busy ? "Joining…" : "Join"}
            </button>
          </div>
          {error ? (
            <p
              className="mt-3 border-2 border-ink bg-ink px-3 py-2 font-semibold text-coral"
              role="alert"
            >
              {error}
            </p>
          ) : null}
        </form>
      ) : (
        <div className="paper mt-8 p-5" role="status">
          <h2 className="text-xl font-bold">Game on</h2>
          <p className="mt-1">
            They&apos;re mid-game. Keep this page open: you can join the moment
            they&apos;re back in the lobby.
          </p>
        </div>
      )}
    </section>
  );
}

function ShareCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/r/${code}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: "Fathom room",
          text: `Join my Fathom room: ${code}`,
          url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Share sheet dismissed: nothing to do.
    }
  };
  return (
    <div className="mt-4 flex items-stretch gap-2">
      <p className="flex flex-1 items-center justify-center border-2 border-ink bg-paper font-pixel text-[2.75rem] leading-none tracking-[0.18em] text-ink shadow-[var(--shadow-hard)]">
        <span className="sr-only">Room code </span>
        {code}
      </p>
      <button
        type="button"
        className="btn btn-buoy flex-col gap-1 px-4"
        onClick={() => void share()}
      >
        {copied ? (
          <Tick size={18} />
        ) : typeof navigator !== "undefined" && "share" in navigator ? (
          <ShareUp size={18} />
        ) : (
          <CopyBoxes size={18} />
        )}
        <span className="text-sm">{copied ? "Copied" : "Invite"}</span>
      </button>
    </div>
  );
}

function Lobby({
  view,
  packs,
  act,
  onLeave,
}: {
  view: RoomView;
  packs: { slug: string; name: string }[];
  act: Act;
  onLeave: () => void;
}) {
  const host = view.me === view.hostId;
  const hostName =
    view.players.find((p) => p.id === view.hostId)?.name ?? "the host";
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const enough = view.players.length >= MIN_ROOM_PLAYERS;
  const change = (settings: object) =>
    act("settings", settings).catch((e) => setError(errorText(e)));
  const packNames = view.settings.packs.map(
    (s) => packs.find((p) => p.slug === s)?.name ?? s,
  );

  return (
    <section
      aria-labelledby="lobby-title"
      className="flex flex-1 flex-col pt-4 pb-6"
    >
      <h1
        id="lobby-title"
        className="text-[2rem] leading-tight font-extrabold text-paper"
      >
        {host
          ? "Send the crew this code"
          : `You're in. Waiting for ${hostName}.`}
      </h1>
      <ShareCode code={view.code} />

      <h2 className="mt-8 font-pixel text-sm text-paper">
        Crew <span className="text-foam">· {view.players.length}</span>
      </h2>
      <ul className="mt-2 grid grid-cols-2 gap-1.5">
        {view.players.map((p) => (
          <li
            key={p.id}
            className="flex items-baseline justify-between gap-2 border-2 border-foam/70 px-2.5 py-2 text-paper"
          >
            <span className="truncate font-semibold">{p.name}</span>
            <span className="shrink-0 font-pixel text-xs text-foam">
              {p.id === view.hostId ? "Host" : ""}
              {p.id === view.me
                ? p.id === view.hostId
                  ? " · you"
                  : "You"
                : ""}
            </span>
          </li>
        ))}
      </ul>
      {!enough ? (
        <p className="mt-3 text-foam">Need one more to start.</p>
      ) : null}

      <div className="mt-8 grid gap-6">
        {!host ? (
          <div>
            <h2 className="font-pixel text-sm text-paper">Rules</h2>
            <p className="mt-1 text-paper">
              {view.mode === "party"
                ? `${view.settings.lives} ${view.settings.lives === 1 ? "life" : "lives"} each`
                : `${view.settings.goal === "deep" ? "Go Deep: highest total wins" : "Go Shallow: lowest total wins"} · ${view.settings.rounds} rounds`}
            </p>
          </div>
        ) : view.mode === "party" ? (
          <LivesStepper
            value={view.settings.lives}
            onChange={(lives) => void change({ lives })}
          />
        ) : (
          <>
            <GoalPicker
              value={view.settings.goal}
              onChange={(goal) => void change({ goal })}
            />
            <RoundsPicker
              value={view.settings.rounds}
              onChange={(rounds) => void change({ rounds })}
            />
          </>
        )}
        {host ? (
          <CategoryPicker
            packs={packs}
            selected={view.settings.packs}
            onChange={(p) => void change({ packs: p })}
          />
        ) : (
          <div>
            <h2 className="font-pixel text-sm text-paper">Categories</h2>
            <p className="mt-1 text-foam">
              {packNames.length ? packNames.join(", ") : "Everything, mixed"}
            </p>
          </div>
        )}
      </div>

      {error ? (
        <p
          className="mt-4 border-2 border-ink bg-ink px-3 py-2 font-semibold text-coral"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-0 -mx-5 mt-auto flex gap-2 border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:static lg:mx-0 lg:mt-10 lg:border-0 lg:bg-transparent lg:p-0">
        {host ? (
          <button
            type="button"
            className={`btn flex-1 text-lg ${enough ? "btn-coral" : "btn-wait"}`}
            disabled={!enough || starting}
            onClick={async () => {
              setStarting(true);
              setError(null);
              try {
                await act("start");
              } catch (e) {
                setError(errorText(e));
              } finally {
                setStarting(false);
              }
            }}
          >
            {starting ? "Starting…" : enough ? "Start" : "Waiting for players"}
          </button>
        ) : (
          <p
            className="flex min-h-12 flex-1 items-center font-semibold text-paper"
            role="status"
          >
            {hostName} starts the game.
          </p>
        )}
        <button
          type="button"
          className="btn btn-paper shrink-0"
          onClick={onLeave}
        >
          Leave
        </button>
      </div>
    </section>
  );
}
