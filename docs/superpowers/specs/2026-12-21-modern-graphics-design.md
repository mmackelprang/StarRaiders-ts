# Modern graphics mode: design

Status: approved by the owner 2026-12-21, with a UAT suite added. Plan: `../plans/2026-12-21-roadmap-and-stage-1.md`.

## Intent

Play the same Star Raiders, with graphics drawn as smooth shapes instead of enlarged pixels.
The owner's words: "same overall gameplay, but fonts and graphics are shapes rather than pixelated
and smoothly move instead of jumping. Zylons scale nicely as they approach, fonts are a nice
sans-serif (modern looking) font, galactic chart / long range scan has the same basic look and feel,
but components are not pixelated. Same concept applies to attack computer and while warping."

A separate project covers "real" 3D. This one stays close to the original.

## Goals

- A classic player recognises every screen: same layout, same colours, same information.
- Shapes and text are sharp at any window size and on high-density displays.
- Objects move and grow continuously, with no snapping to a grid or to size steps.
- One key switches classic/modern at any moment without affecting the game in progress.
- A full game can be played from start to finish (Part 0).
- Instruments the port never finished work in both modes (Part 1).

## Not included

- 3D models, lighting, ship rotation, new gameplay, new sounds, touch controls.
- Game rules or timing that depart from the ROM. Classic mode keeps its pixels.

Zylon attack logic and meteors were on this list too. The owner included them on 2026-12-21 (issue #25):
`src/game/Maneuver.ts` follows MANEUVER (asm 5524-5849), checked against the ROM's own code. Meteors came
with it because the same routine creates them, in the object of the Zylon torpedo.

Automatic view switching by the tracking computer (T) was on the list as well. The owner included it on 2026-12-22,
because Zylons now attack from behind. `viewKeyForTarget` in `src/game/Tracking.ts` follows asm 3887-3900: it presses F or A
when the open one of these views does not show the target, in every game step, and only with a working attack
computer. Two details differ from the ROM. There a destroyed ship, or one left behind by a
warp (asm 4969-4976), flies on unseen, and once it has passed us the view turns aft to nothing; here it has no position, so the view stays. And the port names the new view in the title line, which the ROM
never does, unless that would take away another message.

What would make this a failure even if it works: it feels like a different game, or the two modes
disagree about where something is or whether a shot hit.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen by the owner)** | A second renderer drawing 2D shapes on the browser canvas | No libraries, closest to the original; ships stay flat and face the player |
| B | 3D models with WebGL | Ships could bank and turn; much more work, a runtime library, invented ship rotation |
| C | Smooth the existing 160x128 image | Cheap, but gives blurry pixels, not shapes |

## Constraints

- Game logic stays integer-only and faithful to the ROM (`CLAUDE.md`). Decimals are allowed only in
  the modern renderer.
- "Classic" means the ROM's behaviour. Where the port differs from the ROM today, both modes follow
  the ROM.
- Renderers read `GameState` and never change it. Collisions keep using the classic integer pixel
  positions, so results are identical in both modes.
- No runtime libraries. A bundled font file is an asset, not a library.
- The ROM source for reference is `../StarRaiders/StarRaiders.source.txt`. Numbers below called
  "asm" are its assembly line numbers.

## Part 0: make a full game playable (both modes)

| Problem today | Change |
|---|---|
| Left/right steering is reversed. Up/down is right only because two mistakes cancel out | Pass the joystick value straight to the rotation (asm 3379, 3401) and make stick-up -1, as on the Atari: bit 0 of PORTA is up, so STICKINCTAB (asm 10570) gives -1 despite its comment. Up still dips the nose, as in the original, and the chart marker moves the way you press |
| Kills never reduce the Galactic Chart count, so the mission cannot be won | Follow COLLISION (asm 7031-7054): reduce the sector count, handle a destroyed starbase, and do not count Zylon torpedoes as kills |
| Starbases never appear in space, so docking is impossible | Place the three-part starbase in slots 0-2 with its centre in slot 2, correct the docking check to slot 2, and clear the starbase flag on leaving |
| Wrong title messages: entering hyperspace says STARBASE SURROUNDED, completing a warp says STARBASE DESTROYED, reaching orbit says HYPERSPACE, a finished transfer says nothing | Use the ROM's message codes |
| Escape does nothing, and a finished game never returns to the title | Escape ends the mission. A finished mission shows its outcome and rank, then Space returns to the title screen |

Found later: the ROM draws each space-view row two scan lines tall (asm 9458-9460). The port drew one, so
its picture was squashed. Both modes now use a 160x224 picture: 16 title, 192 space view, 16 panel lines.

