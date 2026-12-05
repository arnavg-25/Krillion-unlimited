"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DepthGauge } from "@/components/ocean/DepthGauge";
import { OceanBackdrop } from "@/components/ocean/OceanBackdrop";
import { ArrowLeft } from "@/components/ui/icons";
import { MuteToggle } from "@/components/ui/MuteToggle";
import { ApiError, ensurePlayer, postJson } from "@/lib/api";
import type { PromptCard } from "@/lib/bank/types";
import { localStore } from "@/lib/local-store";
import { MAX_INPUT_LENGTH } from "@/lib/match";
import type { Reveal } from "@/lib/reveal";
import { ANSWER_MS, READ_MS } from "@/lib/round";
import { play, preloadSounds, TIER_SOUND } from "@/lib/sound";
import type { TierKey } from "@/lib/tiers";
import { RevealCard } from "./RevealCard";
import { TierLadder } from "./TierLadder";
import { TimerBar } from "./TimerBar";

interface Round {
  prompt: PromptCard;
  token: string;
  /** Client clock when the prompt arrived. The server keeps the real clock. */
  servedAt: number;
}

type Phase =
  | { kind: "setup" }
  | { kind: "loading" }
  | { kind: "playing"; round: Round }
  | { kind: "scoring"; round: Round }
  | { kind: "reveal"; round: Round; reveal: Reveal; gained: number }
  | { kind: "error"; message: string; retry: "next" | "submit" };

interface Logbook {
  depth: number;
  dives: number;
  best: { points: number; tier: TierKey; answer: string; prompt: string } | null;
  /** Answers in a row that weren't plankton (or a miss). */
  streak: number;
  /** Slugs seen per pack filter ("all" for no filter). */
  seen: Record<string, string[]>;
  pack: string | null;
}

const EMPTY_LOG: Logbook = { depth: 0, dives: 0, best: null, streak: 0, seen: {}, pack: null };
const logStore = localStore<Logbook>("fathom:unlimited", EMPTY_LOG);
/** Depth at which the sea is fully dark. */
const DARK_AT = 8000;

function readLog(): Logbook {
  return { ...EMPTY_LOG, ...logStore.get() };
}

const fmt = (n: number) => n.toLocaleString("en-US");

const ERRORS: Record<string, string> = {
  offline: "Lost the line to shore. Check your connection.",
  rate_limited: "Easy, skipper. One answer every two seconds.",
  round_expired: "That round drifted off. Here's a fresh one.",
  round_bad_signature: "That round drifted off. Here's a fresh one.",
  signed_out: "Couldn't get you aboard. Try again in a moment.",
};

