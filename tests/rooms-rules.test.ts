import { describe, expect, it } from "vitest";
import type { PartyVerdict } from "@/lib/party-judge";
import { ANSWER_MS, GRACE_MS, READ_MS } from "@/lib/round";
import { codeFromBytes, normalizeCode } from "@/lib/rooms/code";
import {
  answerParty,
  createPartyRoom,
  startParty,
  tickParty,
  POP_MS,
} from "@/lib/rooms/party-room";
import { cleanDisplayName, joinRoom, leaveLobby } from "@/lib/rooms/roster";
import type {
  PartyRoomState,
  PromptRef,
  VersusRoomState,
} from "@/lib/rooms/types";
import {
  answerVersus,
  createVersusRoom,
  goalScore,
  startVersus,
  tickVersus,
  versusStandings,
  SHALLOW_MISS_PENALTY,
} from "@/lib/rooms/versus-room";
import { viewFor } from "@/lib/rooms/view";

const prompt = (n: number): PromptRef => ({
  slug: `p${n}`,
  text: `Prompt ${n}`,
  pack: "food",
  packName: "Food",
});
const valid = (id: number, points = 30): PartyVerdict => ({
  result: "valid",
  answerId: id,
  answer: `A${id}`,
  tier: "shoal",
  points,
});
const miss: PartyVerdict = { result: "invalid", reason: "no_match" };
const half = () => 0.5;

function partyOf(names: string[], lives = 3): PartyRoomState {
  let s = createPartyRoom("u0", names[0], { lives }, 0) as PartyRoomState;
  names.slice(1).forEach((n, i) => {
    const r = joinRoom(s, `u${i + 1}`, n, 0);
    if (!r.ok) throw new Error(r.error);
    s = r.state as PartyRoomState;
  });
  return s;
}

describe("room codes", () => {
  it("only uses unambiguous characters", () => {
    expect(codeFromBytes(new Uint8Array([0, 8, 14, 31, 255]))).toBe("AJQ99");
    expect(normalizeCode(" ab2cd ")).toBe("AB2CD");
    expect(normalizeCode("AB0CD")).toBeNull();
    expect(normalizeCode("ABCD")).toBeNull();
  });
});

describe("roster", () => {
  it("cleans names and refuses blanks", () => {
    expect(cleanDisplayName("  Ar​nav   G  ")).toBe("Arnav G");
    expect(cleanDisplayName("‮\u0000 ")).toBe("");
    expect(cleanDisplayName("x".repeat(40))).toHaveLength(16);
  });

  it("joins, refuses clashes, welcomes back, and fills up", () => {
    const s = partyOf(["Ana", "Bo"]);
    expect(joinRoom(s, "u9", "ana", 0)).toEqual({
      ok: false,
      error: "name_taken",
    });
    expect(joinRoom(s, "u1", "Whatever", 0)).toMatchObject({
      ok: true,
      rejoined: true,
    });
    const full = partyOf(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]);
    expect(joinRoom(full, "zz", "k", 0)).toEqual({
      ok: false,
      error: "room_full",
    });
  });

  it("only joins in the lobby, and hands over host on leaving", () => {
    const s = partyOf(["Ana", "Bo", "Cy"]);
    expect(leaveLobby(s, "u0")).toMatchObject({
      hostId: "u1",
      players: [{ id: "u1" }, { id: "u2" }],
    });
    const playing = startParty(s, prompt(1), 0, half);
    expect(joinRoom(playing, "u7", "Late", 0)).toEqual({
      ok: false,
      error: "in_progress",
    });
  });
});

describe("party room", () => {
  it("passes in join order and only the holder can answer", () => {
    const s = startParty(partyOf(["Ana", "Bo", "Cy"]), prompt(1), 0, half);
    expect(answerParty(s, "u1", valid(1), 100)).toEqual({
      ok: false,
      error: "not_your_turn",
    });
    const r = answerParty(s, "u0", valid(1), 100);
    if (!r.ok) throw new Error();
    expect(r.state.game!.holder).toBe(1);
    expect(r.state.event).toMatchObject({ kind: "pass", by: "u0", next: "u1" });
    expect(r.state.said).toEqual([{ answerId: 1, answer: "A1", by: "u0" }]);
  });

  it("a wrong answer keeps the puffer and the fuse", () => {
    const s = startParty(partyOf(["Ana", "Bo"]), prompt(1), 0, half);
    const r = answerParty(s, "u0", miss, 100);
    if (!r.ok) throw new Error();
    expect(r.state.game!.holder).toBe(0);
    expect(r.state.fuseEndsAt).toBe(s.fuseEndsAt);
    expect(r.state.event).toMatchObject({ kind: "nope", reason: "no_match" });
  });

  it("pops on the holder when the fuse runs out, then deals a new prompt", () => {
    const s = startParty(partyOf(["Ana", "Bo"]), prompt(1), 0, half);
    expect(tickParty(s, s.fuseEndsAt! - 1, null, half)).toBe(s);
    const popped = tickParty(s, s.fuseEndsAt!, null, half);
    expect(popped.phase).toBe("popped");
    expect(popped.game!.players[0].lives).toBe(2);
    expect(popped.event).toMatchObject({
      kind: "pop",
      popped: "u0",
      out: false,
    });
    expect(answerParty(popped, "u0", valid(1), s.fuseEndsAt! + 1)).toEqual({
      ok: false,
      error: "not_playing",
    });
    const later = popped.poppedUntil!;
    expect(tickParty(popped, later - 1, prompt(2), half)).toBe(popped);
    const next = tickParty(popped, later, prompt(2), half);
    expect(next).toMatchObject({
      phase: "playing",
      prompt: { slug: "p2" },
      said: [],
      promptSeq: 2,
    });
    expect(later - s.fuseEndsAt!).toBe(POP_MS);
  });

  it("the last one floating wins", () => {
    const s = startParty(partyOf(["Ana", "Bo"], 1), prompt(1), 0, half);
    const end = tickParty(s, s.fuseEndsAt!, null, half);
    expect(end).toMatchObject({ phase: "finished", winner: "u1" });
  });

  it("never shows the fuse, only a coarse swell", () => {
    const s = startParty(partyOf(["Ana", "Bo"]), prompt(1), 0, half);
    const v = viewFor("ABCDE", 3, s, "u1", 0);
    expect(JSON.stringify(v)).not.toContain(String(s.fuseEndsAt));
    expect(v).toMatchObject({
      mode: "party",
      holder: "u0",
      me: "u1",
      swell: 0,
    });
    const late = viewFor("ABCDE", 3, s, "u1", s.fuseEndsAt! - 1000);
    if (late.mode !== "party") throw new Error();
    expect(late.swell * 5).toBe(Math.round(late.swell * 5));
    expect(late.swell).toBeGreaterThan(0.5);
    expect(viewFor("ABCDE", 3, s, "stranger", 0).me).toBeNull();
  });
});

