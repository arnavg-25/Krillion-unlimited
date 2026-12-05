import { ANSWER_MS } from "@/lib/round";

/**
 * 25 pixel cells, one per second, that drain right to left inside one ink
 * frame. Coral in the last five seconds. During the read window the cells
 * stay full and the count shows the seconds until the line drops.
 * The number sits on an ink chip so coral stays legible (6:1) at any depth.
 */
export function TimerBar({
  reading,
  remainingMs,
  readLeftMs,
}: {
  reading: boolean;
  remainingMs: number;
  readLeftMs: number;
}) {
  const total = ANSWER_MS / 1000;
  const left = reading ? total : Math.ceil(remainingMs / 1000);
  const urgent = !reading && left <= 5;
  return (
    <div className="flex items-center gap-3">
      <div
        className="flex h-5 flex-1 gap-px border-2 border-ink bg-ink p-px"
        aria-hidden
      >
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`flex-1 ${i % 5 === 4 && i < total - 1 ? "mr-px" : ""}`}
            style={{
              background:
                i < left
                  ? urgent
                    ? "var(--coral)"
                    : "var(--buoy)"
                  : "color-mix(in oklab, var(--deep), var(--ink) 30%)",
            }}
          />
        ))}
      </div>
      <span
        className={`min-w-14 border-2 border-ink bg-ink px-1.5 py-0.5 text-center font-pixel text-xl leading-none ${
          urgent ? "text-coral" : "text-paper"
        }`}
        role="timer"
        aria-live="off"
      >
        <span className="sr-only">
          {reading ? "Get ready: " : "Seconds left: "}
        </span>
        {reading ? `${Math.ceil(readLeftMs / 1000)}…` : left}
      </span>
    </div>
  );
}
