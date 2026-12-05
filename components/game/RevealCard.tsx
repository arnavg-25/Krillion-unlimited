"use client";

import { animate, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { TierFish } from "@/components/fish/TierFish";
import { postJson } from "@/lib/api";
import type { PromptCard } from "@/lib/bank/types";
import type { Reveal } from "@/lib/reveal";
import { matchKey } from "@/lib/match";
import { TIERS, type TierKey } from "@/lib/tiers";
import { TierLadder } from "./TierLadder";

const TIER_LINE: Record<TierKey, string> = {
  plankton: "Everyone and their nan said that.",
  red_herring: "Clever. So was everyone else.",
  shoal: "Past the shallows.",
  rare_catch: "A rare catch. Nicely done.",
  deep_cut: "Deep cut. The anglerfish approve.",
  leviathan: "You found the Leviathan.",
};

const MISS_LINE: Record<Exclude<Reveal["outcome"], "matched">, string> = {
  no_match: "Not on the chart.",
  ambiguous: "Too close to call. Spell it out next time.",
  empty: "Nothing on the line.",
  timeout: "Time's up. The line went slack.",
};

const fmt = (n: number) => n.toLocaleString("en-US");

function CountUp({ to }: { to: number }) {
  const [n, setN] = useState(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced || to === 0) return;
    const c = animate(0, to, {
      duration: 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setN(Math.round(v)),
    });
    return () => c.stop();
  }, [to, reduced]);
  return <>{fmt(reduced || to === 0 ? to : n)}</>;
}

