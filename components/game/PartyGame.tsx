"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { PixelSprite } from "@/components/fish/PixelSprite";
import { TierFish } from "@/components/fish/TierFish";
import { OceanBackdrop } from "@/components/ocean/OceanBackdrop";
import {
  ArrowLeft,
  Cross,
  Heart,
  Pause,
  Play,
  Plus,
} from "@/components/ui/icons";
import { MuteToggle } from "@/components/ui/MuteToggle";
import { ApiError, postJson } from "@/lib/api";
import type { PromptCard } from "@/lib/bank/types";
import { localStore } from "@/lib/local-store";
import { MAX_INPUT_LENGTH } from "@/lib/match";
import {
  DEFAULT_LIVES,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MAX_START_LIVES,
  METER_GOAL,
  MIN_LIVES,
  MIN_PLAYERS,
  carriedFuse,
  clampLives,
  cleanNames,
  createParty,
  passPuffer,
  popPuffer,
  randomFuse,
  standings,
  swell,
  tickGap,
  type PartyState,
} from "@/lib/party";
import type { PartyVerdict } from "@/lib/party-judge";
import { play, preloadSounds, TIER_SOUND } from "@/lib/sound";
import { TIERS, type TierKey } from "@/lib/tiers";

/*
 * Puffer Party (SPEC.md §5): pass-and-play on one device under a hidden
 * fuse. The server judges every answer; this screen only runs the fuse,
 * moves the puffer and keeps the lives (lib/party.ts).
 */

interface PartySetup {
  names: string[];
  lives: number;
  pack: string | null;
}

const setupStore = localStore<PartySetup>("fathom:party", {
  names: ["", ""],
  lives: DEFAULT_LIVES,
  pack: null,
});
const SETUP_FALLBACK: PartySetup = {
  names: ["", ""],
  lives: DEFAULT_LIVES,
  pack: null,
};

interface Said {
  answerId: number;
  answer: string;
  by: string;
}

interface Live {
  prompt: PromptCard;
  token: string;
  /** When the fuse runs out, while it's burning. Null while stopped. */
  endsAt: number | null;
  /** Fuse left while stopped (checking, paused, or an error). */
  left: number;
  said: Said[];
  checking: boolean;
  paused: boolean;
  error: { text: string; fresh: boolean } | null;
}

type Phase =
  | { kind: "setup" }
  /** Between prompts: who starts, and after a pop, who popped. */
  | {
      kind: "handoff";
      pop: { popped: number; out: boolean } | null;
      winner: number | null;
    }
  | { kind: "loading" }
  | { kind: "playing"; live: Live }
  | { kind: "won"; winner: number }
  | { kind: "error"; message: string };

type Flash =
  | {
      kind: "pass";
      id: number;
      tier: TierKey;
      points: number;
      answer: string;
      by: string;
      next: string;
      lifeGained: boolean;
    }
  | { kind: "nope"; id: number; text: string };

type FlashInput =
  | Omit<Extract<Flash, { kind: "pass" }>, "id">
  | Omit<Extract<Flash, { kind: "nope" }>, "id">;

const ERRORS: Record<string, string> = {
  offline: "Lost the line to shore. Check your connection.",
  rate_limited: "That's a lot of guesses for one prompt. Try a fresh one.",
  round_expired: "This prompt drifted off. Grab a fresh one.",
  signed_out: "Couldn't get the party aboard. Try again in a moment.",
};
/** Errors a re-check can't fix: the prompt itself is spent. */
const needsFreshPrompt = (e: unknown) =>
  e instanceof ApiError &&
  (e.code.startsWith("round_") || e.code === "rate_limited");
const errorText = (e: unknown) =>
  (e instanceof ApiError && ERRORS[e.code]) ||
  "Something snagged on the line. Try again.";

const leftOf = (live: Live, now: number) =>
  live.endsAt === null ? live.left : Math.max(0, live.endsAt - now);
const stop = (live: Live, now: number): Live => ({
  ...live,
  endsAt: null,
  left: leftOf(live, now),
});
const burn = (live: Live, now: number): Live => ({
  ...live,
  endsAt: now + live.left,
});
/** Back to burning after a check, unless the table paused meanwhile. */
const relight = (live: Live): Live =>
  live.paused || live.error ? live : burn(live, Date.now());

