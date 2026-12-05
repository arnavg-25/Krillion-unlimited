/**
 * Versus (SPEC.md §5): same prompt for everyone, server-synced timer,
 * answers hidden until all are in or time is up, then a simultaneous
 * reveal. Pure: the clock and prompts come in.
 *
 *   Go Deep:    highest total wins (tier points).
 *   Go Shallow: lowest total wins; a miss costs a 100-point penalty, so
 *               you have to name something real that everyone else would.
 */
import type { PartyVerdict } from "@/lib/party-judge";
import { ANSWER_MS, GRACE_MS, READ_MS } from "@/lib/round";
import type {
  PromptRef,
  VersusAnswer,
  VersusGoal,
  VersusRoomState,
  VersusSettings,
} from "./types";

export const SHALLOW_MISS_PENALTY = 100;
export const ROUND_OPTIONS = [3, 5, 7] as const;

/** Long enough to flip every answer one by one. */
export function revealMs(players: number): number {
  return Math.min(12_000, 4_000 + 1_000 * players);
}

export function roundEndsAt(
  state: Pick<VersusRoomState, "roundStartedAt">,
): number | null {
  return state.roundStartedAt === null
    ? null
    : state.roundStartedAt + READ_MS + ANSWER_MS;
}

export function createVersusRoom(
  hostId: string,
  hostName: string,
  settings: Partial<VersusSettings>,
  now: number,
): VersusRoomState {
  return {
    mode: "versus",
    hostId,
    players: [{ id: hostId, name: hostName, joinedAt: now }],
    settings: cleanSettings(settings),
    phase: "lobby",
    prompts: [],
    round: 0,
    roundStartedAt: null,
    revealUntil: null,
    answers: {},
    history: [],
    totals: {},
    seen: [],
  };
}

function cleanSettings(
  s: Partial<VersusSettings>,
  base?: VersusSettings,
): VersusSettings {
  const rounds = (ROUND_OPTIONS as readonly number[]).includes(s.rounds ?? 0)
    ? (s.rounds as VersusSettings["rounds"])
    : (base?.rounds ?? 5);
  const goal: VersusGoal =
    s.goal === "shallow" || s.goal === "deep" ? s.goal : (base?.goal ?? "deep");
  return { rounds, goal, packs: [...(s.packs ?? base?.packs ?? [])] };
}

export function updateVersusSettings(
  state: VersusRoomState,
  next: Partial<VersusSettings>,
): VersusRoomState {
  if (state.phase !== "lobby" && state.phase !== "finished") return state;
  return { ...state, settings: cleanSettings(next, state.settings) };
}

/** Start a game (or a rematch: same players, new prompts). */
export function startVersus(
  state: VersusRoomState,
  prompts: PromptRef[],
  now: number,
): VersusRoomState {
  return {
    ...state,
    phase: "answering",
    prompts,
    round: 0,
    roundStartedAt: now,
    revealUntil: null,
    answers: {},
    history: [],
    totals: Object.fromEntries(state.players.map((p) => [p.id, 0])),
    seen: [...state.seen, ...prompts.map((p) => p.slug)].slice(-400),
  };
}

/** What an answer is worth toward the goal. */
export function goalScore(
  goal: VersusGoal,
  points: number,
  matched: boolean,
): number {
  if (goal === "shallow") return matched ? points : SHALLOW_MISS_PENALTY;
  return points;
}

export type VersusAnswerResult =
  | { ok: true; state: VersusRoomState }
  | {
      ok: false;
      error: "not_answering" | "already_answered" | "too_late" | "reading";
    };

/** Lock in one player's answer for this round. One go each. */
export function answerVersus(
  state: VersusRoomState,
  playerId: string,
  input: string,
  verdict: PartyVerdict,
  now: number,
): VersusAnswerResult {
  if (state.phase !== "answering" || state.roundStartedAt === null)
    return { ok: false, error: "not_answering" };
  if (state.answers[playerId]) return { ok: false, error: "already_answered" };
  if (now < state.roundStartedAt + READ_MS)
    return { ok: false, error: "reading" };
  if (now > roundEndsAt(state)! + GRACE_MS)
    return { ok: false, error: "too_late" };
  const matched = verdict.result === "valid";
  const points = matched ? verdict.points : 0;
  const answer: VersusAnswer = {
    input: input.trim().slice(0, 80),
    answer: matched ? verdict.answer : null,
    answerId: matched ? verdict.answerId : null,
    tier: matched ? verdict.tier : null,
    points,
    score: goalScore(state.settings.goal, points, matched),
    at: now,
  };
  return {
    ok: true,
    state: { ...state, answers: { ...state.answers, [playerId]: answer } },
  };
}

const missFor = (state: VersusRoomState, now: number): VersusAnswer => ({
  input: "",
  answer: null,
  answerId: null,
  tier: null,
  points: 0,
  score: goalScore(state.settings.goal, 0, false),
  at: now,
});

export interface VersusTick {
  state: VersusRoomState;
  /** Set when this tick revealed a round: persist these answers. */
  revealed?: { round: number; answers: Record<string, VersusAnswer> };
}

/**
 * Let time pass: reveal once everyone's in or time (plus grace) is up;
 * after the reveal, the next round or the final scoreboard.
 */
export function tickVersus(state: VersusRoomState, now: number): VersusTick {
  if (state.phase === "answering" && state.roundStartedAt !== null) {
    const allIn = state.players.every((p) => state.answers[p.id]);
    if (allIn || now > roundEndsAt(state)! + GRACE_MS) {
      const answers = Object.fromEntries(
        state.players.map((p) => [
          p.id,
          state.answers[p.id] ?? missFor(state, now),
        ]),
      );
      const totals = { ...state.totals };
      for (const p of state.players)
        totals[p.id] = (totals[p.id] ?? 0) + answers[p.id].score;
      return {
        state: {
          ...state,
          phase: "reveal",
          answers,
          history: [...state.history, answers],
          totals,
          revealUntil: now + revealMs(state.players.length),
        },
        revealed: { round: state.round, answers },
      };
    }
  }
  if (
    state.phase === "reveal" &&
    state.revealUntil !== null &&
    now >= state.revealUntil
  ) {
    if (state.round + 1 >= state.prompts.length) {
      return { state: { ...state, phase: "finished", revealUntil: null } };
    }
    return {
      // The next round starts when the reveal was due to end, whoever asks first.
      state: {
        ...state,
        phase: "answering",
        round: state.round + 1,
        roundStartedAt: state.revealUntil,
        revealUntil: null,
        answers: {},
      },
    };
  }
  return { state };
}

/** Player ids from first to last place, with the winners (ties share a win). */
export function versusStandings(state: VersusRoomState): {
  order: string[];
  winners: string[];
} {
  const total = (id: string) => state.totals[id] ?? 0;
  const better =
    state.settings.goal === "shallow"
      ? (a: number, b: number) => a - b
      : (a: number, b: number) => b - a;
  const order = state.players
    .map((p, i) => ({ id: p.id, i }))
    .sort((a, b) => better(total(a.id), total(b.id)) || a.i - b.i)
    .map((x) => x.id);
  const best = order.length ? total(order[0]) : 0;
  return { order, winners: order.filter((id) => total(id) === best) };
}
