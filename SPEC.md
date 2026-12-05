# FATHOM — Build Spec

A rarity-based answer game. Players get an open-ended prompt ("Name a pasta dish"), type ONE answer, and the less common their valid answer is, the deeper they dive. Mechanics are inspired by daily rarity games like Krillion, but the name, art, copy, and prompt/answer bank are 100% original to this project. Do not copy any assets, text, or data from other sites.

Read this whole file before writing code. Re-read the relevant section at the start of every phase.

---

## 1. Stack

- Next.js (App Router) + TypeScript (strict) + Tailwind CSS
- Supabase: Postgres, Auth (anonymous sign-in + optional Google), Realtime
- Vercel for hosting
- Vitest for unit tests, Playwright for UI screenshots/e2e
- Framer Motion for animation, Howler.js for sound

### Secrets (hard rule)
- All keys live in `.env.local`. Add `.env*` (except `.env.example`) to `.gitignore` BEFORE the first commit.
- Commit a `.env.example` with empty placeholders only.
- Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` may reach the client. `SUPABASE_SERVICE_ROLE_KEY` is used only in server routes and scripts.
- Before every commit, run `git diff --cached --name-only` and confirm no env/key files are staged.

---

## 2. Core mechanic

### Round flow
1. Prompt appears with a **3-second read window** (input disabled, prompt animates in).
2. **25-second answer timer** starts. Player types one answer and submits (Enter).
3. Server validates and scores. Client plays the "sink" animation and reveals the tier.
4. Reveal screen: your tier + depth gained, % of players who said it, the 5 most common answers, and this prompt's gem (Leviathan) answer.
5. Timeout or invalid answer = 0 points, "Not on the chart" message, still show the reveal.

### Tiers (points → depth at 10 m per point)

| Tier key | Display name | Points | Depth | Meaning |
|---|---|---|---|---|
| `plankton` | Plankton | 10 | 100 m | The obvious answer everyone says |
| `red_herring` | Red Herring | 15 | 150 m | Feels clever, but it's the clever answer everyone thinks of. Curated only |
| `shoal` | Shoal | 30 | 300 m | Solid answer past the obvious |
| `rare_catch` | Rare Catch | 60 | 600 m | Uncommon but recognizable |
| `deep_cut` | Deep Cut | 85 | 850 m | Obscure or specialist |
| `leviathan` | Leviathan | 100 | 1,000 m | The one hand-picked gem per prompt |

A perfect 7-prompt daily = 700 points = 7,000 m.

### How tiers are assigned (hybrid curated + crowd)
Every accepted answer has a curated `seed_tier`. Once a prompt has enough real plays, the crowd shifts it.

```
plays = total valid plays for this prompt
share = plays of this answer / plays

if answer.is_gem            -> leviathan (always)
if answer.is_red_herring    -> red_herring (always)
if plays < 30               -> seed_tier
else observed tier from share:
    share >= 0.20  -> plankton
    share >= 0.07  -> shoal
    share >= 0.02  -> rare_catch
    share <  0.02  -> deep_cut
