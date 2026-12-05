---
name: Fathom
description: Retro pixel aquarium meets nautical chart. The rarer your answer, the deeper you dive.
colors:
  ink: "#0e1b2c"
  deep: "#13304a"
  kelp: "#2f7f7a"
  foam: "#b8e3d6"
  paper: "#f3e9d2"
  coral: "#ff6b4a"
  buoy: "#ffc84a"
  sea: "color-mix(in oklab, #2f7f7a, #0e1b2c calc(30% + var(--depth) * 70%))"
typography:
  display:
    fontFamily: "Silkscreen, var(--font-silkscreen), monospace"
    fontSize: "3.5rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.02em"
  headline:
    fontFamily: "Bricolage Grotesque, var(--font-bricolage), ui-sans-serif, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.08
  title:
    fontFamily: "Silkscreen, var(--font-silkscreen), monospace"
    fontSize: "1.5rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.02em"
  numeral:
    fontFamily: "Silkscreen, var(--font-silkscreen), monospace"
    fontSize: "1.875rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.02em"
    fontFeature: "tnum"
  body:
    fontFamily: "Bricolage Grotesque, var(--font-bricolage), ui-sans-serif, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.375
  body-strong:
    fontFamily: "Bricolage Grotesque, var(--font-bricolage), ui-sans-serif, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.375
  label:
    fontFamily: "Silkscreen, var(--font-silkscreen), monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "0.02em"
  label-sm:
    fontFamily: "Silkscreen, var(--font-silkscreen), monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.02em"
rounded:
  none: "0px"
spacing:
  hair: "1px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "20px"
  xl: "32px"
  gauge-gutter: "48px"
  column: "520px"
components:
  button-buoy:
    backgroundColor: "{colors.buoy}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 20px"
    height: "48px"
  button-coral:
    backgroundColor: "{colors.coral}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 20px"
    height: "48px"
  button-wait:
    backgroundColor: "{colors.foam}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 20px"
    height: "48px"
  field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 14px"
    height: "48px"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.foam}"
    rounded: "{rounded.none}"
    padding: "0 12px"
    height: "40px"
  chip-on:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 12px"
    height: "40px"
  paper-panel:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "20px"
  timer-chip:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "2px 6px"
  thumb-dock:
    backgroundColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "12px 16px"
---

# Design System: Fathom

## Overview

**Creative North Star: "The Sounding Chart"**

A 16-bit fishing minigame printed on an old sounding chart. The screen is the sea: a single tinted water column that darkens from kelp-teal toward ink as a run goes deeper, with caustic light near the surface, square pixel bubbles, and silhouette fish drifting past. Everything the player touches floats on that water as chart furniture: sand-paper panels with a faint grain, buoy-coloured buttons, a dashed sounding line with ticks. Nothing is soft. Edges are square, borders are 2px ink, shadows are hard offsets that the button physically presses into.

Density is low and thumb-first. One 520px column, prompt big at the top, the input and its button docked in an ink bar at the bottom of the screen. Two voices carry every screen: Silkscreen for anything you count (depth, timers, tiers, scores, short labels) and Bricolage Grotesque for anything you read (prompts, copy, answers). The art is hand-drawn 16x16 pixel sprites in the seven palette colours only; there is no icon library, no emoji, no photography.

Motion is springy and physical (card drops, fish swim in, the sub sinks on a spring) and sound is procedural (synthesised plop, bubble, sonar ping, whale moan per tier). Both are optional: reduced motion freezes the ambient sea and drops entrance animation; mute persists.

**Key Characteristics:**
- Seven fixed palette colours plus one computed depth tint; no other hues.
- Zero radius everywhere; 2px ink borders; 4px hard offset shadows.
- Pixel numerals, grotesque prose; units sit in the body face beside pixel digits.
- Tier is always fish + name, never colour alone.
- Primary actions live in an ink dock at the bottom of the screen, 48px tall.
- Ambient life is CSS-only, compositor-friendly, and off under reduced motion.

## Colors

A night-sea palette: two dark waters, one teal, one pale foam, warm sand paper, and two signal colours (coral, buoy) used like chart markers.

### Primary
- **Buoy Yellow** (buoy): the go-forward colour. Primary buttons ("Dive in", "Next dive", "Start"), the active tier cell, the "you" marker in answer lists, streak numerals, the focus ring on dark water, text selection.

