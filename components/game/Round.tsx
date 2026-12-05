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
import { TierLadder } from "./TierLadder";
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

/** The prompt, a line of context under it, the timer, and the ladder of what this dive could reach. */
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
  meta: ReactNode;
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
        className="text-balance text-[2rem] leading-[1.08] font-bold text-paper sm:text-[2.4rem]"
      >
        {round.prompt.text}
      </motion.h1>
      <p className="mt-3 text-sm text-foam">{meta}</p>
      <div className="mt-6">
        <TimerBar
          reading={clock.reading}
          remainingMs={clock.remainingMs}
          readLeftMs={clock.readLeftMs}
        />
        <p className="sr-only" aria-live="polite">
          {clock.announce}
        </p>
      </div>
      <div className="mt-auto pt-10 pb-6 sm:mt-0 sm:pt-12 lg:pt-8 lg:pb-0">
        <TierLadder label="This dive could reach" />
      </div>
    </section>
  );
}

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
}: {
  state: DockState;
  clock: RoundClock;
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
          className={`btn min-w-[6.5rem] shrink-0 ${answering ? "btn-coral" : "btn-wait"}`}
          disabled={!answering}
          tabIndex={hidden ? -1 : undefined}
        >
          {state === "scoring"
            ? "Sinking…"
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
