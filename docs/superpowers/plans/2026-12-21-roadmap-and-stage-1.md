# Star Raiders Roadmap and Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full mission can be started, fought, resupplied, won or lost, and restarted; and an agent can prove it in a real browser.

**Architecture:** Track A fixes game rules in the existing integer modules, following the ROM. Track B adds a UAT driver outside `src/` that controls the game through a small development-only hook. The tracks run in separate worktrees and merge as separate pull requests, B first.

**Tech Stack:** TypeScript, Vite, Vitest, Playwright (already a dev dependency). No new packages.

**Spec:** `docs/superpowers/specs/2026-12-21-modern-graphics-design.md`

## Roadmap

| Stage | Delivers | Depends on | Pull requests |
|---|---|---|---|
| 1A | Playable game (this plan, tasks 1-5) | - | 1 |
| 1B | UAT suite (this plan, tasks 6-7) | - | 1 |
| 2 | Missing instruments, pause first | 1A | 2: pause, messages and signals; then tracking, attack computer, scan, chart |
| 3a | Modern mode: V key, space view, smooth motion | 1A. Runs alongside stage 2 in its own worktree | 1 |
| 3b | Modern text, instruments, chart, scan, warp, title | 2 and 3a | 2 |

Modern mode does not start earlier because stage 1 changes the same input and main-loop code, and
3b draws instruments that stage 2 creates. Stages 2 and 3 get their own plans when they start.
UAT runs before every merge. Bugs it finds are fixed in that stage when they are regressions or
block play; otherwise they are logged as GitHub issues.

## Global Constraints

- Game logic is integer-only. Where the port and the ROM differ, follow the ROM. Cite asm line numbers.
- ROM source: `../StarRaiders/StarRaiders.source.txt` (asm line = the second number on each line).
- Keep the documented bugs at $A3C1 and $A419.
- No runtime dependencies. No modern-mode work and no new instruments in stage 1.
- Run node tools with `cmd.exe /c "..."` from WSL; never read a verdict through a pipe.
- No unit test over 5 seconds. Tests are parallel-safe: no fixed ports, no shared files.

## Review Focus

- Destroying the last Zylon ends the mission at once, not at the next chart timer tick.
- Escape, or being destroyed, during hyperwarp or docking still ends cleanly and allows a new game.
- A new game after a finished one starts clean: full energy, no leftover ships, warp or messages.
- Shooting your own starbase removes it and does not count as a kill or crash docking.
- The Space press that dismisses the end screen does not also fire, or start a mission by itself.

---

## Track A: playable game (branch `feat/stage-1-playable`)

### Task 1: Steering

**Files:** Modify `src/core/GameLoop.ts` (`rotateField`), `src/input/KeyboardInput.ts`, `src/input/GamepadInput.ts`, `src/input/InputState.ts`. Test: `tests/core/Steering.test.ts`

**Interfaces:** Produces: `InputState.joystickX` is +1 right, -1 left; `joystickY` is -1 up, +1 down, as on Atari hardware (PORTA bit 0 is up; see STICKINCTAB, asm 10570).

- [x] Write failing tests. With a target at x=0, y=0, z=4000 and 10 calls of `rotateField`: right gives x < 0; left gives x > 0; stick up (-1) gives y > 0; stick down (+1) gives y < 0. In the Galactic Chart, stick up lowers `warpArrivalRow`. Arrow Up and gamepad up both give `joystickY === -1`.
- [x] Run; expect failures.
- [x] Pass the joystick value straight to `rotate` (asm 3379, 3401), and flip the sign of up/down in both input classes.
- [x] Run all tests; expect pass. Commit.

### Task 2: Kills and winning

**Files:** Modify `src/game/Combat.ts` (`processHit`), `src/game/GalaxyMap.ts`. Test: `tests/game/Kills.test.ts`

**Interfaces:** Produces: `countZylons(state): number` exported from `GalaxyMap.ts`. `processHit` sets `state.isGameOver` through `endMission` (task 4) when no Zylon remains.

- [x] Write failing tests, following COLLISION (asm 6954-7075): a ship kill lowers `galaxyMap[currentSector]` by 1, adds 6 to `score` and 1 to `killCount`; a Zylon torpedo or meteor hit changes none of the three but still explodes; a basestar survives a torpedo aged 15 loops or more; destroying a starbase sets the sector to 0 and subtracts 3, without a kill; destroying the last ship on the chart ends the mission as complete in the same tick.
- [x] Note the port stores a starbase as 5, not with the high bit. Never decrement a 5 to 4.
- [x] When a sector still holds Zylons and a slot is empty, another ship appears, as the ROM's MANEUVER does (asm 5525 on). Test: clearing a sector of 4 takes 4 kills and leaves it at 0.
- [x] Implement, run all tests, commit.

### Task 3: Starbases and docking

**Files:** Modify `src/game/Docking.ts`, `src/game/Hyperwarp.ts`, `src/display/PlayerRenderer.ts`, `src/core/GameLoop.ts`. Test: `tests/game/Docking.test.ts`, `tests/display/Starbase.test.ts`

**Interfaces:** Produces: `spawnStarbase(state): void` in `Docking.ts`. Slot 2 is the starbase centre; slots 0 and 1 are the wings and follow slot 2 on screen (asm 3701-3717).