### Secondary
- **Signal Coral** (coral): the commit and urgency colour. The live "Drop / Pass" submit button, the last five timer cells, the error-retry button, the red herring's body. As text it appears only on ink.

### Tertiary
- **Kelp Teal** (kelp): the shallow-water hue that the sea mixes from; on paper it carries the reveal's depth gain ("+850 m"). Also scrollbar thumb.

### Neutral
- **Ink Navy** (ink): every border, every hard shadow, text on paper and on buoy/coral/foam buttons, the bottom action dock, the timer frame, `html` background and theme colour.
- **Deep Water** (deep): fish tiles (the square behind every sprite), the tier ladder band on reveal cards, unlit buoy bodies, drained timer cells (mixed 30% toward ink).
- **Sea-Foam** (foam): default text on the sea, chip outlines, gauge ticks and dashed sounding lines, bubbles, the read-window "wait" button.
- **Sand Paper** (paper): light panels (with grain), input fields, selected chips, headings and emphasised text on the sea.
- **The Sea** (sea): the body background. `--depth` runs 0 to 1 and mixes kelp toward ink from 30% to 100%, transitioning over 1200ms on `cubic-bezier(0.16, 1, 0.3, 1)`. It starts 30% toward ink so foam and paper text clear 4.5:1 even at the surface.

### Named Rules
**The Seven Colours Rule.** The palette is closed. New screens mix only these tokens (via `color-mix` toward ink or transparent for lines); never introduce a new hue, gradient wash, or tint.

**The Coral-on-Ink Rule.** Coral text appears only on an ink ground (6:1). On the sea or on paper, coral is a fill (button, timer cell, sprite pixel), never a text colour. The timer numeral sits on its own ink chip for exactly this reason.

**The Solid Text Rule.** Text on the sea is foam, paper, or buoy at full strength. Never fade text below ~0.9 opacity to make it secondary; use foam instead of paper, or a smaller size. Fading is allowed only on lines, dividers, and decorative sprites (dashed gauge at 55%, divider rules at 20-50%). On paper, secondary text is ink at 75%, which still clears 4.5:1.

## Typography

**Display / Numeral / Label Font:** Silkscreen (400/700, via `next/font`, tabular numerals, 0.02em tracking)
**Body Font:** Bricolage Grotesque (variable, optical sizing on), fallback `ui-sans-serif, sans-serif`

**Character:** A chunky arcade pixel face for everything counted, against a warm, slightly quirky grotesque for everything read. The pixel face is a scoreboard; the grotesque is the narrator.

### Hierarchy
- **Display** (Silkscreen, 3.5rem, line-height 1): the wordmark only. Mode titles on setup screens use the same face at 2.25rem.
- **Headline** (Bricolage 700, 2rem rising to 2.4rem at `sm`, line-height 1.08, `text-wrap: balance`): the prompt. The biggest readable thing on a game screen, in paper.
- **Title** (Silkscreen, 1.5rem, line-height 1): tier names on the reveal card ("Rare Catch", "No catch").
- **Numeral** (Silkscreen, 1.875rem, tabular): depth gains on reveal; the timer readout at 1.25rem; logbook stats at 1.125rem; run depth in the header at 0.875rem.
- **Body** (Bricolage 400, 1.125rem, line-height 1.375, max ~30-34ch on intros): tagline, mode descriptions, reveal headline line (600 weight). Supporting copy steps down to 0.875rem.
- **Body strong** (Bricolage 700, 1.25rem): mode names on the home chart line.
- **Label** (Silkscreen, 0.75-0.875rem): section heads ("Waters", "Logbook", "Most common answers"), status words ("Open", "Uncharted", "you"), button text (1rem-1.25rem), gauge and ladder depths (11px).

### Named Rules
**The Count-It-In-Pixels Rule.** Numbers, tiers, timers, and short status labels are Silkscreen. Sentences, prompts, answers, and anything longer than a few words are Bricolage. Never set a paragraph in pixel type.

**The Units-In-Body Rule.** A unit beside a pixel numeral is set in the body face, bold, one step smaller or equal: `850` in Silkscreen, ` m` in Bricolage. Screen readers get "metres" via `sr-only`. Thousands use `en-US` separators; ladders and gauges abbreviate to `1k`.

## Layout

Mobile-first at 375px; one column, max 520px, centred, with the ocean filling the sides on desktop. The home column pads 20px; game screens pad 16px right and 48px left to leave a gutter for the depth gauge, which hugs the column's left edge on wide screens (`left: max(0px, 50vw - 260px)`).

