import { describe, expect, it } from "vitest";
import { TIERS, TIER_KEYS, depthMeters, isTierKey } from "@/lib/tiers";

describe("tiers", () => {
  it("matches the spec's points table", () => {
    expect(TIER_KEYS.map((k) => TIERS[k].points)).toEqual([10, 15, 30, 60, 85, 100]);
  });

  it("converts points to depth at 10 m per point", () => {
    expect(depthMeters(TIERS.leviathan.points)).toBe(1000);
    expect(depthMeters(700)).toBe(7000);
  });

  it("recognises tier keys", () => {
    expect(isTierKey("deep_cut")).toBe(true);
    expect(isTierKey("Deep Cut")).toBe(false);
    expect(isTierKey(42)).toBe(false);
  });
});