## Part 1: finish the missing instruments (both modes)

These are missing or show fixed placeholder text today. Modern mode cannot redraw what does not
exist, so they come first, drawn in classic style.

| Instrument | Today | Needed |
|---|---|---|
| Attack computer (front view) | Not drawn, no logic | Frame, target blip and x/y/z lock-on markers: UPDATTCOMP (asm 4428 on), shapes in DRAWLINESTAB (asm 10610 on) |
| Crosshairs (front and aft) | Not drawn | From DRAWLINESTAB. Shown with the attack computer on, as in the ROM |
| Tracked target | Always 0 | Follow the ROM: the live Zylon (asm 3855-3885), the starbase in its sector (asm 6168), the target marker during warp (asm 4750). M switches between two Zylons (asm 7324). Feeds the blip, T, and bearings |
| Status bar: theta, phi, range | Always zero | Computed from the tracked target as in UPDPANEL |
| Long-Range Scan | Stars and debris only, drawn upside down | Also Zylons and other ships. Space ahead of the ship is in the upper half (asm 9500-9510) |
| Chart: H (owner request, 2026-12-22) | The chart stays open, as in the ROM | The front view opens, so that the player can steer. The one intended departure from the ROM here |
| Chart: departure and arrival markers | Not drawn | Drawn from the warp row and column already in `GameState`. |
| Full-screen signals | Not drawn | Background tint while shields are up, red alert, and the flash when hit (asm 3773-3789, 4051-4063) |
| Chart: warp energy, targets, star date, damage letters | Fixed text | Live values. Star date needs a counter driven by the existing clock timer |
| Pause | Screen freezes, no message; firing and steering still act | "PAUSED" in the title bar; firing, steering and commands other than P, Escape and the graphics key are ignored. Unpausing restores the title bar |
| Help overlay (owner request) | None | `?` or F1 shows every key over the running game. Semi-transparent, in both modes, on every view |
| Sound effects | Written but never triggered | Played as in the ROM |

Full lock-on also works as in the ROM, by the owner's decisions of 2026-12-21, which replace the earlier
"display only": torpedoes fired then follow their target (asm 5529-5553, 6684-6697), and a trigger still held in the
next game step launches a second torpedo (asm 6506-6530). The aft view has no lock-on, so it has neither. Three
details differ from the ROM: changing the view cancels a second torpedo that is due, so does pausing, and a destroyed
computer has no lock-on.

The ROM view is centred on row 50 and the port on row 48, so crosshair and attack computer rows from
DRAWLINESTAB move up by 2. Otherwise shots would not line up with the crosshairs.

### Original pace (both modes)

Decided by the owner on 2026-12-22, for both looks and without a switch. The ROM slows down when much is on the
screen. At a steady 60 steps a second, fights ran 1.6 to 2.7 times too fast.

- `src/core/Pace.ts` works out how long the ROM would take for a game step, in processor cycles. The numbers come from
  about a million loops of the ROM in an emulator that counts cycles, including those the display takes away. Averages:

  | Situation | Frames of 1/60 second per step |
  |---|---|
  | Front view, nothing special | 1.1 |
  | Steering on one axis, on two axes | 1.3, 1.5 |
  | Explosion ahead, without steering, on one axis, on two axes | 3.4, 4.0, 4.6 |
  | Explosion behind us, front view | 1.8 |
  | Galactic Chart, Long-Range Scan at rest | 1.0 |
  | Once: a new view, or the keys S, C and T | about 3 more |

- A step does not take a whole number of frames. The ROM's vertical blank only sets a flag (asm 3158-3162), so a loop of
  1.3 frames is followed at once by the next one, in the middle of a frame. Only a loop shorter than a frame waits.
  `src/core/Pacer.ts` does the same.
- The length of a step follows only from the state of the game. The same seed and keys give the same game on
  every display and in both looks.
- 60 times a second, as in the ROM's vertical blank: sound. Also input, the flash limit, fades of colour and the wait on the
  end screen. A key or a trigger press during a long step counts for the next one. Pause, Escape, help
  and the graphics key act at once.
- Classic graphics hold the picture during a long step, as the ROM did. Modern graphics keep moving.

### Hits (both modes)

The ROM draws each pixel of a photon torpedo only half of the time, at random (asm 3285, 3302, 3319), and its hit
test sees that picture, which shows the positions of the loop before (asm 6954-7000). So a shot that only
grazes a ship can miss. `notePicture` in `src/game/DrawnShapes.ts` does this once per game step for both looks. Classic graphics
show the gaps, modern graphics draw the whole torpedo.