Vertical rhythm: header row at the top (back link left, mute and run depth right), the prompt 24px below, the tier ladder 24px below that, and everything else pushed down by `margin-top: auto` so the action sits at the bottom. Section gaps run 32-48px; internal gaps 8-16px. Safe-area insets are honoured top and bottom (`env(safe-area-inset-*)`); the viewport uses `interactive-widget: resizes-content` so the dock rides above the keyboard.

**The Thumb Dock Rule.** The screen's primary action lives at the bottom in a sticky ink dock (ink at 85%, 2px ink top border, 12px top padding, safe-area bottom). It bleeds to the column edges, including the gauge gutter. Input plus button, or one full-width button. The home menu is the exception: its Dive in button follows the wordmark, because the menu itself is the content.

**The 44 Minimum Rule.** Every tap target is at least 44px; buttons and fields are 48px; chips are 40px tall with generous width. Text links that act (back, "Think this should count?") get `min-height: 44px`.

## Elevation & Depth

Depth is literal: the sea darkens as the player's run deepens. Surface elevation is flat and printed. Objects either sit on the water (no shadow, foam outlines) or are chart pieces stamped on top (paper or colour fill, 2px ink border, hard ink offset). There are no blurs, no glows, no translucency on panels.

### Shadow Vocabulary
- **Hard** (`box-shadow: 4px 4px 0 var(--ink)`): paper panels and buttons at rest.
- **Hard lifted** (`5px 5px 0 var(--ink)` with `translate(-1px,-1px)`): button hover.
- **Pressed** (`0 0 0 var(--ink)` with `translate(4px,4px)`): button active; the button drops into its shadow. 90ms ease-out.
- **Hard small** (`2px 2px 0 var(--ink)`): selected chips, disabled buttons.
- **Active tier** (`3px 3px 0 var(--ink)`): the landed tier cell in the ladder.
- **Inset well** (`inset 2px 2px 0` ink at 15%): input fields.

### Named Rules
**The Stamped Not Floating Rule.** Shadows are solid ink, offset down-right, zero blur. If something needs to feel raised, give it a border and a hard offset; never a soft shadow.

## Shapes

Square everything: radius 0 on panels, buttons, fields, chips, fish tiles, bubbles, timer cells. Borders are 2px solid ink on light or coloured fills, 2px foam on the sea (chips, logbook), and 2px dashed for chart lines (the home sounding line, the gauge, reveal dividers). Pixel art renders with `shape-rendering: crispEdges` on integer grids: 16x16 for sprites, 8x8 for UI icons, 8x10 for buoys. Every fish sits in a square deep-water tile with a 2px ink border.

## Components

### Buttons
Chunky, tactile, and stamped: they press into their own shadow.
- **Shape:** square (0), 2px ink border, hard 4px shadow, min-height 48px, 20px horizontal padding, Silkscreen label in ink.
- **Buoy (primary):** forward motion and starts. Full width in the dock.
- **Coral (commit):** submitting an answer ("Drop" when typed, "Pass" when empty), retrying after an error.
- **Wait (foam):** the 3s read window. The submit button shows the countdown ("3…") on foam, then flips to coral when answering opens. Not dimmed, not greyed: waiting is a state, not a fault.
- **Hover / Active / Focus:** lift 1px with 5px shadow; press 4px into a zero shadow; 3px buoy outline at 3px offset (ink inside paper).
- **Disabled:** 2px shadow, `not-allowed` cursor, colour unchanged.
- **Text action:** Bricolage 600, 2px underline offset 4px, decoration turns coral on hover (on paper).

### Chips
- **Style:** 40px tall, 2px foam outline, foam Bricolage 600 text on the sea; hover lifts both to paper.
- **Selected:** paper fill, ink border and text, 2px hard shadow. Used as single-select "Waters" (pack) pickers.

