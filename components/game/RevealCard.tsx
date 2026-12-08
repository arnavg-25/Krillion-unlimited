"use client";

import { animate, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { TierFish } from "@/components/fish/TierFish";
import type { PromptCard } from "@/lib/bank/types";
import { matchKey } from "@/lib/match";
import type { Reveal } from "@/lib/reveal";
import { TIERS } from "@/lib/tiers";

/** What a round without a catch says. A miss now only comes from the clock or a pass. */
const MISS_LINE: Record<Exclude<Reveal["outcome"], "matched">, string> = {
  no_match: "Not an answer. The line came up empty.",
  ambiguous: "Too close to call. The line came up empty.",
  empty: "You passed. Bold strategy.",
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

/**
 * After an answer: what you said, the tier it landed, its funny line,
 * the depth, and Next. Nothing else: the other answers stay hidden.
 */
export function RevealCard({
  reveal,
  prompt,
  onNext,
  nextLabel = "Next",
}: {
  reveal: Reveal;
  prompt: PromptCard;
  /** Kept for callers; the reveal no longer shows them. */
  token?: string;
  practice?: boolean;
  streak?: number;
  onNext: () => void;
  nextLabel?: string;
}) {
  const reduced = useReducedMotion();
  const nextRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, []);

  const tier = reveal.tier;
  const counted =
    reveal.answer && matchKey(reveal.input) !== matchKey(reveal.answer)
      ? reveal.answer
      : null;

  return (
    <section
      aria-labelledby="reveal-title"
      className="flex flex-1 flex-col pt-4 pb-6"
    >
      <p className="text-foam">{prompt.text}</p>

      <motion.div
        className="paper relative mt-4 p-6"
        initial={reduced ? false : { y: -48, opacity: 0, rotate: -1.5 }}
        animate={{ y: 0, opacity: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 520, damping: 18, mass: 0.9 }}
      >
        <p className="text-sm text-ink/75">You said</p>
        <p className="mt-1 text-[2rem] leading-tight font-extrabold break-words">
          {reveal.input || <span className="text-ink/60">nothing</span>}
        </p>
        {counted ? (
          <p className="mt-1 text-ink/75">counted as {counted}</p>
        ) : null}

        <div className="mt-6 flex items-center gap-4 border-t-2 border-dashed border-ink/30 pt-6">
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
            <h1 id="reveal-title" className="font-pixel text-3xl leading-none">
              {tier ? TIERS[tier].name : "No catch"}
            </h1>
            <p className="mt-2 leading-none text-kelp">
              <span className="font-pixel text-3xl">
                +<CountUp to={reveal.points} />
              </span>{" "}
              <span className="text-xl font-bold">pts</span>
            </p>
            <p className="mt-1.5 text-sm text-ink/75">
              {fmt(reveal.depth)} m down
            </p>
          </div>
        </div>

        <p className="mt-5 text-xl leading-snug font-semibold">
          {tier
            ? TIERS[tier].tag
            : MISS_LINE[reveal.outcome as keyof typeof MISS_LINE]}
        </p>
      </motion.div>

      <div className="sticky bottom-0 mt-auto -mr-4 -ml-12 border-t-2 border-ink bg-ink/85 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] pl-12 sm:-ml-4 sm:pl-4 lg:static lg:mx-0 lg:mt-8 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-10">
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
