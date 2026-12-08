"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { TierFish } from "@/components/fish/TierFish";
import { DepthGauge } from "@/components/ocean/DepthGauge";
import { OceanBackdrop } from "@/components/ocean/OceanBackdrop";
import {
  ArrowLeft,
  ArrowRight,
  CopyBoxes,
  ShareUp,
  Tick,
} from "@/components/ui/icons";
import { MuteToggle } from "@/components/ui/MuteToggle";
import { ApiError, ensurePlayer, postJson } from "@/lib/api";
import type { PromptCard } from "@/lib/bank/types";
import { formatCountdown, shareText } from "@/lib/daily";
import {
  practiceDailyStore,
  TILE_BG,
  totalDepth,
  withPracticeProgress,
  type DailyResult,
  type DailyState,
} from "@/lib/daily-client";
import type { Reveal } from "@/lib/reveal";
import { play, preloadSounds, TIER_SOUND } from "@/lib/sound";
import { TIERS, tierLabel, type TierKey } from "@/lib/tiers";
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
  | { kind: "boot" }
  | { kind: "intro" }
  | { kind: "loading" }
  | { kind: "playing"; round: Round; index: number }
  | { kind: "scoring"; round: Round; index: number }
  | { kind: "reveal"; round: Round; index: number; reveal: Reveal }
  | { kind: "results" }
  | {
      kind: "error";
      message: string;
      retry: "state" | "next" | { round: Round; index: number };
    };

type Info = Omit<DailyState, "results" | "done">;

type NextResponse =
  | { done: true; state: DailyState }
  | {
      done: false;
      prompt: PromptCard;
      token: string;
      elapsedMs: number;
      index: number;
      practice: boolean;
    };

/** Depth at which the sea is fully dark: a perfect daily. */
const DARK_AT = 7000;

const fmt = (n: number) => n.toLocaleString("en-US");

const ERRORS: Record<string, string> = {
  offline: "Lost the line to shore. Check your connection.",
  rate_limited: "Easy, skipper. One answer every two seconds.",
  signed_out: "Couldn't get you aboard. Try again in a moment.",
  no_set: "Today's chart isn't drawn yet. Give it a minute.",
};

const errorText = (err: unknown) =>
  ERRORS[err instanceof ApiError ? err.code : ""] ??
  "The chart room jammed. Try again.";

