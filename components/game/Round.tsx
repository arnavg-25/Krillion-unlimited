"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { PromptCard } from "@/lib/bank/types";
import { MAX_INPUT_LENGTH } from "@/lib/match";
import { ANSWER_MS, READ_MS } from "@/lib/round";
import { play } from "@/lib/sound";
import { TimerBar } from "./TimerBar";

/*
 * The parts of a round that every mode shares (SPEC.md §2): the clock,
 * the prompt with its timer, and the answer dock pinned above the keyboard.
 * Modes own fetching and scoring; these only show the round.
 */

export interface Round {
  prompt: PromptCard;
  token: string;
  /** Client clock when the round started. The server keeps the real clock. */
  servedAt: number;
}

export interface RoundClock {
  elapsed: number;
  reading: boolean;
  remainingMs: number;
  readLeftMs: number;
  /** Polite screen-reader cue: "Go", then 10 and 5 seconds left. */
  announce: string;
}

/**
 * Display clock for the round in play (null when none). Calls onExpire once
 * the read window + answer timer have run out; the server still decides
 * what counts as late. Plays the last-five-seconds tick.
 */
export function useRoundClock(
  round: Round | null,
  onExpire: (round: Round) => void,
): RoundClock {
  const [now, setNow] = useState(0);
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (!round) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t - round.servedAt >= READ_MS + ANSWER_MS) expire.current(round);
    };
    const first = window.requestAnimationFrame(tick);
    const id = window.setInterval(tick, 100);
    return () => {
      window.cancelAnimationFrame(first);
      window.clearInterval(id);
    };
  }, [round]);

  const elapsed = round ? Math.max(0, now - round.servedAt) : 0;
  const reading = round !== null && elapsed < READ_MS;
  const remainingMs = round
    ? Math.max(0, READ_MS + ANSWER_MS - elapsed)
    : ANSWER_MS;
  const secondsLeft = Math.ceil(remainingMs / 1000);

  const lastTick = useRef(0);
  useEffect(() => {
    if (
      round &&
      !reading &&
      secondsLeft <= 5 &&
      secondsLeft > 0 &&
      lastTick.current !== secondsLeft
    ) {
      lastTick.current = secondsLeft;
      void play("tick");
    }
  }, [round, reading, secondsLeft]);

  const announce =
    !round || reading
      ? ""
      : secondsLeft >= 24
        ? "Go"
        : secondsLeft === 10 || secondsLeft === 5
          ? `${secondsLeft} seconds left`
          : "";

  return {
    elapsed,
    reading,
    remainingMs,
    readLeftMs: Math.max(0, READ_MS - elapsed),
    announce,
  };
}

/** Just the round: the prompt, the seconds left, and (optionally) a small line of context. */
export function PromptStage({
  round,
  scoring,
  clock,
  meta,
  above,
}: {
  round: Round;
  scoring: boolean;
  clock: RoundClock;
  meta?: ReactNode;
  /** Optional strip above the prompt (Daily: the 7-dive progress). */
  above?: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <section
      aria-labelledby="prompt"
      className="flex flex-1 flex-col pt-6 lg:flex-none"
    >
      {above}
      <motion.h1
        id="prompt"
        key={round.prompt.slug + round.servedAt}
        initial={reduced ? false : { opacity: 0, y: 14 }}
        animate={
          scoring && !reduced ? { opacity: 0, y: 60 } : { opacity: 1, y: 0 }
        }
        transition={{ duration: scoring ? 0.5 : 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="text-balance text-[2.25rem] leading-[1.05] font-bold text-paper sm:text-[2.75rem]"
      >
        {round.prompt.text}
      </motion.h1>
      {meta ? <p className="mt-3 text-sm text-foam">{meta}</p> : null}
      <div className="mt-8">
        <TimerBar
          reading={clock.reading}
          remainingMs={clock.remainingMs}
          readLeftMs={clock.readLeftMs}
        />
        <p className="sr-only" aria-live="polite">
          {clock.announce}
        </p>
      </div>
    </section>
  );
}

/** Said over the answer box when a guess isn't on the chart; the clock keeps running. */
export const RETRY_LINE: Record<"not_an_answer" | "ambiguous", string> = {
  not_an_answer: "Not an answer. Keep fishing.",
  ambiguous: "Too close to call. Spell it out.",
};

export type DockState =
  "hidden" | "loading" | "reading" | "answering" | "scoring";

/**
 * Answer field + Drop/Pass button, pinned above the keyboard. Stays mounted
 * between rounds (visually hidden) so iOS keeps the keyboard up.
 */
export function AnswerDock({
  state,
  clock,
  input,
  onInput,
  onSubmit,
  inputRef,
  notice,
}: {
  state: DockState;
  clock: RoundClock;
  /** "Not an answer" and friends: shown right over the box, the round keeps going. */
  notice?: string | null;
  input: string;
  onInput: (value: string) => void;
  onSubmit: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const hidden = state === "hidden";
  const answering = state === "answering";
  return (
    <form
      className={
        hidden
          ? "sr-only"
          : // Phones: pinned above the keyboard. Computers: right under the round, no gap to cross.
            "sticky bottom-0 mt-auto -mr-4 -ml-12 border-t-2 border-ink bg-ink/85 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] pl-12 sm:-ml-4 sm:pl-4 lg:static lg:mx-0 lg:mt-8 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-10"
      }
      onSubmit={(e) => {
        e.preventDefault();
        if (answering) onSubmit();
      }}
    >
      <p className="min-h-9 pb-2" role="status" aria-live="assertive">
        {notice ? (
          <span className="inline-block border-2 border-ink bg-ink px-2 py-0.5 font-semibold text-coral">
            {notice}
          </span>
        ) : null}
      </p>
      <label htmlFor="answer" className="sr-only">
        Your answer
      </label>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          id="answer"
          className="field min-h-16 min-w-0 flex-1 text-xl"
          value={input}
          onChange={(e) => {
            // Not readOnly while waiting: iOS only keeps the keyboard up for an editable field.
            if (answering) onInput(e.target.value.slice(0, MAX_INPUT_LENGTH));
          }}
          tabIndex={hidden ? -1 : undefined}
          aria-disabled={!answering}
          placeholder={state === "reading" ? "Read the prompt…" : "Your answer"}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
          maxLength={MAX_INPUT_LENGTH}
        />
        <button
          type="submit"
          className={`btn min-h-16 min-w-[6.5rem] shrink-0 ${answering ? "btn-coral" : "btn-wait"}`}
          disabled={!answering}
          tabIndex={hidden ? -1 : undefined}
        >
          {state === "scoring"
            ? "Checking…"
            : state === "loading"
              ? "…"
              : state === "reading"
                ? `${Math.ceil(clock.readLeftMs / 1000)}…`
                : input.trim()
                  ? "Drop"
                  : "Pass"}
        </button>
      </div>
    </form>
  );
}
