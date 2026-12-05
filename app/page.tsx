import Link from "next/link";
import { TierFish } from "@/components/fish/TierFish";
import { OceanBackdrop } from "@/components/ocean/OceanBackdrop";
import { ArrowRight } from "@/components/ui/icons";
import { TIERS, TIER_KEYS, depthMeters } from "@/lib/tiers";

/*
 * Home is the game menu: the modes sit on a sounding line like buoys on a
 * chart. Modes that aren't built yet are marked uncharted and light up as
 * their phase lands (SPEC.md §8).
 */
const MODES: { name: string; line: string; href?: string }[] = [
  { name: "Daily Dive", line: "Seven prompts, the same for everyone, once a day." },
  { name: "Unlimited", line: "Endless prompts. Keep sinking.", href: "/unlimited" },
  { name: "Puffer Party", line: "Pass one phone around before the puffer pops." },
  { name: "Versus", line: "Same prompt, friends on their own phones. Who dives deeper?" },
  { name: "Archive", line: "Every past Daily Dive." },
  { name: "Friends", line: "See how deep your crew went today." },
];

function Buoy({ lit }: { lit: boolean }) {
  return (
    <svg viewBox="0 0 8 10" width={16} height={20} shapeRendering="crispEdges" aria-hidden>
      <rect x="3" y="0" width="2" height="2" fill={lit ? "var(--buoy)" : "var(--foam)"} opacity={lit ? 1 : 0.45} />
      <rect x="2" y="2" width="4" height="1" fill="var(--ink)" />
      <rect x="1" y="3" width="6" height="4" fill={lit ? "var(--coral)" : "var(--deep)"} />
      <rect x="1" y="5" width="6" height="1" fill={lit ? "var(--paper)" : "var(--foam)"} opacity={lit ? 1 : 0.4} />
      <rect x="0" y="7" width="8" height="2" fill="var(--ink)" />
    </svg>
  );
}

export default function Home() {
  return (
    <div className="relative flex min-h-dvh flex-col">
      <OceanBackdrop depth={0} />
      <main className="relative z-10 mx-auto flex w-full max-w-[520px] flex-1 flex-col px-5 pt-[max(env(safe-area-inset-top),40px)] pb-10">
        <header>
          <h1 className="font-pixel text-[3.5rem] leading-none text-paper">Fathom</h1>
          <p className="mt-3 max-w-[30ch] text-lg leading-snug text-foam">
            Name the thing nobody else would. The rarer your answer, the deeper you dive.
          </p>
        </header>

        <Link href="/unlimited" className="btn btn-buoy mt-8 w-full justify-between text-xl">
          Dive in: Unlimited
          <ArrowRight size={18} />
        </Link>

        <nav aria-label="Modes" className="mt-10">
          <ol className="relative border-l-2 border-dashed border-foam/50 pl-6">
            {MODES.map((m) => {
              if (!m.href) return null;
              const body = (
                <>
                  <span className="absolute top-0.5 -left-[35px] bg-sea px-0.5">
                    <Buoy lit />
                  </span>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-xl font-bold text-paper">{m.name}</span>
                    <span className="font-pixel text-xs text-buoy">Open</span>
                  </span>
                  <span className="mt-1 block text-foam">{m.line}</span>
                </>
              );
              return (
                <li key={m.name} className="relative pb-7">
                  <Link href={m.href} className="group block hover:[&_span.text-paper]:text-buoy">
                    {body}
                  </Link>
                </li>
              );
            })}
            <li className="relative">
              <span className="absolute top-0.5 -left-[35px] bg-sea px-0.5">
                <Buoy lit={false} />
              </span>
              <h2 className="flex items-baseline justify-between gap-3">
                <span className="text-xl font-bold text-foam">Further down the line</span>
                <span className="font-pixel text-xs text-foam">Uncharted</span>
              </h2>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-foam">
                {MODES.filter((m) => !m.href).map((m) => (
                  <li key={m.name} title={m.line}>
                    {m.name}
                  </li>
                ))}
              </ul>
            </li>
          </ol>
        </nav>

        <section aria-labelledby="legend" className="paper mt-12 p-5">
          <h2 id="legend" className="font-pixel text-lg">
            Chart legend
          </h2>
          <p className="mt-1 text-sm">Every valid answer has a tier. Rarer tiers sink you further.</p>
          <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            {TIER_KEYS.map((key) => (
              <li key={key} className="flex items-center gap-2.5">
                <span className="shrink-0 border-2 border-ink bg-deep p-0.5">
                  <TierFish tier={key} size={32} />
                </span>
                <span className="leading-tight">
                  <span className="block font-semibold">{TIERS[key].name}</span>
                  <span className="text-sm">
                    <span className="font-pixel text-xs">{depthMeters(TIERS[key].points).toLocaleString("en-US")}</span> m
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
