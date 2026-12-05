"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { TierFish } from "@/components/fish/TierFish";
import { TimerBar } from "@/components/game/TimerBar";
import { Tick } from "@/components/ui/icons";
import { MAX_INPUT_LENGTH } from "@/lib/match";
import type { VersusRevealRow, VersusView } from "@/lib/rooms/view";
import { play, TIER_SOUND } from "@/lib/sound";
import { depthMeters, TIERS } from "@/lib/tiers";
import type { Act } from "./RoomClient";
import { errorText, leftFrom, useNow } from "./useRoom";

const fmt = (n: number) => n.toLocaleString("en-US");
const meters = (points: number) => `${fmt(depthMeters(points))} m`;

/**
 * Versus (SPEC.md §5): one prompt for the whole room, a shared timer,
 * one locked-in answer each, then everyone's answer flips at once.
 */
export function VersusRoom({
  view,
  at,
  act,
  reduced,
}: {
  view: VersusView;
  at: number;
  act: Act;
  reduced: boolean;
}) {
  const name = (id: string) =>
    id === view.me
      ? "You"
      : (view.players.find((p) => p.id === id)?.name ?? "Someone");
  if (view.phase === "finished")
    return <Final view={view} act={act} name={name} reduced={reduced} />;

  return (
    <section
      aria-labelledby="versus-prompt"
      className="flex flex-1 flex-col pt-2 lg:flex-none"
    >
      <p className="flex items-baseline justify-between gap-3 font-pixel text-sm text-foam">
        <span>
          Round <span className="text-paper">{view.round + 1}</span> of{" "}
          {view.rounds}
        </span>
        <span>{view.settings.goal === "deep" ? "Go Deep" : "Go Shallow"}</span>
      </p>
      <h1
        id="versus-prompt"
        className="mt-3 text-balance text-[1.75rem] leading-[1.1] font-bold text-paper sm:text-[2.1rem]"
      >
        {view.prompt?.text}
      </h1>
      <p className="mt-2 text-sm text-foam">{view.prompt?.packName}</p>

      {view.phase === "answering" ? (
        <Answering key={view.round} view={view} at={at} act={act} name={name} />
      ) : (
        <Reveal
          key={view.round}
          view={view}
          at={at}
          name={name}
          reduced={reduced}
        />
      )}
    </section>
  );
}