## Part 2: the modern renderer

### Structure

- Both renderers offer the same operation: draw this `GameState`. The main loop calls the active one.
- Instrument values (bearings, lock-on, chart text, damage) are worked out once, outside the
  renderers, and shared by both modes.
- The title screen moves out of `main.ts` and gets a classic and a modern version.
- Modern mode draws on a canvas at the display's true resolution. It keeps the classic 160x224
  layout as its coordinate system, including the wide 12:7 pixel shape, so everything lands in the
  same place. Circles must look round after that stretch.

### Smooth motion

- The game advances at the pace of the original, up to 60 steps per second (see "Original pace"). The
  screen redraws on every display refresh.
- Each redraw blends object positions between the last two game steps, over the whole length of the
  step, then projects them with decimals. It does not use the classic pixel positions.
- An object that was just created, recycled or removed is not blended, so nothing streaks across the
  screen.
- Size follows distance continuously. It matches the classic sprite size at each classic size step,
  and objects vanish at the same distance as in classic.

### What each thing looks like

| Element | Modern version |
|---|---|
| Zylon fighter, cruiser, basestar | Filled silhouettes traced from the largest classic sprite, same grey, with a thin lighter edge. The basestar shifts colour as in the ROM, in both modes, using a random source separate from the game's |
| Starbase, transfer vessel | Same treatment, in their classic colours |
| Torpedoes | Round glowing ball in the classic purple, with a gentle shimmer |
| Stars | Small round points that grow slightly and brighten as they near |
| Explosions | The same 32 fragments as glowing dots that fade out |
| Hyperwarp | Star trails become continuous light streaks; the target marker is a clean outlined marker |
| Crosshairs, attack computer | Thin sharp lines in the same place and proportions; the blip glides |
| Galactic Chart | Same 16x8 grid. Zylon groups and starbases are clean icons that still show group size at a glance. The current sector pulses gently |
| Long-Range Scan | Same top-down map, round blips, clean ship icon at the centre. While damaged, every object is shown at its true and its false place, both faint, where classic flickers between them |
| Title bar, status bar | Same blue bands and text colours, in the sans-serif font |
| Full-screen signals | Same meaning and colours, as soft fades instead of rapid full-screen flashing |
| Mission end | Outcome and rank, centred in the sans-serif font |
| Pause | "PAUSED" centred over a slightly dimmed view. On the chart above the grid, without dimming, so that a player can plan |

Colours come from the classic palette, with one departure: where the title bar, status bar and chart turn
pink (energy below 1000) or orange (shields fail), classic text is hard to read, down to a contrast of 1.5:1.
Modern text, chart lines and icons keep their colour on the blue bar, and take the nearest lighter or darker shade of it
that reaches 4.5:1 on the others, also while the bar fades. The lines between sectors keep a contrast of about 2:1. Glow stays subtle: no motion blur or screen shake.

Text uses Inter (open licence), bundled so the game works offline, with the system sans-serif as
fallback. Digits are equal width so readouts do not jitter.

### Switching

- V switches modes during play and on the title screen. It is unused today.
- The choice is remembered between visits. The first visit starts in classic.
- If the saved choice cannot be read, the game starts in classic without an error.

## Order of work

1. Torpedo and movement speed fixes (done).
2. Part 0, with the UAT suite built alongside it.
3. Part 1, starting with pause.
4. In parallel with step 3, in its own working copy: modern renderer: switching, space view and smooth motion.
5. Modern title and status bars, attack computer, chart, scan, warp, title screen.

The game stays playable after each step.

## How we know it works

- Automated tests cover a mission won by destroying the last Zylon, a full docking, instrument values against ROM rules, blending (including new and recycled
  objects), size against distance, switching, and remembering the choice.
- A test runs the same inputs in both modes and confirms the game state is identical.
- Every screen is checked in a real browser in both modes, with side-by-side screenshots for the owner.
- Modern mode holds 60 frames per second at 1920x1080 on the owner's machine.

## UAT suite

A repeatable suite that drives the real game in a real browser, for an agent to run at every stage.

- Scripted journeys with pass/fail results and screenshots, runnable with one command.
- An exploration guide for an agent: what to try, what correct play looks like, how to report a bug.
- Each bug found becomes a failing journey or unit test before it is fixed.
- Once modern mode exists, every journey runs in both modes.

## Left to the builder

File and class names, how the shared instrument values are stored, exact outline points, glow and
line widths, and how blending detects a new object.
