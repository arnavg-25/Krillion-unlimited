/**
 * Room actions, shared by every /api/rooms route. Everything the game
 * decides happens here, on the server: who's in, whose turn, the fuse,
 * the judge, the score. Storage, the bank, the clock and randomness are
 * injected so the whole flow runs in Vitest against the memory store.
 *
 * Time moves lazily: any read or write first "advances" the room (pops a
 * burnt fuse, reveals a finished round, deals the next prompt), then
 * saves with compare-and-set so two requests can't both advance it.
 */
import type { Bank, PromptCard } from "@/lib/bank/types";
import { inPacks, pickNext, pickSet } from "@/lib/mix";
import { judgePartyAnswer } from "@/lib/party-judge";
import { generateCode } from "./code";
import {
  answerParty,
  createPartyRoom,
  partyNeedsPrompt,
  startParty,
  tickParty,
  updatePartySettings,
} from "./party-room";
import { isMember, joinRoom, leaveLobby, cleanDisplayName } from "./roster";
import type { RoomStore, SaveEffects } from "./store";
import {
  MIN_ROOM_PLAYERS,
  type PartyRoomState,
  type PartySettings,
  type PromptRef,
  type RoomMode,
  type RoomState,
  type VersusRoomState,
  type VersusSettings,
} from "./types";
import {
  answerVersus,
  createVersusRoom,
  startVersus,
  tickVersus,
  updateVersusSettings,
} from "./versus-room";
import { viewFor, type RoomView } from "./view";

export interface RoomDeps {
  store: RoomStore;
  bank: Pick<Bank, "listPrompts" | "getAnswers" | "getStats">;
  now: () => number;
  random: () => number;
  /** Tell everyone in the room something changed (Realtime ping). */
  notify?: (code: string, version: number) => void | Promise<void>;
  newCode?: () => string;
}

export type RoomError =
  | "not_found"
  | "not_member"
  | "not_host"
  | "bad_name"
  | "name_taken"
  | "room_full"
  | "in_progress"
  | "too_few"
  | "not_lobby"
  | "not_playing"
  | "not_your_turn"
  | "stale"
  | "already_answered"
  | "too_late"
  | "reading"
  | "empty_pack"
  | "busy"
  | "not_an_answer";

export const ERROR_STATUS: Record<RoomError, number> = {
  not_found: 404,
  not_member: 403,
  not_host: 403,
  bad_name: 400,
  name_taken: 409,
  room_full: 409,
  in_progress: 409,
  too_few: 409,
  not_lobby: 409,
  not_playing: 409,
  not_your_turn: 409,
  stale: 409,
  already_answered: 409,
  too_late: 409,
  reading: 409,
  empty_pack: 404,
  busy: 503,
  not_an_answer: 422,
};

export type RoomResult<T = object> =
  ({ ok: true; view: RoomView } & T) | { ok: false; error: RoomError };

const toRef = (c: PromptCard): PromptRef => ({
  slug: c.slug,
  text: c.text,
  pack: c.pack,
  packName: c.packName,
});

const statusOf = (s: RoomState): "lobby" | "playing" | "finished" =>
  s.phase === "lobby"
    ? "lobby"
    : s.phase === "finished"
      ? "finished"
      : "playing";

async function pool(deps: RoomDeps, packs: string[]) {
  return inPacks(await deps.bank.listPrompts(), packs);
}

async function nextPartyPrompt(
  deps: RoomDeps,
  s: PartyRoomState,
): Promise<PromptRef | null> {
  const next = pickNext(
    await pool(deps, s.settings.packs),
    { seen: s.seen, lastPack: s.lastPack },
    deps.random,
  );
  return next ? toRef(next.prompt) : null;
}

/** Let the clock catch up with the room. */
async function advance(
  deps: RoomDeps,
  state: RoomState,
  now: number,
): Promise<{ state: RoomState; effects: SaveEffects }> {
  const effects: SaveEffects = {};
  let s = state;
  for (let i = 0; i < 4; i++) {
    let next: RoomState;
    if (s.mode === "party") {
      const prompt = partyNeedsPrompt(s, now)
        ? await nextPartyPrompt(deps, s)
        : null;
      next = tickParty(s, now, prompt, deps.random);
    } else {
      const t = tickVersus(s, now);
      next = t.state;
      if (t.revealed) effects.revealed = t.revealed;
    }
    if (next === s) break;
    s = next;
  }
  if (statusOf(s) !== statusOf(state)) effects.status = statusOf(s);
  return { state: s, effects };
}