function Answering({
  view,
  at,
  act,
  name,
}: {
  view: VersusView;
  at: number;
  act: Act;
  name: (id: string) => string;
}) {
  const now = useNow(true, 200);
  const readLeft = leftFrom(view.readLeftMs, at, now);
  const reading = readLeft > 0;
  const remaining = leftFrom(view.leftMs, at, now);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const locked = view.mine !== null;
  const waitingOn = view.players.filter((p) => !view.answered.includes(p.id));

  useEffect(() => {
    if (!reading && !locked) inputRef.current?.focus({ preventScroll: true });
  }, [reading, locked]);

  const send = async () => {
    if (sending || locked || reading || !input.trim()) return;
    setSending(true);
    setError(null);
    try {
      await act("answer", { input, at: view.round });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="mt-5">
        <TimerBar
          reading={reading}
          remainingMs={remaining}
          readLeftMs={readLeft}
        />
      </div>

      <section aria-labelledby="in-title" className="mt-6">
        <h2 id="in-title" className="font-pixel text-sm text-paper">
          Locked in{" "}
          <span className="text-foam">
            · {view.answered.length} of {view.players.length}
          </span>
        </h2>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {view.players.map((p) => {
            const done = view.answered.includes(p.id);
            return (
              <li
                key={p.id}
                className={`inline-flex items-center gap-1.5 border-2 px-2 py-0.5 text-sm font-semibold ${
                  done
                    ? "border-ink bg-paper text-ink"
                    : "border-dashed border-foam text-foam"
                }`}
              >
                {done ? <Tick size={12} /> : null}
                {name(p.id)}
                <span className="sr-only">
                  {done ? ", locked in" : ", still thinking"}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {locked ? (
        <div className="sticky bottom-0 -mx-5 mt-auto border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:static lg:mx-0 lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-10">
          <p
            className="border-2 border-ink bg-paper px-3 py-2 text-ink shadow-[var(--shadow-hard-sm)]"
            role="status"
          >
            <span className="font-semibold">
              You said: {view.mine || "(nothing)"}
            </span>
            <span className="block text-sm">
              {waitingOn.length
                ? `Waiting on ${waitingOn.map((p) => p.name).join(", ")}. Everyone flips together.`
                : "Flipping…"}
            </span>
          </p>
        </div>
      ) : (
        <form
          className="sticky bottom-0 -mx-5 mt-auto border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:static lg:mx-0 lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-10"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {error ? (
            <p
              className="mb-2 inline-block border-2 border-ink bg-ink px-2 py-0.5 font-semibold text-coral"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <label htmlFor="versus-answer" className="sr-only">
            Your answer
          </label>
          <div className="flex gap-2">
            <input
              ref={inputRef}
              id="versus-answer"
              className="field min-w-0 flex-1"
              value={input}
              onChange={(e) =>
                setInput(e.target.value.slice(0, MAX_INPUT_LENGTH))
              }
              placeholder={reading ? "Read the prompt…" : "Your answer"}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="send"
              maxLength={MAX_INPUT_LENGTH}
            />
            <button
              type="submit"
              className={`btn min-w-[6.5rem] shrink-0 ${!reading && input.trim() && !sending ? "btn-coral" : "btn-wait"}`}
              disabled={reading || sending || !input.trim()}
            >
              {sending ? "Locking…" : "Lock in"}
            </button>
          </div>
          <p className="mt-2 text-sm text-foam">One answer. No take-backs.</p>
        </form>
      )}
    </>
  );
}

function RowScore({
  row,
  goal,
}: {
  row: VersusRevealRow;
  goal: VersusView["settings"]["goal"];
}) {
  if (!row.tier) {
    return (
      <span className="shrink-0 text-right leading-tight">
        <span className="block font-pixel text-xs text-paper">Miss</span>
        <span className="font-pixel text-sm text-paper">
          {goal === "shallow" ? `+${meters(row.score)}` : "0 m"}
        </span>
        {goal === "shallow" ? (
          <span className="block text-xs text-foam">penalty</span>
        ) : null}
      </span>
    );
  }
  return (
    <span className="shrink-0 text-right leading-tight text-paper">
      <span className="block font-pixel text-xs">{TIERS[row.tier].name}</span>
      <span className="font-pixel text-sm">+{meters(row.score)}</span>
    </span>
  );
}

function Reveal({
  view,
  at,
  name,
  reduced,
}: {
  view: VersusView;
  at: number;
  name: (id: string) => string;
  reduced: boolean;
}) {
  const now = useNow(true, 250);
  const left = Math.ceil(leftFrom(view.leftMs, at, now) / 1000);
  const rows = view.reveal ?? [];
  const last = view.round + 1 >= view.rounds;
  const stagger = Math.min(0.5, 2.4 / Math.max(1, rows.length));

  // One splash for the round: the best catch in the room.
  const bestTier = rows.find((r) => r.tier)?.tier ?? null;
  const played = useRef(false);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    void play(bestTier ? TIER_SOUND[bestTier] : "nope");
  }, [bestTier]);

  return (
    <>
      <h2 className="mt-6 font-pixel text-sm text-paper">
        The flip <span className="text-foam">· best first</span>
      </h2>
      <p className="sr-only" role="status">
        {rows
          .map(
            (r) =>
              `${name(r.id)}: ${r.answer ?? "miss"}${r.tier ? `, ${TIERS[r.tier].name}` : ""}, plus ${meters(r.score)}`,
          )
          .join(". ")}
      </p>
      <ol className="mt-2 border-t-2 border-foam/40">
        {rows.map((r, i) => (
          <motion.li
            key={r.id}
            className="flex items-center gap-3 border-b-2 border-foam/40 py-3"
            initial={reduced ? false : { rotateX: 90, opacity: 0 }}
            animate={{ rotateX: 0, opacity: 1 }}
            transition={{
              delay: reduced ? 0 : i * stagger,
              duration: 0.35,
              ease: [0.16, 1, 0.3, 1],
            }}
          >
            <span className="shrink-0 border-2 border-ink bg-paper p-0.5">
              <TierFish tier={r.tier} size={32} />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block font-bold text-paper">
                {name(r.id)}
                {i === 0 && rows.length > 1 && rows[1].score !== r.score ? (
                  <span className="ml-2 font-pixel text-xs whitespace-nowrap text-buoy">
                    Takes the round
                  </span>
                ) : null}
              </span>
              <span className="block truncate font-semibold text-paper">
                {r.answer ??
                  (r.input ? (
                    <span className="text-foam line-through">{r.input}</span>
                  ) : (
                    <span className="text-foam">No answer</span>
                  ))}
              </span>
              {r.tier ? (
                <span className="mt-0.5 block text-sm text-foam">
                  {TIERS[r.tier].tag}
                </span>
              ) : null}
            </span>
            <RowScore row={r} goal={view.settings.goal} />
          </motion.li>
        ))}
      </ol>
      <Totals view={view} name={name} />
      <p className="mt-6 pb-10 font-pixel text-sm text-foam" aria-hidden>
        {last ? "Final scores" : "Next round"} in{" "}
        <span className="text-paper">{Math.max(1, left)}</span>
      </p>
    </>
  );
}

function Totals({
  view,
  name,
}: {
  view: VersusView;
  name: (id: string) => string;
}) {
  const better = (a: number, b: number) =>
    view.settings.goal === "shallow" ? a - b : b - a;
  const ids = view.players
    .map((p) => p.id)
    .sort((a, b) => better(view.totals[a] ?? 0, view.totals[b] ?? 0));
  return (
    <section aria-labelledby="totals-title" className="mt-6">
      <h2 id="totals-title" className="font-pixel text-sm text-paper">
        Running total{" "}
        <span className="text-foam">
          · {view.settings.goal === "shallow" ? "lowest wins" : "deepest wins"}
        </span>
      </h2>
      <ul className="mt-2 grid grid-cols-2 gap-1.5">
        {ids.map((id) => (
          <li
            key={id}
            className="flex items-baseline justify-between gap-2 border-2 border-foam/70 px-2.5 py-1.5 text-paper"
          >
            <span className="truncate font-semibold">{name(id)}</span>
            <span className="shrink-0 font-pixel text-sm">
              {meters(view.totals[id] ?? 0)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Final({
  view,
  act,
  name,
  reduced,
}: {
  view: VersusView;
  act: Act;
  name: (id: string) => string;
  reduced: boolean;
}) {
  const st = view.standings ?? {
    order: view.players.map((p) => p.id),
    winners: [],
  };
  const host = view.me === view.hostId;
  const hostName =
    view.players.find((p) => p.id === view.hostId)?.name ?? "The host";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);
  const iWon = view.me !== null && st.winners.includes(view.me);
  const title =
    st.winners.length > 1
      ? `${st.winners.map((id) => (id === view.me ? "You" : name(id))).join(" & ")} tie`
      : iWon
        ? "You win"
        : st.winners[0]
          ? `${name(st.winners[0])} wins`
          : "Game over";

  return (
    <section
      aria-labelledby="final-title"
      className="flex flex-1 flex-col pt-6"
    >
      <motion.div
        initial={reduced ? false : { y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      >
        <h1
          id="final-title"
          ref={titleRef}
          tabIndex={-1}
          className="text-[2.75rem] leading-none font-extrabold text-buoy"
        >
          {title}
        </h1>
        <p className="mt-2 text-lg text-foam">
          {view.settings.goal === "deep"
            ? "Deepest total after"
            : "Shallowest total after"}{" "}
          {view.rounds} rounds.
        </p>
      </motion.div>

      <ol className="mt-6 border-t-2 border-foam/40">
        {st.order.map((id, rank) => (
          <li
            key={id}
            className="flex items-center gap-3 border-b-2 border-foam/40 py-3"
          >
            <span className="w-6 shrink-0 font-pixel text-sm text-foam">
              {rank + 1}
            </span>
            <span className="min-w-0 flex-1 truncate text-lg font-bold text-paper">
              {name(id)}
              {st.winners.includes(id) ? (
                <span className="ml-2 font-pixel text-xs text-buoy">
                  Winner
                </span>
              ) : null}
            </span>
            <span className="shrink-0 font-pixel text-lg text-paper">
              {meters(view.totals[id] ?? 0)}
            </span>
          </li>
        ))}
      </ol>

      <h2 className="mt-8 font-pixel text-sm text-paper">Every round</h2>
      <div className="mt-2 grid gap-2">
        {(view.recap ?? []).map((r, i) => (
          <details
            key={i}
            className="border-2 border-foam/40 text-paper open:border-foam"
          >
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 font-semibold">
              <span className="font-pixel text-xs text-foam">{i + 1}</span>
              <span className="line-clamp-1">{r.prompt.text}</span>
            </summary>
            <ul className="border-t-2 border-foam/40 px-3">
              {r.rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center gap-3 border-b border-foam/30 py-2 last:border-0"
                >
                  <TierFish tier={row.tier} size={24} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="font-semibold">{name(row.id)}</span>
                    <span className="text-foam">
                      : {row.answer ?? (row.input || "no answer")}
                    </span>
                  </span>
                  <span className="shrink-0 font-pixel text-xs">
                    {row.tier || view.settings.goal === "shallow"
                      ? `+${meters(row.score)}`
                      : "0 m"}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>

      {error ? (
        <p
          className="mt-4 border-2 border-ink bg-ink px-3 py-2 font-semibold text-coral"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      <div className="sticky bottom-0 -mx-5 mt-auto flex gap-2 border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:static lg:mx-0 lg:mt-10 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-10">
        {host ? (
          <button
            type="button"
            className="btn btn-buoy flex-1 text-lg"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              await act("again").catch((e) => setError(errorText(e)));
              setBusy(false);
            }}
          >
            Play again
          </button>
        ) : (
          <p
            className="flex min-h-12 flex-1 items-center font-semibold text-paper"
            role="status"
          >
            {hostName} can start a rematch.
          </p>
        )}
      </div>
    </section>
  );
}
