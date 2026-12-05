/**
 * Round timing + signed round tokens (SPEC.md §2). Pure apart from the
 * HMAC primitive: the secret and the clock are always passed in.
 *
 * The server hands out a token when it serves a prompt. On submit it
 * checks the signature and that the answer arrived inside the read
 * window + answer timer (+ a little network grace), so the client
 * can't stretch the clock.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const READ_MS = 3_000;
export const ANSWER_MS = 25_000;
/** Allowance for network latency on submit. */
export const GRACE_MS = 3_000;

export interface RoundClaims {
  /** prompt slug */
  p: string;
  /** issued at, ms since epoch */
  t: number;
  /** random nonce so two tokens for the same prompt differ */
  n: string;
  /** Daily Dive date (YYYY-MM-DD, Chicago) when this round belongs to a daily set */
  d?: string;
  /** "party": an untimed Puffer Party prompt (the fuse lives on the device). */
  k?: "party";
}

/** A party prompt can be answered for this long; past it, fetch a new one. */
export const PARTY_TOKEN_MS = 30 * 60_000;

function b64url(s: string): string {
  return Buffer.from(s, "utf8").toString("base64url");
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signRound(claims: RoundClaims, secret: string): string {
  const payload = b64url(JSON.stringify(claims));
  return `${payload}.${sign(payload, secret)}`;
}

export type VerifyResult =
  | { ok: true; claims: RoundClaims; late: boolean }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" };

/**
 * Verify a token. `late` means the answer window has closed: the server
 * scores it as a timeout. Tokens older than a minute past the window are
 * refused outright.
 */
export function verifyRound(
  token: unknown,
  secret: string,
  now: number,
): VerifyResult {
  const read = readToken(token, secret);
  if (!read.ok) return read;
  // A party token has no answer window, so it never stands in for a timed round.
  if (read.claims.k) return { ok: false, reason: "malformed" };
  const elapsed = now - read.claims.t;
  if (elapsed < 0 || elapsed > READ_MS + ANSWER_MS + GRACE_MS + 60_000)
    return { ok: false, reason: "expired" };
  return {
    ok: true,
    claims: read.claims,
    late: elapsed > READ_MS + ANSWER_MS + GRACE_MS,
  };
}

/** Verify a Puffer Party token: signed, party-kind, and under 30 minutes old. */
export function verifyPartyToken(
  token: unknown,
  secret: string,
  now: number,
): VerifyResult {
  const read = readToken(token, secret);
  if (!read.ok) return read;
  if (read.claims.k !== "party") return { ok: false, reason: "malformed" };
  const elapsed = now - read.claims.t;
  if (elapsed < 0 || elapsed > PARTY_TOKEN_MS)
    return { ok: false, reason: "expired" };
  return { ok: true, claims: read.claims, late: false };
}

function readToken(
  token: unknown,
  secret: string,
):
  | { ok: true; claims: RoundClaims }
  | { ok: false; reason: "malformed" | "bad_signature" } {
  if (typeof token !== "string" || token.length > 512)
    return { ok: false, reason: "malformed" };
  const dot = token.indexOf(".");
  if (dot <= 0) return { ok: false, reason: "malformed" };
  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1), "utf8");
  const expected = Buffer.from(sign(payload, secret), "utf8");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "bad_signature" };
  }
  let claims: RoundClaims;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<RoundClaims>;
    if (
      typeof parsed.p !== "string" ||
      typeof parsed.t !== "number" ||
      typeof parsed.n !== "string"
    ) {
      return { ok: false, reason: "malformed" };
    }
    if (parsed.d !== undefined && typeof parsed.d !== "string")
      return { ok: false, reason: "malformed" };
    if (parsed.k !== undefined && parsed.k !== "party")
      return { ok: false, reason: "malformed" };
    claims = {
      p: parsed.p,
      t: parsed.t,
      n: parsed.n,
      ...(parsed.d ? { d: parsed.d } : {}),
      ...(parsed.k ? { k: parsed.k } : {}),
    };
  } catch {
    return { ok: false, reason: "malformed" };
  }
  return { ok: true, claims };
}
