/**
 * Online rooms (SPEC.md §5): Puffer Party and Versus, each player on their
 * own device. The whole game state lives on the server (room_state); the
 * client only ever sees a per-player view (lib/rooms/view.ts).
 */
import type { PartyState } from "@/lib/party";
import type { TierKey } from "@/lib/tiers";

export type RoomMode = "party" | "versus";

export const ROOM_CAPACITY: Record<RoomMode, number> = { party: 10, versus: 8 };
export const MIN_ROOM_PLAYERS = 2;
export const MAX_DISPLAY_NAME = 16;

export interface PromptRef {
  slug: string;
  text: string;
  pack: string;
  packName: string;
}

export interface RoomPlayer {
  id: string;
  name: string;
  joinedAt: number;
}

// ------------------------------------------------------------ Puffer Party

export interface PartySettings {
  lives: number;
  /** Categories; empty = everything, mixed. */
  packs: string[];
}

export interface PartySaid {
  answerId: number;
  answer: string;
  /** Player id */
  by: string;
}

/** The last thing that happened, for everyone's flash line. `seq` changes each time. */
export type PartyEvent =
  | {
      seq: number;
      kind: "pass";
      by: string;
      next: string;
      answer: string;
      tier: TierKey;
      points: number;
      lifeGained: boolean;
    }
  | {
      seq: number;
      kind: "nope";
      by: string;
      reason: "repeat" | "no_match" | "ambiguous" | "empty";
      answer?: string;
    }
  | { seq: number; kind: "pop"; popped: string; out: boolean };

export interface PartyRoomState {
  mode: "party";
  hostId: string;
  players: RoomPlayer[];
  settings: PartySettings;
  phase: "lobby" | "playing" | "popped" | "finished";
  /** Lives, meters, holder: lib/party.ts, players carry their room id. */
  game: PartyState | null;
  prompt: PromptRef | null;
  /** Server clock, hidden from every client. */
  fuseEndsAt: number | null;
  said: PartySaid[];
  /** When the pop screen gives way to the next prompt. */
  poppedUntil: number | null;
  winner: string | null;
  seen: string[];
  lastPack: string | null;
  event: PartyEvent | null;
  /** Bumped per prompt. */
  promptSeq: number;
}

// ------------------------------------------------------------------ Versus

export type VersusGoal = "deep" | "shallow";

export interface VersusSettings {
  rounds: 3 | 5 | 7;
  goal: VersusGoal;
  packs: string[];
}

export interface VersusAnswer {
  input: string;
  answer: string | null;
  answerId: number | null;
  tier: TierKey | null;
  /** Tier points (0 for a miss). */
  points: number;
  /** What counts toward the goal: points (Go Deep) or points / 100 penalty for a miss (Go Shallow). */
  score: number;
  at: number;
}

export interface VersusRoomState {
  mode: "versus";
  hostId: string;
  players: RoomPlayer[];
  settings: VersusSettings;
  phase: "lobby" | "answering" | "reveal" | "finished";
  prompts: PromptRef[];
  round: number;
  roundStartedAt: number | null;
  revealUntil: number | null;
  /** This round's answers, hidden from others until the reveal. */
  answers: Record<string, VersusAnswer>;
  /** Every revealed round. */
  history: Record<string, VersusAnswer>[];
  totals: Record<string, number>;
  /** Slugs used by earlier games in this room, so a rematch brings new prompts. */
  seen: string[];
}

export type RoomState = PartyRoomState | VersusRoomState;
