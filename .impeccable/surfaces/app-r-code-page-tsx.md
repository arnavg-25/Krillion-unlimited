---
version: 1
slug: "app-r-code-page-tsx"
primary_target: "app/r/[code]/page.tsx"
related_targets: ["app/party/page.tsx", "app/versus/page.tsx", "components/rooms/RoomEntry.tsx", "components/rooms/RoomClient.tsx", "components/rooms/PartyRoom.tsx", "components/rooms/VersusRoom.tsx", "lib/rooms/view.ts"]
---

# Rooms: Puffer Party online + Versus (Phase 6 rework + Phase 7) — shape brief

Mode: **Experience** in the game; **Operate** in the entry and lobby (a quick, familiar join flow).

- **Job and audience:** 2–10 friends, each on their own phone (or laptop), in the same room or on a call. Someone opens a private room and shares a 5-letter code or link. Everyone else joins with a name.
- **Entry (`/party`, `/versus`):** two blocks, "Start a room" (your name, the mode's settings, categories) and "Join with a code". The name is remembered. One primary action per block.
- **Lobby (`/r/CODE`):**
  - the code is huge (Silkscreen), with Share/Copy link;
  - the crew list shows a host marker and "you";
  - the host sees the settings and Start (enabled at 2+ players);
  - everyone else sees the settings read-only and "Waiting for {host}".
  - A visitor who isn't in yet sees a name field and Join; if a game is already running, "Game on. You can join the next one."
- **Puffer Party in a room:**
  - the server holds the fuse, so no device knows it;
  - the puffer passes in join order;
  - the holder's screen says **Your turn**, with the prompt, the swelling puffer and the answer dock;
  - everyone else sees "{holder} has the puffer", the same prompt and puffer, and the flash of each pass or nope;
  - the swell comes from the server in coarse steps;
  - a pop shows the burst and who lost a life, then the next prompt lands by itself after ~3.5 s;
  - the winner screen ranks the crew by rarest answer; the host gets "Play again" (back to the lobby, same crew).
- **Versus:**
  - every round has the same prompt, a server timer (3 s read, then 25 s), and one locked-in answer each;
  - others show as "locked in" without their words;
  - when everyone is in, or time is up, all answers flip at once, sorted best-first for the goal;
  - each row shows the tier fish, the tier name with its tag, the points, and running totals;
  - Go Deep: highest total wins. Go Shallow: lowest total wins, and a miss costs 100;
  - the final screen shows the standings, every round's answers, and Play again for the host.
- **Tier tags show wherever a tier is named** (lib/tiers.ts tag): "Deep Cut (niche af)".
- **States:**
  - **Rooms off (no Supabase):** a plain explanation, not a dead button.
  - **Room not found:** offer the way back.
  - **Connection lost:** keep the last view, show a small "Reconnecting…" line, and keep polling.
  - **Rate limited / stale:** quiet retry.
  - **Reduced motion:** no swell animation (steps), no flip.
- **Anti-goals:**
  - a visible fuse number;
  - showing anyone's answer before the reveal;
  - a host-only screen that the others can't follow;
  - chat or presence noise.
