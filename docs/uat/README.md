# UAT guide

How to check that Star Raiders works, by script and by playing. Written for an agent; people can use it too.

Judge the game against the original ROM, not against the code of this port. The annotated source is
`StarRaiders.source.txt` in <https://github.com/lwiest/StarRaiders> (locally `../StarRaiders/`).
"asm 7198" means the line whose second number is 07198.

## 1. Run the suite

```bash
npm run uat                          # everything, about 30 seconds
npm run uat -- --only warp,docking   # some journeys, in every look they have
npm run uat -- --only warp-modern    # one journey in modern graphics only
npm run uat -- --stage 1             # the journeys of one project stage
npm run uat -- --seed 42             # other randomness, 1 to 255 (default 7)
```

From WSL with Windows node: `cmd.exe /c "npm run uat"`. The suite starts its own server on a free
port. Do not pipe it: read the exit code, then `uat/results/report.md` and the screenshots next to it.
Do not run it twice at once in one folder, because both runs write to `uat/results/`. Different folders
are fine. Every run first deletes the old results, so without a report nothing was checked.

| Exit code | Meaning |
|---|---|
| 0 | Everything passed, apart from known failures |
| 1 | Something needs attention |
| 2 | The suite could not run, so nothing was checked. The console says why. Usually it is the setup, but a broken `vite.config.ts` of the game ends up here too |

| Result | Meaning | What to do |
|---|---|---|
| pass | Every check passed | - |
| known failure | Only checks listed in `uat/known-failures.mjs` failed | - |
| unexpected pass | A listed check passes now | Remove its entry, in the change that fixed it |
| not checked | Something could not be checked | Find out why. Never report it as a pass |
| fail | A check failed | Section 5 |
| error | The journey stopped early | The game threw or hung, or the journey is broken |

Always read "This suite does not check" at the end of the report, and look at the screenshots: the
suite knows that something was drawn, not that it looks right.

Journeys whose name ends in `-modern` are the same journeys played in modern graphics.

A busy computer makes a run slower, but does not fail it: a journey stops only when nothing happens for a minute.

## 2. Play live

