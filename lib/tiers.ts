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
  points: number;
}

export const TIERS: Record<TierKey, Tier> = {
  plankton: { key: "plankton", name: "Plankton", points: 10 },
  red_herring: { key: "red_herring", name: "Red Herring", points: 15 },
  shoal: { key: "shoal", name: "Shoal", points: 30 },
  rare_catch: { key: "rare_catch", name: "Rare Catch", points: 60 },
  deep_cut: { key: "deep_cut", name: "Deep Cut", points: 85 },
  leviathan: { key: "leviathan", name: "Leviathan", points: 100 },
};

export const METERS_PER_POINT = 10;

export function depthMeters(points: number): number {
  return points * METERS_PER_POINT;
}

export function isTierKey(value: unknown): value is TierKey {
  return (
    typeof value === "string" &&
    (TIER_KEYS as readonly string[]).includes(value)
  );
}
