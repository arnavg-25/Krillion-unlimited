import { describe, expect, it } from "vitest";
import { PIXEL_COLORS, SPRITES } from "@/components/fish/sprites";

describe("pixel sprites", () => {
  for (const [name, rows] of Object.entries(SPRITES)) {
    it(`${name} is a 16×16 grid using palette colours only`, () => {
      expect(rows).toHaveLength(16);
      for (const row of rows) {
        expect(row).toHaveLength(16);
        for (const ch of row) expect(ch === "." || ch in PIXEL_COLORS).toBe(true);
      }
    });
  }
});
