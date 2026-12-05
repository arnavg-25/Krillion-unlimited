import { describe, expect, it } from "vitest";
import {
  BONUS_LIVES,
  FUSE_FLOOR_MS,
  FUSE_MAX_MS,
  FUSE_MIN_MS,
  MAX_PLAYERS,
  METER_GOAL,
  carriedFuse,
  clampLives,
  cleanNames,
  createParty,
  nextAlive,
  passPuffer,
  popPuffer,
  randomFuse,
  standings,
  swell,
  tickGap,
  winner,
  type PartyState,
  type RarestAnswer,
} from "@/lib/party";

const ans = (points: number, answer = "x"): RarestAnswer => ({
  answer,
  tier: points >= 100 ? "leviathan" : points >= 60 ? "rare_catch" : "plankton",
  points,
  prompt: "p",
});

describe("setup", () => {
  it("cleans names: trims, dedupes case-insensitively, caps count and length", () => {
    expect(
      cleanNames(["  Ana ", "ana", "", "  ", "Bo   Jo", "x".repeat(40)]),
    ).toEqual(["Ana", "Bo Jo", "x".repeat(16)]);
    expect(
      cleanNames(Array.from({ length: 14 }, (_, i) => `P${i}`)),
    ).toHaveLength(MAX_PLAYERS);
  });

  it("needs at least two players", () => {
    expect(() => createParty(["Solo", " solo "])).toThrow();
    const s = createParty(["A", "B"], 3);
    expect(s.players.map((p) => p.lives)).toEqual([3, 3]);
    expect(s.holder).toBe(0);
  });

  it("clamps starting lives to 1–5", () => {
    expect(clampLives(0)).toBe(1);
    expect(clampLives(9)).toBe(5);
    expect(clampLives(Number.NaN)).toBe(3);
    expect(createParty(["A", "B"], 12).startLives).toBe(5);
  });
});

describe("fuse", () => {
  it("is 10–30 s", () => {
    expect(randomFuse(() => 0)).toBe(FUSE_MIN_MS);
    expect(randomFuse(() => 0.5)).toBe(20_000);
    expect(randomFuse(() => 1)).toBeLessThanOrEqual(FUSE_MAX_MS);
    expect(randomFuse(() => -3)).toBe(FUSE_MIN_MS);
  });

  it("carries over on a pass, floored at 8 s", () => {
    expect(carriedFuse(14_200)).toBe(14_200);
    expect(carriedFuse(7_999)).toBe(FUSE_FLOOR_MS);
    expect(carriedFuse(-50)).toBe(FUSE_FLOOR_MS);
  });

  it("swells and ticks faster as it burns, never reading as a timer", () => {
    expect(swell(30_000)).toBe(0);
    expect(swell(20_000)).toBe(0);
    expect(swell(10_000)).toBe(0.25);
    expect(swell(0)).toBe(1);
    expect(tickGap(30_000)).toBe(900);
    expect(tickGap(0)).toBe(120);
    expect(tickGap(5_000)).toBeLessThan(tickGap(15_000));
  });
});

describe("passing", () => {
  it("passes to the next player still in, skipping the out", () => {
    let s = createParty(["A", "B", "C"], 1);
    s = {
      ...s,
      players: s.players.map((p, i) => (i === 1 ? { ...p, lives: 0 } : p)),
    };
    expect(nextAlive(s, 0)).toBe(2);
    expect(nextAlive(s, 2)).toBe(0);
    expect(passPuffer(s, ans(10)).state.holder).toBe(2);
  });

  it("fills the meter and buys a life at 200, keeping the overflow", () => {
    let s = createParty(["A", "B"], 3);
    s = passPuffer(s, ans(100)).state; // A: 100
    s = passPuffer(s, ans(10)).state; // B
    const r = passPuffer(s, ans(150)); // A: 250 → +1 life, 50 left
    expect(r.lifeGained).toBe(true);
    expect(r.state.players[0]).toMatchObject({ lives: 4, meter: 50 });
  });

  it("caps lives at start + 2 and holds a full meter there", () => {
    let s: PartyState = createParty(["A", "B"], 2);
    s = {
      ...s,
      players: s.players.map((p, i) =>
        i === 0 ? { ...p, lives: 2 + BONUS_LIVES, meter: 150 } : p,
      ),
    };
    const r = passPuffer(s, ans(100));
    expect(r.lifeGained).toBe(false);
    expect(r.state.players[0]).toMatchObject({ lives: 4, meter: METER_GOAL });
  });

  it("remembers each player's rarest answer", () => {
    let s = createParty(["A", "B"]);
    s = passPuffer(s, ans(60, "Okra")).state;
    s = passPuffer(s, ans(10)).state;
    s = passPuffer(s, ans(10, "Corn")).state;
    expect(s.players[0].rarest?.answer).toBe("Okra");
  });
});

describe("popping", () => {
  it("costs the holder a life and hands the next prompt on", () => {
    const r = popPuffer(createParty(["A", "B", "C"], 2));
    expect(r).toMatchObject({ popped: 0, out: false, winner: null });
    expect(r.state.players[0].lives).toBe(1);
    expect(r.state.holder).toBe(1);
  });

  it("knocks a player out and crowns the last one in", () => {
    let s = createParty(["A", "B", "C"], 1);
    let r = popPuffer(s); // A out
    expect(r.out).toBe(true);
    expect(r.state.holder).toBe(1);
    s = r.state;
    r = popPuffer(s); // B out
    expect(r.winner).toBe(2);
    expect(winner(r.state)).toBe(2);
    expect(r.state.holder).toBe(2);
  });

  it("ranks the winner first, then the knocked-out by who lasted longest", () => {
    let s = createParty(["A", "B", "C"], 1);
    s = {
      ...s,
      players: s.players.map((p, i) =>
        i === 0 ? { ...p, rarest: ans(100) } : p,
      ),
    };
    s = popPuffer(s).state; // A out first, B holds
    expect(s.players[0].outOrder).toBe(1);
    s = popPuffer(s).state; // B out second, C wins
    expect(s.players[1].outOrder).toBe(2);
    // B outlasted A, even though A had the rarer answer.
    expect(standings(s)).toEqual([2, 1, 0]);
  });
});