final = observed, but never more than ONE tier away from seed_tier
```

Put this in one pure function `scoreAnswer()` in `lib/scoring.ts` with thorough Vitest tests. All scoring runs **server-side** (API route or Postgres RPC). The client never decides points.

### Answer matching (`lib/match.ts`, pure + tested)
1. Normalize: lowercase, trim, Unicode NFKD, strip diacritics, punctuation, and leading articles (the/a/an), collapse whitespace, simple plural strip (trailing "s"/"es" when the singular exists).
2. Exact match against canonical answers and the `aliases` table.
3. Fuzzy fallback: Damerau-Levenshtein ≤ 1 for 4–6 chars, ≤ 2 for 7+ chars. Never fuzzy-match strings under 4 chars.
4. If the fuzzy match is ambiguous (two answers within distance), reject instead of guessing.
5. Rejected inputs get a small "Think this should count?" button that writes to `answer_suggestions` for admin review.

Tests must cover: "spagetti" → spaghetti, "The Beatles" = "beatles", "Pokémon" = "pokemon", "cat" not fuzzy-matching "car", and ambiguity rejection.

---

## 3. Database (Supabase migrations in `supabase/migrations`)

```
profiles(id uuid pk = auth.uid, username unique, avatar_fish text, created_at)
prompts(id, text, pack, difficulty 1-3, is_daily_eligible bool, created_at)
answers(id, prompt_id fk, canonical text, seed_tier text, is_gem bool, is_red_herring bool)
aliases(id, answer_id fk, alias text)              -- unique(alias, prompt_id via answer)
plays(id, user_id, prompt_id, answer_id null, raw_input, tier, points, mode, room_id null, created_at)
answer_stats  -- view or materialized view: per (prompt_id, answer_id) count + per-prompt total
daily_sets(date pk, prompt_ids int[7])
rooms(id, code char(5) unique, mode, settings jsonb, prompt_ids int[], status, host_id, created_at)
room_players(room_id, user_id, display_name, score, is_ready, joined_at)
room_answers(room_id, prompt_index, user_id, raw_input, answer_id null, tier, points)
friendships(user_id, friend_id, status)
answer_suggestions(id, prompt_id, raw_input, user_id, created_at, resolved bool)
```

- Row Level Security on every table. Users insert/read only their own plays. Room data is readable by room members.
- One daily play per user per daily set (unique constraint). Endless and party modes have **no limits**.
- Basic rate limit: max 1 scored submission per user per 2 seconds.

---

## 4. Prompt + answer bank (original content)

- Seed data lives in `/seed/packs/<pack>.json`, generated in batches of 10 prompts per file so each file stays reviewable.
- Packs: Food & Drink, Movies & TV, Music, Sports, Geography, Science & Nature, History, Brands, Video Games, Random.
- Target: **150+ prompts**, each with **40–120 accepted answers**, aliases for common misspellings/short forms, a `seed_tier` per answer, exactly **1 gem**, and **1–3 red herrings**.
- Prompts must have open, countable answer sets ("Name a country in Africa", "A Pixar movie", "A NBA team"). No prompts with near-infinite answers ("Name a word").
- Tier distribution guide per prompt: ~5 plankton, 1–3 red herrings, ~20% shoal, ~35% rare_catch, rest deep_cut.
- `scripts/validate-seed.ts` checks schema, exactly one gem, no duplicate canonical/alias collisions within a prompt, and minimum answer counts. `scripts/seed.ts` loads it into Supabase (idempotent upsert).
- `/admin` page (gated by an `ADMIN_USER_IDS` env var) to review `answer_suggestions`, add aliases/answers, and edit tiers.

---

## 5. Modes

### Daily Dive
- 7 prompts, same for everyone, chosen deterministically by date (America/Chicago midnight) from `is_daily_eligible` prompts not used in the last 60 days. A cron/route fills `daily_sets` ahead of time.
- One attempt per day. Progress survives refresh.
- End screen: total depth, per-prompt tiers, and a **share card** that is text + emoji tier squares with depth, without revealing the words. Copy-to-clipboard + native share.

### Endless (formerly "Unlimited")
- Endless random prompts, optional pack filter, no cap. Never repeat a prompt until the pool is exhausted for that user.
- Tracks session depth, best single dive, and current "streak" of non-plankton answers.

### Puffer Party (pass-and-play, one device)
- Setup: 2–10 player names, starting lives (default 3), pack choice.
- One shared prompt at a time. Hidden fuse is a random 10–30 s (never shown as a number; the puffer visibly swells and the sound speeds up as it gets close).
- A valid, not-yet-used answer passes the puffer to the next player and **carries over the remaining fuse**. If < 8 s remain, it resets to 8 s.
- Invalid or repeated answers don't pass. The player must try again.
- Fuse hits 0 → current holder pops, loses a life, then a new prompt + new random fuse starts.
- Each player has a **rarity meter**: points from their answers fill it. At 200 points they gain a life (cap at starting lives + 2).
- Last player alive wins. End screen shows each player's rarest answer.

### Versus ("Same Prompt, Who Dives Deeper")
- Online, 2–8 players. Host creates a room and gets a 5-letter code (no ambiguous letters: no O/0/I/1). Friends join via code or link `/r/ABCDE`.
- Host settings: number of prompts (3/5/7), pack, and **goal**:
  - **Go Deep**: highest total points wins.
  - **Go Shallow**: lowest total points wins, but answers must be valid (invalid = penalty of 100). Players try to match the crowd.
- Everyone gets the same prompt at the same server-synced time (store `round_started_at` server-side; clients compute remaining time from it, never trust local timers).
- Answers are hidden until everyone submits or time runs out, then a **simultaneous reveal**: player answers flip over one by one, sorted by points, with tier fish and points.
- Final scoreboard + "Rematch" (same players, new prompts).
- Use Supabase Realtime **channels** for presence (lobby list, ready states) and broadcast for round events. Persist results in `room_answers`. Handle disconnect/rejoin: a rejoining player sees the current round state.

### Archive
- Play any past Daily Dive. Scores don't count toward daily stats.

### Friends + Profile
- Add friends by username. Friends tab shows today's daily depth for each friend (after you've played).
- Profile: total dives, average depth, best daily, tier distribution bar, rarest answer ever.

---

## 6. Visual design (this matters, do not ship a generic AI look)

**Direction: "retro pixel aquarium meets nautical chart."** Warm, tactile, a little handmade. Think a 16-bit fishing minigame printed on an old sounding chart, not a SaaS dashboard.

### Do
- **Palette** (CSS variables): ink navy `#0E1B2C`, deep water `#13304A`, kelp teal `#2F7F7A`, sea-foam `#B8E3D6`, sand/paper `#F3E9D2`, coral accent `#FF6B4A`, buoy yellow `#FFC84A`. The background darkens smoothly from shallow teal to near-black ink as the player's depth increases during a run.
- **Type**: a chunky pixel font for numbers, tiers, and timers (e.g. "Silkscreen" or "Pixelify Sans"), paired with a warm, readable body font with character (e.g. "Bricolage Grotesque" or "Space Grotesk"). Load via `next/font`.
- **Pixel-art fish icon per tier**, drawn as small SVG pixel grids (16×16, `shape-rendering: crispEdges`) in `components/fish/`: plankton speck, red herring, small schooling fish, pufferfish-free reef fish for rare catch, anglerfish with a glowing lure for deep cut, and a big whale/serpent for leviathan. Draw them by hand as SVG rects. They should be charming, not clip-art.
- **Depth gauge**: a vertical sounding line on the left edge with tick marks every 500 m, a little diver/sub marker that sinks with a spring animation when points are added.
- **Ambient life**: slow parallax bubbles, faint caustic light ripples near the surface that fade as you go deeper, occasional silhouette fish drifting past in the background. Keep it subtle, 60fps, and respect `prefers-reduced-motion`.
- **Juice**: tier reveal has a short punchy animation (card drop + bounce, fish swims in, number counts up), a tiny screen shake on Leviathan, and a plop/bubble/sonar-ping sound per tier (Howler, mute toggle saved in localStorage).
- **Textures**: subtle paper grain on light panels, 2px hard pixel borders and offset hard shadows (`box-shadow: 4px 4px 0 #0E1B2C`) instead of blurry shadows.
- Copy has personality: short, nautical, a little funny ("Not on the chart." / "Everyone and their nan said that." / "You found the Leviathan.").

