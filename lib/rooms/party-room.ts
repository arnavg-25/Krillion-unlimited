/**
 * Puffer Party online (SPEC.md §5, rooms): each player on their own
 * device, the puffer passing in join order. Pure: the clock, the prompt
 * and randomness come in. The fuse lives here, on the server, and no
 * client ever sees when it ends.
 */
import {
  DEFAULT_LIVES,
  carriedFuse,
  clampLives,
  passPuffer,
  popPuffer,
  randomFuse,
  type PartyState,
} from "@/lib/party";
import type { PartyVerdict } from "@/lib/party-judge";
import type { PartyRoomState, PartySettings, PromptRef } from "./types";

/** How long everyone sees the pop before the next prompt lands. */
export const POP_MS = 3_500;

export function createPartyRoom(
  hostId: string,
  hostName: string,
  settings: Partial<PartySettings>,
  now: number,
): PartyRoomState {
  return {
    mode: "party",
    hostId,
    players: [{ id: hostId, name: hostName, joinedAt: now }],
    settings: {
      lives: clampLives(settings.lives ?? DEFAULT_LIVES),
      packs: [...(settings.packs ?? [])],
    },
    phase: "lobby",
    game: null,
    prompt: null,
    fuseEndsAt: null,
    said: [],
    poppedUntil: null,
    winner: null,
    seen: [],
    lastPack: null,
    event: null,
    promptSeq: 0,
  };
}

export function updatePartySettings(
  state: PartyRoomState,
  next: Partial<PartySettings>,
): PartyRoomState {
  if (state.phase !== "lobby" && state.phase !== "finished") return state;
  return {
    ...state,
    settings: {
      lives:
        next.lives === undefined
          ? state.settings.lives
          : clampLives(next.lives),
      packs: next.packs === undefined ? state.settings.packs : [...next.packs],
    },
  };
}

function withPrompt(
  state: PartyRoomState,
  prompt: PromptRef,
  now: number,
  random: () => number,
): PartyRoomState {
  return {
    ...state,
    phase: "playing",
    prompt,
    fuseEndsAt: now + randomFuse(random),
    said: [],
    poppedUntil: null,
    seen: [...state.seen.filter((s) => s !== prompt.slug), prompt.slug].slice(
      -400,
    ),
    lastPack: prompt.pack,
    promptSeq: state.promptSeq + 1,
  };
}

/** Deal everyone in (in join order) and light the first fuse. Also used for a rematch. */
export function startParty(
  state: PartyRoomState,
  prompt: PromptRef,
  now: number,
  random: () => number,
): PartyRoomState {
  const game: PartyState = {
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      lives: state.settings.lives,
      meter: 0,
      rarest: null,
    })),
    startLives: state.settings.lives,
    holder: 0,
  };
  return withPrompt(
    { ...state, game, winner: null, event: null },
    prompt,
    now,
    random,
  );
}

/** The pop screen is over and someone's still in: a new prompt is due. */
export function partyNeedsPrompt(state: PartyRoomState, now: number): boolean {
  return (
    state.phase === "popped" &&
    state.poppedUntil !== null &&
    now >= state.poppedUntil
  );
}

/**
 * Let time pass. A burnt-out fuse pops on the holder (or ends the game);
 * after the pop screen, `nextPrompt` starts the next one.
 */
export function tickParty(
  state: PartyRoomState,
  now: number,
  nextPrompt: PromptRef | null,
  random: () => number,
): PartyRoomState {
  if (
    state.phase === "playing" &&
    state.game &&
    state.fuseEndsAt !== null &&
    now >= state.fuseEndsAt
  ) {
    const r = popPuffer(state.game);
    const popped = state.game.players[r.popped];
    const event = {
      seq: (state.event?.seq ?? 0) + 1,
      kind: "pop" as const,
      popped: popped.id!,
      out: r.out,
    };
    if (r.winner !== null) {
      return {
        ...state,
        game: r.state,
        phase: "finished",
        fuseEndsAt: null,
        winner: r.state.players[r.winner].id!,
        event,
      };
    }
    return {
      ...state,
      game: r.state,
      phase: "popped",
      fuseEndsAt: null,
      poppedUntil: now + POP_MS,
      event,
    };
  }
  if (partyNeedsPrompt(state, now) && nextPrompt)
    return withPrompt(state, nextPrompt, now, random);
  return state;
}

export type PartyAnswerResult =
  | { ok: true; state: PartyRoomState }
  | { ok: false; error: "not_playing" | "not_your_turn" };

/** The holder's answer, judged by the server. A valid one passes the puffer; anything else keeps it. */
export function answerParty(
  state: PartyRoomState,
  playerId: string,
  verdict: PartyVerdict,
  now: number,
): PartyAnswerResult {
  if (
    state.phase !== "playing" ||
    !state.game ||
    state.fuseEndsAt === null ||
    now >= state.fuseEndsAt
  ) {
    return { ok: false, error: "not_playing" };
  }
  const holder = state.game.players[state.game.holder];
  if (holder.id !== playerId) return { ok: false, error: "not_your_turn" };
  const seq = (state.event?.seq ?? 0) + 1;

  if (verdict.result !== "valid") {
    return {
      ok: true,
      state: {
        ...state,
        event: {
          seq,
          kind: "nope",
          by: playerId,
          reason: verdict.result === "repeat" ? "repeat" : verdict.reason,
          ...(verdict.result === "repeat" ? { answer: verdict.answer } : {}),
        },
      },
    };
  }

  const r = passPuffer(state.game, {
    answer: verdict.answer,
    tier: verdict.tier,
    points: verdict.points,
    prompt: state.prompt?.text ?? "",
  });
  const next = r.state.players[r.state.holder];
  return {
    ok: true,
    state: {
      ...state,
      game: r.state,
      fuseEndsAt: now + carriedFuse(state.fuseEndsAt - now),
      said: [
        ...state.said,
        { answerId: verdict.answerId, answer: verdict.answer, by: playerId },
      ],
      event: {
        seq,
        kind: "pass",
        by: playerId,
        next: next.id!,
        answer: verdict.answer,
        tier: verdict.tier,
        points: verdict.points,
        lifeGained: r.lifeGained,
      },
    },
  };
}