type Step = { error: RoomError } | { state: RoomState; effects?: SaveEffects };

/** Read, advance, apply, compare-and-set; retry when another request got there first. */
async function mutate(
  deps: RoomDeps,
  code: string,
  me: string | null,
  apply: (state: RoomState, now: number) => Step | Promise<Step>,
): Promise<RoomResult> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const room = await deps.store.get(code);
    if (!room) return { ok: false, error: "not_found" };
    const now = deps.now();
    const adv = await advance(deps, room.state, now);
    const step = await apply(adv.state, now);
    if ("error" in step) {
      // Still save the advance (a pop or a reveal) so nobody waits on it.
      if (adv.state !== room.state)
        await save(deps, code, adv.state, room.version, adv.effects);
      return { ok: false, error: step.error };
    }
    const effects: SaveEffects = { ...adv.effects, ...step.effects };
    if (statusOf(step.state) !== statusOf(room.state))
      effects.status = statusOf(step.state);
    if (step.state === room.state)
      return {
        ok: true,
        view: viewFor(code, room.version, room.state, me, now),
      };
    const version = await save(deps, code, step.state, room.version, effects);
    if (version !== null)
      return { ok: true, view: viewFor(code, version, step.state, me, now) };
  }
  return { ok: false, error: "busy" };
}

async function save(
  deps: RoomDeps,
  code: string,
  state: RoomState,
  version: number,
  effects: SaveEffects,
) {
  const v = await deps.store.save(code, state, version, effects);
  if (v !== null) await deps.notify?.(code, v);
  return v;
}

// ------------------------------------------------------------------ actions

export async function createRoom(
  deps: RoomDeps,
  opts: {
    mode: RoomMode;
    hostId: string;
    name: string;
    settings?: Partial<PartySettings & VersusSettings>;
  },
): Promise<
  { ok: true; code: string; view: RoomView } | { ok: false; error: RoomError }
> {
  const name = cleanDisplayName(opts.name);
  if (!name) return { ok: false, error: "bad_name" };
  const now = deps.now();
  const state: RoomState =
    opts.mode === "party"
      ? createPartyRoom(opts.hostId, name, opts.settings ?? {}, now)
      : createVersusRoom(opts.hostId, name, opts.settings ?? {}, now);
  for (let i = 0; i < 8; i++) {
    const code = (deps.newCode ?? generateCode)();
    if (await deps.store.create(code, state)) {
      return {
        ok: true,
        code,
        view: viewFor(code, 0, state, opts.hostId, now),
      };
    }
  }
  return { ok: false, error: "busy" };
}

/** The room as this player sees it, after letting time pass. */
export async function getRoomView(
  deps: RoomDeps,
  code: string,
  me: string | null,
): Promise<RoomResult> {
  const room = await deps.store.get(code);
  if (!room) return { ok: false, error: "not_found" };
  const now = deps.now();
  const adv = await advance(deps, room.state, now);
  if (adv.state === room.state)
    return { ok: true, view: viewFor(code, room.version, room.state, me, now) };
  const v = await save(deps, code, adv.state, room.version, adv.effects);
  if (v !== null)
    return { ok: true, view: viewFor(code, v, adv.state, me, now) };
  // Someone else advanced it first: show theirs.
  const fresh = await deps.store.get(code);
  if (!fresh) return { ok: false, error: "not_found" };
  return { ok: true, view: viewFor(code, fresh.version, fresh.state, me, now) };
}

export function joinRoomAs(
  deps: RoomDeps,
  code: string,
  me: string,
  name: string,
) {
  return mutate(deps, code, me, (s, now) => {
    const r = joinRoom(s, me, name, now);
    if (!r.ok) return { error: r.error };
    return r.rejoined
      ? { state: s }
      : { state: r.state, effects: { players: r.state.players } };
  });
}

export function leaveRoom(deps: RoomDeps, code: string, me: string) {
  return mutate(deps, code, null, (s) => {
    if (!isMember(s, me)) return { state: s };
    if (s.phase !== "lobby") return { error: "in_progress" };
    const next = leaveLobby(s, me);
    return { state: next, effects: { players: next.players } };
  });
}

