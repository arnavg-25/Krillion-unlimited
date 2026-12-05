/**
 * Hand-drawn 16×16 pixel sprites (SPEC.md §6). One character per pixel:
 *   .  transparent   k ink    f sea-foam   p paper
 *   c  coral         b buoy   t kelp       d deep water
 * Every row is exactly 16 characters (checked in tests/fish.test.ts).
 */
export const PIXEL_COLORS: Record<string, string> = {
  k: "var(--ink)",
  f: "var(--foam)",
  p: "var(--paper)",
  c: "var(--coral)",
  b: "var(--buoy)",
  t: "var(--kelp)",
  d: "var(--deep)",
};

export type SpriteName =
  | "plankton"
  | "red_herring"
  | "shoal"
  | "rare_catch"
  | "deep_cut"
  | "leviathan"
  | "boot"
  | "sub";

export const SPRITES: Record<SpriteName, readonly string[]> = {
  // A copepod: twitchy antennae, one bright eye.
  plankton: [
    "................",
    "................",
    "...k........k...",
    "....k......k....",
    ".....k....k.....",
    "......kkkk......",
    ".....kffffk.....",
    ".....kfbbfk.....",
    ".....kffffk.....",
    "......kffk......",
    "......kffk......",
    ".......kk.......",
    "......k..k......",
    ".....k....k.....",
    "................",
    "................",
  ],
  // Coral-red herring, pleased with itself.
  red_herring: [
    "................",
    "................",
    "................",
    "................",
    "......kkkkk.....",
    ".....kcccccck...",
    "k...kcccccpkck..",
    "kk.kccccccckkck.",
    "kckcccccccccccck",
    "kk.kccccccccccck",
    "k...kpppppppppk.",
    ".....kkkkkkkkk..",
    "................",
    "................",
    "................",
    "................",
  ],
  // Three little fish keeping together.
  shoal: [
    "................",
    "................",
    "........k.kkkk..",
    "........kkfftbk.",
    "........k.kkkk..",
    "................",
    "k.kkkk..........",
    "kkfftbk.........",
    "k.kkkk..........",
    "................",
    ".......k.kkkk...",
    ".......kkfftbk..",
    ".......k.kkkk...",
    "................",
    "................",
    "................",
  ],
  // A tall reef fish with a kelp stripe.
  rare_catch: [
    "................",
    "........k.......",
    ".......kbk......",
    "......kbtbk.....",
    ".....kbbtbbk....",
    "k...kbbbtbpkk...",
    "kk.kbbbbtbkkbk..",
    "kbkbbbbbtbbbbbk.",
    "kbkbbbbbtbbbbk..",
    "kk.kbbbbtbbbk...",
    "k...kbbbtbbk....",
    ".....kbbtbk.....",
    "......kbtk......",
    ".......kk.......",
    "................",
    "................",
  ],
  // Anglerfish. The lure (b) glows.
  deep_cut: [
    "............bb..",
    "...........bbbb.",
    "............bb..",
    "...........k....",
    "....kkkkkkk.....",
    "...kdddddddk....",
    "..kddddpkdddk...",
    "k.kdddddddddk...",
    "kkddddddddkpkp..",
    "kdkdddddddk.....",
    "kkddddddddkpkp..",
    "k.kdddddddddk...",
    "...kdddddddk....",
    "....kkkkkkk.....",
    "................",
    "................",
  ],
  // The whale. Spouting, obviously.
  leviathan: [
    "................",
    "................",
    "..f.f...........",
    "...f............",
    "..kkkkk.........",
    ".ktttttkk.....kk",
    "ktttttttttkk.ktk",
    "ktpktttttttttkk.",
    "ktttttttttttttk.",
    "kfffftttttttttk.",
    "kffffffftttttk..",
    ".kfffffffffk....",
    "..kkkkkkkkk.....",
    "................",
    "................",
    "................",
  ],
  // Not on the chart: you hooked an old boot.
  boot: [
    "................",
    "................",
    "...kkkkkk.......",
    "...kppppk.......",
    "...kddddk.......",
    "...kdbdbk.......",
    "...kddddk.......",
    "...kdbdbk.......",
    "...kddddkkk.....",
    "...kddddddddk...",
    "...kddddddddddk.",
    "...kddddddddddk.",
    "..kkkkkkkkkkkkk.",
    "............f...",
    ".............f..",
    "................",
  ],
  // Depth-gauge marker: a little yellow sub.
  sub: [
    "................",
    "................",
    "................",
    "......kk........",
    "......kbk.......",
    "...kkkkkkkk.....",
    "..kbbbbbbbbk..k.",
    ".kbpbbpbbbbbkkk.",
    ".kbbbbbbbbbbbkk.",
    "..kbbbbbbbbk..k.",
    "...kkkkkkkk.....",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
};
