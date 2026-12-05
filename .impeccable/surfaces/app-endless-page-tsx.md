---
version: 1
slug: "app-endless-page-tsx"
primary_target: "app/endless/page.tsx"
related_targets: ["app/page.tsx"]
---

# Endless (built as Unlimited) + Home (Phase 4) — shape brief

- **Job & audience:** college friends on phones, solo, killing a few minutes. Mode: Experience (game). Home IS the game menu: a big Daily Dive buoy plus mode signposts on a sounding chart. Unbuilt modes show as "uncharted" signposts and light up per phase.
- **Round flow (SPEC §2):** 3 s read window → 25 s timer → server scores → sink animation → reveal (tier fish, depth gained, crowd % only with ≥30 real plays, top 5 answers, the Leviathan gem) → next. Timeout or invalid = "Not on the chart", reveal still shows. Rejected input offers "Think this should count?".
- **Session HUD:** session depth, best single dive, non-plankton streak; pack filter; no prompt repeats until the pool is exhausted (client-held seen list, server picks).
- **World:** SPEC §6 exactly. Ocean darkens with depth, a left-edge sounding line with 500 m ticks and a spring-sinking sub, bubbles and caustics fading with depth, hand-drawn 16×16 pixel fish per tier, paper reveal card that drops and bounces, a count-up, screen shake on Leviathan, procedural sounds with a saved mute toggle. Input pinned above the keyboard; desktop column ~520px.
- **Data:** server-only bank interface. Supabase when the env vars are set (anonymous auth, plays written with the service role); otherwise a seed-file fallback that scores from seed tiers and persists nothing. A signed round token enforces the timer server-side.
- **Anti-goals:** no card grids, no gradient hero, no emoji icons, no client-side scoring, no answer bank sent before the reveal.
