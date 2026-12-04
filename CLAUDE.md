# Fathom

Rarity-based answer game. `SPEC.md` is the source of truth; `PRODUCT.md` holds product context for Impeccable. Build phases in SPEC.md §8 strictly in order and stop after each.

@AGENTS.md

## Stack

Next.js 16 (App Router, Cache Components on) + TypeScript strict + Tailwind v4 · Supabase (Postgres, anonymous/Google auth, Realtime) · Vercel · Vitest + Playwright · Framer Motion · Howler.js. This Next.js version differs from older training data: check `node_modules/next/dist/docs/` before using an API (e.g. `middleware` is now `proxy.ts`).

## Commands

- `npm run dev`: dev server on 0.0.0.0:3000 (open the LAN URL on a phone)
- `npm run build` / `npm start`
- `npm test`: Vitest once · `npm run test:watch`
- `npm run lint` · `npm run typecheck`
- `npm run e2e`: Playwright
- `npm run deploy:preview`: Vercel preview deploy (after a one-time `npx vercel login`)
- `npm run seed:validate` (add `--verbose` to list near-duplicate pairs) · `npm run seed` (`--dry-run`, `--prune`) · `npm run seed:schema`
- Seed data: `seed/packs/<pack>-<n>.json`, max 10 prompts per file, answers grouped by tier
- Migrations live in `supabase/migrations/` (apply in the Supabase SQL editor or with the Supabase CLI)
- `GET /api/health`: shows whether env vars are set and the schema exists (never prints keys)

## Secrets (hard rule)

- Keys live only in `.env.local` (gitignored). `.env.example` has empty placeholders.
- Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` may reach the client. `SUPABASE_SERVICE_ROLE_KEY` is server-only (`lib/supabase/server.ts` imports `server-only`).
- Before every commit run `git diff --cached --name-only` and confirm no env or key files are staged.
- Never ask the user to paste keys into chat.

## Game rules for code

- Scoring (`lib/scoring.ts`) and answer matching (`lib/match.ts`) stay **pure functions with Vitest tests**.
- All scoring runs server-side. The client never decides points. Clients can't insert `plays`/`room_answers`; the server writes them with the service role.
- The answer bank (`answers`, `aliases`) is never exposed to clients before a reveal.

## Design

- SPEC.md §6 wins over generic advice: palette tokens in `app/globals.css`, Silkscreen (pixel: numbers, tiers, timers) + Bricolage Grotesque (body), 2px hard borders, hard offset shadows, pixel-art SVG fish.
- Impeccable workflow per SPEC.md §6: `/impeccable shape` before new screens; after UI phases, screenshots → `/impeccable critique` + `/impeccable audit`, fix findings. When a finding conflicts with the spec on purpose, the spec wins; tell the user.
