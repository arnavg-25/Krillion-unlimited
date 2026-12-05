import type { RevealAnswer } from "@/lib/reveal";
import type { RoomDeps } from "@/lib/rooms/service";
import { memoryStore } from "@/lib/rooms/store";

export const answers: RevealAnswer[] = [
  {
    id: 1,
    canonical: "Spaghetti",
    seedTier: "plankton",
    isGem: false,
    isRedHerring: false,
    aliases: [],
  },
  {
    id: 2,
    canonical: "Orecchiette",
    seedTier: "rare_catch",
    isGem: false,
    isRedHerring: false,
    aliases: [],
  },
  {
    id: 3,
    canonical: "Sorprese",
    seedTier: "deep_cut",
    isGem: true,
    isRedHerring: false,
    aliases: [],
  },
  {
    id: 4,
    canonical: "Penne",
    seedTier: "shoal",
    isGem: false,
    isRedHerring: false,
    aliases: [],
  },
];

export const cards = [
  "food",
  "food",
  "geo",
  "geo",
  "film",
  "film",
  "music",
  "music",
].map((pack, i) => ({
  slug: `${pack}-${i}`,
  text: `Prompt ${i}`,
  pack,
  packName: pack.toUpperCase(),
}));

/** Deterministic random so tests replay the same game. */
export function seeded(seed = 7) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

export function testDeps() {
  let t = 1_000_000;
  let codes = 0;
  const store = memoryStore();
  const pings: number[] = [];
  const deps: RoomDeps = {
    store,
    bank: {
      listPrompts: async () => cards,
      getAnswers: async () => answers,
      getStats: async () => ({ total: 0, byAnswer: new Map() }),
    },
    now: () => t,
    random: seeded(),
    notify: (_code, v) => {
      pings.push(v);
    },
    newCode: () => ["AAAAA", "AAAAA", "BBBBB", "CCCCC", "DDDDD"][codes++],
  };
  return { deps, store, pings, tick: (ms: number) => (t += ms), now: () => t };
}
