# Stage 3b: Modern Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In modern mode nothing on screen is pixelated any more: text, bars, instruments, chart, scan, help, title and end screens.

**Architecture:** Each screen gets a renderer in `src/display/modern/`, drawing in the classic 160x224 coordinates on the full-resolution canvas. Values come from `Instruments.ts` and `GameState`; nothing is worked out twice.

**Tech Stack:** TypeScript, Vite, Vitest, canvas 2D. No new packages; the font is a file in the repository.

**Spec:** `docs/superpowers/specs/2026-12-21-modern-graphics-design.md`, Part 2.

## Global Constraints

- "Global Constraints" of the stage 1 and stage 2A/3a plans apply. Renderers never change `GameState` or use `randomByte()`.
- Classic mode stays pixel for pixel as it is.
- Same places, same information and same colours as classic. No more than three flashes a second.
- Text is Inter (open licence), bundled with its licence file, system sans-serif as fallback, equal-width digits.
- 60 frames per second at 1920x1080.

## Review Focus

- The font is slow or fails to load: the game starts at once in the fallback font, and nothing overlaps or is cut off.
- Small, tall, very wide and high-density windows, and resizing during play: text stays readable and inside its bar.
- V, P and help in odd orders on every screen and during a warp: no leftovers from the other mode.
- Damaged or destroyed computer, radio and scan look different from working ones in modern mode too.
- The longest texts: title messages, every rank and class, and the gamepad help.

---

### Task 1: Font and text

**Files:** Create `src/display/modern/Text.ts`, the font and licence under `src/assets/fonts/`. Test: `tests/display/modern/Text.test.ts`

**Interfaces:** Produces: `drawText(ctx, text, x, y, style): void`, in classic coordinates, never wider than a given limit. Letters keep their natural shape despite the 12:7 pixel stretch.

- [x] Take the font from the official Inter release (github.com/rsms/inter), only the weights used, as woff2. State its version and size in the pull request.
- [x] Draw the fallback until the font is ready. No request leaves the page's own origin.

### Task 2: Title bar and status bar

- [x] Same bands, words, digits and colours as classic, including the failed-shields and low-energy colours. Readouts do not jitter as digits change.

### Task 3: Crosshairs and attack computer

- [x] Thin sharp lines in the same place and proportions, front and aft; the blip glides between its positions and does not flicker.
- [x] A close ship is drawn in front of the crosshairs, as in classic.

### Task 4: Galactic Chart

- [x] Same 16x8 grid. Clean icons show starbases and group size at a glance. The current sector pulses gently, the target marker moves smoothly, and all values below the chart appear.

### Task 5: Long-Range Scan

- [x] Round blips, a clean ship icon in the centre, smooth motion like the space view. False echoes when damaged, nothing when destroyed.

### Task 6: Title screen, end screen, pause and help

- [x] The title screen leaves `main.ts` and gets a classic and a modern version, both listing V and help.
- [x] End screen: outcome and rank centred. Pause: PAUSED centred over a slightly dimmed view.
- [x] Help: same content from `helpGroups`, semi-transparent, the middle of the view clear in play, readable over red alert, shields and the chart. In modern mode it does not hide the chart's values if there is room to avoid it (see #21).

### Task 7: Leftovers

- [x] The stray streak in long warps. Closes #23.
- [x] A test that fails when the flash limit for the title and status bar colours in `CompositeRenderer.ts` (`panelColor`) is bypassed, and one for the gamepad flag in `main.ts`. With the help change, closes #21 if nothing of it is left.
- [x] README and its controls and screenshots text match the game.

## Finishing

- [x] UAT passes in both modes on at least 10 seeds, with every journey that makes sense in both modes running in both.
- [x] Classic and modern pictures side by side for every screen, checked by eye, for the owner.
- [x] `gate full` is green on the final commit. Put its summary in the pull request. Do not run `gate publish`.
