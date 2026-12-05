import { TierFish } from "@/components/fish/TierFish";
import { TIERS, TIER_KEYS, depthMeters, type TierKey } from "@/lib/tiers";

/**
 * The six tiers as a row of fish, shallow to deep. During a round it shows
 * what a dive could reach; on the reveal it marks the tier you landed. The
 * earned tier is named in text too, never by colour alone.
 */
export function TierLadder({
  active,
  label,
}: {
  active?: TierKey | null;
  label: string;
}) {
  return (
    <figure className="m-0">
      <figcaption className="font-pixel text-xs text-foam">{label}</figcaption>
      <ol className="mt-2 grid grid-cols-6 gap-1.5">
        {TIER_KEYS.map((key) => {
          const on = active === key;
          const dim = active !== undefined && !on;
          return (
            <li
              key={key}
              className="flex flex-col items-center gap-1"
              aria-current={on ? "true" : undefined}
            >
              <span
                className={`flex w-full justify-center border-2 p-1 ${
                  on
                    ? "border-ink bg-buoy shadow-[3px_3px_0_var(--ink)]"
                    : "border-ink bg-deep"
                } ${dim ? "opacity-45" : ""}`}
              >
                <TierFish tier={key} size={28} />
              </span>
              <span
                className={`font-pixel text-[11px] leading-none ${on ? "text-buoy" : "text-foam"}`}
              >
                {fmtShort(depthMeters(TIERS[key].points))}
              </span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

function fmtShort(m: number) {
  return m >= 1000 ? `${m / 1000}k` : String(m);
}