export function updateSettings(
  deps: RoomDeps,
  code: string,
  me: string,
  settings: Partial<PartySettings & VersusSettings>,
) {
  return mutate(deps, code, me, (s) => {
    if (s.hostId !== me)
      return { error: isMember(s, me) ? "not_host" : "not_member" };
    if (s.phase !== "lobby") return { error: "not_lobby" };
    return {
      state:
        s.mode === "party"
          ? updatePartySettings(s, settings)
          : updateVersusSettings(s, settings),
    };
  });
}

/** Host only, from the lobby. */
export function startRoom(deps: RoomDeps, code: string, me: string) {
  return mutate(deps, code, me, async (s, now): Promise<Step> => {
    if (s.hostId !== me)
      return { error: isMember(s, me) ? "not_host" : "not_member" };
    if (s.phase !== "lobby") return { error: "not_lobby" };
    if (s.players.length < MIN_ROOM_PLAYERS) return { error: "too_few" };
    if (s.mode === "party") {
      const prompt = await nextPartyPrompt(deps, s);
      if (!prompt) return { error: "empty_pack" };
      return { state: startParty(s, prompt, now, deps.random) };
    }
    const prompts = pickSet(
      await pool(deps, s.settings.packs),
      s.settings.rounds,
      { exclude: s.seen },
      deps.random,
    );
    if (prompts.length === 0) return { error: "empty_pack" };
    return { state: startVersus(s, prompts.map(toRef), now) };
  });
}

/** After a game: everyone back to the lobby for another (same crew, fresh prompts). */
export function backToLobby(deps: RoomDeps, code: string, me: string) {
  return mutate(deps, code, me, (s) => {
    if (s.hostId !== me)
      return { error: isMember(s, me) ? "not_host" : "not_member" };
    if (s.phase !== "finished") return { error: "in_progress" };
    if (s.mode === "party") {
      const next: PartyRoomState = {
        ...s,
        phase: "lobby",
        game: null,
        prompt: null,
        fuseEndsAt: null,
        said: [],
        poppedUntil: null,
        winner: null,
        event: null,
      };
      return { state: next };
    }
    const next: VersusRoomState = {
      ...s,
      phase: "lobby",
      prompts: [],
      round: 0,
      roundStartedAt: null,
      revealUntil: null,
      answers: {},
      history: [],
      totals: {},
    };
    return { state: next };
  });
}

/**
 * One answer. `at` pins it to the prompt (party: promptSeq) or round
 * (versus) the player was looking at, so a late tap can't land on the
 * next one.
 */
export async function answerRoom(
  deps: RoomDeps,
  code: string,
  me: string,
  input: string,
  at: number,
) {
  const room = await deps.store.get(code);
  if (!room) return { ok: false, error: "not_found" } as const;
  if (!isMember(room.state, me))
    return { ok: false, error: "not_member" } as const;
  const s = room.state;
  const slug = s.mode === "party" ? s.prompt?.slug : s.prompts[at]?.slug;
  if (!slug) return { ok: false, error: "stale" } as const;
  const [answers, stats] = await Promise.all([
    deps.bank.getAnswers(slug),
    deps.bank.getStats(slug),
  ]);
  if (!answers) return { ok: false, error: "stale" } as const;

  return mutate(deps, code, me, (cur, now): Step => {
    if (cur.mode === "party") {
      if (cur.promptSeq !== at || cur.prompt?.slug !== slug)
        return { error: "stale" };
      const verdict = judgePartyAnswer({
        answers,
        stats,
        input,
        used: cur.said.map((x) => x.answerId),
      });
      const r = answerParty(cur, me, verdict, now);
      return r.ok ? { state: r.state } : { error: r.error };
    }
    if (cur.round !== at || cur.prompts[at]?.slug !== slug)
      return { error: "stale" };
    const verdict = judgePartyAnswer({ answers, stats, input, used: [] });
    // Off the chart (or blank) doesn't lock in: keep trying until time's up.
    if (verdict.result !== "valid") return { error: "not_an_answer" };
    const r = answerVersus(cur, me, input, verdict, now);
    if (!r.ok)
      return { error: r.error === "not_answering" ? "not_playing" : r.error };
    // Last one in: reveal straight away rather than on the next poll.
    const t = tickVersus(r.state, now);
    return {
      state: t.state,
      effects: t.revealed ? { revealed: t.revealed } : undefined,
    };
  });
}
