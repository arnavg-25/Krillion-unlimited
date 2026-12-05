---
version: 1
slug: "app-party-page-tsx"
primary_target: "app/party/page.tsx"
related_targets: ["components/game/PartyGame.tsx", "lib/party.ts", "app/page.tsx"]
---

# Puffer Party (Phase 6) — shape brief

Mode: **Experience**: the table is inside the game; the interface stays out of the way of the puffer.

- **Job and audience:** 2–10 friends around one phone or one laptop, passing it hand to hand under a hidden fuse (SPEC.md §5). Loud, fast, a little panicked. Everyone looks at the screen at once; nobody reads small text.
- **Outcome:** the holder sees whose turn it is and the prompt in one glance, types one valid unused answer, and the puffer moves on. Success is the pop landing on someone else, and the end screen settling who had the rarest answers.
- **Direction (user's choices, Phase 6):**
  - Pass reveal: a ~1 s flash of the answer's tier fish and "+points" while the next name appears. The fuse keeps running.
  - Desktop works as a shared laptop: keyboard only (Enter submits, Enter continues after a pop), same centred column.
- **Sequence:**
  1. Setup: crew names (2–10, remembered), starting lives (1–5, default 3), waters (pack).
  2. Play: the holder's name in buoy yellow, the prompt, the puffer swelling as the fuse burns (never a number), answers said so far, the crew strip (lives + rarity meter).
  3. Pop: the puffer bursts, the holder loses a life (or is out); the next player starts a new prompt with a tap or Enter.
  4. Winner: last alive, then everyone's rarest answer. Rematch keeps the crew; New crew goes back to setup.
- **Rules carried by `lib/party.ts` (pure, tested):**
  - the fuse is 10–30 s, carried over on a pass, floored at 8 s;
  - a rarity meter of 200 points buys a life, capped at starting lives + 2;
  - the next holder is the next player still in.
- **Scoring:** the server matches every answer, using the same tiers and crowd stats as Endless. A repeat is judged against the prompt's answers already said. Party answers are not recorded as plays, because a table's burst of answers would skew crowd rarity.
- **States:** offline, or a failed check, shows a retry without losing the game. Hiding the tab pauses the fuse. A manual Pause covers the prompt. Reduced motion swaps the swell for a static size step and drops the burst particles.
- **Anti-goals:**
  - a visible countdown;
  - small text at arm's length;
  - a hand-off screen between passes (the fuse never stops for a valid pass).