- [x] Write failing tests, following DOCKING (asm 6160-6330): arriving at a starbase sector shows a three-part starbase; leaving clears `isStarbaseSector` and `dockState`; docking needs slot 2 centred, z below $0200, in the upper half, and speed 0; breaking the conditions mid-transfer gives DOCKING ABORTED; the starbase is never closer than 32 KM; the transfer refills energy to 9999 and repairs all six subsystems, then the vessel flies back; Zylons neither spawn nor fire in the sector.
- [x] Convert the ROM's screen ranges (columns 120-135, rows 104-119 in player/missile pixels) to the port's playfield pixels, and state the conversion in a comment.
- [x] Update existing docking tests that put the starbase in slot 1.
- [x] Implement, run all tests, commit.

### Task 4: Ending a mission

**Files:** Create `src/game/Mission.ts`. Modify `src/main.ts`, `src/game/Scoring.ts`, `src/game/GalaxyMap.ts`, `src/game/Combat.ts`, `src/game/Hyperwarp.ts`, `src/core/GameLoop.ts`, `src/core/GameState.ts`, `src/display/CompositeRenderer.ts`. Test: `tests/game/Mission.test.ts`

**Interfaces:** Produces: `endMission(state, reason: 'complete' | 'aborted' | 'destroyed' | 'energy'): void`, the only code that sets `isGameOver`; `state.missionResult: { reason, rankName, classNumber, totalScore } | null`, cleared by `reset()`.

- [x] Write failing tests: each existing game-over path gives the right reason; `energy` uses the ROM's bonus row for running out; a second call changes nothing; `reset()` clears the result; after the end the ship stops and firing, warping and damage do nothing.
- [x] Escape during play calls `endMission(state, 'aborted')`.
- [x] End screen, classic font, over the stars: the outcome line (MISSION COMPLETE, MISSION ABORTED, SHIP DESTROYED BY ZYLON FIRE, ZERO ENERGY), then NEW RANK IS (POSTHUMOUS RANK IS when destroyed), the rank, CLASS n, and PRESS SPACE. It ignores Space for its first 60 frames. Space returns to the title screen, which needs a fresh press to start.
- [x] Implement, run all tests, commit.

### Task 5: Messages

**Files:** Modify `src/data/PhraseTable.ts`, `src/game/Hyperwarp.ts`, `src/game/Docking.ts`. Test: `tests/data/Messages.test.ts`

- [x] Write failing tests that trigger each event and read the text through `TITLE_PHRASES`: HYPERWARP ENGAGED, HYPERSPACE ($1B), HYPERWARP COMPLETE ($19), HYPERWARP ABORTED, ORBIT ESTABLISHED ($1C), DOCKING ABORTED ($1F), TRANSFER COMPLETE ($21).
- [x] Remove `TITLE_PHRASES` entries whose offsets disagree with PHRASETAB (asm 10802 on).
- [x] Implement, run all tests, commit. Update the test counts and the sign-magnitude wording in `README.md` and `CLAUDE.md`: negative positions are two's complement with a separate sign byte.

---

## Track B: UAT suite (branch `feat/uat-suite`)

### Task 6: Driver and journeys

**Files:** Create `src/dev/UatHook.ts`, `uat/run.mjs`, `uat/driver.mjs`, `uat/journeys/*.mjs`. Modify `src/main.ts` (one guarded call), `package.json` (script `uat`), `.gitignore` (`uat/results/`). Test: `tests/dev/UatHook.test.ts`

**Interfaces:** Produces: `window.__uat` with `snapshot()`, `seed(n)`, `step(frames)`, `freeze(on)`, `set(partialState)`; installed only when `import.meta.env.DEV` and the URL has `?uat`. Journeys export `{ name, stage, run(game) }`; `game` offers `press(key)`, `hold(key, frames)`, `step(n)`, `state()`, `screenshot(name)`, `expect(label, condition, detail)`.

- [ ] Test first: the hook is absent without `?uat`, and absent from a production build (`npm run build`, then search `dist` for `__uat`).
- [ ] `npm run uat` starts its own Vite server on a free port, runs journeys in parallel pages with seeded randomness and stepped frames, writes `uat/results/report.json`, `report.md` and screenshots, and exits 1 on any failure. `--only <name>` and `--stage <n>` filter. Target: under 60 seconds.
- [ ] Journeys drive real key presses. `set` is only for arranging a situation, such as arriving beside a starbase; never for the behaviour under test.
- [ ] Stage 1 journeys: title and difficulty; every view key; speed keys; steering each way; firing from both barrels, front and aft; shields on and off; killing a Zylon; being hit with shields up, and down; warp and arrival; warp abort; docking; winning; Escape; replay after an ending; ten minutes of random keys with no page error, bad energy digits or stuck state.
- [ ] Journeys for behaviour that track A has not merged yet are expected to fail. List them in the report as known failures by name, and remove each name when it passes.

### Task 7: Exploration guide

**Files:** Create `docs/uat/README.md`

- [ ] Cover: how to run the suite; how to play live through `?uat`; what correct play looks like for each view, with ROM references; short exploration missions (combat, warp, docking, energy, damage, odd key combinations, window resizing, tab switching); how to judge a bug against the ROM; and the report format (steps, expected, actual, screenshot, seed, severity).
- [ ] Rule: a confirmed bug becomes a failing journey or unit test before it is fixed.
- [ ] Commit.

## Finishing each track

- [ ] `gate full` is green on the final commit, UAT passes, and a fresh reviewer finds nothing blocking.
- [ ] Open the pull request, run `gate publish`, and merge.