export function PartyGame({
  packs,
}: {
  packs: { slug: string; name: string }[];
}) {
  const storedSetup = useSyncExternalStore(
    setupStore.subscribe,
    setupStore.get,
    () => SETUP_FALLBACK,
  );
  const setup = useMemo<PartySetup>(
    () => ({ ...SETUP_FALLBACK, ...storedSetup }),
    [storedSetup],
  );
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  const [party, setParty] = useState<PartyState | null>(null);
  const [input, setInput] = useState("");
  const [flash, setFlash] = useState<Flash | null>(null);
  const [practice, setPractice] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const seen = useRef<string[]>([]);
  /** Bumped per prompt so a late answer can't land on the next one. */
  const promptGen = useRef(0);
  const flashTimer = useRef<number | undefined>(undefined);
  const flashId = useRef(0);
  const reduced = useReducedMotion();

  useEffect(() => preloadSounds(), []);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  const showFlash = useCallback((f: FlashInput, ms: number) => {
    flashId.current += 1;
    setFlash({ ...f, id: flashId.current } as Flash);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), ms);
  }, []);

  const saveSetup = (next: Partial<PartySetup>) =>
    setupStore.set({ ...setup, ...next });

  const begin = (crew: string[], lives: number) => {
    seen.current = [];
    setParty(createParty(crew, lives));
    setFlash(null);
    setPhase({ kind: "handoff", pop: null, winner: null });
  };

  const nextPrompt = async () => {
    // Focus inside the tap (before any await) so iOS raises the keyboard.
    inputRef.current?.focus({ preventScroll: true });
    promptGen.current += 1;
    const gen = promptGen.current;
    setInput("");
    setFlash(null);
    setPhase({ kind: "loading" });
    try {
      const data = await postJson<{
        prompt: PromptCard;
        token: string;
        practice: boolean;
      }>("/api/party/next", {
        pack: setup.pack,
        exclude: seen.current,
      });
      if (gen !== promptGen.current) return;
      seen.current = [
        ...seen.current.filter((s) => s !== data.prompt.slug),
        data.prompt.slug,
      ];
      setPractice(data.practice);
      const left = randomFuse(Math.random);
      // A prompt that lands while the tab is hidden waits, paused, for the table.
      const hidden = document.visibilityState === "hidden";
      setPhase({
        kind: "playing",
        live: {
          prompt: data.prompt,
          token: data.token,
          endsAt: hidden ? null : Date.now() + left,
          left,
          said: [],
          checking: false,
          paused: hidden,
          error: null,
        },
      });
      inputRef.current?.focus({ preventScroll: true });
    } catch (e) {
      if (gen === promptGen.current)
        setPhase({ kind: "error", message: errorText(e) });
    }
  };

  const update = (fn: (live: Live) => Live) =>
    setPhase((p) => (p.kind === "playing" ? { ...p, live: fn(p.live) } : p));

  const pop = useCallback(() => {
    if (!party) return;
    promptGen.current += 1;
    const r = popPuffer(party);
    setParty(r.state);
    setFlash(null);
    setInput("");
    void play("pop");
    setPhase({
      kind: "handoff",
      pop: { popped: r.popped, out: r.out },
      winner: r.winner,
    });
  }, [party]);

  /** `retry`: check again after a failed line; the fuse is already holding. */
  const check = async (live: Live, text: string, retry = false) => {
    if (!party || live.checking || live.paused) return;
    if (!retry && live.endsAt === null) return;
    if (!text.trim()) {
      showFlash({ kind: "nope", text: "Type an answer first." }, 1400);
      return;
    }
    const gen = promptGen.current;
    // The fuse holds while the server checks, so a slow line never costs a life.
    update((l) => ({ ...stop(l, Date.now()), checking: true, error: null }));
    try {
      const { verdict } = await postJson<{ verdict: PartyVerdict }>(
        "/api/party/answer",
        {
          token: live.token,
          input: text,
          used: live.said.map((s) => s.answerId),
        },
      );
      if (gen !== promptGen.current) return;
      if (verdict.result === "valid") {
        const by = party.players[party.holder].name;
        const r = passPuffer(party, {
          answer: verdict.answer,
          tier: verdict.tier,
          points: verdict.points,
          prompt: live.prompt.text,
        });
        setParty(r.state);
        setInput("");
        void play(TIER_SOUND[verdict.tier]);
        const nextName = r.state.players[r.state.holder].name;
        showFlash(
          {
            kind: "pass",
            tier: verdict.tier,
            points: verdict.points,
            answer: verdict.answer,
            by,
            next: nextName,
            lifeGained: r.lifeGained,
          },
          1600,
        );
        update((l) =>
          relight({
            ...l,
            checking: false,
            left: carriedFuse(l.left),
            said: [
              ...l.said,
              { answerId: verdict.answerId, answer: verdict.answer, by },
            ],
          }),
        );
      } else {
        setInput("");
        void play("nope");
        showFlash(
          {
            kind: "nope",
            text:
              verdict.result === "repeat"
                ? `${verdict.answer} is already out. Try another.`
                : verdict.reason === "ambiguous"
                  ? "Too vague. Be more specific."
                  : verdict.reason === "empty"
                    ? "Type an answer first."
                    : "Not on the chart. Try another.",
          },
          1800,
        );
        update((l) => relight({ ...l, checking: false }));
      }
      inputRef.current?.focus({ preventScroll: true });
    } catch (e) {
      if (gen !== promptGen.current) return;
      update((l) => ({
        ...l,
        checking: false,
        error: { text: errorText(e), fresh: needsFreshPrompt(e) },
      }));
    }
  };

  const playing = phase.kind === "playing";
  // Leaving the tab pauses the fuse; it only burns again when the table taps Resume.
  useEffect(() => {
    if (!playing) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        setPhase((p) =>
          p.kind === "playing" && !p.live.paused
            ? { ...p, live: { ...stop(p.live, Date.now()), paused: true } }
            : p,
        );
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [playing]);

  const setPaused = (paused: boolean) => {
    update((l) => {
      if (paused) return { ...stop(l, Date.now()), paused: true };
      const resumed = { ...l, paused: false };
      return resumed.checking || resumed.error
        ? resumed
        : burn(resumed, Date.now());
    });
    if (!paused) inputRef.current?.focus({ preventScroll: true });
  };

  const live = phase.kind === "playing" ? phase.live : null;
  const holder = party ? party.players[party.holder] : null;
  const dockOn = phase.kind === "playing" || phase.kind === "loading";
  const canType =
    live !== null && live.endsAt !== null && !live.checking && !live.paused;
  const inGame =
    phase.kind === "playing" ||
    phase.kind === "handoff" ||
    phase.kind === "loading";
  // Mid-game, a refresh or a closed tab would lose the party: ask first.
  useEffect(() => {
    if (!inGame) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [inGame]);

  // Setup and the winner screen have nothing to answer: keep the parked field out of reach.
  const dockParked =
    phase.kind === "setup" || phase.kind === "won" || phase.kind === "error";

  return (
    <div className="relative flex min-h-dvh flex-col">
      <OceanBackdrop depth={0.25} />

      <main className="relative z-10 mx-auto flex w-full max-w-[520px] flex-1 flex-col px-5">
        <header className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),14px)] pb-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 font-pixel text-sm text-foam hover:text-paper"
            onClick={(e) => {
              if (
                inGame &&
                !window.confirm("Leave the party? This game will be lost.")
              ) {
                e.preventDefault();
              }
            }}
          >
            <ArrowLeft size={14} />
            Menu
          </Link>
          {live ? (
            <button
              type="button"
              className="ml-auto inline-flex min-h-11 items-center gap-2 px-2 font-pixel text-sm text-foam hover:text-paper"
              onClick={() => setPaused(!live.paused)}
              aria-pressed={live.paused}
            >
              {live.paused ? <Play size={14} /> : <Pause size={14} />}
              {live.paused ? "Resume" : "Pause"}
            </button>
          ) : (
            <span className="ml-auto" />
          )}
          <MuteToggle />
        </header>

        {phase.kind === "setup" ? (
          <Setup
            packs={packs}
            setup={setup}
            onChange={saveSetup}
            onStart={(crew, lives) => begin(crew, lives)}
          />
        ) : null}

        {phase.kind === "handoff" && party ? (
          <Handoff
            party={party}
            pop={phase.pop}
            winner={phase.winner}
            reduced={Boolean(reduced)}
            onNext={() => {
              if (phase.winner !== null)
                setPhase({ kind: "won", winner: phase.winner });
              else void nextPrompt();
            }}
          />
        ) : null}

        {phase.kind === "loading" ? (
          <section className="flex flex-1 flex-col pt-6" aria-busy="true">
            <p className="font-pixel text-sm text-foam" role="status">
              Fetching a prompt…
            </p>
          </section>
        ) : null}

        {phase.kind === "error" ? (
          <div
            className="paper mt-10 p-5"
            role="alert"
            tabIndex={-1}
            ref={focusOnMount}
          >
            <p className="text-lg font-semibold">{phase.message}</p>
            <button
              type="button"
              className="btn btn-coral mt-4"
              onClick={() => void nextPrompt()}
            >
              Try again
            </button>
          </div>
        ) : null}

        {live && party && holder ? (
          <section
            aria-labelledby="party-prompt"
            className="flex flex-1 flex-col pt-2 lg:flex-none"
          >
            <p className="font-pixel text-sm text-foam">Holding the puffer</p>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p
                key={party.holder}
                className="mt-1 truncate text-[2.5rem] leading-none font-extrabold text-buoy"
                initial={reduced ? false : { opacity: 0, x: 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: -40 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              >
                {holder.name}
              </motion.p>
            </AnimatePresence>

            {live.paused ? (
              <div className="paper mt-5 p-5">
                <h1 id="party-prompt" className="text-2xl font-bold">
                  Paused
                </h1>
                <p className="mt-1">
                  The prompt is hidden and the fuse is holding. Nobody peek.
                </p>
                <button
                  type="button"
                  className="btn btn-buoy mt-4"
                  onClick={() => setPaused(false)}
                >
                  <Play size={14} /> Resume
                </button>
              </div>
            ) : (
              <>
                <h1
                  id="party-prompt"
                  className="mt-4 text-balance text-[1.75rem] leading-[1.1] font-bold text-paper sm:text-[2.1rem]"
                >
                  {live.prompt.text}
                </h1>
                <p className="mt-2 text-sm text-foam">
                  {live.prompt.packName}
                  {practice ? " · practice waters" : ""}
                </p>
              </>
            )}

            <FlashLine flash={flash} reduced={Boolean(reduced)} />

            <FusePuffer
              endsAt={live.endsAt}
              left={live.left}
              checking={live.checking}
              reduced={Boolean(reduced)}
              onExpire={pop}
            />

            {live.error ? (
              <div className="paper mt-3 p-4" role="alert">
                <p className="font-semibold">
                  {live.error.text} The fuse is holding.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!live.error.fresh ? (
                    <button
                      type="button"
                      className="btn btn-coral"
                      onClick={() => void check(live, input, true)}
                    >
                      Check again
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={`btn ${live.error.fresh ? "btn-coral" : "btn-paper"}`}
                    onClick={() => void nextPrompt()}
                  >
                    Fresh prompt
                  </button>
                </div>
                <p className="mt-2 text-sm">
                  {holder.name} keeps the puffer. Nobody loses a life.
                </p>
              </div>
            ) : null}

            <SaidSoFar said={live.said} />
            <CrewStrip party={party} />
          </section>
        ) : null}

        {phase.kind === "won" && party ? (
          <Winner
            party={party}
            winner={phase.winner}
            reduced={Boolean(reduced)}
            onRematch={() =>
              begin(
                party.players.map((p) => p.name),
                party.startLives,
              )
            }
            onNewCrew={() => setPhase({ kind: "setup" })}
          />
        ) : null}

        <PartyDock
          on={dockOn}
          parked={dockParked}
          canType={canType}
          checking={live?.checking ?? false}
          holder={holder?.name ?? ""}
          input={input}
          onInput={setInput}
          onSubmit={() => {
            if (live) void check(live, input);
          }}
          inputRef={inputRef}
        />
      </main>
    </div>
  );
}

function focusOnMount(el: HTMLElement | null) {
  el?.focus();
}

/* ------------------------------------------------------------------ setup */

function Setup({
  packs,
  setup,
  onChange,
  onStart,
}: {
  packs: { slug: string; name: string }[];
  setup: PartySetup;
  onChange: (next: Partial<PartySetup>) => void;
  onStart: (crew: string[], lives: number) => void;
}) {
  const names =
    setup.names.length >= MIN_PLAYERS
      ? setup.names
      : [...setup.names, "", ""].slice(0, MIN_PLAYERS);
  const crew = cleanNames(names);
  const filled = names.filter((n) => n.trim()).length;
  const dupes = filled > crew.length;
  const lives = clampLives(setup.lives);
  const ready = crew.length >= MIN_PLAYERS && !dupes;
  const listRef = useRef<HTMLOListElement>(null);
  const options = [
    { slug: null as string | null, name: "All waters" },
    ...packs,
  ];

  const focusName = (i: number) =>
    requestAnimationFrame(() =>
      listRef.current?.querySelectorAll("input")[i]?.focus(),
    );

  const setName = (i: number, value: string) =>
    onChange({ names: names.map((n, j) => (j === i ? value : n)) });
  const add = () => {
    if (names.length >= MAX_PLAYERS) return;
    onChange({ names: [...names, ""] });
    focusName(names.length);
  };
  const remove = (i: number) => {
    onChange({ names: names.filter((_, j) => j !== i) });
    focusName(Math.max(0, i - 1));
  };

  return (
    <section
      aria-labelledby="party-title"
      className="flex flex-1 flex-col pt-6"
    >
      <div className="flex items-center gap-4">
        <h1
          id="party-title"
          className="font-pixel text-4xl leading-none text-paper"
        >
          Puffer Party
        </h1>
        <PixelSprite name="puffer" size={56} className="shrink-0" />
      </div>
      <p className="mt-4 max-w-[36ch] text-lg leading-snug text-foam">
        One phone, passed around. Give a valid answer and the puffer moves on.
        Hold it when it pops and you lose a life.
      </p>

      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onStart(crew, lives);
        }}
      >
        <fieldset className="mt-8">
          <legend className="font-pixel text-sm text-paper">
            Crew{" "}
            <span className="text-foam">
              · {crew.length} of {MAX_PLAYERS}
            </span>
          </legend>
          <ol ref={listRef} className="mt-3 flex flex-col gap-2">
            {names.map((name, i) => (
              <li key={i} className="flex gap-2">
                <label htmlFor={`player-${i}`} className="sr-only">
                  Player {i + 1} name
                </label>
                <span
                  aria-hidden
                  className="flex w-6 shrink-0 items-center font-pixel text-sm text-foam"
                >
                  {i + 1}
                </span>
                <input
                  id={`player-${i}`}
                  className="field min-w-0 flex-1"
                  value={name}
                  maxLength={MAX_NAME_LENGTH}
                  placeholder={i === 0 ? "Who's first?" : "Name"}
                  autoComplete="off"
                  autoCapitalize="words"
                  enterKeyHint={i === names.length - 1 ? "done" : "next"}
                  onChange={(e) => setName(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || i === names.length - 1) return;
                    e.preventDefault();
                    focusName(i + 1);
                  }}
                />
                {names.length > MIN_PLAYERS ? (
                  <button
                    type="button"
                    className="inline-flex size-12 shrink-0 items-center justify-center border-2 border-foam/60 text-foam hover:border-paper hover:text-paper"
                    aria-label={`Remove ${name.trim() || `player ${i + 1}`}`}
                    onClick={() => remove(i)}
                  >
                    <Cross size={14} />
                  </button>
                ) : null}
              </li>
            ))}
          </ol>
          {names.length < MAX_PLAYERS ? (
            <button
              type="button"
              className="chip mt-3 inline-flex items-center gap-2 pl-[2.6rem]"
              onClick={add}
            >
              <Plus size={12} /> Add a player
            </button>
          ) : null}
          {dupes ? (
            <p className="mt-3 font-semibold text-paper" role="status">
              Two players share a name. Make each one different.
            </p>
          ) : null}
        </fieldset>

        <fieldset className="mt-8">
          <legend className="font-pixel text-sm text-paper">Waters</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {options.map((o) => {
              const on = setup.pack === o.slug;
              return (
                <button
                  key={o.slug ?? "all"}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ pack: o.slug })}
                  className={`chip ${on ? "chip-on" : ""}`}
                >
                  {o.name}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="mt-8">
          <legend className="font-pixel text-sm text-paper">Lives each</legend>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              className="btn btn-paper size-12 px-0"
              aria-label="One fewer life"
              disabled={lives <= MIN_LIVES}
              onClick={() => onChange({ lives: lives - 1 })}
            >
              −
            </button>
            <output
              className="flex min-w-[7.5rem] items-center justify-center gap-1 text-coral"
              aria-live="polite"
            >
              <span className="sr-only">{lives} lives</span>
              {Array.from({ length: lives }, (_, i) => (
                <Heart key={i} size={18} />
              ))}
            </output>
            <button
              type="button"
              className="btn btn-paper size-12 px-0"
              aria-label="One more life"
              disabled={lives >= MAX_START_LIVES}
              onClick={() => onChange({ lives: lives + 1 })}
            >
              +
            </button>
          </div>
          <p className="mt-2 text-sm text-foam">
            Rare answers fill your meter. Every {METER_GOAL} points buys a life
            back.
          </p>
        </fieldset>

        <div className="sticky bottom-0 -mx-5 mt-auto border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
          <button
            type="submit"
            className="btn btn-buoy w-full text-lg"
            disabled={!ready}
          >
            {ready
              ? `Start with ${crew.length}`
              : `Name at least ${MIN_PLAYERS} players`}
          </button>
        </div>
      </form>
    </section>
  );
}