export function UnlimitedGame({ packs }: { packs: { slug: string; name: string }[] }) {
  const stored = useSyncExternalStore(logStore.subscribe, logStore.get, logStore.getServer);
  const log = useMemo<Logbook>(() => ({ ...EMPTY_LOG, ...stored }), [stored]);
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  const [input, setInput] = useState("");
  const [now, setNow] = useState(0);
  const [practice, setPractice] = useState(false);
  /** This run's depth: drives the sea and the gauge, and resets each visit. The logbook keeps the lifetime total. */
  const [runDepth, setRunDepth] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const reduced = useReducedMotion();

  useEffect(() => preloadSounds(), []);

  const saveLog = useCallback((next: Logbook) => logStore.set(next), []);

  const packKey = log.pack ?? "all";

  const nextDive = useCallback(async () => {
    // Focus inside the tap (before any await) so iOS raises the keyboard.
    inputRef.current?.focus({ preventScroll: true });
    setPhase({ kind: "loading" });
    setInput("");
    try {
      await ensurePlayer();
      const res = await postJson<{ prompt: PromptCard; token: string; restarted: boolean; practice: boolean }>(
        "/api/unlimited/next",
        { pack: log.pack, exclude: log.seen[packKey] ?? [] },
      );
      setPractice(res.practice);
      const seen = res.restarted ? [] : (log.seen[packKey] ?? []);
      saveLog({ ...log, seen: { ...log.seen, [packKey]: [...seen, res.prompt.slug] } });
      submitting.current = false;
      setNow(Date.now());
      setPhase({ kind: "playing", round: { prompt: res.prompt, token: res.token, servedAt: Date.now() } });
      void play("drop");
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "server_error";
      setPhase({ kind: "error", message: ERRORS[code] ?? "The chart room jammed. Try again.", retry: "next" });
    }
  }, [log, packKey, saveLog]);

  const submit = useCallback(
    async (round: Round, timedOut: boolean) => {
      if (submitting.current) return;
      submitting.current = true;
      setPhase({ kind: "scoring", round });
      try {
        const { reveal, practice: p } = await postJson<{ reveal: Reveal; practice: boolean }>("/api/unlimited/answer", {
          token: round.token,
          input,
          timedOut,
        });
        setPractice(p);
        const prev = readLog();
        const better = reveal.tier && reveal.answer && (!prev.best || reveal.points > prev.best.points);
        saveLog({
          ...prev,
          depth: prev.depth + reveal.depth,
          dives: prev.dives + 1,
          best: better
            ? { points: reveal.points, tier: reveal.tier!, answer: reveal.answer!, prompt: round.prompt.text }
            : prev.best,
          streak: reveal.tier && reveal.tier !== "plankton" ? prev.streak + 1 : 0,
        });
        setRunDepth((d) => d + reveal.depth);
        setPhase({ kind: "reveal", round, reveal, gained: reveal.depth });
        void play(reveal.tier ? TIER_SOUND[reveal.tier] : "miss");
      } catch (err) {
        submitting.current = false;
        const code = err instanceof ApiError ? err.code : "server_error";
        if (code === "round_expired" || code === "round_bad_signature") {
          void nextDive();
          return;
        }
        setPhase({ kind: "error", message: ERRORS[code] ?? "The chart room jammed. Try again.", retry: "submit" });
      }
    },
    [input, nextDive, saveLog],
  );

  // Round clock (display only; the server decides what counts as late).
  const playing = phase.kind === "playing" ? phase.round : null;
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t - playing.servedAt >= READ_MS + ANSWER_MS) void submitRef.current(playing, true);
    }, 100);
    return () => window.clearInterval(id);
  }, [playing]);

  const elapsed = playing ? now - playing.servedAt : 0;
  const reading = playing !== null && elapsed < READ_MS;
  const remainingMs = playing ? Math.max(0, READ_MS + ANSWER_MS - elapsed) : ANSWER_MS;

  useEffect(() => {
    if (playing && !reading) inputRef.current?.focus();
  }, [playing, reading]);

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const lastTick = useRef(0);
  useEffect(() => {
    if (playing && !reading && secondsLeft <= 5 && secondsLeft > 0 && lastTick.current !== secondsLeft) {
      lastTick.current = secondsLeft;
      void play("tick");
    }
  }, [playing, reading, secondsLeft]);

  // Enter on the reveal = next dive.
  useEffect(() => {
    if (phase.kind !== "reveal") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        void nextDive();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase.kind, nextDive]);

  const announce = !playing || reading
    ? ""
    : secondsLeft >= 24
      ? "Go"
      : secondsLeft === 10 || secondsLeft === 5
        ? `${secondsLeft} seconds left`
        : "";
  const round = phase.kind === "playing" || phase.kind === "scoring" || phase.kind === "reveal" ? phase.round : null;
  const shake = phase.kind === "reveal" && phase.reveal.tier === "leviathan" && !reduced;

  return (
    <div className="relative flex min-h-dvh flex-col">
      <OceanBackdrop depth={runDepth / DARK_AT} />
      <DepthGauge depth={runDepth} />

      <motion.main
        className="relative z-10 mx-auto flex w-full max-w-[520px] flex-1 flex-col pr-4 pl-12"
        animate={shake ? { x: [0, -7, 7, -5, 5, -2, 0] } : { x: 0 }}
        transition={{ duration: 0.45 }}
      >
        <header className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),14px)] pb-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 font-pixel text-sm text-foam hover:text-paper"
          >
            <ArrowLeft size={14} />
            Menu
          </Link>
          <span className="ml-auto text-paper" aria-label={`This run: ${fmt(runDepth)} metres`}>
            <span className="font-pixel text-sm">{fmt(runDepth)}</span> <span className="text-sm font-semibold">m</span>
          </span>
          <MuteToggle />
        </header>

        {phase.kind === "setup" ? (
          <Setup
            packs={packs}
            pack={log.pack}
            log={log}
            onPack={(pack) => saveLog({ ...log, pack })}
            onStart={() => void nextDive()}
          />
        ) : null}

        {phase.kind === "loading" ? (
          <section className="flex flex-1 flex-col pt-6" aria-busy="true">
            <p className="font-pixel text-sm text-foam" role="status">
              Lowering the line…
            </p>
            <div className="mt-4 h-[4.3rem] w-4/5 border-l-2 border-dashed border-foam/50" aria-hidden />
          </section>
        ) : null}

        {phase.kind === "error" ? (
          <div className="paper mt-10 p-5" role="alert">
            <p className="text-lg font-semibold">{phase.message}</p>
            <button
              type="button"
              className="btn btn-coral mt-4"
              onClick={() => {
                if (phase.retry === "submit" && round) void submit(round, false);
                else void nextDive();
              }}
            >
              Try again
            </button>
          </div>
        ) : null}

        {round && phase.kind !== "reveal" ? (
          <section aria-labelledby="prompt" className="flex flex-1 flex-col pt-6">
            <motion.h1
              id="prompt"
              key={round.prompt.slug + round.servedAt}
              initial={reduced ? false : { opacity: 0, y: 14 }}
              animate={phase.kind === "scoring" && !reduced ? { opacity: 0, y: 60 } : { opacity: 1, y: 0 }}
              transition={{ duration: phase.kind === "scoring" ? 0.5 : 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="text-balance text-[2rem] leading-[1.08] font-bold text-paper sm:text-[2.4rem]"
            >
              {round.prompt.text}
            </motion.h1>
            <p className="mt-3 text-sm text-foam">
              {round.prompt.packName}
              {phase.kind === "playing" ? (
                <>
                  {" · "}
                  <button
                    type="button"
                    className="underline decoration-2 underline-offset-4 hover:text-paper"
                    onClick={() => setPhase({ kind: "setup" })}
                  >
                    change waters
                  </button>
                </>
              ) : null}
            </p>
            <div className="mt-6">
              <TimerBar reading={reading} remainingMs={remainingMs} readLeftMs={Math.max(0, READ_MS - elapsed)} />
              <p className="sr-only" aria-live="polite">
                {announce}
              </p>
            </div>
            <div className="mt-auto pt-10 pb-6 sm:mt-0 sm:pt-12">
              <TierLadder label="This dive could reach" />
            </div>
          </section>
        ) : null}

        {phase.kind === "reveal" ? (
          <RevealCard
            reveal={phase.reveal}
            prompt={phase.round.prompt}
            token={phase.round.token}
            practice={practice}
            streak={log.streak}
            onNext={() => void nextDive()}
          />
        ) : null}

        {phase.kind !== "error" ? (
          <form
            className={
              phase.kind === "reveal" || phase.kind === "setup"
                ? "sr-only"
                : "sticky bottom-0 mt-auto -mr-4 -ml-12 border-t-2 border-ink bg-ink/85 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] pl-12 sm:-ml-4 sm:pl-4"
            }
            onSubmit={(e) => {
              e.preventDefault();
              if (phase.kind === "playing" && !reading) void submit(phase.round, false);
            }}
          >
            <label htmlFor="answer" className="sr-only">
              Your answer
            </label>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                id="answer"
                className="field min-w-0 flex-1"
                value={input}
                onChange={(e) => {
                  // Not readOnly while waiting: iOS only keeps the keyboard up for an editable field.
                  if (phase.kind === "playing" && !reading) setInput(e.target.value.slice(0, MAX_INPUT_LENGTH));
                }}
                tabIndex={phase.kind === "reveal" || phase.kind === "setup" ? -1 : undefined}
                aria-disabled={reading || phase.kind !== "playing"}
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
                className={`btn min-w-[6.5rem] shrink-0 ${phase.kind === "playing" && !reading ? "btn-coral" : "btn-wait"}`}
                disabled={phase.kind !== "playing" || reading}
                tabIndex={phase.kind === "reveal" || phase.kind === "setup" ? -1 : undefined}
              >
                {phase.kind === "scoring"
                  ? "Sinking…"
                  : phase.kind === "loading"
                    ? "…"
                    : reading
                      ? `${Math.ceil(Math.max(0, READ_MS - elapsed) / 1000)}…`
                      : input.trim()
                        ? "Drop"
                        : "Pass"}
              </button>
            </div>
          </form>
        ) : null}
      </motion.main>
    </div>
  );
}

