---
version: 1
slug: "app-daily-page-tsx"
primary_target: "app/daily/page.tsx"
related_targets: ["app/page.tsx","components/game/DailyGame.tsx"]
---

# Daily Dive + Home (Phase 5): shape brief

- **Job & audience:** the same college friends, once a day, often first thing or on a break. Mode: Experience (game), with a results screen built for bragging. Everyone gets the same 7 prompts (Chicago day). Success is finishing the 7 dives and sending the share card to the group chat.
- **Home (user's choice: "Daily big, Unlimited below"):** the top of the menu is a big buoy-yellow Daily signpost, "Today's Dive · #N". Before playing it reads as an invitation. Mid-run it says "Resume · 3/7". After playing it shows your depth plus a pixel countdown to the next dive, and its button opens your results. Unlimited sits below as a secondary signpost. The other modes stay uncharted.
- **Run (reuses the Unlimited round):**
  - same 3 s read window, 25 s timer, sink and reveal;
  - a 7-pip progress strip ("Dive 3 of 7") replaces Unlimited's pack/logbook controls;
  - the depth gauge and ocean show the run's total depth;
  - no "change waters", no pass-to-skip of the whole run; an empty submit still passes one prompt.
  - Refresh resumes the same prompt with its timer still running: the server records when it was served.
  - One attempt per prompt; a timeout counts as a miss.
- **Results:**
  - Total depth as a big pixel number, then the 7 dives as a ladder of rows (prompt, your answer, tier fish + tier name).
  - Then the share card: a paper ticket showing the exact text that will be copied. The text is "Fathom #N · 3,150 m", a row of 7 squares (deeper = darker: Miss ⬛, Plankton ⬜, Red Herring 🟥, Shoal 🟩, Rare Catch 🟦, Deep Cut 🟪, Leviathan 🟨), then the link. It never shows the words.
  - The dock holds "Share" (native share sheet where available, otherwise copy) plus a "Copy" fallback with a "Copied" confirmation.
  - Last comes the countdown to the next dive, plus "Keep diving in Unlimited".
- **The squares are the one place emoji appear.** They live in shared text, never as UI icons. On screen the card renders the same squares as drawn pixel tiles in the tier colours, and the emoji exist only in the clipboard text.
- **States:**
  - not started / in progress / finished;
  - no set available: a "the chart for today isn't drawn yet" error with a retry;
  - practice mode (no Supabase): works fully from the seed schedule, and progress lives in this browser only (say so quietly);
  - copy failure: show the text selected so it can be copied by hand.
- **Anti-goals:**
  - no leaderboard or friends (Phase 8);
  - no emoji as UI icons;
  - no answers revealed in the share text;
  - no client-side scoring;
  - no second attempt.