### Cards / Containers
- **Paper panel:** sand with a fractal-noise grain, ink text, 2px ink border, 4px hard shadow, 20px padding, radius 0. Used for the reveal card, error notices, and the home chart legend. Inside paper, sub-bands can drop to deep water (the reveal's tier ladder band, edge-to-edge with a 2px ink top border).
- **Sea-outlined block:** 2px foam-at-40% border, internal 2px dividers, no fill (logbook stats). For data that lives on the water, not stamped on it.
- **Dashed lists:** answer lists use dashed foam-at-20% dividers between 2px foam-at-30% rules.

### Inputs / Fields
- **Style:** paper fill, ink text at 1.0625rem 600, 2px ink border, inset well shadow, 48px tall, ink caret, placeholder ink at 70%.
- **Focus:** global 3px outline (buoy on sea).
- **Waiting:** `aria-disabled` (not `disabled`, so iOS keeps the keyboard up), paper mixed 10% toward ink, placeholder "Read the prompt…".

### Navigation
- **Home is the menu:** modes hang off a dashed foam sounding line as buoys. Lit buoys (buoy cap, coral body) for open modes with a Silkscreen "Open" tag; an unlit buoy with "Uncharted" groups modes not built yet in plain foam text. Mode name hover turns buoy.
- **In-game header:** Silkscreen back link in foam (hover paper), mute toggle (44px, pixel speaker icon), run depth right-aligned in paper.

### Timer Bar
25 pixel cells, one per second, inside one ink frame with a 1px gap and a slightly wider gap every five. Full cells are buoy; the last five seconds are coral; drained cells are deep mixed toward ink. The readout sits on its own ink chip (paper text, coral when urgent) so it stays legible at any depth.

### Tier Ladder and Tier Fish
Six square fish tiles, shallow to deep, with Silkscreen depths below (`100`, `150`, `300`, `600`, `850`, `1k`). On a reveal the landed tier is a buoy tile with a 3px hard shadow and buoy depth label; the others dim to 45% (sprites only, never their labels), and the caption names the tier in words. Every tier fish carries its tier name as an accessible label; a miss shows the boot ("Not on the chart").

### Depth Gauge
A fixed, dashed foam sounding line on the left gutter: ticks every 500 m, major ticks and `1k` labels every 1,000 m, a pixel sub that sinks on a spring (stiffness 90, damping 14). The scale grows in 2,000 m steps.

### Reveal Card
The reward moment: the paper panel drops in with a spring (y -48, slight rotate, stiffness 520, damping 18), the fish swims in from the left 120ms later, the depth counts up over 0.9s. Then: one-line nautical verdict, a dashed-ruled "You said / Crowd / Leviathan" list, the deep-water tier ladder band, and below the card the common-answers list. Focus moves to "Next dive" in the dock.

### Ambient Sea and Sound
Caustic netting at the surface (opacity 0.16, fading with depth), square foam bubbles at 35%, two black silhouettes at 18% drifting over 46-64s. All CSS keyframes on transform/opacity; hidden or frozen under `prefers-reduced-motion`. Sounds are synthesised per tier in `lib/synth.ts` (plop, herring, bubble, ping, deep, whale, plus miss, tick, drop) and played through Howler with a persisted mute.

## Do's and Don'ts

### Do:
- **Do** start every new screen (Daily Dive, Puffer Party, Versus) on the sea with `OceanBackdrop`, a 520px column, and its primary action in the bottom ink dock.
- **Do** use `.btn` + `.btn-buoy` for go-forward, `.btn-coral` for commit, `.btn-wait` for timed waits; `.paper` for stamped panels; `.field` and `.chip` for inputs and pickers.
- **Do** set numbers, tiers, timers, and short labels in Silkscreen, and units ("m") in Bricolage beside them.
- **Do** show tier as fish sprite + tier name every time; colour is a third signal, never the only one.
- **Do** keep coral text on ink only; put timer and score readouts that may turn coral on an ink chip.
- **Do** keep the focus ring visible: buoy on the sea and on ink, ink on paper.
- **Do** draw new art as hand-made pixel grids in the seven palette characters (`k f p c b t d`), 16x16 for creatures, 8x8 for icons, crisp edges.
- **Do** give entrances a spring and respect `useReducedMotion` (skip the `initial` state when reduced).

### Don't:
- **Don't** round corners, blur shadows, use glass or frosted panels, or fill surfaces with gradients (the depth tint and the caustics' fade mask are the only blends).
- **Don't** fade text on the sea below ~0.9 opacity to make it secondary; switch to foam or a smaller size.
- **Don't** grey out a timed waiting state; use the foam wait button with a countdown.
- **Don't** use emoji, icon fonts, or an icon library as UI; draw pixel icons.
- **Don't** set prompts or paragraphs in the pixel face, or use a system/Inter-style face anywhere.
- **Don't** place primary actions in the top half of the screen or below 44px.
- **Don't** introduce colours outside the seven tokens and the sea mix.