function Setup({
  packs,
  pack,
  log,
  onPack,
  onStart,
}: {
  packs: { slug: string; name: string }[];
  pack: string | null;
  log: Logbook;
  onPack: (pack: string | null) => void;
  onStart: () => void;
}) {
  const options = [{ slug: null as string | null, name: "All waters" }, ...packs];
  return (
    <section aria-labelledby="unlimited-title" className="flex flex-1 flex-col pt-8 pb-8">
      <h1 id="unlimited-title" className="font-pixel text-4xl leading-none text-paper">
        Unlimited
      </h1>
      <p className="mt-4 max-w-[34ch] text-lg leading-snug text-foam">
        Endless prompts. Name the thing nobody else would, and keep sinking.
      </p>

      <fieldset className="mt-8">
        <legend className="font-pixel text-sm text-paper">Waters</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {options.map((o) => {
            const on = pack === o.slug;
            return (
              <button
                key={o.slug ?? "all"}
                type="button"
                aria-pressed={on}
                onClick={() => onPack(o.slug)}
                className={`chip ${on ? "chip-on" : ""}`}
              >
                {o.name}
              </button>
            );
          })}
        </div>
      </fieldset>

      {log.dives > 0 ? (
        <section aria-labelledby="logbook" className="mt-8">
          <h2 id="logbook" className="font-pixel text-sm text-paper">
            Logbook
          </h2>
          <dl className="mt-3 grid grid-cols-3 border-2 border-foam/40">
            {[
              ["Dives", fmt(log.dives)],
              ["All-time", `${fmt(log.depth)} m`],
              ["Streak", fmt(log.streak)],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col-reverse gap-1 border-foam/40 px-3 py-2.5 not-first:border-l-2">
                <dt className="text-sm text-foam">{k}</dt>
                <dd className="font-pixel text-lg leading-none text-paper">{v}</dd>
              </div>
            ))}
          </dl>
          {log.best ? (
            <p className="mt-3 text-foam">
              Deepest single dive: <span className="font-semibold text-paper">{log.best.answer}</span>,{" "}
              {fmt(log.best.points * 10)} m
            </p>
          ) : null}
        </section>
      ) : null}

      <div className="mt-auto pt-10">
        <button type="button" className="btn btn-buoy w-full text-lg" onClick={onStart}>
          {log.dives > 0 ? "Keep diving" : "Start diving"}
        </button>
      </div>
    </section>
  );
}