export function DailyGame() {
  const [phase, setPhase] = useState<Phase>({ kind: "boot" });
  const [info, setInfo] = useState<Info | null>(null);
  const [results, setResults] = useState<DailyResult[]>([]);
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => preloadSounds(), []);

  const applyState = useCallback((raw: DailyState) => {
    const state = withPracticeProgress(raw);
    const { results: r, done, ...rest } = state;
    setInfo(rest);
    setResults(r);
    return done;
  }, []);

  const loadState = useCallback(async () => {
    try {
      await ensurePlayer();
      const done = applyState(await postJson<DailyState>("/api/daily", {}));
      setPhase(done ? { kind: "results" } : { kind: "intro" });
    } catch (err) {
      setPhase({ kind: "error", message: errorText(err), retry: "state" });
    }
  }, [applyState]);

  // First load: state arrives in a callback once the request settles.
  useEffect(() => {
    let live = true;
    ensurePlayer()
      .then(() => postJson<DailyState>("/api/daily", {}))
      .then((state) => {
        if (live)
          setPhase(applyState(state) ? { kind: "results" } : { kind: "intro" });
      })
      .catch((err: unknown) => {
        if (live)
          setPhase({ kind: "error", message: errorText(err), retry: "state" });
      });
    return () => {
      live = false;
    };
  }, [applyState]);

  const nextDive = useCallback(async () => {
    // Focus inside the tap (before any await) so iOS raises the keyboard.
    inputRef.current?.focus({ preventScroll: true });
    setPhase({ kind: "loading" });
    setInput("");
    setNotice(null);
    try {
      const res = await postJson<NextResponse>("/api/daily/next", {
        index: results.length,
      });
      if (res.done) {
        if (!res.state.practice) applyState(res.state);
        setPhase({ kind: "results" });
        return;
      }
      submitting.current = false;
      setPhase({
        kind: "playing",
        index: res.index,
        round: {
          prompt: res.prompt,
          token: res.token,
          servedAt: Date.now() - res.elapsedMs,
        },
      });
      if (res.elapsedMs < 1000) void play("drop");
    } catch (err) {
      setPhase({ kind: "error", message: errorText(err), retry: "next" });
    }
  }, [results.length, applyState]);

  const submit = useCallback(
    async (round: Round, index: number, timedOut: boolean) => {
      if (submitting.current) return;
      submitting.current = true;
      setChecking(true);
      try {
        const res = await postJson<
          | { reveal: Reveal; practice: boolean }
          | { retry: "not_an_answer" | "ambiguous" }
        >("/api/daily/answer", {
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
        const { reveal } = res;
        setChecking(false);
        setNotice(null);
        const result: DailyResult = {
          index,
          slug: round.prompt.slug,
          text: round.prompt.text,
          packName: round.prompt.packName,
          input: reveal.input,
          answer: reveal.answer,
          tier: reveal.tier,
          points: reveal.points,
        };
        const next = [...results.filter((r) => r.index !== index), result].sort(
          (a, b) => a.index - b.index,
        );
        setResults(next);
        if (info?.practice)
          practiceDailyStore.set({ date: info.date, results: next });
        setPhase({ kind: "reveal", round, index, reveal });
        void play(reveal.tier ? TIER_SOUND[reveal.tier] : "miss");
      } catch (err) {
        submitting.current = false;
        setChecking(false);
        const code = err instanceof ApiError ? err.code : "";
        if (code === "rate_limited" && !timedOut) {
          setNotice("Easy there. One guess at a time.");
          return;
        }
        if (code === "already_played") {
          await loadState();
          return;
        }
        if (code.startsWith("round_")) {
          // The window closed while we were away: the server scores it as a miss and moves on.
          void nextDive();
          return;
        }
        setPhase({
          kind: "error",
          message: errorText(err),
          retry: { round, index },
        });
      }
    },
    [input, results, info, loadState, nextDive],
  );

  const playing = phase.kind === "playing" ? phase : null;
  const clock = useRoundClock(playing?.round ?? null, (r) => {
    if (playing) void submit(r, playing.index, true);
  });
  const reading = clock.reading;

  useEffect(() => {
    if (playing && !reading) inputRef.current?.focus();
  }, [playing, reading]);

  const size = info?.size ?? 7;
  const finished = results.length >= size;
  const afterReveal = useCallback(() => {
    if (finished) setPhase({ kind: "results" });
    else void nextDive();
  }, [finished, nextDive]);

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
        afterReveal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase.kind, afterReveal]);

  const depth = totalDepth(results);
  const round =
    phase.kind === "playing" ||
    phase.kind === "scoring" ||
    phase.kind === "reveal"
      ? phase.round
      : null;
  const current =
    phase.kind === "playing" ||
    phase.kind === "scoring" ||
    phase.kind === "reveal"
      ? phase.index
      : null;
  const shake =
    phase.kind === "reveal" && phase.reveal.tier === "leviathan" && !reduced;
  const dockState: DockState =
    phase.kind === "playing"
      ? checking
        ? "scoring"
        : reading
          ? "reading"
          : "answering"
      : phase.kind === "scoring"
        ? "scoring"
        : phase.kind === "loading"
          ? "loading"
          : "hidden";

  return (
    <div className="relative flex min-h-dvh flex-col">
      <OceanBackdrop depth={depth / DARK_AT} />
      <div aria-hidden>
        <DepthGauge depth={depth} />
      </div>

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
          {phase.kind === "results" ? (
            <span className="ml-auto" />
          ) : (
            <span
              className="ml-auto text-paper"
              aria-label={`Today: ${fmt(depth)} metres`}
            >
              <span className="font-pixel text-sm">{fmt(depth)}</span>{" "}
              <span className="text-sm font-semibold">m</span>
            </span>
          )}
          <MuteToggle />
        </header>

        {phase.kind === "boot" || phase.kind === "loading" ? (
          <section className="flex flex-1 flex-col pt-6" aria-busy="true">
            <p className="font-pixel text-sm text-foam" role="status">
              {phase.kind === "boot"
                ? "Reading today's chart…"
                : "Lowering the line…"}
            </p>
            <div
              className="mt-4 h-[4.3rem] w-4/5 border-l-2 border-dashed border-foam/50"
              aria-hidden
            />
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
              onClick={() => {
                const retry = phase.retry;
                if (typeof retry === "object")
                  void submit(retry.round, retry.index, false);
                else if (retry === "next") void nextDive();
                else void loadState();
              }}
            >
              Try again
            </button>
          </div>
        ) : null}

        {phase.kind === "intro" && info ? (
          <Intro
            info={info}
            results={results}
            onStart={() => void nextDive()}
          />
        ) : null}

        {round && phase.kind !== "reveal" && current !== null ? (
          <PromptStage
            round={round}
            scoring={phase.kind === "scoring"}
            clock={clock}
            above={
              <DiveProgress size={size} results={results} current={current} />
            }
          />
        ) : null}

        {phase.kind === "reveal" ? (
          <>
            <div className="pt-4">
              <DiveProgress size={size} results={results} current={null} />
            </div>
            <RevealCard
              reveal={phase.reveal}
              prompt={phase.round.prompt}
              token={phase.round.token}
              practice={false}
              onNext={afterReveal}
              nextLabel={
                finished
                  ? "See your results"
                  : `Dive ${phase.index + 2} of ${size}`
              }
            />
          </>
        ) : null}

        {phase.kind === "results" && info ? (
          <Results info={info} results={results} />
        ) : null}

        {phase.kind !== "error" && phase.kind !== "results" ? (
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
              if (phase.kind === "playing")
                void submit(phase.round, phase.index, false);
            }}
            inputRef={inputRef}
          />
        ) : null}
      </motion.main>
    </div>
  );
}

