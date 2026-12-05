"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CategoryPicker } from "@/components/game/CategoryPicker";
import { OceanBackdrop } from "@/components/ocean/OceanBackdrop";
import { ArrowLeft } from "@/components/ui/icons";
import { MuteToggle } from "@/components/ui/MuteToggle";
import { ensurePlayer, postJson } from "@/lib/api";
import { CODE_LENGTH, normalizeCode } from "@/lib/rooms/code";
import type { RoomMode, VersusGoal } from "@/lib/rooms/types";
import { errorText, nameStore, useStoredName } from "./useRoom";
import { GoalPicker, LivesStepper, RoundsPicker } from "./settings";

const COPY: Record<RoomMode, { title: string; line: string }> = {
  party: {
    title: "Puffer Party",
    line: "Everyone on their own phone. Name something on the list and the puffer moves on. Hold it when the fuse runs out and it pops on you. Rare answers fill your meter; fill it for a bonus life.",
  },
  versus: {
    title: "Versus",
    line: "Same prompt for everyone, answers hidden until the flip. Go Deep for the rarest answers, or Go Shallow and name what everyone would.",
  },
};

/** Start a private room or join one by code (SPEC.md §5). */
export function RoomEntry({
  mode,
  packs,
  roomsOn,
}: {
  mode: RoomMode;
  packs: { slug: string; name: string }[];
  roomsOn: boolean;
}) {
  const router = useRouter();
  const name = useStoredName();
  const [lives, setLives] = useState(3);
  const [rounds, setRounds] = useState<3 | 5 | 7>(5);
  const [goal, setGoal] = useState<VersusGoal>("deep");
  const [chosen, setChosen] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<{
    where: "create" | "join";
    text: string;
  } | null>(null);
  const copy = COPY[mode];
  const named = name.trim().length > 0;

  const create = async () => {
    if (!named)
      return setError({ where: "create", text: "Pick a name first." });
    setBusy("create");
    setError(null);
    try {
      await ensurePlayer();
      const res = await postJson<{ code: string }>("/api/rooms", {
        mode,
        name,
        settings:
          mode === "party"
            ? { lives, packs: chosen }
            : { rounds, goal, packs: chosen },
      });
      router.push(`/r/${res.code}`);
    } catch (e) {
      setError({ where: "create", text: errorText(e) });
      setBusy(null);
    }
  };

  const join = async () => {
    const c = normalizeCode(code);
    if (!c)
      return setError({
        where: "join",
        text: `Room codes are ${CODE_LENGTH} letters and numbers.`,
      });
    if (!named) return setError({ where: "join", text: "Pick a name first." });
    setBusy("join");
    setError(null);
    try {
      await ensurePlayer();
      await postJson(`/api/rooms/${c}/join`, { name });
      router.push(`/r/${c}`);
    } catch (e) {
      setError({ where: "join", text: errorText(e) });
      setBusy(null);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col">
      <OceanBackdrop depth={0.2} />
      <main className="relative z-10 mx-auto flex w-full max-w-[520px] flex-1 flex-col px-5 pb-12">
        <header className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),14px)] pb-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 font-pixel text-sm text-foam hover:text-paper"
          >
            <ArrowLeft size={14} />
            Menu
          </Link>
          <span className="ml-auto" />
          <MuteToggle />
        </header>

        <h1 className="mt-4 font-pixel text-[2.5rem] leading-none text-paper">
          {copy.title}
        </h1>
        <p className="mt-3 max-w-[36ch] text-lg leading-snug text-foam">
          {copy.line}
        </p>

        {!roomsOn ? (
          <div className="paper mt-8 p-5" role="status">
            <h2 className="text-xl font-bold">
              Rooms aren&apos;t switched on yet
            </h2>
            <p className="mt-2">
              Playing on separate phones needs the game&apos;s online database
              (Supabase). Once it&apos;s connected, rooms open here. Daily and
              Endless work in the meantime.
            </p>
            <Link href="/endless" className="btn btn-paper mt-4">
              Play Endless
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-8">
              <label
                htmlFor="room-name"
                className="font-pixel text-sm text-paper"
              >
                Your name
              </label>
              <input
                id="room-name"
                className="field mt-2 w-full"
                value={name}
                onChange={(e) => nameStore.set(e.target.value.slice(0, 16))}
                placeholder="What friends call you"
                maxLength={16}
                autoComplete="nickname"
                autoCapitalize="words"
                enterKeyHint="done"
              />
            </div>

            <section aria-labelledby="join-title" className="mt-8">
              <h2 id="join-title" className="text-2xl font-bold text-paper">
                Got a code?
              </h2>
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void join();
                }}
              >
                <label htmlFor="room-code" className="sr-only">
                  Room code
                </label>
                <input
                  id="room-code"
                  className="field min-w-0 flex-1 font-pixel text-2xl tracking-[0.2em] uppercase"
                  value={code}
                  onChange={(e) =>
                    setCode(
                      e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, "")
                        .slice(0, CODE_LENGTH),
                    )
                  }
                  placeholder="CODE"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="go"
                  inputMode="text"
                />
                <button
                  type="submit"
                  className="btn btn-buoy min-w-[6.5rem] shrink-0"
                  disabled={busy !== null}
                >
                  {busy === "join" ? "Joining…" : "Join"}
                </button>
              </form>
              {error?.where === "join" ? (
                <p
                  className="mt-3 border-2 border-ink bg-ink px-3 py-2 font-semibold text-coral"
                  role="alert"
                >
                  {error.text}
                </p>
              ) : null}
            </section>
            <section
              aria-labelledby="start-title"
              className="mt-10 border-t-2 border-dashed border-foam/50 pt-8"
            >
              <h2 id="start-title" className="text-2xl font-bold text-paper">
                Or start a room
              </h2>
              <p className="mt-1 text-foam">
                You&apos;ll get a code to send the crew.
              </p>
              <div className="mt-5 grid gap-6">
                {mode === "party" ? (
                  <LivesStepper value={lives} onChange={setLives} />
                ) : (
                  <>
                    <GoalPicker value={goal} onChange={setGoal} />
                    <RoundsPicker value={rounds} onChange={setRounds} />
                  </>
                )}
                <CategoryPicker
                  packs={packs}
                  selected={chosen}
                  onChange={setChosen}
                />
              </div>
              <button
                type="button"
                className="btn btn-coral mt-6 w-full text-lg"
                onClick={() => void create()}
                disabled={busy !== null}
              >
                {busy === "create" ? "Opening…" : "Open a room"}
              </button>
              {error?.where === "create" ? (
                <p
                  className="mt-3 border-2 border-ink bg-ink px-3 py-2 font-semibold text-coral"
                  role="alert"
                >
                  {error.text}
                </p>
              ) : null}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
