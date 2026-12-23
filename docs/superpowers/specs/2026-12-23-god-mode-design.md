# God Mode — Design

Status: reviewed (builder check done; owner answered X behaviour and G9), awaiting owner approval. Branch `feat/god-mode`.

---

## Intent

A hidden cheat mode for two uses:

1. **Dev testing** — reach any part of the game (late sectors, docking, warp, end of mission)
   without dying or running dry on the way.
2. **Younger grandkids** — let small children play and win without the game being hard.

It ships in the public build and can be switched on there. It is **undocumented**: not in the
help screen, the README, or `KeyBindings`. (The repo is public, so it is hidden, not secret.)

## Goals

With god mode on:

| # | Cheat | Owner's words |
|---|-------|---------------|
| G1 | Energy never runs out | "user can't run out of energy" |
| G2 | Zylon torpedoes (and meteors, which share the slot) never damage or destroy our ship | "torpedos can't damage the user's ship" |
| G3 | Starbases cannot be lost — neither surrounded by Zylons nor hit by our own torpedo | "starbases can't be destroyed" |
| G4 | Edge-of-screen arrows point at enemies not in view, in a sector with Zylons | "arrows showing where enemies are" |
| G5 | The computer locks on to an enemy that is nearby/visible, and torpedoes fired at lock-on always hit it | "auto-locks … torpedos also lock on" |
| G6 | No subsystem damage | from the extras list, owner: "all of the items" |
| G7 | Hyperwarp always lands on the chosen sector | extras |
| G8 | A key that destroys every Zylon in the current sector | extras |
| ~~G9~~ | ~~The galactic chart is always complete and current~~ — dropped, see G9 | extras |
| G10 | A small marker on screen while god mode is on | extras |

## Non-goals and anti-goals

- **Anti-goal: any change with god mode off.** The port's point is faithfulness. With the flag
  off, every code path, every `randomByte()` call, and all 1017 existing tests must be
  unaffected. A god-mode guard must be a pure early-out or skip, never a rewrite of ROM logic.
- **Anti-goal: ROM files losing their shape.** ROM-faithful modules get one-line guards only;
  all cheat behaviour lives in one new module.