### Don't
- No purple/blue gradient hero, no glassmorphism, no frosted cards, no soft drop shadows everywhere.
- No Inter/system-font-only look, no emoji as UI icons, no generic Lucide icon soup.
- No "Welcome to Fathom! 🚀" hero section with three feature cards. The home screen IS the game menu: a big Daily Dive button + mode list styled like buoys/signposts on the chart.
- No centered-everything, gray-on-gray, rounded-2xl-on-every-element template look.

### Layout
- Mobile-first (375px wide is primary), playable one-handed: input + submit pinned above the keyboard, prompt large at the top.
- Desktop: centered game column max ~520px with the ocean scene filling the sides.
- Accessible: 4.5:1 contrast for text, focus states visible, tier conveyed by name + icon not just color, everything keyboard-playable.

### Self-check
After each UI phase, run a Playwright script that screenshots Home, Game (mid-round), Reveal, Daily results, Puffer Party, and Versus lobby at 375×812 and 1440×900 into `/screenshots`. Look at them yourself and fix anything that looks templated, cramped, or misaligned before calling the phase done.

### Impeccable (design skill + hooks)
Impeccable is installed in this project. Use it like this:
- **Init (once, before Phase 1 code):** run `/impeccable init`. PRODUCT.md: users are college friends playing on phones, casual but competitive, often passing one phone around in Puffer Party; the goal is fun, fast rounds and bragging rights. Design direction: this section (6) exactly. Then run `/impeccable hooks on`.
- **Before building any new screen:** `/impeccable shape` that screen.
- **After each UI phase:** take the Playwright screenshots, run `/impeccable critique` and `/impeccable audit`, and fix the findings before calling the phase done. Use `/impeccable delight` and `/impeccable animate` on the tier reveal, sink animation, and puffer.
- **After Phase 4:** run `/impeccable document` so DESIGN.md locks in the final look for every later screen.
- **Phase 9:** `/impeccable polish`, `/impeccable harden`, `/impeccable adapt`.
- **Conflicts:** if an Impeccable finding conflicts with something this spec asks for on purpose (pixel font, hard offset shadows, 2px pixel borders, the palette), the spec wins. Tell me each time you overrule a finding.

