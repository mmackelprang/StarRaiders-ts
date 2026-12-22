# Stage 2B: Instruments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every instrument of the original works in classic mode, and its values are ready for modern mode to draw.

**Architecture:** One module works out what the instruments show from `GameState`. Classic renderers draw it now; modern renderers draw the same values in stage 3b.

**Tech Stack:** TypeScript, Vite, Vitest. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-21-modern-graphics-design.md`, Part 1.

## Global Constraints

- "Global Constraints" of the stage 1 and stage 2A/3a plans apply.
- Values follow the ROM exactly, including digits and rounding. Lock-on is display only (in this stage; homing and the second torpedo followed).
- The modern space view is being built on another branch. Keep changes to `src/main.ts`, `CompositeRenderer.ts` and `src/display/modern/` as small as possible.

## Review Focus

- The tracked target dies, is replaced, passes behind us, or we leave its sector while it is tracked.
- A destroyed or damaged computer or scan, in every view and during a warp.
- What the crosshairs point at is what a torpedo hits, near and far, front and aft.
- The chart's numbers agree with what really happens when you warp there.
- Aiming is harder with real shape contact: a normal player can still win a Novice mission.

---

### Task 1: Tracked target

**Files:** Create `src/game/Tracking.ts`. Modify `src/core/GameLoop.ts`, `src/game/Commands.ts`, `src/input/KeyBindings.ts`. Test: `tests/game/Tracking.test.ts`

**Interfaces:** Produces: `updateTracking(state): void`; `state.plTracked` is the tracked PLAYER slot.

- [x] Follow the ROM: a live Zylon ship (asm 3855-3885), the starbase in its sector (asm 6168), the target marker during a warp (asm 4750). M switches between two Zylons (asm 7324) and joins the help.
- [x] T is the tracking computer. Automatic view switching stays out, as the spec says. If T then does nothing the player can see, report it.
- [x] Both Zylon ships can fire, as in the ROM. Closes #10.

### Task 2: Bearings and range

**Files:** Create `src/display/Instruments.ts`. Modify `src/display/ControlPanelRenderer.ts`. Test: `tests/display/Instruments.test.ts`

**Interfaces:** Produces: `readInstruments(state): Instruments` with theta, phi, range and tracked digit as the characters the ROM shows; blip column and row; three lock-on flags; chart values. Pure: it never changes state.

- [x] Follow UPDPANEL for signs, digits, and what is shown with no target or a damaged computer.
- [x] Panel colours for failed shields and low energy (asm 8792-8826), from #19.

### Task 3: Crosshairs and attack computer

**Files:** Create `src/display/AttackComputerRenderer.ts`, `src/data/DrawLines.ts`. Modify `src/display/CompositeRenderer.ts`. Test: `tests/display/AttackComputer.test.ts`

- [x] Lines from DRAWLINESTAB (asm 10610 on), blip and x/y/z lock-on markers from UPDATTCOMP (asm 4428 on). Front: crosshairs and attack computer. Aft: aft crosshairs. Shown only with the computer on and working.
- [x] Settle the vertical alignment. The ROM centres its view on row 50 and shapes sit slightly off the projected point (asm 9452-9456, 9488); the port centres both on row 48. Choose offsets so that a target on the crosshairs is one a torpedo hits, and docking still works when the starbase sits as the ROM intends. State the choice in a comment.

### Task 4: Hits by contact (closes #16)

**Files:** Modify `src/game/Combat.ts`. Test: `tests/game/Contact.test.ts`

- [x] A hit needs the torpedo's drawn shape to touch the target's drawn shape, like the ROM's collision register (asm 6967), plus the existing range rules. Work from shape tables, not from drawn pixels, so both graphics modes give the same result.
- [x] Measure shots to hit with a simulated player who aims with the crosshairs, before and after, at near, middle and far range. If far targets become practically impossible, compare with the ROM's rules before changing anything, and report it.

### Task 5: Long-Range Scan

**Files:** Modify `src/display/LongRangeScanRenderer.ts`. Test: `tests/display/Scan.test.ts`

- [x] Ships, starbase and torpedoes appear. Space ahead is the upper half (asm 9500-9510). A damaged scan shows false mirror images, a destroyed one shows nothing.

### Task 6: Galactic Chart

**Files:** Modify `src/display/GalacticChartRenderer.ts`, `src/game/Hyperwarp.ts`, `src/core/GameLoop.ts`. Test: `tests/display/Chart.test.ts`

- [x] Markers for our position and the warp target, moving smoothly. Live warp energy, targets in the chosen sector, star date (from the clock timer), and a letter per subsystem coloured by damage.
- [x] A destroyed sub-space radio stops the chart from updating, as in the ROM.
- [x] Above Novice, warping outside the front view gives a random arrival position (asm 4779-4784). Closes #13.

### Task 7: Explosion fade

- [x] Fragments thin out over time instead of vanishing at once (asm 8858-8861). With task 2, closes #19.

## Finishing

- [x] Play a Novice mission in a real browser using only what the instruments show, through real keys, and report how it went.
- [x] UAT passes, with journeys for each instrument. `gate full` is green on the final commit. Put its summary in the pull request. Do not run `gate publish` on this public repository.