export function RevealCard({
  reveal,
  prompt,
  token,
  practice,
  streak = 0,
  onNext,
  nextLabel = "Next dive",
}: {
  reveal: Reveal;
  prompt: PromptCard;
  token: string;
  practice: boolean;
  streak?: number;
  onNext: () => void;
  nextLabel?: string;
}) {
  const reduced = useReducedMotion();
  const nextRef = useRef<HTMLButtonElement>(null);
  const [suggest, setSuggest] = useState<
    "idle" | "sending" | "sent" | "failed"
  >("idle");

  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, []);

  const tier = reveal.tier;
  const headline = tier
    ? TIER_LINE[tier]
    : MISS_LINE[reveal.outcome as keyof typeof MISS_LINE];
  const canSuggest =
    !tier &&
    (reveal.outcome === "no_match" || reveal.outcome === "ambiguous") &&
    reveal.input;
  const youSaidIt = reveal.answer;

  return (
    <section
      aria-labelledby="reveal-title"
      className="flex flex-1 flex-col pt-4 pb-6"
    >
      <h1 className="text-sm font-normal text-foam">{prompt.text}</h1>

      <motion.div
        className="paper relative mt-3 p-5"
        initial={reduced ? false : { y: -48, opacity: 0, rotate: -1.5 }}
        animate={{ y: 0, opacity: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 520, damping: 18, mass: 0.9 }}
      >
        <div className="flex items-start gap-4">
          <motion.div
            initial={reduced ? false : { x: -70, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{
              delay: 0.12,
              type: "spring",
              stiffness: 260,
              damping: 16,
            }}
            className="shrink-0 border-2 border-ink bg-deep p-1.5"
          >
            <TierFish tier={tier} size={72} />
          </motion.div>
          <div className="min-w-0">
            <h2 id="reveal-title" className="font-pixel text-2xl leading-none">
              {tier ? TIERS[tier].name : "No catch"}
            </h2>
            {tier ? (
              <p className="mt-1 text-lg leading-tight font-bold">({TIERS[tier].tag})</p>
            ) : null}
            <p className="mt-2 leading-none text-kelp">
              <span className="font-pixel text-3xl">
                +<CountUp to={reveal.depth} />
              </span>{" "}
              <span className="text-xl font-bold">m</span>
              <span className="sr-only">etres</span>
            </p>
          </div>
        </div>

        <p className="mt-4 text-lg leading-snug font-semibold">{headline}</p>

        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t-2 border-dashed border-ink/30 pt-4">
          <dt className="text-ink/75">You said</dt>
          <dd className="font-semibold break-words">
            {reveal.input ? (
              reveal.input
            ) : (
              <span className="text-ink/75">nothing</span>
            )}
            {youSaidIt && matchKey(reveal.input) !== matchKey(youSaidIt) ? (
              <span className="block text-sm font-normal text-ink/75">
                counted as {youSaidIt}
              </span>
            ) : null}
          </dd>
          {youSaidIt ? (
            <>
              <dt className="text-ink/75">Crowd</dt>
              <dd>
                {reveal.sharePct !== null
                  ? `${reveal.sharePct}% of divers said it`
                  : "Too few divers yet. This tier is from the chart."}
              </dd>
            </>
          ) : null}
          <dt className="text-ink/75">Leviathan</dt>
          <dd className="font-semibold">{reveal.gem}</dd>
        </dl>

        {canSuggest ? (
          <div className="mt-4">
            {suggest === "sent" ? (
              <p className="text-sm" role="status">
                Logged for the chart-makers. Thanks.
              </p>
            ) : (
              <button
                type="button"
                className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-2 underline-offset-4 hover:decoration-coral disabled:cursor-wait"
                disabled={suggest === "sending"}
                onClick={async () => {
                  setSuggest("sending");
                  try {
                    await postJson("/api/suggest", {
                      token,
                      input: reveal.input,
                    });
                    setSuggest("sent");
                  } catch {
                    setSuggest("failed");
                  }
                }}
              >
                {suggest === "sending"
                  ? "Sending…"
                  : suggest === "failed"
                    ? "Couldn't send that. Try again?"
                    : "Think this should count?"}
              </button>
            )}
          </div>
        ) : null}

        <div className="mt-4 -mx-5 -mb-5 border-t-2 border-ink bg-deep px-5 pt-3 pb-4">
          <TierLadder
            label={
              tier ? `You landed a ${TIERS[tier].name}` : "Where the tiers sit"
            }
            active={tier}
          />
        </div>
      </motion.div>

      <motion.div
        initial={reduced ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="mt-6"
      >
        <h3 className="font-pixel text-sm text-paper">
          {reveal.commonSource === "crowd"
            ? "Most common answers"
            : "Usual suspects"}
        </h3>
        <ol className="mt-2 divide-y-2 divide-dashed divide-foam/20 border-y-2 border-foam/30">
          {reveal.common.map((c) => (
            <li
              key={c.answer}
              className="flex items-baseline justify-between gap-3 py-2 text-foam"
            >
              <span
                className={
                  c.answer === youSaidIt
                    ? "font-semibold text-buoy"
                    : "text-paper"
                }
              >
                {c.answer}
                {c.answer === youSaidIt ? (
                  <span className="ml-2 font-pixel text-xs">you</span>
                ) : null}
              </span>
              {c.pct !== null ? (
                <span className="font-pixel text-sm">{c.pct}%</span>
              ) : null}
            </li>
          ))}
        </ol>
        {streak > 1 ? (
          <p className="mt-4 text-sm text-foam">
            <span className="font-pixel text-buoy">{streak}</span> in a row past
            the plankton.
          </p>
        ) : null}
        {practice ? (
          <p className="mt-4 text-sm text-foam">
            Practice waters: crowd numbers are off and nothing is saved.
          </p>
        ) : null}
      </motion.div>

      <div className="sticky bottom-0 mt-auto -mr-4 -ml-12 border-t-2 border-ink bg-ink/85 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] pl-12 sm:-ml-4 sm:pl-4">
        <button
          ref={nextRef}
          type="button"
          className="btn btn-buoy w-full text-lg"
          onClick={onNext}
        >
          {nextLabel}
        </button>
      </div>
    </section>
  );
}