Start a server on a port nobody uses (3000 may be the owner's) and open it with `?uat`:

```bash
npx vite --port 3417     # then open http://localhost:3417/?uat
```

`window.__uat` exists only with `?uat` and only on the dev server, not in any build.

| Call | Effect |
|---|---|
| `__uat.snapshot()` | The game in plain values: view, energy, message, chart, objects and so on |
| `__uat.freeze(true)`, `freeze(false)` | Stop and restart the clock |
| `__uat.step(10)` | Run 10 game steps while frozen, or 10 frames on the title screen and while paused. Keys work as usual |
| `__uat.frames()` | Frames of 1/60 second so far. A game step takes 1 to 5 of them |
| `__uat.seed(7)` | Fix the randomness. Do it on the title screen to repeat a whole mission |
| `__uat.set({ energyLo: 0x50, objects: { 0: { kind: 'zylon fighter', x: 0, y: 0, z: 3000 } } })` | Arrange a situation, using `GameState` field names. Energy digits are BCD |

Use `set` to get somewhere quickly, never to produce the behaviour you are judging. Objects 0 and 1 are
Zylon ships, 2 is the Zylon torpedo or a meteor, 3 and 4 are your torpedoes. In a starbase sector 0 to 2 are the
starbase. x is right, y is up, z is ahead, in KM.

## 3. What correct play looks like

**Pace.** The original slows down when much is on the screen, and so does the port, in both looks. A game step takes 1.1 frames
of 1/60 second in quiet flight, 1.3 to 1.5 while steering, 3 to 5 during an explosion ahead, and about 3 more
right after a change of view or the keys S, C and T. In this chapter a frame or loop of the game is such a step, and seconds
are for steps of one frame. Sound and keys do not slow down. In classic graphics the picture stands
still during a long step; in modern graphics it must keep moving evenly.

**Everywhere.** The title bar shows messages for a moment. The status bar shows velocity V, kills K,
energy E, the tracked target T, and below that its bearings and range (asm 9790-9823). M tracks the other ship; T puts a C before the target number, and lets the view follow the target. Speed keys 0 to 9 give 0, 1, 2, 4,
8, 16, 32, 64, 96 and 112 (asm 10497), one step a frame. Destroyed engines stop at key 5; damaged ones
do not have this limit (asm 7202-7206), but any damage makes the speed jump about below the chosen
one (asm 9784-9789). Faster flight, shields and the attack
computer use more energy (asm 10532). A letter without a meaning shows WHATS WRONG?.

**Pause (P).** PAUSED in the title bar, or in modern graphics in the middle of the view or above the chart, and silence. Only P, Escape and the help keys work. A key pressed
during the pause does nothing later either.

**Help (? or F1).** Lists the keys, on every screen; `src/input/KeyBindings.ts` defines them. During a mission
it stays at the top and bottom, or in modern graphics in two see-through panels at the sides, the game goes on behind it, and all keys work.
On the Galactic Chart it stands around the grid and the values. In classic graphics four keys, or five with a
gamepad, find no room there and cover part of the grid, but never the row or column of our ship or of the warp target.
They stay where they are until a marker needs their place. It leaves out G, which shows the chart already. The end of a mission closes it.

**Graphics (V).** Classic or modern, on every screen, and remembered for the next visit. Modern graphics show
the same things in the same places and colours, but as smooth shapes and text that glide. Nothing on any screen may be
pixelated, jump or flicker there, and nothing of one look may stay behind after switching. The rules of the game do not change.

**Colours of space.** Greenish while the shields are up, flashing red during RED ALERT, and flashing after a
hit (asm 3773-3789, 4051-4063). Unlike the original, never more than three flashes a second.
Modern graphics fade from one colour to the next.

**Sound.** The suite only sees which pitch and volume the game asks the browser for. **It cannot judge how
anything sounds, so somebody has to listen**: engines that rise with the speed, torpedo, explosions, and beeps
for S, C and T, hyperspace, red alert, damage, starbase messages and a finished transfer. Silent while
paused, after a mission and while the window is hidden.

**Front view (F).** Stars stream outwards. Pressing right moves everything left. Pressing up dips the
nose, so everything moves up; this is how the original works (asm 3371-3417). Torpedoes leave
alternately from the left and right below the centre, shrink with distance, and cost 10 energy. Each
barrel needs 23 frames to reload (asm 6495-6566). A ship is drawn from 8192 KM ($2000) and grows as it nears.
C shows the crosshairs and, at the lower right, the attack computer: a blip for the tracked target, redrawn every
11 frames, and marks that light up when it is centred and in range (asm 4428-4582). A torpedo hits when its
shape touches the ship's shape, so aim at the crosshairs. It sparkles: each pixel is there half of the time, at random, so
a shot that only grazes a ship can miss (asm 3285, 6954-7000). With all marks lit, a torpedo follows the
target, and if the trigger is still held one frame later the other barrel fires too, for another 10 energy (asm
5529-5553, 6506-6530). A tap of a single frame fires one. Fired from the right barrel alone, a torpedo can climb
past its target, as in the original: both rise by the position of the left one. A torpedo older than 14 frames cannot destroy a Zylon basestar, so get close (asm 7009).

**Aft view (A).** Stars shrink towards the centre. Torpedoes fly backwards.

**Tracking computer (T).** With C on too, the view switches between front and aft by itself, one frame after the target
has passed us (asm 3887-3900), and names itself unless another message is showing. F or A by hand then lasts one frame if the target is
on the other side. The scan and the chart stay open. Nothing switches without a target, or with the computer destroyed.
During a warp the target is the marker, so a warp started in the aft view opens the front view; the chart stays if you open it again. A starbase left behind turns the view aft in hyperspace.
A target exactly beside us can make the view go back and forth while we turn, as in the original.

**Long-Range Scan (L).** A map from above with your ship in the centre. Space ahead belongs in the
upper half. Ships, torpedoes and the starbase are dots that flicker in all colours; in modern
graphics their colours glide. While damaged it also shows
objects ahead that are behind and the reverse, in modern graphics both places at once and faint; destroyed, only your ship is left (asm 9493-9498).

**Galactic Chart (G).** 16 by 8 sectors with Zylon groups and starbases; the arrows move the warp marker
(asm 7534-7564). Two flickering dots mark your ship and the destination; in modern
graphics a white dot in a pulsing sector, and a ring. One and two Zylon ships look the same, as in the original. Below are the
energy and targets of the chosen sector, the star date, and a letter for each system that changes colour with
damage. While the radio is damaged or destroyed the chart keeps its old contents. Whole
groups of Zylons move towards starbases, one sector a turn: first after 70 seconds, then about every 35
(asm 8883-9095). A starbase with Zylons on all four sides gives STARBASE SURROUNDED, and is destroyed a turn
later (asm 8901-9010). A mission starts with 27, 36, 45 or 54 Zylon ships and 3, 4, 5 or 6 starbases, by level
(asm 8515-8558).

**Combat.** A kill adds 1 to K, adds 6 points and takes one ship off the sector (asm 7030-7064). Other
ships of the sector take its place, two at a time, from at least 28928 KM ($7100) ahead (asm 5644-5682). They come closer by
themselves, pass, turn around and come back, and follow when you turn away (asm 5555-5588, 5684-5793). A ship within 8192 KM and
about level with you shoots within a few frames after the last torpedo is gone (asm 5795-5849), so an attack ahead brings
about a hit every 3 seconds. Shooting a Zylon torpedo only explodes it, and so does shooting a meteor. Meteors come to every
sector without a starbase, about 20 a minute, and hit like a torpedo; most pass by (asm 5609-5637). At most one meteor or Zylon torpedo is there at a time. A hit costs 100
energy and may damage a system, except in novice missions; DAMAGE CONTROL and the system's name follow. Without shields it ends the mission
(asm 3930-3966). Zylons in novice missions never shoot from behind (asm 5827). As warrior or commander, some attack mainly from there (asm 5708-5714).

**Hyperwarp (H).** HYPERWARP ENGAGED and a target marker; star trails from velocity 128; HYPERSPACE at
254 while the energy shown on the chart is spent; then HYPERWARP COMPLETE and a stop (asm 4736-4887). RED ALERT if
Zylons are there. Above novice the marker drifts, and steering decides where you arrive; without the front view open you
arrive elsewhere (asm 4779-4784). H on the chart opens the front view (the owner's choice; in the ROM the chart stays). A speed key
aborts for 100 energy in every phase, also in hyperspace (asm 7198, 4906). Space does nothing (asm 6503).

**Docking.** Centre the starbase, slightly above the middle, nearer than 512 KM, at speed 0
(asm 6209-6231). ORBIT ESTABLISHED, a transfer vessel comes, TRANSFER COMPLETE: energy 9999 and all
systems repaired. Moving away first gives DOCKING ABORTED. Shooting the starbase destroys it, costs 3 points
and is not a kill.

**The end.** Last Zylon destroyed, Escape, no energy, or a hit without shields: the outcome, a rank and
a class. Space, not in the first second, returns to the title screen, and a new press starts a clean mission.

**Faithful oddities, not bugs.** Your torpedoes ignore your own speed (asm 3424). The last 3 explosion
fragments skip their vertical motion ($A419).

## 4. Exploration missions

Pick two or three, about 10 minutes each. Look at the screen, not only at `snapshot()`. Watch the
browser console throughout. Vary the mission level.

1. **Combat.** Warp to a sector with 3 or 4 Zylons and clear it. Do hits land where you aim? Are the
   explosions where the ships were? Fight in the aft view too, above novice against ships
   that come from behind. Do they arrive, turn and return smoothly, without a jump or a streak?
2. **Warp.** Go near and far, to the edges and corners of the chart, and to your own sector. Steer against the
   drift as commander. Change views, pause, and press H again during the warp.
3. **Docking.** Fly the whole approach by hand. Arrive too fast, too low, off centre. Leave half way.
   Switch views during the transfer. Shoot the starbase.
4. **Energy.** Run everything at speed 9 until it is gone. Run out during a warp, while firing, and while being hit.
5. **Damage.** Set each `subsystemDamage` entry to 1 (damaged) and 2 (destroyed), in the order photons,
   engines, shields, computer, scan, radio. Does the system behave accordingly, and does docking repair it?
6. **Odd keys.** Hold keys, press opposite arrows, press several commands at once, type quickly,
   press Escape and Space at every awkward moment.
7. **Window.** Resize during play, while paused and on the end screen. Zoom the browser. Try a small, tall window.
8. **Tabs.** Hold an arrow key and switch tab or window, then come back. Leave the game in the
   background for some minutes: it should wait, then go on normally.
9. **Again and again.** Play several missions without reloading. Does anything survive from the last one?

## 5. Judge and report a bug

1. Reproduce it from a fresh page with a fixed seed.
2. Find the behaviour in the ROM source. If the port does the same, it is not a bug, even if it looks odd.
3. Check `uat/known-failures.mjs`, the plans and the GitHub issues. It may be known.
4. Report it:

```
Title:      what goes wrong, in one line
Severity:   blocks play / wrong rule / cosmetic
Seed:       and mission level
Steps:      numbered, from the title screen, including any __uat.set
Expected:   with the asm line
Actual:     with values from snapshot()
Screenshot: file
```

If you cannot reproduce it, say so and report what you saw. If you could not check something, say that too.

**A confirmed bug becomes a failing journey or unit test before it is fixed.** Until the fix lands,
list the check in `uat/known-failures.mjs` with the reason.

## 6. Write a journey

A file in `uat/journeys/` exports `name`, `stage` and `run(game)`. `uat/driver.mjs` documents what `game`
offers; `uat/lib/play.mjs` has common manoeuvres.

- `step(n)` counts game steps, `clock()` frames of 1/60 second. Use the clock only for what must happen in real time.
- Meteors are kept away, because one can destroy a ship without shields during any journey. `export const meteors = true` lets them come.
- Act with `press` and `hold`. Use `set` only to arrange the situation.
- Give every check its own label that states the correct behaviour.
- If a check cannot run, call `cannotCheck` with the reason or the label of the check that blocks it.
- Judge the state, or whether something is drawn at a place. Do not test exact pixels or colours:
  with `export const looks = 'both'` the journey also runs in modern graphics. `picture()` reduces any resolution to the
  classic 160x224 layout, and `around(object)` finds an object in it. Shields, a red alert or a hit colour the
  whole space view: compare pictures only when these are the same, about 20 frames after a hit. In modern
  graphics wait 12 frames after any change of colour. Where the looks show something in different places, keep
  a table of regions by `game.graphics`, and ask the same of both.
- To check sound, call `listen()` before `start()`, then `sounds()`.
- Break the game on purpose once, and see the journey fail.
