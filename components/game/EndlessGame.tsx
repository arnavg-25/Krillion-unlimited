"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { DepthGauge } from "@/components/ocean/DepthGauge";
import { OceanBackdrop } from "@/components/ocean/OceanBackdrop";
import { ArrowLeft, ChevronDown } from "@/components/ui/icons";
import { MuteToggle } from "@/components/ui/MuteToggle";
import { ApiError, ensurePlayer, postJson } from "@/lib/api";
import type { PromptCard } from "@/lib/bank/types";
import { localStore } from "@/lib/local-store";
import type { Reveal } from "@/lib/reveal";
import { play, preloadSounds, TIER_SOUND } from "@/lib/sound";
import type { TierKey } from "@/lib/tiers";
import { CategoryPicker } from "./CategoryPicker";
import { RevealCard } from "./RevealCard";
import {
  AnswerDock,
  PromptStage,
  RETRY_LINE,
  useRoundClock,
  type DockState,
  type Round,
} from "./Round";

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
  best: {
    points: number;
    tier: TierKey;
    answer: string;
    prompt: string;
  } | null;
  /** Answers in a row that weren't plankton (or a miss). */
  streak: number;
  /** Slugs seen per category mix ("all" for everything). */
  seen: Record<string, string[]>;
  /** Categories picked; empty = everything, mixed. */
  packs: string[];
  /** Category of the last prompt, so the next one comes from another. */
  lastPack: string | null;
  /** Before categories could be mixed: one category or null. Read once, then replaced by packs. */
  pack?: string | null;
}

const EMPTY_LOG: Logbook = {
  depth: 0,
  dives: 0,
  best: null,
  streak: 0,
  seen: {},
  packs: [],
  lastPack: null,
};
const logStore = localStore<Logbook>("fathom:endless", EMPTY_LOG);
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

