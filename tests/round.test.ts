import { describe, expect, it } from "vitest";
import { ANSWER_MS, GRACE_MS, PARTY_TOKEN_MS, READ_MS, signRound, verifyPartyToken, verifyRound } from "@/lib/round";

const SECRET = "test-secret";
const claims = { p: "pasta-dish", t: 1_000_000, n: "abc" };

describe("round tokens", () => {
  it("round-trips inside the window", () => {
    const token = signRound(claims, SECRET);
    const r = verifyRound(token, SECRET, claims.t + 10_000);
    expect(r).toEqual({ ok: true, claims, late: false });
  });

  it("accepts the last moment of the window, flags just after it as late", () => {
    const token = signRound(claims, SECRET);
    const edge = claims.t + READ_MS + ANSWER_MS + GRACE_MS;
    expect(verifyRound(token, SECRET, edge)).toMatchObject({ ok: true, late: false });
    expect(verifyRound(token, SECRET, edge + 1)).toMatchObject({ ok: true, late: true });
  });

  it("carries the daily date when there is one", () => {
    const daily = { ...claims, d: "2026-12-05" };
    expect(verifyRound(signRound(daily, SECRET), SECRET, claims.t + 1_000)).toEqual({ ok: true, claims: daily, late: false });
  });

  it("refuses very old and future tokens", () => {
    const token = signRound(claims, SECRET);
    expect(verifyRound(token, SECRET, claims.t + 10 * 60_000)).toEqual({ ok: false, reason: "expired" });
    expect(verifyRound(token, SECRET, claims.t - 1)).toEqual({ ok: false, reason: "expired" });
  });

  it("rejects a tampered payload or a different secret", () => {
    const token = signRound(claims, SECRET);
    const [, sig] = token.split(".");
    const forged = `${Buffer.from(JSON.stringify({ ...claims, t: claims.t + 60_000 })).toString("base64url")}.${sig}`;
    expect(verifyRound(forged, SECRET, claims.t + 1000)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyRound(token, "other", claims.t + 1000)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("rejects junk", () => {
    expect(verifyRound(undefined, SECRET, 0)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyRound("nodot", SECRET, 0)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyRound("x".repeat(600), SECRET, 0)).toEqual({ ok: false, reason: "malformed" });
  });

  it("keeps party tokens and timed tokens apart", () => {
    const party = signRound({ ...claims, k: "party" }, SECRET);
    const timed = signRound(claims, SECRET);
    expect(verifyRound(party, SECRET, claims.t + 1_000)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyPartyToken(timed, SECRET, claims.t + 1_000)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyPartyToken(party, SECRET, claims.t + 20 * 60_000)).toEqual({
      ok: true,
      claims: { ...claims, k: "party" },
      late: false,
    });
    expect(verifyPartyToken(party, SECRET, claims.t + PARTY_TOKEN_MS + 1)).toEqual({ ok: false, reason: "expired" });
    expect(verifyPartyToken(party, "other", claims.t + 1_000)).toEqual({ ok: false, reason: "bad_signature" });
  });
});
