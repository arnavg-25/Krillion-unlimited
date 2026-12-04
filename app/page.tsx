import { TIERS, TIER_KEYS, depthMeters } from "@/lib/tiers";

/*
 * Phase 1 placeholder: proves fonts, palette, paper panels and hard
 * shadows render. The real home (game menu as buoys on the chart) is
 * shaped and built in Phase 4.
 */
const SWATCHES = [
  { name: "Ink", varName: "--ink" },
  { name: "Deep water", varName: "--deep" },
  { name: "Kelp", varName: "--kelp" },
  { name: "Sea-foam", varName: "--foam" },
  { name: "Paper", varName: "--paper" },
  { name: "Coral", varName: "--coral" },
  { name: "Buoy", varName: "--buoy" },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-[520px] flex-1 flex-col gap-8 px-5 pt-12 pb-10">
      <header>
        <h1 className="font-pixel text-5xl leading-none text-paper">Fathom</h1>
        <p className="mt-3 max-w-[32ch] text-lg leading-snug text-foam">
          In dry dock. The first dive opens once the game is built.
        </p>
      </header>

      <section aria-labelledby="legend" className="paper p-5">
        <h2 id="legend" className="font-pixel text-lg">
          Chart legend
        </h2>
        <table className="mt-4 w-full text-left">
          <thead className="sr-only">
            <tr>
              <th>Tier</th>
              <th>Points</th>
              <th>Depth</th>
            </tr>
          </thead>
          <tbody>
            {TIER_KEYS.map((key) => (
              <tr key={key} className="border-t-2 border-dashed border-ink/25 first:border-t-0">
                <td className="py-2 font-medium">{TIERS[key].name}</td>
                <td className="py-2 text-right font-pixel">{TIERS[key].points}</td>
                <td className="py-2 text-right font-pixel">
                  {depthMeters(TIERS[key].points).toLocaleString("en-US")} m
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="palette">
        <h2 id="palette" className="font-pixel text-sm text-foam">
          Palette check
        </h2>
        <ul className="mt-3 grid grid-cols-4 gap-3 sm:grid-cols-7">
          {SWATCHES.map((s) => (
            <li key={s.name} className="flex flex-col gap-1.5">
              <span
                className="block aspect-square border-2 border-ink shadow-hard-sm"
                style={{ background: `var(${s.varName})` }}
              />
              <span className="text-xs leading-tight text-foam">{s.name}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
