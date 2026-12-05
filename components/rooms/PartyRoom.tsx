"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { PixelSprite } from "@/components/fish/PixelSprite";
import { TierFish } from "@/components/fish/TierFish";
import { Heart } from "@/components/ui/icons";
import { MAX_INPUT_LENGTH } from "@/lib/match";
import { METER_GOAL } from "@/lib/party";
import type { PartyEvent } from "@/lib/rooms/types";
import type { PartyView } from "@/lib/rooms/view";
import { play, TIER_SOUND } from "@/lib/sound";
import { depthMeters, TIERS } from "@/lib/tiers";
import type { Act } from "./RoomClient";
import { errorText, leftFrom, useNow } from "./useRoom";

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * Puffer Party in a room. The server holds the fuse and judges every
 * answer; this device shows whose turn it is, the swelling puffer, and,
 * on your turn, the answer box.
 */
export function PartyRoom({
  view,
  at,
  act,
  reduced,
}: {
  view: PartyView;
  at: number;
  act: Act;
  reduced: boolean;
}) {
  const name = (id: string | null) =>
    view.players.find((p) => p.id === id)?.name ?? "Someone";
  const myTurn = view.phase === "playing" && view.holder === view.me;

  useEventSounds(view.event, view.me);

  useTurnTitle(myTurn);

  if (view.phase === "finished")
    return <PartyWinner view={view} act={act} reduced={reduced} />;
  if (view.phase === "popped")
    return <Popped view={view} at={at} reduced={reduced} name={name} />;

  return (
    <section
      aria-labelledby="party-prompt"
      className="flex flex-1 flex-col pt-2 lg:flex-none"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.p
          key={view.holder ?? "none"}
          className={`truncate text-[2.5rem] leading-none font-extrabold ${myTurn ? "text-buoy" : "text-paper"}`}
          initial={reduced ? false : { opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, x: -40 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          aria-hidden
        >
          {myTurn ? "Your turn" : `${name(view.holder)}'s turn`}
        </motion.p>
      </AnimatePresence>
      <p className="sr-only" aria-live="polite">
        {myTurn ? "Your turn" : `${name(view.holder)}'s turn`}
      </p>

      <h1
        id="party-prompt"
        className="mt-4 text-balance text-[1.75rem] leading-[1.1] font-bold text-paper sm:text-[2.1rem]"
      >
        {view.prompt?.text}
      </h1>
      <p className="mt-2 text-sm text-foam">{view.prompt?.packName}</p>

      <FlashLine
        event={view.event}
        name={name}
        me={view.me}
        reduced={reduced}
      />

      <Puffer swell={view.swell} reduced={reduced} />

      <SaidSoFar said={view.said} />
      <CrewStrip view={view} />

      {myTurn ? (
        <AnswerDock key={view.promptSeq} view={view} act={act} />
      ) : (
        <WaitLine view={view} />
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- sounds */

function useEventSounds(event: PartyEvent | null, me: string | null) {
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!event) return;
    if (last.current === null) {
      // Joining mid-game: don't replay what already happened.
      last.current = event.seq;
      return;
    }
    if (event.seq <= last.current) return;
    last.current = event.seq;
    if (event.kind === "pass") {
      void play(TIER_SOUND[event.tier]);
      if (event.next === me) navigator.vibrate?.(60);
    } else if (event.kind === "nope") void play("nope");
    else void play("pop");
  }, [event, me]);
}

/* ----------------------------------------------------------------- pieces */

/** The puffer swells as the hidden fuse burns. The server sends only coarse steps. */
function Puffer({ swell, reduced }: { swell: number; reduced: boolean }) {
  const ticking = swell > 0;
  // The fuse's tick: lazy at first, frantic near the end. Rate only, never a number.
  useEffect(() => {
    if (!ticking) return;
    const gap = Math.max(160, 900 - swell * 740);
    const id = window.setInterval(() => void play("fuse"), gap);
    return () => window.clearInterval(id);
  }, [swell, ticking]);
  const puffed = swell >= 0.45;
  const jitter = !reduced && swell > 0.75;
  return (
    <div
      className="relative mt-4 flex h-32 items-center justify-center [@media(min-height:740px)]:h-44 lg:h-64"
      aria-hidden
    >
      <div
        className={jitter ? "puffer-jitter" : undefined}
        style={{
          transform: `scale(${1 + swell * 0.7})`,
          transition: reduced ? undefined : "transform 900ms linear",
        }}
      >
        <PixelSprite
          name={puffed ? "puffed" : "puffer"}
          size={96}
          className="lg:size-[144px]"
        />
      </div>
    </div>
  );
}

function FlashLine({
  event,
  name,
  me,
  reduced,
}: {
  event: PartyEvent | null;
  name: (id: string | null) => string;
  me: string | null;
  reduced: boolean;
}) {
  // Each event shows for a moment, then the line clears.
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (!event || event.kind === "pop") return;
    const show = window.setTimeout(() => setShown(event.seq), 0);
    const hide = window.setTimeout(
      () => setShown(null),
      event.kind === "pass" ? 1800 : 1600,
    );
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [event]);
  const e = event && shown === event.seq ? event : null;
  const who = (id: string) => (id === me ? "You" : name(id));

  return (
    <div className="mt-2 min-h-16" aria-live="polite" aria-atomic="true">
      <AnimatePresence mode="wait" initial={false}>
        {e?.kind === "pass" ? (
          <motion.div
            key={e.seq}
            className="flex items-center gap-3 border-2 border-ink bg-paper px-3 py-2 text-ink shadow-[var(--shadow-hard-sm)]"
            initial={reduced ? false : { y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <span className="shrink-0 border-2 border-ink bg-deep p-0.5">
              <TierFish tier={e.tier} size={32} />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-semibold">
                {who(e.by)}: {e.answer}
              </span>
              <span className="font-pixel text-sm">
                {TIERS[e.tier].name} +{fmt(depthMeters(e.points))}
              </span>{" "}
              <span className="text-sm font-semibold">
                m. {TIERS[e.tier].tag}
              </span>
              <span className="sr-only">. {who(e.next)}&apos;s turn.</span>
              {e.lifeGained ? (
                <span className="ml-2 bg-coral px-1 font-semibold text-ink">
                  +1 life
                </span>
              ) : null}
            </span>
          </motion.div>
        ) : e?.kind === "nope" ? (
          <motion.p
            key={e.seq}
            className="border-2 border-ink bg-ink px-3 py-2 font-semibold text-coral"
            initial={reduced ? false : { x: -6 }}
            animate={reduced ? undefined : { x: [-6, 6, -3, 3, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            {e.reason === "repeat"
              ? `${e.answer} is already out. ${e.by === me ? "Try another." : `${name(e.by)} tries again.`}`
              : e.by === me
                ? "Not on the chart. Try another."
                : `${name(e.by)} missed. Still holding.`}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function SaidSoFar({ said }: { said: PartyView["said"] }) {
  if (said.length === 0) return null;
  return (
    <section aria-labelledby="said-title" className="mt-4">
      <h2 id="said-title" className="font-pixel text-sm text-paper">
        Already said <span className="text-foam">· {said.length}</span>
      </h2>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {said.map((s) => (
          <li
            key={s.answerId}
            className="border-2 border-foam/60 px-2 py-0.5 text-sm font-semibold text-foam"
          >
            {s.answer}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Lives({ n }: { n: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-coral" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <Heart key={i} size={16} />
      ))}
    </span>
  );
}

function CrewStrip({ view }: { view: PartyView }) {
  if (!view.game) return null;
  return (
    <section aria-labelledby="crew-title" className="mt-5 pb-4">
      <h2 id="crew-title" className="font-pixel text-sm text-paper">
        Crew
      </h2>
      <ul className="mt-2 grid grid-cols-2 gap-1.5">
        {view.game.players.map((p) => {
          const holding = p.id === view.holder;
          return (
            <li
              key={p.id}
              className={`border-2 px-2.5 py-1.5 ${holding ? "border-ink bg-buoy text-ink" : "border-foam/70 text-paper"}`}
              aria-current={holding ? "true" : undefined}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span
                  className={`truncate font-semibold ${p.out ? "line-through" : ""}`}
                >
                  {p.name}
                  {p.id === view.me ? (
                    <span className="font-normal"> (you)</span>
                  ) : null}
                </span>
                {p.out ? (
                  <span className="shrink-0 font-pixel text-xs">Out</span>
                ) : null}
              </span>
              <span className="sr-only">
                {p.out
                  ? "out"
                  : `${p.lives} ${p.lives === 1 ? "life" : "lives"}, meter ${p.meter} of ${METER_GOAL}`}
                {holding ? ", holding the puffer" : ""}
              </span>
              {!p.out ? (
                <span className="mt-1 flex items-center gap-2" aria-hidden>
                  <Lives n={p.lives} />
                  <span
                    className={`h-2 flex-1 border ${holding ? "border-ink" : "border-foam/70"}`}
                    title="Rare answers fill this. Full meter = +1 life."
                  >
                    <span
                      className={`block h-full ${holding ? "bg-ink" : "bg-foam"}`}
                      style={{
                        width: `${Math.min(100, (p.meter / METER_GOAL) * 100)}%`,
                      }}
                    />
                  </span>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Who gets the puffer after the holder, in join order, skipping anyone out. */
function nextUp(view: PartyView): string | null {
  const ps = view.game?.players ?? [];
  const i = ps.findIndex((p) => p.id === view.holder);
  if (i < 0) return null;
  for (let k = 1; k < ps.length; k++) {
    const p = ps[(i + k) % ps.length];
    if (!p.out) return p.id;
  }
  return null;
}

function WaitLine({ view }: { view: PartyView }) {
  const next = nextUp(view);
  const me = view.game?.players.find((p) => p.id === view.me);
  const nextName = view.players.find((p) => p.id === next)?.name;
  const text = me?.out
    ? "You're out. Watch the finish."
    : next === view.me
      ? "You're next. Get an answer ready."
      : `Next up: ${nextName ?? "someone"}. Keep an answer ready.`;
  return (
    <p className="sticky bottom-0 -mx-5 mt-auto border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] font-semibold text-foam lg:static lg:mx-0 lg:mt-4 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-10">
      {text}
    </p>
  );
}

/** Only on the holder's device. Pinned above the keyboard on phones. */
function AnswerDock({ view, act }: { view: PartyView; act: Act }) {
  const [input, setInput] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Your turn: the cursor's already in the box (phones still need a tap for the keyboard).
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    navigator.vibrate?.(60);
  }, []);

  const send = async () => {
    if (checking || !input.trim()) return;
    setChecking(true);
    setError(null);
    try {
      const next = await act("answer", { input, at: view.promptSeq });
      if (next.mode === "party" && next.event?.kind === "nope") {
        // Keep the text so a typo is one fix away, not a retype.
        window.setTimeout(() => inputRef.current?.select(), 0);
      } else setInput("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setChecking(false);
      inputRef.current?.focus({ preventScroll: true });
    }
  };

  return (
    <form
      className="sticky bottom-0 -mx-5 mt-auto border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:static lg:mx-0 lg:mt-4 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-10"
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
      <label htmlFor="party-answer" className="sr-only">
        Your answer
      </label>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          id="party-answer"
          className="field min-w-0 flex-1"
          value={input}
          onChange={(e) => setInput(e.target.value.slice(0, MAX_INPUT_LENGTH))}
          placeholder="Your answer"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
          maxLength={MAX_INPUT_LENGTH}
        />
        <button
          type="submit"
          className={`btn min-w-[6.5rem] shrink-0 ${input.trim() && !checking ? "btn-coral" : "btn-wait"}`}
          disabled={checking || !input.trim()}
        >
          {checking ? "Checking…" : "Drop"}
        </button>
      </div>
    </form>
  );
}

/* -------------------------------------------------------------- pop + end */

function Popped({
  view,
  at,
  reduced,
  name,
}: {
  view: PartyView;
  at: number;
  reduced: boolean;
  name: (id: string | null) => string;
}) {
  const now = useNow(true, 250);
  const pop = view.event?.kind === "pop" ? view.event : null;
  const left = Math.ceil(leftFrom(view.popLeftMs, at, now) / 1000);
  const mine = pop?.popped === view.me;
  const who = pop ? (mine ? "You" : name(pop.popped)) : "Someone";
  const livesLeft =
    view.game?.players.find((p) => p.id === pop?.popped)?.lives ?? 0;
  return (
    <section aria-labelledby="pop-title" className="flex flex-1 flex-col pt-10">
      <div
        className="flex flex-col items-center text-center"
        aria-live="assertive"
        aria-atomic="true"
      >
        <motion.div
          initial={reduced ? false : { scale: 1.6, opacity: 0.4 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          aria-hidden
        >
          <PixelSprite name="burst" size={144} />
        </motion.div>
        <h1
          id="pop-title"
          className="mt-6 text-[2.5rem] leading-none font-extrabold text-paper"
        >
          {who} popped
        </h1>
        <p className="mt-3 text-xl font-semibold text-paper">
          {pop?.out
            ? mine
              ? "You're out. Stick around for the finish."
              : "Out of lives."
            : `Lost a life. ${livesLeft} ${livesLeft === 1 ? "life" : "lives"} left.`}
        </p>
      </div>
      <p className="mt-8 text-center font-pixel text-sm text-foam" aria-hidden>
        Next prompt in <span className="text-paper">{Math.max(1, left)}</span>
      </p>
      <CrewStrip view={view} />
    </section>
  );
}

function PartyWinner({
  view,
  act,
  reduced,
}: {
  view: PartyView;
  act: Act;
  reduced: boolean;
}) {
  const players = view.game?.players ?? [];
  const order = (view.order ?? players.map((p) => p.id))
    .map((id) => players.find((p) => p.id === id)!)
    .filter(Boolean);
  const champ = players.find((p) => p.id === view.winner);
  const host = view.me === view.hostId;
  const hostName =
    view.players.find((p) => p.id === view.hostId)?.name ?? "The host";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);

  return (
    <section
      aria-labelledby="winner-title"
      className="flex flex-1 flex-col pt-6"
    >
      <motion.div
        initial={reduced ? false : { y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      >
        <h1
          id="winner-title"
          ref={titleRef}
          tabIndex={-1}
          className="text-[2.75rem] leading-none font-extrabold text-buoy"
        >
          {champ
            ? champ.id === view.me
              ? "You win"
              : `${champ.name} wins`
            : "Game over"}
        </h1>
        <p className="mt-2 text-lg text-foam">Last one floating.</p>
      </motion.div>

      <h2 className="mt-8 font-pixel text-sm text-paper">Rarest answers</h2>
      <ol className="mt-2 border-t-2 border-foam/40">
        {order.map((p, rank) => (
          <li
            key={p.id}
            className="flex items-center gap-3 border-b-2 border-foam/40 py-3"
          >
            <span className="w-6 shrink-0 font-pixel text-sm text-foam">
              {rank + 1}
            </span>
            <span className="shrink-0 border-2 border-ink bg-paper p-0.5">
              <TierFish tier={p.rarest?.tier ?? null} size={32} />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block font-bold text-paper">
                {p.name}
                {p.id === view.winner ? (
                  <span className="ml-2 font-pixel text-xs text-buoy">
                    Winner
                  </span>
                ) : null}
              </span>
              {p.rarest ? (
                <>
                  <span className="block font-semibold text-paper">
                    {p.rarest.answer}
                  </span>
                  <span className="line-clamp-1 text-sm text-foam">
                    {p.rarest.prompt}
                  </span>
                </>
              ) : (
                <span className="block text-sm text-foam">
                  No answers landed
                </span>
              )}
            </span>
            {p.rarest ? (
              <span className="shrink-0 text-right leading-tight text-paper">
                <span className="block font-pixel text-xs">
                  {TIERS[p.rarest.tier].name}
                </span>
                <span className="block text-xs text-foam">
                  {TIERS[p.rarest.tier].tag}
                </span>
                <span className="font-pixel text-sm">
                  {fmt(depthMeters(p.rarest.points))}
                </span>{" "}
                <span className="text-sm font-semibold">m</span>
              </span>
            ) : null}
          </li>
        ))}
      </ol>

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
            {hostName} can start another round.
          </p>
        )}
      </div>
    </section>
  );
}

/** Your turn while looking at another tab: the tab title says so. */
function useTurnTitle(myTurn: boolean) {
  useEffect(() => {
    if (!myTurn) return;
    const before = document.title;
    document.title = "● Your turn · Krill";
    return () => {
      document.title = before;
    };
  }, [myTurn]);
}
