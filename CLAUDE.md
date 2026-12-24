# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

TypeScript port of Star Raiders (Atari, 1979) — a faithful line-by-line translation of the 6502 assembly ROM to browser-based TypeScript. The port intentionally preserves the original's integer arithmetic, 3-byte coordinates, and even known bugs from the assembly source.

## Commands

```bash
npm run dev          # Vite dev server on localhost:3000
npm run build        # Type-check (tsc) then bundle to dist/
npm test             # Single run, 1090 tests (vitest run)
npm run test:watch   # Watch mode (vitest)
npm run uat          # Play the game in a real browser, about 30 s (docs/uat/README.md)
```

Run a single test file: `npx vitest run tests/math/FixedPoint.test.ts`

## Architecture

### Frame Cycle

`Clock` divides time into frames of 1/60 second → `Pacer` decides which frames have a game step:

- Every frame (the ROM's vertical blank): `main.ts` polls input into `StepInput` → `SoundEngine.update()`. Pause, Escape, help and V act here
- Every game step, 1 to 5 frames long: `controlShip()` → `GameLoop.tick()` → `Motion.capture()`. `Pace.ts` works out its length from the state alone, as the ROM slows down when much is on the screen
- Every display refresh: `Renderer.render(state, progress, time)`, with the `progress` within the present step

A step can start in the middle of a frame. Use `GameState.frame` for real time, `count256` for game steps.

### Module Layout

- **`core/`** — `GameLoop` (33-phase tick mirroring asm GAMELOOP), `GameState` (all mutable state, mirrors zero-page $62-$E3), `Clock` (frames and refreshes), `Pacer` and `Pace` (when a game step runs, and how long the ROM took for it)
- **`math/`** — Integer-only arithmetic: `PositionVector` (3-byte coordinates), `Rotation` (Minsky/HAKMEM-149), `Projection` (8-iteration binary division), `FixedPoint` (helpers, and `randomByte` for the ROM's RANDOM)
- **`data/`** — ~14 read-only lookup tables extracted verbatim from the disassembled ROM. Comments cite assembly line numbers.
- **`display/`** — Pure renderers (read `GameState`, write to `ImageData`). `Signals` has the background colors for shields, alert and hits (at most 3 flashes a second); `Instruments` computes what the control panel says about the tracked target; `HelpRenderer` draws the help over the finished picture; `EnemyArrows` points to the Zylons the view does not show, in god mode. `modern/` draws every screen again as smooth shapes and text, with nothing from the classic renderers but their colors (`signals`, `panelColor`) and shared texts; it works in scan lines in both directions, and `Motion` and `Glide` blend between game steps. Native resolution 160×224 scan lines: 0-15 title bar, 16-207 space view, 208-223 control panel. A playfield row (`pixelRow`, 0-95) is 2 lines tall; a ship-shape row is 1 line tall. `ScreenGeometry` fills the window at the NTSC 12:7 pixel aspect ratio: it enlarges the buffer in whole steps, then scales that down smoothly so pixels stay even. The V key switches between two `Renderer`s that each draw every screen, `CompositeRenderer` (classic) and `modern/ModernRenderer`. Renderers never change `GameState` or use the game's random numbers (`Shimmer` has its own).
- **`game/`** — Combat (torpedoes hit when the drawn shapes touch, by the tables in `DrawnShapes`), Tracking (which target the instruments follow, and with T on the view that shows it), AttackComputer, Homing (torpedoes fired at full lock-on follow their target), Scan, Damage, Docking, GalaxyMap, Controls, Hyperwarp, Maneuver (Zylon ships, their torpedoes, meteors), Energy, Scoring, Mission (`endMission` is the only code that ends a mission), GodMode (a hidden cheat: type `xxxxx` or load with `?god`; ROM files read `state.godMode` in one-line guards, which must stay)
- **`input/`** — `KeyBindings` is the only list of keys and buttons, for input and help alike. `KeyboardInput` + `GamepadInput` both write to shared `InputState` struct; `StepInput` collects it until the next game step
- **`guide/`** — The player guide, `guide.html` at the root (a second page of the build): `Controls` makes its controls table from `KeyBindings`, with a test that every action has words; `GuideOverlay` opens it over the game from a "How to play" button (title screen, end screen, paused, or help open), pauses a running mission, and keeps keys from the game while open. Player documentation lives in `guide.html`, not the README
- **`audio/`** — `SoundEngine` empties `GameState.soundQueue`, which game code fills; `PokeyDriver` computes POKEY's registers as the ROM does (no Web Audio); `AudioMixer` plays them. Uses `Math.random`, never the game's `randomByte()`

### Space Object Model

49 objects stored as parallel `Uint8Array`s in `GameState.obj`:
- 0-1: Zylon ships, or starbase wings (PLAYER0/1)
- 2: Zylon torpedo, meteor, or starbase centre (PLAYER2)
- 3-4: Player torpedoes / hyperwarp marker / transfer vessel (PLAYER3/4)
- 5-16: Stars (12 objects)
- 17-48: Explosion fragments / star trails

Objects 0-2 with z = 0 are empty slots. After moving one, call `keepTarget`: Zylon ships fly through z = 0.

### Critical Conventions

**No floating point in game logic.** All calculations use integer arithmetic with explicit byte-level overflow/truncation matching the 6502. Floats only appear in canvas pixel writes and Web Audio frequency calculations.

**Coordinates.** Positions are `{ sign, hi, lo }` (3 separate bytes per axis). Negative positions are two's complement with a separate sign byte: sign 1 = positive, 0 = negative, so -256 is `{ 0, 0xFF, 0x00 }`. Velocities are sign-magnitude in 1 byte: bit 7 = sign, bits 6-0 = magnitude.

**BCD energy.** Energy values (`energyHi`, `energyLo`) use binary-coded decimal, matching the original's decimal arithmetic.

**Bug preservation is intentional.** The torpedo forward-motion skip (objects 3-4 skipped in z-motion loop, mirroring asm $A3C1) and the Minsky rotation random hack (`LFSR | 0xBF ^ TERM2.lo`) are faithful reproductions. Do not "fix" these.

**Assembly line references.** Comments throughout cite original assembly line numbers (e.g., "asm line 2962"). Preserve these when editing.

### Config

- Path alias: `@/*` → `src/*` (configured in tsconfig, vite.config, vitest.config)
- ESM package (`"type": "module"`)
- TypeScript strict mode with `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`
- Zero runtime dependencies — only devDependencies