- Not a level editor or general debug console — `window.__uat` (dev only) already covers that.
- No gamepad toggle (keyboard only).
- No change to scoring or rank rules (see *Builder's calls*).

## Activation

- **Toggle:** type `xxxxx` — five presses of `KeyX` in a row. Typing it again turns it off.
  `KeyX` is bound to nothing (keyboard or gamepad), so the presses have no other effect.
- Works on the title screen, in a mission, and while paused.
- **Lasts for the page.** Survives new missions and returning to title; a reload turns it off,
  so a grandkid session does not leak into a real game.
- **`?god` URL flag** turns it on at load, for dev testing (`localhost:3000/?god`). Works in the
  public build too, which is fine.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | `if (godMode)` guards at each site, cheat logic inline in the ROM files | Explicit and testable; but lock-on and clear-sector logic would land inside ROM-faithful files, spread over ~8 files | Rejected |
| B | Leave game code alone; a post-step "fix-up" phase refills energy, repairs, restores starbases | Fewest files; **cannot work**: death with shields down calls `endMission` inside the hit, a lost starbase has already become 2 Zylons and cost score, messages and sounds have fired | Rejected |
| **C** | **New `src/game/GodMode.ts` owning flag, keyword, lock-on, clear-sector and guard predicates; ROM files get one-line guards only where something must be prevented before it happens; renderers draw arrows and marker** | Slightly more structure than A; ROM files stay nearly untouched; the whole feature is in one file, easy to find or remove | **Chosen by owner** |

## Design

### The flag

- `GameState.godMode: boolean`, **not** reset by `GameState.reset()` (so it survives missions;
  see `GameState.ts:254`). Game logic only receives `GameState`, so the flag must live there
  rather than in `DisplayOptions`. Renderers read it from the state they already get.
- `GodMode.ts` exports `isGod(state)` and `toggleGod(state)`.

### Keyword detection

- In `KeyboardInput.onKeyDown`, **ignore** key repeats (holding X is one press). Count consecutive `KeyX` downs; any other key resets the
  count. On the fifth, set a flag that `pollInput` (main.ts) applies via `toggleGod(state)`.
- `?god` is read once in `main.ts` at startup.
- **Owner decision:** `KeyX` keeps its ROM behaviour. It reaches the game as
  `GameCommand.Unknown`, which shows "WHATS WRONG?" (`Commands.ts:117`, no sound), so typing
  the code flashes that message. That is accepted; X is not swallowed.
- **Test constraint** (`tests/display/Help.test.ts:59-63`): any key whose single press gives a
  non-idle `InputState` other than `Unknown` must appear in help. So the detector keeps its
  count inside `KeyboardInput`, not in `InputState`; only the fifth press may change
  `InputState`. The same holds for `B` with god mode off (see G8).

### G1 Energy

- `subtractEnergy` (`Energy.ts:14`): early return when god mode is on, next to the existing
  `isDemoMode` return. Energy holds at its current value; score is not docked for it either.

### G2 Hits on our ship

- `processPlayerHit` (`Combat.ts:354`): with god mode on, keep the explosion, torpedo removal,
  `torpedoDelay` and sound (the child should see they were hit), but skip `applyDamage`,
  `endMission('destroyed')` and `subtractEnergy`. Shields down or up makes no difference.
  Background flash: use `HitBadness.ShieldsHit` (the harmless flash) in both cases.

### G3 Starbases

- `destroySurroundedStarbases` (`GalaxyMap.ts:90`): skip entirely in god mode — the starbase
  stays, no score loss, no "STARBASE DESTROYED". The "SURROUNDED" warning may still show
  (harmless). Zylon units keep hunting it, which is fine.
- `processHit` starbase branch (`Combat.ts:229`): in god mode the torpedo is spent but the
  starbase stays on the chart and the score is not docked.

### G4 Enemy arrows

- Shown in **front and aft views only** (not chart or scan), in a sector with Zylons, not
  during hyperwarp.
- For each live Zylon ship slot (0-1; not torpedoes or meteors) that is **not visible in the
  current view**, draw an arrow at the playfield edge pointing toward it, placed along the edge
  by its x/y direction. Enemies behind the current view (`zSign` on the other side) get an arrow
  at the bottom centre with a "turn around" form (e.g. double chevron), since x/y direction alone
  would be misleading.
- Drawn in both renderers: classic as pixels into the `ImageData` before the title line
  (`CompositeRenderer`), modern as canvas shapes in scan-line units (`ModernRenderer`), in a
  colour distinct from targets. Pure reads of `GameState`; no changes to state, no game randoms.
- Visibility test: classic uses `state.pixelColumn/pixelRow` (-1 when not on screen,
  `GameLoop.ts:190-260`); modern may use the same, or `projectSmooth` for smooth motion.

### G5 Auto lock-on and sure hits

- New god-mode phase in `GameLoop.tick`, immediately after `updateAttackComputer` /
  `updateTracking` (phase 23):
  - If a Zylon ship (slot 0 or 1) is alive and **visible in the current front or aft view**,
    set `plTracked` to the nearest such one and set `lockOnMarkers` to all three
    (`LOCK_ON.x|y|z`), with `lockOnLife = 0`. This works whether or not the attack computer is
    on, and the lock-on display shows it when the computer is on.
- Firing then goes through the normal path: `noteShot` keeps the lock, `noteTarget` sets
  `isTracking = 1` and the second torpedo follows, as in the ROM.
- **Sure hit:** in god mode, a tracking torpedo flies **visibly** to its target and hits it
  within its lifetime — it is not an instant kill. The builder chooses the mechanism; the
  suggestion is a god-mode step that sets the torpedo's velocity (all three axes) straight at the
  target, strong enough to arrive within its lifetime, letting the existing collision check
  score the hit. It must count as a normal kill (`processHit`).
- **Basestars:** in god mode a locked torpedo destroys a basestar regardless of torpedo age
  (`BASESTAR_TORPEDO_AGE` check in `processHit`), so a child can finish a sector.

### G6 Subsystem damage

- `applyDamage` (`Damage.ts:27`): early return in god mode (already unreachable from G2, but also
  covers any other caller).
- **Turning god mode on repairs all subsystems** (`repairAllSubsystems`). Turning it off does
  not restore damage.

### G7 Exact hyperwarp

- `engageHyperwarp`: `veerMask = 0` in god mode (no veer).
- `moveArrivalMarker` (`Hyperwarp.ts` ~141): early return in god mode, so the arrival stays the
  sector chosen at engage, in every view (this also neutralises the random `blindOffset` in the
  aft and chart views).

### G8 Clear sector

- **Key `B`** ("bomb"), only while god mode is on; with god mode off it stays an unbound key
  (`Unknown`, "WHATS WRONG?"), as the help test requires. Not in `KeyBindings` or help. With
  god mode on it does not show "WHATS WRONG?".
- Effect, in a Zylon sector, outside hyperwarp: every Zylon ship in the sector is destroyed —
  the visible ones explode (`initExplosion`) and are removed, and the sector's count on
  `galaxyMap` drops to 0. Score and `killCount` rise as for normal kills (+6 each, one per ship
  counted on the map). If no Zylons are left anywhere, the mission ends `'complete'` as normal.
  Nothing happens in a starbase or empty sector.
- Applied as a god-mode command at the next game step, through `StepInput`, not mid-step.

### G9 Revealed chart — dropped

- **Owner decision: dropped.** The ROM chart has no fog of war: `updateChart`
  (`Hyperwarp.ts:199-203`) copies `galaxyMap` into `chartMap` every step the chart is open, and
  freezes only with a damaged radio, which G6 prevents. Nothing visible would change.

### G10 Marker

- A small `GOD` in the top-right corner of the title bar, dim colour, in both renderers, on the
  title screen and in a mission. Drawn after the title line text.
- Toggling plays a short existing beep (e.g. the damage-report or starbase-message beep) so the
  person typing knows it took.
- `UatHook` snapshot gains `godMode`, so UAT can assert it.

## Testing

- **All 1017 existing tests stay green** — this is the "god mode off changes nothing" check.
- New `tests/game/GodMode.test.ts`, one or more tests per goal G1-G10, driven the way existing
  tests are (`new GameState(); state.reset(); state.godMode = true; …`):
  - G1 energy unchanged after `subtractEnergy`, including at 0.
  - G2 hit with shields down: no game over, energy and damage unchanged.
  - G3 surrounded starbase survives a map turn; own torpedo on starbase leaves it on the chart.
  - G5 visible Zylon → full lock-on; a fired tracking torpedo hits within its lifetime (drive
    `GameLoop.tick`); basestar dies to a locked torpedo.
  - G6 no damage applied; turning on repairs.
  - G7 arrival sector equals the chosen one after a warp, in front, aft and chart views.
  - G8 clear-sector empties the sector, scores, ends the mission on the last Zylon.
  - Keyword: five `KeyX` toggles; four plus another key does not; repeats ignored; `?god`.
  - Each guard also tested **off**, asserting the ROM behaviour (where not already covered).
- Display tests for arrows (an off-screen Zylon produces an arrow, an on-screen one does not,
  a Zylon behind gives the turn-around arrow) and the marker, for both renderers.
- **UAT:** `npm run uat` plus a manual browser run with `?god`: type `xxxxx`, see the marker,
  take a hit with shields down, warp, press B, finish a mission.

## Builder's calls (made in design, owner may override)

- Clear-sector key is `B`.
- Turning god mode on repairs damage; turning it off leaves energy and systems as they are.
- Arrows only for Zylon ships, not their torpedoes or meteors.
- Score and rank are computed normally; there is no "cheated" mark on the end screen beyond the
  `GOD` marker. (Rank is meaningless in god mode, and that is acceptable.)
- The "STARBASE SURROUNDED" warning still appears in god mode.
- A short note in `CLAUDE.md` (developer docs) names `GodMode.ts`, so future agents do not
  "fix" the guards; nothing in help, README or `KeyBindings`.

## Left to the builder

- Exact arrow shapes, colours and edge placement in each renderer.
- The sure-hit mechanism (within the G5 constraints).
- Which existing beep the toggle plays.
- Clearing a sector when two ships are visible: there is one explosion at a time (objects
  17-48), so one may simply vanish.
- How auto lock-on interacts with `M` (manual target switch).
- Where the sure-hit step runs (after `steerTorpedoes` is the natural place).
- File split for tests.