/** Seven cells: finished dives show their fish, the current one is lit, the rest wait. */
function DiveProgress({
  size,
  results,
  current,
}: {
  size: number;
  results: DailyResult[];
  current: number | null;
}) {
  const byIndex = new Map(results.map((r) => [r.index, r]));
  const shown = current ?? results.length - 1;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="font-pixel text-xs whitespace-nowrap text-paper">
        {shown < 0 ? (
          <>
            <span className="text-buoy">{size}</span> dives today
          </>
        ) : (
          <>
            Dive <span className="text-buoy">{shown + 1}</span> of {size}
          </>
        )}
      </p>
      <ol
        className="ml-auto flex gap-px border-2 border-ink bg-ink"
        aria-label="Today's dives"
      >
        {Array.from({ length: size }, (_, i) => {
          const r = byIndex.get(i);
          const label = r
            ? `Dive ${i + 1}: ${r.tier ? TIERS[r.tier].name : "missed"}`
            : i === current
              ? `Dive ${i + 1}: now`
              : `Dive ${i + 1}: to come`;
          return (
            <li
              key={i}
              aria-current={i === current ? "step" : undefined}
              className={`grid size-6 place-items-center ${r ? "bg-paper" : i === current ? "bg-buoy" : "bg-deep"}`}
            >
              {r ? (
                <TierFish tier={r.tier} size={16} />
              ) : (
                <span
                  className={`font-pixel text-xs ${i === current ? "text-ink" : "text-foam"}`}
                  aria-hidden
                >
                  {i + 1}
                </span>
              )}
              <span className="sr-only">{label}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Intro({
  info,
  results,
  onStart,
}: {
  info: Info;
  results: DailyResult[];
  onStart: () => void;
}) {
  const resuming = results.length > 0;
  return (
    <section
      aria-labelledby="daily-title"
      className="flex flex-1 flex-col pt-8 pb-8"
    >
      <h1
        id="daily-title"
        className="font-pixel text-4xl leading-none text-paper"
      >
        Today&apos;s Dive
        <span className="mt-2 block text-5xl text-buoy">
          #{info.number ?? "?"}
        </span>
      </h1>
      <p className="mt-4 max-w-[34ch] text-lg leading-snug text-foam">
        {resuming
          ? "Pick up where you left off. Your next prompt's clock starts when it lands."
          : "Seven prompts, the same for everyone today. One go at each, 25 seconds a dive."}
      </p>
      <div className="mt-8">
        <DiveProgress size={info.size} results={results} current={null} />
      </div>
      {resuming ? null : (
        <ul className="mt-2 space-y-2 text-foam">
          <li>
            <span className="font-pixel text-sm text-paper">1.</span> Read the
            prompt for three seconds.
          </li>
          <li>
            <span className="font-pixel text-sm text-paper">2.</span> Name the
            thing nobody else would.
          </li>
          <li>
            <span className="font-pixel text-sm text-paper">3.</span> Share your
            squares, not your answers.
          </li>
        </ul>
      )}
      {info.practice ? (
        <p className="mt-6 text-sm text-foam">
          Practice waters: today&apos;s progress lives in this browser only.
        </p>
      ) : null}
      <div className="sticky bottom-0 mt-auto -mr-4 -ml-12 border-t-2 border-ink bg-ink/85 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] pl-12 sm:-ml-4 sm:pl-4">
        <button
          type="button"
          className="btn btn-buoy w-full text-lg"
          onClick={onStart}
        >
          {resuming
            ? `Resume · ${results.length}/${info.size}`
            : "Start today's dive"}
        </button>
      </div>
    </section>
  );
}

function Results({ info, results }: { info: Info; results: DailyResult[] }) {
  const reduced = useReducedMotion();
  const depth = totalDepth(results);
  const tiers = Array.from(
    { length: info.size },
    (_, i) => results.find((r) => r.index === i)?.tier ?? null,
  );
  const deepest = results
    .filter((r) => r.tier && r.answer)
    .reduce<DailyResult | null>(
      (best, r) => (!best || r.points > best.points ? r : best),
      null,
    );
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const [canShare, setCanShare] = useState(false);
  const shareUrl =
    typeof window === "undefined"
      ? "/daily"
      : `${window.location.origin}/daily`;
  const text = shareText({
    number: info.number ?? 0,
    depth,
    max: info.size * 100,
    tiers,
    url: shareUrl,
  });

  useEffect(() => {
    const id = window.requestAnimationFrame(() =>
      setCanShare(typeof navigator.share === "function"),
    );
    return () => window.cancelAnimationFrame(id);
  }, []);

  const fallbackRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);
  const doCopy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // No clipboard API (e.g. plain http on a LAN address): try the old way.
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      area.remove();
    }
    setCopy(ok ? "copied" : "failed");
    if (ok) window.setTimeout(() => setCopy("idle"), 2000);
    else window.requestAnimationFrame(() => fallbackRef.current?.focus());
  };

  const doShare = async () => {
    if (canShare) {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    await doCopy();
  };

  return (
    <section
      aria-labelledby="results-title"
      className="flex flex-1 flex-col pt-6"
    >
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      >
        <h1
          id="results-title"
          tabIndex={-1}
          ref={titleRef}
          className="font-pixel text-4xl leading-none text-paper"
        >
          Krill <span className="text-buoy">#{info.number ?? "?"}</span>
        </h1>
        <p className="mt-4 text-paper">
          <CountUp
            value={depth}
            className="font-pixel text-5xl leading-none text-buoy"
          />{" "}
          <span className="text-2xl font-bold">m</span>
          <span className="ml-2 text-foam">down today</span>
        </p>
        <p className="mt-2 text-paper">
          <span className="font-pixel text-xl">{fmt(depth / 10)}</span>
          <span className="text-foam"> / {fmt(info.size * 100)} pts</span>
        </p>
        {deepest ? (
          <p className="mt-4 inline-flex items-center gap-3 border-2 border-ink bg-paper py-1.5 pr-4 pl-1.5 text-ink shadow-[var(--shadow-hard-sm)]">
            <span className="border-2 border-ink bg-deep p-0.5">
              <TierFish tier={deepest.tier} size={24} />
            </span>
            <span className="leading-tight">
              <span className="block text-sm">Deepest catch</span>
              <span className="font-semibold">
                {deepest.answer}, {tierLabel(deepest.tier!)}
              </span>
            </span>
          </p>
        ) : null}

        <section aria-labelledby="share-title" className="paper mt-6 p-5">
          <h2 id="share-title" className="font-pixel text-lg">
            Your card
          </h2>
          <div className="mt-3 border-2 border-dashed border-ink/40 p-3">
            <p className="font-semibold">
              Krill #{info.number ?? "?"} ·{" "}
              <span className="font-pixel text-sm">
                {fmt(depth / 10)}/{fmt(info.size * 100)}
              </span>{" "}
              pts · <span className="font-pixel text-sm">{fmt(depth)}</span> m
            </p>
            <div
              className="mt-2 flex flex-wrap gap-1.5"
              role="img"
              aria-label={`Squares: ${tiers.map((t) => (t ? TIERS[t].name : "miss")).join(", ")}`}
            >
              {tiers.map((t, i) => (
                <ShareTile key={i} tier={t} />
              ))}
            </div>
            <p className="mt-2 truncate font-pixel text-xs">
              {shareUrl.replace(/^https?:\/\//, "")}
            </p>
          </div>
          <p className="mt-2 text-sm">
            Exactly what gets shared. No answers, no spoilers.
          </p>
          {copy === "failed" ? (
            <label className="mt-4 block text-sm">
              Copy didn&apos;t take. Select this and copy it yourself:
              <textarea
                ref={fallbackRef}
                readOnly
                value={text}
                rows={3}
                className="field mt-2 w-full resize-none py-2"
                onFocus={(e) => e.currentTarget.select()}
              />
            </label>
          ) : null}
        </section>

        <ol className="mt-8 border-t-2 border-foam/30" aria-label="Your dives">
          {Array.from({ length: info.size }, (_, i) => {
            const r = results.find((x) => x.index === i);
            return (
              <li
                key={i}
                className="flex items-center gap-3 border-b-2 border-foam/30 py-3"
              >
                <span className="shrink-0 border-2 border-ink bg-paper p-0.5">
                  <TierFish tier={r?.tier ?? null} size={28} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-sm text-foam">
                    {r?.text ?? "—"}
                  </span>
                  <span
                    className={`block truncate font-semibold ${r?.answer ? "text-paper" : "text-foam"}`}
                  >
                    {r?.answer ??
                      (r?.input
                        ? `“${r.input}”, not on the chart`
                        : "No answer")}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-pixel text-xs text-foam">
                    {r?.tier ? TIERS[r.tier].name : "Miss"}
                  </span>
                  {r?.tier ? (
                    <span className="block text-xs font-semibold text-foam">
                      {TIERS[r.tier].tag}
                    </span>
                  ) : null}
                  <span className="block text-paper">
                    <span className="font-pixel text-sm">
                      {fmt((r?.points ?? 0) * 10)}
                    </span>{" "}
                    <span className="text-sm font-semibold">m</span>
                  </span>
                </span>
              </li>
            );
          })}
        </ol>

        <Link
          href="/endless"
          className="mt-5 inline-flex min-h-11 items-center gap-2 font-semibold text-paper underline decoration-2 underline-offset-4 hover:decoration-buoy"
        >
          Keep diving in Endless
          <ArrowRight size={14} />
        </Link>

        <Countdown nextAt={info.nextAt} />

        {info.practice ? (
          <p className="mt-4 mb-8 text-sm text-foam">
            Practice waters: today&apos;s results live in this browser only.
          </p>
        ) : null}
      </motion.div>

      <div className="sticky bottom-0 mt-auto -mr-4 -ml-12 flex gap-2 border-t-2 border-ink bg-ink/85 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] pl-12 sm:-ml-4 sm:pl-4">
        <button
          type="button"
          className="btn btn-buoy flex-1 text-lg"
          onClick={() => void doShare()}
        >
          <ShareUp size={16} />
          Share
        </button>
        <button
          type="button"
          className="btn btn-paper min-w-[7.5rem]"
          onClick={() => void doCopy()}
        >
          {copy === "copied" ? <Tick size={14} /> : <CopyBoxes size={14} />}
          {copy === "copied" ? "Copied" : "Copy"}
        </button>
        <p className="sr-only" role="status">
          {copy === "copied"
            ? "Copied your card."
            : copy === "failed"
              ? "Copy didn't work. The text is selected below to copy yourself."
              : ""}
        </p>
      </div>
    </section>
  );
}

function Countdown({ nextAt }: { nextAt: number }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.requestAnimationFrame(tick);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.cancelAnimationFrame(first);
      window.clearInterval(id);
    };
  }, []);
  const left = now === 0 ? null : nextAt - now;
  return (
    <p className="mt-6 text-foam">
      {left !== null && left <= 0 ? (
        <>
          A new dive is up.{" "}
          <button
            type="button"
            className="font-semibold text-paper underline decoration-2 underline-offset-4"
            onClick={() => window.location.reload()}
          >
            Load it
          </button>
        </>
      ) : (
        <>
          Next dive in{" "}
          <span className="font-pixel text-lg text-paper" role="timer">
            {left === null ? "--:--:--" : formatCountdown(left)}
          </span>
        </>
      )}
    </p>
  );
}

/** One share square. A miss is hollow, not the darkest tile: nothing caught, not the abyss. */
function ShareTile({ tier }: { tier: TierKey | null }) {
  if (tier)
    return (
      <span
        className={`size-8 shrink-0 border-2 border-ink ${TILE_BG[tier]}`}
      />
    );
  return (
    <span className="grid size-8 shrink-0 place-items-center border-2 border-ink bg-paper">
      <svg
        viewBox="0 0 6 6"
        width={14}
        height={14}
        shapeRendering="crispEdges"
        aria-hidden
        fill="var(--ink)"
      >
        <path d="M0 0h1v1H0zM1 1h1v1H1zM2 2h2v2H2zM4 1h1v1H4zM5 0h1v1H5zM1 4h1v1H1zM0 5h1v1H0zM4 4h1v1H4zM5 5h1v1H5z" />
      </svg>
    </span>
  );
}

/** Counts the day's depth up from zero once; reduced motion shows it straight away. */
function CountUp({ value, className }: { value: number; className?: string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) {
      const id = window.requestAnimationFrame(() => setShown(value));
      return () => window.cancelAnimationFrame(id);
    }
    const start = performance.now();
    let id = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 1100);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round((value * eased) / 10) * 10);
      if (k < 1) id = window.requestAnimationFrame(step);
    };
    id = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(id);
  }, [value, reduced]);
  return (
    <span className={className}>
      <span aria-hidden>{fmt(shown)}</span>
      <span className="sr-only">{fmt(value)}</span>
    </span>
  );
}

/** Stable callback ref: focuses an element once, when it mounts (error boxes). */
function focusOnMount(el: HTMLElement | null) {
  el?.focus();
}
