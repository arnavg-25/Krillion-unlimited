/** Tier vocabulary from SPEC.md §2. Points → depth at 10 m per point. */
export const TIER_KEYS = [
  "plankton",
  "red_herring",
  "shoal",
  "rare_catch",
  "deep_cut",
  "leviathan",
] as const;

export type TierKey = (typeof TIER_KEYS)[number];

export interface Tier {
  key: TierKey;
  name: string;
  /** The tier's funny line, shown under the name: the joke, never the rule. */
  tag: string;
  points: number;
}

export const TIERS: Record<TierKey, Tier> = {
  plankton: {
    key: "plankton",
    name: "Plankton",
    tag: "Ahh almost almost. Everybody said that.",
    points: 10,
  },
  red_herring: {
    key: "red_herring",
    name: "Red Herring",
    tag: "Nice try twin. That's the trap answer.",
    points: 15,
  },
  shoal: {
    key: "shoal",
    name: "Schooler",
    tag: "Mid. You and the whole school.",
    points: 30,
  },
  rare_catch: {
    key: "rare_catch",
    name: "Rare",
    tag: "Lowkey cooking. Not many got that.",
    points: 60,
  },
  deep_cut: {
    key: "deep_cut",
    name: "Deep Cut",
    tag: "Niche af. The anglerfish respect it.",
    points: 85,
  },
  leviathan: {
    key: "leviathan",
    name: "Abyss",
    tag: "Da goat. Nobody went deeper.",
    points: 100,
  },
};

export const METERS_PER_POINT = 10;

/** The tier's display name, for one-line labels. Keys stay as stored (leviathan = Abyss). */
export function tierLabel(key: TierKey): string {
  return TIERS[key].name;
}

export function depthMeters(points: number): number {
  return points * METERS_PER_POINT;
}

export function isTierKey(value: unknown): value is TierKey {
  return (
    typeof value === "string" &&
    (TIER_KEYS as readonly string[]).includes(value)
  );
}
