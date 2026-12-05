import { describe, expect, it } from "vitest";
import { READ_MS } from "@/lib/round";
import {
  answerRoom,
  backToLobby,
  createRoom,
  getRoomView,
  joinRoomAs,
  leaveRoom,
  startRoom,
  updateSettings,
} from "@/lib/rooms/service";
import type { PartyRoomState } from "@/lib/rooms/types";
import { testDeps } from "./rooms-fixtures";

async function partyRoom(names = ["Ana", "Bo", "Cy"]) {
  const t = testDeps();
  const made = await createRoom(t.deps, {
    mode: "party",
    hostId: "u0",
    name: names[0],
    settings: { lives: 1 },
  });
  if (!made.ok) throw new Error(made.error);
  for (const [i, n] of names.slice(1).entries()) {
    const j = await joinRoomAs(t.deps, made.code, `u${i + 1}`, n);
    if (!j.ok) throw new Error(j.error);
  }
  return { ...t, code: made.code };
}

describe("rooms service", () => {
  it("retries a taken code", async () => {
    const t = testDeps();
    const a = await createRoom(t.deps, {
      mode: "party",
      hostId: "h1",
      name: "Ana",
    });
    const b = await createRoom(t.deps, {
      mode: "versus",
      hostId: "h2",
      name: "Bo",
    });
    expect(a).toMatchObject({ ok: true, code: "AAAAA" });
    expect(b).toMatchObject({ ok: true, code: "BBBBB" });
    expect(
      await createRoom(t.deps, { mode: "party", hostId: "h3", name: "  " }),
    ).toEqual({
      ok: false,
      error: "bad_name",
    });
  });

  it("only the host changes settings or starts, and needs two players", async () => {
    const t = testDeps();
    const { code } = (await createRoom(t.deps, {
      mode: "party",
      hostId: "u0",
      name: "Ana",
    })) as { code: string };
    expect(await startRoom(t.deps, code, "u0")).toEqual({
      ok: false,
      error: "too_few",
    });
    await joinRoomAs(t.deps, code, "u1", "Bo");
    expect(await startRoom(t.deps, code, "u1")).toEqual({
      ok: false,
      error: "not_host",
    });
    expect(await startRoom(t.deps, code, "zz")).toEqual({
      ok: false,
      error: "not_member",
    });
    const set = await updateSettings(t.deps, code, "u0", {
      lives: 4,
      packs: ["geo"],
    });
    expect(set.ok && set.view.mode === "party" && set.view.settings).toEqual({
      lives: 4,
      packs: ["geo"],
    });
    const go = await startRoom(t.deps, code, "u0");
    expect(go.ok && go.view.mode === "party" && go.view.prompt?.pack).toBe(
      "geo",
    );
    expect(t.pings.length).toBeGreaterThan(0);
    expect(await getRoomView(t.deps, "ZZZZZ", "u0")).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("plays a party: pass, nope, repeat, pop on read, winner, back to lobby", async () => {
    const r = await partyRoom();
    await startRoom(r.deps, r.code, "u0");
    const seq = () =>
      (r.store.rooms.get(r.code)!.state as PartyRoomState).promptSeq;

    const pass = await answerRoom(r.deps, r.code, "u0", "spaghetti", seq());
    expect(pass.ok && pass.view.mode === "party" && pass.view.holder).toBe(
      "u1",
    );
    expect(await answerRoom(r.deps, r.code, "u0", "penne", seq())).toEqual({
      ok: false,
      error: "not_your_turn",
    });
    const repeat = await answerRoom(r.deps, r.code, "u1", "spagetti", seq());
    expect(
      repeat.ok && repeat.view.mode === "party" && repeat.view.event,
    ).toMatchObject({ kind: "nope", reason: "repeat" });
    expect(await answerRoom(r.deps, r.code, "u1", "penne", seq() - 1)).toEqual({
      ok: false,
      error: "stale",
    });

    // Nobody answers: the fuse burns out on Bo, found by a plain read.
    r.tick(31_000);
    const popped = await getRoomView(r.deps, r.code, "u2");
    expect(
      popped.ok && popped.view.mode === "party" && popped.view.event,
    ).toMatchObject({ kind: "pop", popped: "u1", out: true });
    r.tick(4_000);
    const next = await getRoomView(r.deps, r.code, "u2");
    if (!next.ok || next.view.mode !== "party") throw new Error();
    expect(next.view.phase).toBe("playing");
    expect(next.view.promptSeq).toBe(2);
    // Bo is out, so the puffer skips him.
    expect(next.view.holder).toBe("u2");

    r.tick(31_000);
    await getRoomView(r.deps, r.code, "u0");
    const end = await getRoomView(r.deps, r.code, "u0");
    expect(end.ok && end.view.mode === "party" && end.view).toMatchObject({
      phase: "finished",
      winner: "u0",
    });

    expect(await backToLobby(r.deps, r.code, "u1")).toEqual({
      ok: false,
      error: "not_host",
    });
    const lobby = await backToLobby(r.deps, r.code, "u0");
    expect(lobby.ok && lobby.view).toMatchObject({
      phase: "lobby",
      players: [{}, {}, {}],
    });
    const again = await startRoom(r.deps, r.code, "u0");
    expect(again.ok).toBe(true);
  });

  it("plays versus: hidden answers, early reveal when all are in, saved answers, fresh prompts on rematch", async () => {
    const t = testDeps();
    const { code } = (await createRoom(t.deps, {
      mode: "versus",
      hostId: "u0",
      name: "Ana",
      settings: { rounds: 3, goal: "shallow" },
    })) as { code: string };
    await joinRoomAs(t.deps, code, "u1", "Bo");
    expect(await leaveRoom(t.deps, code, "u1")).toMatchObject({ ok: true });
    await joinRoomAs(t.deps, code, "u1", "Bo");
    await startRoom(t.deps, code, "u0");
    const firstSet = (
      t.store.rooms.get(code)!.state as {
        prompts: { slug: string; pack: string }[];
      }
    ).prompts;
    expect(firstSet).toHaveLength(3);
    for (let i = 1; i < firstSet.length; i++)
      expect(firstSet[i].pack).not.toBe(firstSet[i - 1].pack);

    for (let round = 0; round < 3; round++) {
      t.tick(READ_MS + 100);
      const a = await answerRoom(t.deps, code, "u0", "spaghetti", round);
      expect(a.ok && a.view.mode === "versus" && a.view).toMatchObject({
        phase: "answering",
        answered: ["u0"],
      });
      // Off the chart doesn't lock in; Bo runs out of time instead.
      expect(await answerRoom(t.deps, code, "u1", "no idea", round)).toEqual({
        ok: false,
        error: "not_an_answer",
      });
      t.tick(30_000);
      const b = await getRoomView(t.deps, code, "u1");
      if (!b.ok || b.view.mode !== "versus") throw new Error();
      expect(b.view.phase).toBe("reveal");
      expect(b.view.reveal).toMatchObject([
        { id: "u0", answer: "Spaghetti", score: 10 },
        { id: "u1", answer: null, score: 100 },
      ]);
      t.tick(12_000);
    }
    const end = await getRoomView(t.deps, code, "u1");
    if (!end.ok || end.view.mode !== "versus") throw new Error();
    expect(end.view.phase).toBe("finished");
    expect(end.view.totals).toEqual({ u0: 30, u1: 300 });
    expect(end.view.standings).toEqual({
      order: ["u0", "u1"],
      winners: ["u0"],
    });
    expect(end.view.recap).toHaveLength(3);
    expect(t.store.answers).toHaveLength(3);

    await backToLobby(t.deps, code, "u0");
    await startRoom(t.deps, code, "u0");
    const second = (
      t.store.rooms.get(code)!.state as { prompts: { slug: string }[] }
    ).prompts.map((p) => p.slug);
    expect(second.some((s) => firstSet.some((f) => f.slug === s))).toBe(false);
  });

  it("two requests racing on one room both land", async () => {
    const t = testDeps();
    const { code } = (await createRoom(t.deps, {
      mode: "versus",
      hostId: "u0",
      name: "Ana",
    })) as { code: string };
    const [a, b] = await Promise.all([
      joinRoomAs(t.deps, code, "u1", "Bo"),
      joinRoomAs(t.deps, code, "u2", "Cy"),
    ]);
    expect(a.ok && b.ok).toBe(true);
    const v = await getRoomView(t.deps, code, "u0");
    expect(v.ok && v.view.players.map((p) => p.name).sort()).toEqual([
      "Ana",
      "Bo",
      "Cy",
    ]);
  });
});