function versusOf(
  names: string[],
  goal: "deep" | "shallow" = "deep",
): VersusRoomState {
  let s = createVersusRoom(
    "u0",
    names[0],
    { goal, rounds: 3 },
    0,
  ) as VersusRoomState;
  names.slice(1).forEach((n, i) => {
    const r = joinRoom(s, `u${i + 1}`, n, 0);
    if (!r.ok) throw new Error(r.error);
    s = r.state as VersusRoomState;
  });
  return s;
}

describe("versus room", () => {
  const open = READ_MS + 10;

  it("cleans settings", () => {
    expect(
      createVersusRoom("u", "A", { rounds: 4 as 3, goal: "x" as "deep" }, 0)
        .settings,
    ).toEqual({
      rounds: 5,
      goal: "deep",
      packs: [],
    });
  });

  it("takes one answer each, after the read window, before time's up", () => {
    const s = startVersus(versusOf(["Ana", "Bo"]), [prompt(1), prompt(2)], 0);
    expect(answerVersus(s, "u0", "x", valid(1), 100)).toEqual({
      ok: false,
      error: "reading",
    });
    const r = answerVersus(s, "u0", "spaghetti", valid(1, 10), open);
    if (!r.ok) throw new Error();
    expect(answerVersus(r.state, "u0", "again", valid(2), open)).toEqual({
      ok: false,
      error: "already_answered",
    });
    expect(
      answerVersus(s, "u1", "x", valid(1), READ_MS + ANSWER_MS + GRACE_MS + 1),
    ).toEqual({
      ok: false,
      error: "too_late",
    });
  });

  it("hides answers until the reveal, then reveals all at once", () => {
    const s = startVersus(versusOf(["Ana", "Bo"]), [prompt(1), prompt(2)], 0);
    const a = answerVersus(s, "u0", "orecchiette", valid(2, 60), open);
    if (!a.ok) throw new Error();
    const v = viewFor("ABCDE", 1, a.state, "u1", open);
    expect(JSON.stringify(v)).not.toContain("orecchiette");
    expect(v).toMatchObject({ answered: ["u0"], mine: null, reveal: null });
    expect(viewFor("ABCDE", 1, a.state, "u0", open)).toMatchObject({
      mine: "orecchiette",
    });
    expect(JSON.stringify(v)).not.toContain("Prompt 2");

    const b = answerVersus(a.state, "u1", "spaghetti", valid(1, 10), open);
    if (!b.ok) throw new Error();
    const t = tickVersus(b.state, open);
    expect(t.state.phase).toBe("reveal");
    expect(t.revealed?.round).toBe(0);
    expect(t.state.totals).toEqual({ u0: 60, u1: 10 });
    const rv = viewFor("ABCDE", 2, t.state, "u1", open);
    if (rv.mode !== "versus") throw new Error();
    expect(rv.reveal!.map((r) => r.id)).toEqual(["u0", "u1"]);
  });

  it("times out silent players as a miss and moves through rounds to the end", () => {
    let s = startVersus(versusOf(["Ana", "Bo"]), [prompt(1), prompt(2)], 0);
    const deadline = READ_MS + ANSWER_MS + GRACE_MS;
    expect(tickVersus(s, deadline).state).toBe(s);
    let t = tickVersus(s, deadline + 1);
    expect(t.state.answers.u0).toMatchObject({ answer: null, score: 0 });
    s = t.state;
    t = tickVersus(s, s.revealUntil!);
    expect(t.state).toMatchObject({
      phase: "answering",
      round: 1,
      answers: {},
    });
    s = tickVersus(t.state, t.state.roundStartedAt! + deadline + 1).state;
    expect(tickVersus(s, s.revealUntil!).state.phase).toBe("finished");
  });

  it("Go Shallow: lowest wins and a miss costs 100", () => {
    expect(goalScore("shallow", 10, true)).toBe(10);
    expect(goalScore("shallow", 0, false)).toBe(SHALLOW_MISS_PENALTY);
    expect(goalScore("deep", 0, false)).toBe(0);
    const s = {
      ...versusOf(["Ana", "Bo", "Cy"], "shallow"),
      totals: { u0: 40, u1: 20, u2: 20 },
    };
    expect(versusStandings(s)).toEqual({
      order: ["u1", "u2", "u0"],
      winners: ["u1", "u2"],
    });
    const deep = { ...versusOf(["Ana", "Bo"]), totals: { u0: 40, u1: 20 } };
    expect(versusStandings(deep).winners).toEqual(["u0"]);
  });
});