export function EndlessGame({
  packs,
}: {
  packs: { slug: string; name: string }[];
}) {
  const stored = useSyncExternalStore(
    logStore.subscribe,
    logStore.get,
    logStore.getServer,
  );
  const log = useMemo<Logbook>(() => {
    const merged = { ...EMPTY_LOG, ...stored };
    // Logbooks from before mixing kept one category.
    if (!stored.packs && stored.pack) merged.packs = [stored.pack];
    return merged;
  }, [stored]);
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  const [input, setInput] = useState("");
  const [practice, setPractice] = useState(false);
  /** This run's depth: drives the sea and the gauge, and resets each visit. The logbook keeps the lifetime total. */
  const [runDepth, setRunDepth] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => preloadSounds(), []);
  // Every visit starts on everything, mixed; the dropdown narrows it for this visit.
  useEffect(() => {
    const saved = readLog();
    if (saved.packs.length) logStore.set({ ...saved, packs: [] });
  }, []);

  const saveLog = useCallback((next: Logbook) => logStore.set(next), []);

  const packKey = log.packs.length ? [...log.packs].sort().join("+") : "all";

  const nextDive = useCallback(async () => {
    // Focus inside the tap (before any await) so iOS raises the keyboard.
    inputRef.current?.focus({ preventScroll: true });
    setPhase({ kind: "loading" });
    setInput("");
    setNotice(null);
    try {
      await ensurePlayer();
      const res = await postJson<{
        prompt: PromptCard;
        token: string;
        restarted: boolean;
        practice: boolean;
      }>("/api/endless/next", {
        packs: log.packs,
        lastPack: log.lastPack,
        exclude: log.seen[packKey] ?? [],
      });
      setPractice(res.practice);
      const seen = res.restarted ? [] : (log.seen[packKey] ?? []);
      saveLog({
        ...log,
        seen: { ...log.seen, [packKey]: [...seen, res.prompt.slug] },
        lastPack: res.prompt.pack,
      });
      submitting.current = false;
      setPhase({
        kind: "playing",
        round: { prompt: res.prompt, token: res.token, servedAt: Date.now() },
      });
      void play("drop");
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "server_error";
      setPhase({
        kind: "error",
        message: ERRORS[code] ?? "The chart room jammed. Try again.",
        retry: "next",
      });
    }
  }, [log, packKey, saveLog]);

  const submit = useCallback(
    async (round: Round, timedOut: boolean) => {
      if (submitting.current) return;
      submitting.current = true;
      setChecking(true);
      try {
        const res = await postJson<
          | { reveal: Reveal; practice: boolean }
          | { retry: "not_an_answer" | "ambiguous" }
        >("/api/endless/answer", {
          token: round.token,
          input,
          timedOut,
        });
        if ("retry" in res) {
          // Not on the chart: the clock keeps running, try again.
          submitting.current = false;
          setChecking(false);
          setNotice(RETRY_LINE[res.retry]);
          void play("nope");
          window.setTimeout(() => inputRef.current?.select(), 0);
          return;
        }
        const { reveal, practice: p } = res;
        setPractice(p);
        const prev = readLog();
        const better =
          reveal.tier &&
          reveal.answer &&
          (!prev.best || reveal.points > prev.best.points);
        saveLog({
          ...prev,
          depth: prev.depth + reveal.depth,
          dives: prev.dives + 1,
          best: better
            ? {
                points: reveal.points,
                tier: reveal.tier!,
                answer: reveal.answer!,
                prompt: round.prompt.text,
              }
            : prev.best,
          streak:
            reveal.tier && reveal.tier !== "plankton" ? prev.streak + 1 : 0,
        });
        setRunDepth((d) => d + reveal.depth);
        setChecking(false);
        setNotice(null);
        setPhase({ kind: "reveal", round, reveal, gained: reveal.depth });
        void play(reveal.tier ? TIER_SOUND[reveal.tier] : "miss");
      } catch (err) {
        submitting.current = false;
        setChecking(false);
        const code = err instanceof ApiError ? err.code : "server_error";
        if (code === "rate_limited" && !timedOut) {
          setNotice("Easy there. One guess at a time.");
          return;
        }
        if (code === "round_expired" || code === "round_bad_signature") {
          void nextDive();
          return;
        }
        setPhase({
          kind: "error",
          message: ERRORS[code] ?? "The chart room jammed. Try again.",
          retry: "submit",
        });
      }
    },
    [input, nextDive, saveLog],
  );

  // Round clock (display only; the server decides what counts as late).
  const playing = phase.kind === "playing" ? phase.round : null;
  const clock = useRoundClock(playing, (r) => void submit(r, true));
  const reading = clock.reading;

  useEffect(() => {
    if (playing && !reading) inputRef.current?.focus();
  }, [playing, reading]);

  // Enter on the reveal = next dive.
  useEffect(() => {
    if (phase.kind !== "reveal") return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "Enter" &&
        !(e.target instanceof HTMLButtonElement) &&
        !(e.target instanceof HTMLInputElement)
      ) {
        e.preventDefault();
        void nextDive();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase.kind, nextDive]);

  const round =
    phase.kind === "playing" ||
    phase.kind === "scoring" ||
    phase.kind === "reveal"
      ? phase.round
      : null;
  const shake =
    phase.kind === "reveal" && phase.reveal.tier === "leviathan" && !reduced;
  const dockState: DockState =
    phase.kind === "reveal" || phase.kind === "setup"
      ? "hidden"
      : phase.kind === "scoring" || checking
        ? "scoring"
        : phase.kind === "loading"
          ? "loading"
          : reading
            ? "reading"
            : "answering";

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
          <span
            className="ml-auto text-paper"
            aria-label={`This run: ${fmt(runDepth)} metres`}
          >
            <span className="font-pixel text-sm">{fmt(runDepth)}</span>{" "}
            <span className="text-sm font-semibold">m</span>
          </span>
          <MuteToggle />
        </header>

        {phase.kind === "setup" ? (
          <Setup
            packs={packs}
            selected={log.packs}
            log={log}
            onPacks={(packs) => saveLog({ ...log, packs, pack: undefined })}
            onStart={() => void nextDive()}
          />
        ) : null}

        {phase.kind === "loading" ? (
          <section className="flex flex-1 flex-col pt-6" aria-busy="true">
            <p className="font-pixel text-sm text-foam" role="status">
              Lowering the line…
            </p>
            <div
              className="mt-4 h-[4.3rem] w-4/5 border-l-2 border-dashed border-foam/50"
              aria-hidden
            />
          </section>
        ) : null}

        {phase.kind === "error" ? (
          <div className="paper mt-10 p-5" role="alert">
            <p className="text-lg font-semibold">{phase.message}</p>
            <button
              type="button"
              className="btn btn-coral mt-4"
              onClick={() => {
                if (phase.retry === "submit" && round)
                  void submit(round, false);
                else void nextDive();
              }}
            >
              Try again
            </button>
          </div>
        ) : null}

        {round && phase.kind !== "reveal" ? (
          <PromptStage
            round={round}
            scoring={phase.kind === "scoring"}
            clock={clock}
          />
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
          <AnswerDock
            state={dockState}
            clock={clock}
            input={input}
            notice={notice}
            onInput={(v) => {
              setInput(v);
              setNotice(null);
            }}
            onSubmit={() => {
              if (phase.kind === "playing") void submit(phase.round, false);
            }}
            inputRef={inputRef}
          />
        ) : null}
      </motion.main>
    </div>
  );
}

