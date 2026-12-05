"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "@/components/ui/icons";
import { chicagoDate, dayNumber, formatCountdown } from "@/lib/daily";
import {
  totalDepth,
  withPracticeProgress,
  type DailyState,
} from "@/lib/daily-client";

type View =
  | { kind: "loading" }
  | { kind: "fresh"; number: number | null }
  | { kind: "partway"; number: number | null; played: number; size: number }
  | { kind: "done"; number: number | null; depth: number; nextAt: number };

const fmt = (n: number) => n.toLocaleString("en-US");

/** Today's state for the menu, without signing anyone in just for looking. */
async function readToday(): Promise<View> {
  const res = await fetch("/api/daily", { method: "POST" }).catch(() => null);
  if (!res || !res.ok)
    return { kind: "fresh", number: dayNumber(chicagoDate(Date.now())) };
  let state: DailyState;
  try {
    state = withPracticeProgress((await res.json()) as DailyState);
  } catch {
    return { kind: "fresh", number: dayNumber(chicagoDate(Date.now())) };
  }
  if (state.done)
    return {
      kind: "done",
      number: state.number,
      depth: totalDepth(state.results),
      nextAt: state.nextAt,
    };
  if (state.results.length > 0) {
    return {
      kind: "partway",
      number: state.number,
      played: state.results.length,
      size: state.size,
    };
  }
  return { kind: "fresh", number: state.number };
}

/**
 * The menu's lead buoy (SPEC.md §6): today's Daily Dive. Before playing it
 * invites, part-way it offers the resume, after it shows the depth and the
 * countdown to tomorrow's chart.
 */
export function DailyBuoy() {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [now, setNow] = useState(0);

  useEffect(() => {
    let live = true;
    readToday().then((v) => {
      if (live) setView(v);
    });
    return () => {
      live = false;
    };
  }, []);

  const done = view.kind === "done";
  useEffect(() => {
    if (!done) return;
    const tick = () => setNow(Date.now());
    const first = window.requestAnimationFrame(tick);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.cancelAnimationFrame(first);
      window.clearInterval(id);
    };
  }, [done]);

  // Midnight in Chicago: today's results become yesterday's, so ask again.
  const expired = view.kind === "done" && now !== 0 && now >= view.nextAt;
  useEffect(() => {
    if (!expired) return;
    let live = true;
    readToday().then((v) => {
      if (live) setView(v);
    });
    return () => {
      live = false;
    };
  }, [expired]);

  const number = view.kind === "loading" ? null : view.number;
  const action =
    view.kind === "done"
      ? "Results"
      : view.kind === "partway"
        ? "Resume"
        : view.kind === "loading"
          ? "…"
          : "Dive";

  const label =
    view.kind === "done"
      ? `Today's Dive${number ? ` #${number}` : ""}: results, ${fmt(view.depth)} metres`
      : view.kind === "partway"
        ? `Resume today's Dive${number ? ` #${number}` : ""}: ${view.played} of ${view.size} done`
        : view.kind === "loading"
          ? "Today's Dive"
          : `Start today's Dive${number ? ` #${number}` : ""}`;

  return (
    <Link
      href="/daily"
      className="btn btn-buoy mt-8 h-auto w-full items-stretch px-5 py-5 text-left"
      aria-label={label}
    >
      <span className="flex w-full flex-col gap-2">
        <span className="flex items-baseline justify-between gap-3">
          <span className="font-sans text-2xl font-bold">
            Today&apos;s Dive
          </span>
          <span className="font-pixel text-xl">
            {number ? `#${number}` : ""}
          </span>
        </span>
        <span className="min-h-[2.75rem] font-sans text-base leading-snug font-semibold tracking-normal">
          {view.kind === "done" ? (
            <>
              <span className="font-pixel">{fmt(view.depth)}</span> m today.
              <span className="mt-1 block" aria-hidden>
                Next dive in{" "}
                <span className="font-pixel">
                  {now === 0 ? "--:--:--" : formatCountdown(view.nextAt - now)}
                </span>
              </span>
            </>
          ) : view.kind === "partway" ? (
            <>
              <span className="font-pixel">{view.played}</span> of{" "}
              <span className="font-pixel">{view.size}</span> dives done. Pick
              up where you left off.
            </>
          ) : view.kind === "loading" ? (
            "Checking today's chart…"
          ) : (
            "Seven prompts, the same for everyone. One go each."
          )}
        </span>
        <span className="mt-1 flex items-center justify-end gap-2 font-pixel text-base">
          {action}
          <ArrowRight size={16} />
        </span>
      </span>
    </Link>
  );
}
