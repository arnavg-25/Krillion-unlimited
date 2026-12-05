/**
 * Puffer Party rules (SPEC.md §5). Pure: randomness and the clock come in
 * from the caller. The server decides whether an answer is valid and what
 * it's worth; this only moves the puffer and keeps the lives.
 */
import type { TierKey } from "@/lib/tiers";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const MAX_NAME_LENGTH = 16;
export const DEFAULT_LIVES = 3;
export const MIN_LIVES = 1;
export const MAX_START_LIVES = 5;
/** Lives a player can hold beyond the starting count. */
export const BONUS_LIVES = 2;
export const FUSE_MIN_MS = 10_000;
export const FUSE_MAX_MS = 30_000;
/** A pass never leaves the next holder with less than this. */
export const FUSE_FLOOR_MS = 8_000;
/** Rarity meter points that buy one life. */
export const METER_GOAL = 200;

export interface RarestAnswer {
  answer: string;
  tier: TierKey;
  points: number;
  prompt: string;
}

export interface PartyPlayer {
  /** Room player id (online rooms). */
  id?: string;
  name: string;
  lives: number;
  meter: number;
  rarest: RarestAnswer | null;
  /** 1 for the first player knocked out, 2 for the next…; unset while still in. */
  outOrder?: number;
}

export interface PartyState {
  players: PartyPlayer[];
  startLives: number;
  /** Index of the player holding the puffer. */
  holder: number;
}

/** Trimmed, non-empty, unique (case-insensitive) names, capped in length and count. */
export function cleanNames(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const name = r.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length === MAX_PLAYERS) break;
  }
  return out;
}

export function clampLives(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_LIVES;
  return Math.min(MAX_START_LIVES, Math.max(MIN_LIVES, Math.round(n)));
}

export function createParty(
  names: readonly string[],
  startLives = DEFAULT_LIVES,
): PartyState {
  const clean = cleanNames(names);
  if (clean.length < MIN_PLAYERS)
    throw new Error(`Puffer Party needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
  const lives = clampLives(startLives);
  return {
    players: clean.map((name) => ({ name, lives, meter: 0, rarest: null })),
    startLives: lives,
    holder: 0,
  };
}

export const maxLives = (state: Pick<PartyState, "startLives">) =>
  state.startLives + BONUS_LIVES;

export const alivePlayers = (state: PartyState) =>
  state.players.filter((p) => p.lives > 0);

/** The next player after `from` who still has lives (wraps). `from` itself only if nobody else is in. */
export function nextAlive(state: PartyState, from: number): number {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const i = (from + step) % n;
    if (state.players[i].lives > 0) return i;
  }
  return from;
}

/** The winner's index once one player is left, else null. */
export function winner(state: PartyState): number | null {
  const alive = state.players.flatMap((p, i) => (p.lives > 0 ? [i] : []));
  return alive.length === 1 ? alive[0] : null;
}

/** A fresh fuse for a new prompt: 10–30 s. `random` returns [0, 1). */
export function randomFuse(random: () => number): number {
  const r = Math.min(Math.max(random(), 0), 0.999_999);
  return Math.round(FUSE_MIN_MS + r * (FUSE_MAX_MS - FUSE_MIN_MS));
}

/** What's left of the fuse after a pass: carried over, but never under 8 s. */
export function carriedFuse(remainingMs: number): number {
  return Math.max(FUSE_FLOOR_MS, Math.round(remainingMs));
}

export interface PassResult {
  state: PartyState;
  /** The holder filled their meter and gained a life. */
  lifeGained: boolean;
}

/**
 * The holder gave a valid, unused answer worth `points`: fill their meter
 * (a full meter buys a life up to the cap), remember it if it's their
 * rarest, and pass the puffer on.
 */
export function passPuffer(
  state: PartyState,
  answer: RarestAnswer,
): PassResult {
  const cap = maxLives(state);
  let lifeGained = false;
  const players = state.players.map((p, i) => {
    if (i !== state.holder) return p;
    let meter = p.meter + Math.max(0, answer.points);
    let lives = p.lives;
    while (meter >= METER_GOAL && lives < cap) {
      meter -= METER_GOAL;
      lives += 1;
      lifeGained = true;
    }
    // At the cap a full meter waits for the next lost life.
    if (lives >= cap) meter = Math.min(meter, METER_GOAL);
    const rarest =
      !p.rarest || answer.points > p.rarest.points ? answer : p.rarest;
    return { ...p, meter, lives, rarest };
  });
  const next = { ...state, players };
  return {
    state: { ...next, holder: nextAlive(next, state.holder) },
    lifeGained,
  };
}

export interface PopResult {
  state: PartyState;
  /** Who popped. */
  popped: number;
  /** The popped player has no lives left. */
  out: boolean;
  /** Set when only one player is left. */
  winner: number | null;
}

/**
 * The fuse ran out: the holder loses a life. If two or more are still in,
 * the next player still in starts the new prompt.
 */
export function popPuffer(state: PartyState): PopResult {
  const popped = state.holder;
  const alreadyOut = state.players.filter((p) => p.lives === 0).length;
  const players = state.players.map((p, i) => {
    if (i !== popped) return p;
    const lives = Math.max(0, p.lives - 1);
    return lives === 0
      ? { ...p, lives, outOrder: alreadyOut + 1 }
      : { ...p, lives };
  });
  const next = { ...state, players };
  const out = players[popped].lives === 0;
  const won = winner(next);
  return {
    state: { ...next, holder: won ?? nextAlive(next, popped) },
    popped,
    out,
    winner: won,
  };
}

/**
 * How swollen the puffer looks, 0 (calm) → 1 (about to pop), from the fuse
 * left. Deliberately coarse near the top so it never reads as a timer.
 */
export function swell(remainingMs: number): number {
  const calmAt = 20_000;
  const x = 1 - Math.min(1, Math.max(0, remainingMs) / calmAt);
  return Math.round(x * x * 100) / 100;
}

/** Gap between fuse ticks: lazy when there's plenty left, frantic near the end. */
export function tickGap(remainingMs: number): number {
  const s = swell(remainingMs);
  return Math.round(900 - s * 780);
}

/**
 * Order of finish for the end screen: players still in by lives, then the
 * knocked-out in reverse order of going out (last out = runner-up).
 */
export function standings(state: PartyState): number[] {
  return state.players
    .map((p, i) => ({ p, i }))
    .sort(
      (a, b) =>
        b.p.lives - a.p.lives ||
        (b.p.outOrder ?? Infinity) - (a.p.outOrder ?? Infinity) ||
        (b.p.rarest?.points ?? -1) - (a.p.rarest?.points ?? -1) ||
        a.i - b.i,
    )
    .map((x) => x.i);
}