function Setup({
  packs,
  selected,
  log,
  onPacks,
  onStart,
}: {
  packs: { slug: string; name: string }[];
  selected: string[];
  log: Logbook;
  onPacks: (packs: string[]) => void;
  onStart: () => void;
}) {
  return (
    <section
      aria-labelledby="endless-title"
      className="flex flex-1 flex-col pt-8 pb-8"
    >
      <h1
        id="endless-title"
        className="font-pixel text-4xl leading-none text-paper"
      >
        Endless
      </h1>
      <p className="mt-4 max-w-[34ch] text-lg leading-snug text-foam">
        Prompt after prompt, no cap. Name the thing nobody else would, and keep
        sinking.
      </p>

      <details className="group mt-8 border-2 border-foam/70">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
          <span>
            <span className="font-pixel text-sm text-paper">Categories</span>
            <span className="ml-3 text-foam">
              {selected.length === 0
                ? "Everything"
                : selected
                    .map((s) => packs.find((p) => p.slug === s)?.name ?? s)
                    .join(", ")}
            </span>
          </span>
          <span
            aria-hidden
            className="text-paper transition-transform group-open:rotate-180"
          >
            <ChevronDown size={14} />
          </span>
        </summary>
        <div className="border-t-2 border-foam/40 px-4 pt-3 pb-4">
          <CategoryPicker
            packs={packs}
            selected={selected}
            onChange={onPacks}
            legend="Pick specific categories"
          />
        </div>
      </details>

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
              <div
                key={k}
                className="flex flex-col-reverse gap-1 border-foam/40 px-3 py-2.5 not-first:border-l-2"
              >
                <dt className="text-sm text-foam">{k}</dt>
                <dd className="font-pixel text-lg leading-none text-paper">
                  {v}
                </dd>
              </div>
            ))}
          </dl>
          {log.best ? (
            <p className="mt-3 text-foam">
              Deepest single dive:{" "}
              <span className="font-semibold text-paper">
                {log.best.answer}
              </span>
              , {fmt(log.best.points * 10)} m
            </p>
          ) : null}
        </section>
      ) : null}

      <div className="mt-auto pt-10">
        <button
          type="button"
          className="btn btn-buoy w-full text-lg"
          onClick={onStart}
        >
          {log.dives > 0 ? "Keep diving" : "Start diving"}
        </button>
      </div>
    </section>
  );
}