---

## 7. Project structure

```
app/                 routes: /, /daily, /endless, /party, /versus, /r/[code], /archive, /friends, /me, /admin
components/          game/, fish/, ocean/, ui/
lib/                 scoring.ts, match.ts, daily.ts, supabase/{client,server}.ts, sound.ts
supabase/migrations/
seed/packs/
scripts/             validate-seed.ts, seed.ts, screenshots.ts
tests/
```

Also create a short `CLAUDE.md` at the repo root summarizing: stack, commands, the secrets rule, and "scoring/matching must stay pure + tested."

---

## 8. Build phases (do them in order, stop after each and tell me how to test it)

1. **Scaffold**: Next.js + Tailwind + fonts + palette, `.gitignore`/`.env.example`, `CLAUDE.md`, Supabase client setup, first migration. git init + first commit (verify no secrets staged).
2. **Brain**: `match.ts` + `scoring.ts` with full Vitest suites. No UI yet.
3. **Content**: seed JSON schema, generate the first 30 prompts across packs, validator + seed script. Then continue generating to 150+ in batches.
4. **Endless mode** (built as "Unlimited") end-to-end with the full visual design, fish icons, depth gauge, reveal, and sound. Run screenshots and polish. This sets the visual bar for everything else.
5. **Daily Dive** + share card + daily rotation.
6. **Puffer Party** (local pass-and-play).
7. **Versus** with Realtime rooms, server-synced timers, simultaneous reveal, rematch, reconnect.
8. **Archive, Friends, Profile, Admin**.
9. **Polish + deploy**: reduced motion, a11y pass, loading/empty/error states, Vercel deploy, README with full setup steps.

Before Phase 1, give me a short plan and list anything you need from me (Supabase project URL/keys go in `.env.local`, which I'll fill in myself).
