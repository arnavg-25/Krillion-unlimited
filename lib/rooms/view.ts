/**
 * What one player may see of a room. The server never sends the room
 * state itself: the party fuse, answers before the reveal and future
 * prompts stay on the server. Times go out as "ms left" so a phone with
 * a wrong clock still counts down right. Pure.
 */
import { maxLives, standings, swell } from "@/lib/party";
import { READ_MS } from "@/lib/round";
import type { TierKey } from "@/lib/tiers";
import type {
  PartyEvent,
  PartyRoomState,
  PartySaid,
  PartySettings,
  PromptRef,
  RoomState,
  VersusRoomState,
  VersusSettings,
} from "./types";
import { roundEndsAt, versusStandings } from "./versus-room";

export interface ViewPlayer {
  id: string;
  name: string;
}

interface BaseView {
  code: string;
  version: number;
  /** This viewer's id, or null when they haven't joined. */
  me: string | null;
  hostId: string;
  players: ViewPlayer[];
}

export interface PartyGamePlayer extends ViewPlayer {
  lives: number;
  meter: number;
  rarest: {
    answer: string;
    tier: TierKey;
    points: number;
    prompt: string;
  } | null;
  out: boolean;
}

export interface PartyView extends BaseView {
  mode: "party";
  settings: PartySettings;
  phase: PartyRoomState["phase"];
  prompt: PromptRef | null;
  promptSeq: number;
  /** Who holds the puffer now. */
  holder: string | null;
  game: { players: PartyGamePlayer[]; maxLives: number } | null;
  /** How swollen the puffer looks, 0..1, coarse so it can't time the fuse. */
  swell: number;
  said: PartySaid[];
  event: PartyEvent | null;
  /** Ms until the pop screen gives way. */
  popLeftMs: number | null;
  winner: string | null;
  /** Final places, first to last (finished only). */
  order: string[] | null;
}

export interface VersusRevealRow {
  id: string;
  input: string;
  answer: string | null;
  tier: TierKey | null;
  points: number;
  score: number;
}

export interface VersusView extends BaseView {
  mode: "versus";
  settings: VersusSettings;
  phase: VersusRoomState["phase"];
  round: number;
  rounds: number;
  prompt: PromptRef | null;
  /** Ms until answers open (reading), 0 once open. */
  readLeftMs: number;
  /** Ms left to answer (answering) or on the reveal. */
  leftMs: number | null;
  /** Who has locked in this round (not what). */
  answered: string[];
  /** What I locked in, before the reveal. */
  mine: string | null;
  /** This round's answers, on the reveal. */
  reveal: VersusRevealRow[] | null;
  totals: Record<string, number>;
  /** Final screen: every round with its prompt. */
  recap: { prompt: PromptRef; rows: VersusRevealRow[] }[] | null;
  standings: { order: string[]; winners: string[] } | null;
}

export type RoomView = PartyView | VersusView;

const SWELL_STEPS = 5;

function partyView(
  code: string,
  version: number,
  s: PartyRoomState,
  me: string | null,
  now: number,
): PartyView {
  const remaining =
    s.fuseEndsAt === null ? null : Math.max(0, s.fuseEndsAt - now);
  return {
    mode: "party",
    code,
    version,
    me,
    hostId: s.hostId,
    players: s.players.map((p) => ({ id: p.id, name: p.name })),
    settings: s.settings,
    phase: s.phase,
    prompt: s.prompt,
    promptSeq: s.promptSeq,
    holder:
      s.game && s.phase === "playing"
        ? (s.game.players[s.game.holder].id ?? null)
        : null,
    game: s.game
      ? {
          maxLives: maxLives(s.game),
          players: s.game.players.map((p) => ({
            id: p.id!,
            name: p.name,
            lives: p.lives,
            meter: p.meter,
            rarest: p.rarest,
            out: p.lives <= 0,
          })),
        }
      : null,
    swell:
      remaining === null
        ? 0
        : Math.round(swell(remaining) * SWELL_STEPS) / SWELL_STEPS,
    said: s.said,
    event: s.event,
    popLeftMs: s.poppedUntil === null ? null : Math.max(0, s.poppedUntil - now),
    winner: s.winner,
    order:
      s.phase === "finished" && s.game
        ? standings(s.game).map((i) => s.game!.players[i].id!)
        : null,
  };
}

const row = (
  id: string,
  a: VersusRoomState["answers"][string],
): VersusRevealRow => ({
  id,
  input: a.input,
  answer: a.answer,
  tier: a.tier,
  points: a.points,
  score: a.score,
});

function versusView(
  code: string,
  version: number,
  s: VersusRoomState,
  me: string | null,
  now: number,
): VersusView {
  const revealed = s.phase === "reveal" || s.phase === "finished";
  const ends = roundEndsAt(s);
  const sortRows = (rows: VersusRevealRow[]) =>
    rows.sort((a, b) =>
      s.settings.goal === "shallow" ? a.score - b.score : b.score - a.score,
    );
  return {
    mode: "versus",
    code,
    version,
    me,
    hostId: s.hostId,
    players: s.players.map((p) => ({ id: p.id, name: p.name })),
    settings: s.settings,
    phase: s.phase,
    round: s.round,
    rounds: s.prompts.length || s.settings.rounds,
    prompt: s.phase === "lobby" ? null : (s.prompts[s.round] ?? null),
    readLeftMs:
      s.phase === "answering" && s.roundStartedAt !== null
        ? Math.max(0, s.roundStartedAt + READ_MS - now)
        : 0,
    leftMs:
      s.phase === "answering" && ends !== null
        ? Math.max(0, ends - now)
        : s.phase === "reveal" && s.revealUntil !== null
          ? Math.max(0, s.revealUntil - now)
          : null,
    answered:
      s.phase === "answering"
        ? s.players.filter((p) => s.answers[p.id]).map((p) => p.id)
        : [],
    mine:
      s.phase === "answering" && me && s.answers[me]
        ? s.answers[me].input
        : null,
    reveal:
      s.phase === "reveal"
        ? sortRows(Object.entries(s.answers).map(([id, a]) => row(id, a)))
        : null,
    totals: s.totals,
    recap:
      s.phase === "finished"
        ? s.history.map((answers, i) => ({
            prompt: s.prompts[i],
            rows: sortRows(
              Object.entries(answers).map(([id, a]) => row(id, a)),
            ),
          }))
        : null,
    standings: revealed && s.phase === "finished" ? versusStandings(s) : null,
  };
}

export function viewFor(
  code: string,
  version: number,
  state: RoomState,
  me: string | null,
  now: number,
): RoomView {
  const viewer = me && state.players.some((p) => p.id === me) ? me : null;
  return state.mode === "party"
    ? partyView(code, version, state, viewer, now)
    : versusView(code, version, state, viewer, now);
}