/* ---------------------------------------------------------------- handoff */

/** How long the hand-off button waits before it takes a tap or Enter. */
const ARM_MS = 700;

function Handoff({
  party,
  pop,
  winner,
  reduced,
  onNext,
}: {
  party: PartyState;
  pop: { popped: number; out: boolean } | null;
  winner: number | null;
  reduced: boolean;
  onNext: () => void;
}) {
  const popped = pop ? party.players[pop.popped] : null;
  const next = party.players[party.holder];
  const titleRef = useRef<HTMLHeadingElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // The heading takes focus first, so screen readers hear the pop and a
  // late Enter meant for the answer box can't skip this screen. The
  // button arms (and takes focus) a beat later.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    const id = window.setTimeout(() => {
      setArmed(true);
      requestAnimationFrame(() =>
        buttonRef.current?.focus({ preventScroll: true }),
      );
    }, ARM_MS);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <section
      aria-labelledby="handoff-title"
      className="flex flex-1 flex-col items-start pt-6"
    >
      {popped ? (
        <>
          <motion.div
            initial={reduced ? false : { scale: 1.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            <PixelSprite name="burst" size={112} />
          </motion.div>
          <h1
            id="handoff-title"
            ref={titleRef}
            tabIndex={-1}
            className="mt-4 text-[2.25rem] leading-tight font-extrabold text-paper"
          >
            <span className="text-coral">Pop!</span> {popped.name}{" "}
            {pop?.out ? "is out." : "loses a life."}
          </h1>
          {!pop?.out ? (
            <p className="mt-2 flex items-center gap-2 text-foam">
              <span className="sr-only">{popped.lives} left</span>
              <Lives n={popped.lives} />
              <span aria-hidden>left</span>
            </p>
          ) : null}
        </>
      ) : (
        <>
          <PixelSprite name="puffer" size={112} />
          <h1
            id="handoff-title"
            ref={titleRef}
            tabIndex={-1}
            className="mt-4 text-[2.25rem] leading-tight font-extrabold text-paper"
          >
            Pass the phone to <span className="text-buoy">{next.name}</span>.
          </h1>
          <p className="mt-2 max-w-[36ch] text-foam">
            The fuse is hidden. Answer before it pops, then hand it on. Nobody
            else may help.
          </p>
        </>
      )}

      <div className="mt-6 w-full">
        <CrewStrip party={party} />
      </div>

      <div className="sticky bottom-0 -mx-5 mt-auto w-[calc(100%+2.5rem)] border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:static lg:mx-0 lg:mt-10 lg:w-full lg:border-0 lg:bg-transparent lg:p-0">
        <button
          ref={buttonRef}
          type="button"
          className="btn btn-buoy w-full text-lg"
          onClick={() => {
            if (armed) onNext();
          }}
          aria-disabled={!armed}
          aria-describedby="handoff-title"
        >
          {winner !== null
            ? "See who won"
            : popped
              ? `${next.name}: next prompt`
              : `${next.name}: start`}
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- the puffer */

/**
 * The hidden fuse. Owns its own clock so the rest of the screen doesn't
 * re-render ten times a second. Swells and ticks faster as it burns; never
 * shows a number.
 */
function FusePuffer({
  endsAt,
  left,
  checking,
  reduced,
  onExpire,
}: {
  endsAt: number | null;
  left: number;
  checking: boolean;
  reduced: boolean;
  onExpire: () => void;
}) {
  const [now, setNow] = useState(0);
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (endsAt === null) return;
    let fired = false;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (!fired && t >= endsAt) {
        fired = true;
        expire.current();
      }
    };
    const first = window.requestAnimationFrame(tick);
    const id = window.setInterval(tick, 100);
    return () => {
      window.cancelAnimationFrame(first);
      window.clearInterval(id);
    };
  }, [endsAt]);

  // The fuse's tick: a lazy click when there's time, frantic near the end.
  useEffect(() => {
    if (endsAt === null) return;
    let timer: number;
    const loop = () => {
      const remaining = endsAt - Date.now();
      if (remaining <= 0) return;
      void play("fuse");
      timer = window.setTimeout(loop, tickGap(remaining));
    };
    timer = window.setTimeout(loop, tickGap(endsAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [endsAt]);

  // Before the first tick, the fuse is whatever was handed over.
  const remaining =
    endsAt === null || now === 0 ? left : Math.max(0, endsAt - now);
  const s = swell(remaining);
  // Reduced motion: three steady sizes instead of a continuous swell.
  const shown = reduced ? (s < 0.35 ? 0 : s < 0.75 ? 0.5 : 1) : s;
  const puffed = shown >= 0.45;
  const scale = 1 + shown * 0.7;
  const jitter = !reduced && s > 0.8 && endsAt !== null;

  return (
    <div
      className="relative mt-4 flex h-32 items-center justify-center [@media(min-height:740px)]:h-44 lg:h-64"
      aria-hidden
    >
      <div
        className={jitter ? "puffer-jitter" : undefined}
        style={{
          transform: `scale(${scale})`,
          transition: reduced
            ? undefined
            : "transform 260ms cubic-bezier(0.16, 1, 0.3, 1)",
          opacity: checking ? 0.92 : 1,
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
  flash,
  reduced,
}: {
  flash: Flash | null;
  reduced: boolean;
}) {
  return (
    <div className="mt-2 min-h-16" aria-live="polite" aria-atomic="true">
      <AnimatePresence mode="wait" initial={false}>
        {flash?.kind === "pass" ? (
          <motion.div
            key={flash.id}
            className="flex items-center gap-3 border-2 border-ink bg-paper px-3 py-2 text-ink shadow-[var(--shadow-hard-sm)]"
            initial={reduced ? false : { y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <span className="shrink-0 border-2 border-ink bg-deep p-0.5">
              <TierFish tier={flash.tier} size={32} />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-semibold">
                {flash.by}: {flash.answer}
              </span>
              <span className="font-pixel text-sm">
                {TIERS[flash.tier].name} +
                {(flash.points * 10).toLocaleString("en-US")}
              </span>{" "}
              <span className="text-sm font-semibold">m</span>
              <span className="sr-only">. {flash.next}&apos;s turn.</span>
              {flash.lifeGained ? (
                <span className="ml-2 font-semibold text-coral">+1 life</span>
              ) : null}
            </span>
          </motion.div>
        ) : flash?.kind === "nope" ? (
          <motion.p
            key={flash.id}
            className="border-2 border-ink bg-ink px-3 py-2 font-semibold text-coral"
            initial={reduced ? false : { x: -6 }}
            animate={reduced ? undefined : { x: [-6, 6, -3, 3, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            {flash.text}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function SaidSoFar({ said }: { said: Said[] }) {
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

function CrewStrip({ party }: { party: PartyState }) {
  return (
    <section aria-labelledby="crew-title" className="mt-5 pb-4">
      <h2 id="crew-title" className="font-pixel text-sm text-paper">
        Crew
      </h2>
      <ul className="mt-2 grid grid-cols-2 gap-1.5">
        {party.players.map((p, i) => {
          const holding = i === party.holder && p.lives > 0;
          const out = p.lives === 0;
          return (
            <li
              key={p.name}
              className={`border-2 px-2.5 py-1.5 ${holding ? "border-ink bg-buoy text-ink" : "border-foam/40 text-paper"}`}
              aria-current={holding ? "true" : undefined}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span
                  className={`truncate font-semibold ${out ? "line-through" : ""}`}
                >
                  {p.name}
                </span>
                {out ? (
                  <span className="shrink-0 font-pixel text-xs">Out</span>
                ) : null}
              </span>
              <span className="sr-only">
                {out
                  ? "out"
                  : `${p.lives} ${p.lives === 1 ? "life" : "lives"}, meter ${p.meter} of ${METER_GOAL}`}
                {holding ? ", holding the puffer" : ""}
              </span>
              {!out ? (
                <span className="mt-1 flex items-center gap-2" aria-hidden>
                  <Lives n={p.lives} />
                  <span
                    className={`h-2 flex-1 border ${holding ? "border-ink" : "border-foam/60"}`}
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

/* ----------------------------------------------------------------- winner */

function Winner({
  party,
  winner,
  reduced,
  onRematch,
  onNewCrew,
}: {
  party: PartyState;
  winner: number;
  reduced: boolean;
  onRematch: () => void;
  onNewCrew: () => void;
}) {
  const order = standings(party);
  const champ = party.players[winner];
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);
  const fmt = (n: number) => n.toLocaleString("en-US");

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
        <p className="font-pixel text-sm text-foam">Last one floating</p>
        <h1
          id="winner-title"
          ref={titleRef}
          tabIndex={-1}
          className="mt-1 text-[2.75rem] leading-none font-extrabold text-buoy"
        >
          {champ.name} wins
        </h1>
      </motion.div>

      <h2 className="mt-8 font-pixel text-sm text-paper">Rarest answers</h2>
      <ol className="mt-2 border-t-2 border-foam/40">
        {order.map((i, rank) => {
          const p = party.players[i];
          return (
            <li
              key={p.name}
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
                  {i === winner ? (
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
                  <span className="font-pixel text-sm">
                    {fmt(p.rarest.points * 10)}
                  </span>{" "}
                  <span className="text-sm font-semibold">m</span>
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="sticky bottom-0 -mx-5 mt-auto flex gap-2 border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:static lg:mx-0 lg:mt-10 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-10">
        <button
          type="button"
          className="btn btn-buoy flex-1 text-lg"
          onClick={onRematch}
        >
          Rematch
        </button>
        <button
          type="button"
          className="btn btn-paper flex-1 text-lg"
          onClick={onNewCrew}
        >
          New crew
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------- dock */

/** Answer field, pinned above the keyboard on phones. Stays mounted so iOS keeps the keyboard up. */
function PartyDock({
  on,
  parked,
  canType,
  checking,
  holder,
  input,
  onInput,
  onSubmit,
  inputRef,
}: {
  on: boolean;
  /** Nothing to answer on this screen: hidden from everyone, not just the eye. */
  parked: boolean;
  canType: boolean;
  checking: boolean;
  holder: string;
  input: string;
  onInput: (v: string) => void;
  onSubmit: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  return (
    <form
      aria-hidden={parked || undefined}
      inert={parked || undefined}
      className={
        on
          ? "sticky bottom-0 -mx-5 mt-auto border-t-2 border-ink bg-ink/85 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:static lg:mx-0 lg:mt-4 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-10"
          : "sr-only"
      }
      onSubmit={(e) => {
        e.preventDefault();
        if (canType) onSubmit();
      }}
    >
      <label htmlFor="party-answer" className="sr-only">
        {holder ? `${holder}'s answer` : "Answer"}
      </label>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          id="party-answer"
          className="field min-w-0 flex-1"
          value={input}
          onChange={(e) => {
            if (canType) onInput(e.target.value.slice(0, MAX_INPUT_LENGTH));
          }}
          tabIndex={on ? undefined : -1}
          aria-disabled={!canType}
          placeholder={holder ? `${holder}, your answer` : "Your answer"}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
          maxLength={MAX_INPUT_LENGTH}
        />
        <button
          type="submit"
          className={`btn min-w-[6.5rem] shrink-0 ${canType ? "btn-coral" : "btn-wait"}`}
          disabled={!canType}
          tabIndex={on ? undefined : -1}
        >
          {checking ? "Checking…" : "Drop"}
        </button>
      </div>
    </form>
  );
}
