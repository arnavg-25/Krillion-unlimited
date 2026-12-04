# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router) + TypeScript (strict) + Tailwind CSS; Supabase (Postgres, anonymous + optional Google auth, Realtime); Vercel hosting; Vitest + Playwright; Framer Motion; Howler.js. Source of truth: `SPEC.md` §1.

## Users

College friends playing on their phones, casual but competitive. Common scenes: killing a few minutes solo (Daily Dive, Unlimited), a group passing one phone around a table or couch (Puffer Party), or friends each on their own phone in an online room (Versus). The product is public from day one, so strangers will also arrive via shared links and share cards.

## Product Purpose

Fathom is a rarity-based answer game. A player gets an open-ended prompt ("Name a pasta dish"), types one answer, and the less common their valid answer is, the deeper they dive. Success is fast, fun rounds and bragging rights: a satisfying reveal, a depth worth sharing, and a reason to play again tomorrow.

## Positioning

Rarity is the score. A valid-but-obscure answer beats an obvious one, using hand-curated tiers per answer (one hand-picked Leviathan gem per prompt, curated Red Herrings for the "clever" answer everyone thinks of) that real crowd play then shifts, never more than one tier from the curated seed. All prompts, answers, names, art and copy are original to Fathom.

## Operating Context

- Mobile-first, one-handed, often with the keyboard open: prompt large at top, input pinned above the keyboard. 375px wide is the primary viewport; desktop is a centered game column.
- Rounds are timed (3 s read window, 25 s answer). Puffer Party is pass-and-play on a single device under a hidden fuse.
- Results get shared as text + emoji-square cards that never reveal the words.

## Capabilities and Constraints

- Modes: Daily Dive (7 prompts, same for everyone, one attempt per day), Unlimited, Puffer Party (local pass-and-play, lives + hidden fuse), Versus (online rooms of 2–8, Go Deep / Go Shallow), Archive, Friends + Profile, Admin.
- Tiers (fixed vocabulary): Plankton 10, Red Herring 15, Shoal 30, Rare Catch 60, Deep Cut 85, Leviathan 100 points; 10 m of depth per point.
- Scoring and answer matching are pure, tested functions; all scoring runs server-side. The client never decides points.
- Prompts must have open but countable answer sets.
- Public launch: usernames, room codes, answer suggestions and the answer bank need abuse and moderation safeguards from the start.
- Secrets live only in `.env.local`; only the Supabase URL and anon key may reach the client.

## Brand Commitments

- Name: Fathom. Inspired by daily rarity games, but no assets, text, or data from any other game may be used.
- Voice: short, nautical, a little funny ("Not on the chart." / "Everyone and their nan said that." / "You found the Leviathan.").
- Binding visual direction is set in `SPEC.md` §6 ("retro pixel aquarium meets nautical chart", fixed palette, pixel font for numbers/tiers/timers, pixel-art SVG fish per tier, 2px hard borders, hard offset shadows). DESIGN.md will record it once built.

## Evidence on Hand

- `SPEC.md`: full build spec.
- No users, play data, testimonials, or press yet. Do not fabricate player counts, "% of players" figures outside real data, or social proof.

## Product Principles

1. The reveal is the reward: every round ends in a moment worth the wait.
2. Fair and server-authoritative: matching is forgiving of typos, never of guesses; points are never decided client-side.
3. Fast hands, one thumb: nothing between the player and the next prompt.
4. Brag without spoiling: sharing shows depth and tiers, never the answers.
5. Original all the way down: content, art and copy are Fathom's own.

## Accessibility & Inclusion

- Text contrast at least 4.5:1; visible focus states; everything keyboard-playable.
- Tier conveyed by name + icon, never color alone.
- Respect `prefers-reduced-motion`; sound is optional with a persisted mute toggle.
