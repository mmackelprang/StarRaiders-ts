# Star Raiders — TypeScript Port

A faithful browser-based recreation of **Star Raiders** (Atari, 1979), ported line-by-line from the original 8 KB 6502 assembly ROM to TypeScript.

Star Raiders was one of the first home console games to feature real-time 3D space combat, a strategic galactic map, energy management, and subsystem damage — all running on an Atari 800 with 8 KB of ROM. It was a landmark title that influenced space combat games for decades, from Elite to Wing Commander.

This port preserves the original's integer arithmetic, 3-byte coordinate system, 33-phase game loop structure, and even intentional bugs from the assembly source. No game logic uses floating point — every calculation mirrors the 6502's byte-level behavior.

## Prerequisites

- [Node.js](https://nodejs.org/) 18 or later
- npm (included with Node.js)

## Setup

```bash
cd StarRaiders-ts
npm install
```

## Running

**Development server** (hot reload):

```bash
npm run dev
```

Open the URL shown in the terminal (typically `http://localhost:3000`). Browsers allow sound only after a key press or click in the window.

**Production build:**

```bash
npm run build
npm run preview
```

**Tests:**

```bash
npm test              # single run (1008 tests)
npm run test:watch    # watch mode
```

**Play-testing in a real browser** (about 30 seconds; see [docs/uat/README.md](docs/uat/README.md)):

```bash
npm run uat
```

## Controls

Press **?** or **F1** at any time, also on the title screen and while paused, to show the keys. The title screen lists all of them. The same key hides them. During a mission the keys stand at the edges of the view and the game shows through, so you can go on fighting. Gamepad controls are listed once the browser has seen the gamepad: press one of its buttons.

### Flight

| Key | Action |
|-----|--------|
| Arrow keys, or I J K N | Steer (joystick) |
| Space | Fire photon torpedoes |
| 0-9 | Set speed (0 = stop, 9 = maximum) |

### Views

| Key | View |
|-----|------|
| F | Front view — main combat view |
| A | Aft view — look behind your ship |
| L | Long-Range Scan — overhead z-x plane map |
| G | Galactic Chart — strategic 16x8 sector map |

### Systems

| Key | System |
|-----|--------|
| S | Toggle shields (on/off) |
| C | Toggle attack computer (targeting display) |
| T | Toggle tracking computer: the view switches between front and aft by itself to follow the target, while the attack computer (C) is on too. The letter before the target number becomes C |
| M | Track the other Zylon ship |
| H | Engage hyperwarp (from Galactic Chart) |

### Game

| Key | Action |
|-----|--------|
| Enter or Space | Start the mission (title screen) |
| P | Pause / unpause. The title line says PAUSED, or in modern graphics the middle of the view or the space above the chart |
| Escape | Abort mission |
| ? or F1 | Show / hide the help. On the Galactic Chart it leaves both markers and the values clear |
| V | Classic or modern graphics (works everywhere, and is remembered) |

**Classic** graphics show the game as the Atari did. **Modern** graphics draw everything as smooth shapes and text that glide instead of jumping: the same places, information, colors and rules in another look.

### Gamepad

The game also supports standard gamepads. The left stick or d-pad steers, and the A or B button fires.

## How to Play

### Objective

Destroy all Zylon ships on the Galactic Chart before they surround and destroy your starbases. Manage your energy carefully — running out ends your mission.

### The Galactic Chart

Press **G** to view the strategic map. The chart is a 16x8 grid of sectors. Each sector may contain:

- **Empty space** (blank)
- **A group of up to 4 Zylon ships** (one icon for one or two ships, then one for three and one for four, as in the original)
- **A starbase** (special icon) — dock here for repairs and refueling

Two dots flicker on the chart: your ship and the hyperwarp destination. In modern graphics your ship is a white dot in a pulsing sector, and the destination a ring. Move the destination with the joystick (arrow keys), then press **H** to engage hyperwarp. The front view opens by itself, so that you can steer (in the original the chart stays open). Below the grid the chart shows the energy that this warp costs, the Zylon ships in the chosen sector, the star date, and a letter for each subsystem (photon torpedoes, engines, shields, computer, long-range scan, radio), which changes color when it is damaged and again when it is destroyed (in modern graphics it also gets a frame, then a filled box).

Zylons will gradually advance toward your starbases. When they occupy the sectors to the north, east, south and west of one, the title line warns STARBASE SURROUNDED. Destroy one of the four units before they move again, or the starbase is lost.

### Combat

When you enter a sector with Zylons, the title line shows RED ALERT and the background flashes. You'll see enemy ships in the Front view. Use the joystick to steer and **Space** to fire photon torpedoes. You can fire up to two torpedoes at a time, alternating from left and right barrels.

Time slows down while something explodes or you steer, as on the original machine.

Your torpedoes must touch a ship as it is drawn, and they sparkle, so a shot that only grazes a ship can miss. So aim with the **crosshairs** of the attack computer (C). A Zylon basestar, which flickers in all colors, can only be destroyed from close up. The box at the lower right shows where the tracked target is. Its marks light up one after another: left and right when the target is level sideways, then the vertical ones, and those at the bottom when it is in range too. With all of them lit, your torpedoes follow the target, and one press fires both barrels unless you let go at once. That costs twice the energy. The Aft view has no lock-on.

The control panel shows the tracked target after T, and below that its bearings and range. Hold Right while the first bearing (theta) is positive and Down, which lifts the nose, while the second (phi) is positive, until both are 00. A minus sign before the range means that the target is behind you. Press **M** to track the other ship. The **Long-Range Scan** (L) shows your surroundings from above: whatever is ahead of you is above your ship.

New ships appear far ahead and come to you. They fly past, turn around and attack again, and turning away does not shake them off: they follow your turns. While a ship is near and about level with you, it shoots again soon after its last torpedo is gone. Its torpedoes home in on you, the more so the higher the level. On all levels but Novice ships also shoot from behind you, and Warriors and Commanders meet some that prefer to stay there, so watch for the minus sign before the range and use the Aft view (A). A Zylon torpedo can be shot down.

With the attack computer (C) and the **tracking computer** (T) both on, you need not watch for that sign: the view turns aft by itself when the tracked target passes you, and back to the front when the target is ahead again. The ship that fires becomes the target. As in the original, F and A then have no lasting effect while the target is on the other side; turn T off to look around freely. The scan and the chart stay open. If you start a warp in the Aft view, the Front view opens, so that you can steer. A warp away from a starbase ends in the Aft view, unless you open the scan or the chart again, because the starbase is behind you.

**Meteors** drift slowly through every sector without a starbase. They are worth nothing, but hit like a torpedo.

Raise your shields (S) before you enter a sector: space is then tinted. A torpedo hit then flashes your screen once and may damage a subsystem, which the title line reports. If shields are down, a direct hit destroys your ship.

### Energy Management

Everything drains energy:

- **Life support** — constant minimal drain
- **Shields** — significant drain when active
- **Attack computer** — moderate drain when active
- **Engines** — drain proportional to speed

Your energy starts at 9999. Monitor it on the control panel. Dock at a starbase to fully refuel and repair all subsystems: warp to its sector, fly up to it, and stop (speed 0) when it is close and just above the centre of the Front view. Stay still until the transfer vessel has reached you.

### Subsystem Damage

Enemy hits can damage or destroy any of six subsystems:

| Subsystem | Effect when damaged/destroyed |
|-----------|------------------------------|
| Photon Torpedoes | Can't fire (or single barrel only) |
| Engines | Speed drops at random. When destroyed: also at most speed 5 |
| Shields | When damaged: fail for short moments. When destroyed: no protection, even if switched on — next hit is fatal |
| Attack Computer | When damaged: bearings and range freeze. When destroyed: no crosshairs, no targeting display |
| Long-Range Scan | When damaged: also shows false echoes. When destroyed: shows nothing but your ship |
| Sub-Space Radio | The Galactic Chart is no longer updated. When destroyed: also no target count, no starbase warnings, and no extra time to save one |

Dock at a starbase to repair everything.

### Hyperwarp

From the Galactic Chart, move the arrival marker with the joystick and press **H**. Your ship accelerates through four phases:

1. **Acceleration** — a target marker appears ahead; keep it centered
2. **Star trail** — streaking stars as you approach light speed
3. **Hyperspace** — energy is consumed based on distance
4. **Deceleration** — you arrive at the destination sector

On higher difficulty levels, the target marker veers off course — you must steer to compensate or you may arrive in the wrong sector. Stay in the Front view there: with another view open when you enter hyperspace, you arrive somewhere else. Press any speed key (**0-9**) during warp to abort (costs 100 energy). You cannot fire during warp.

### Scoring and Rank

A mission ends when all Zylons are destroyed, when you press Escape, when your ship is destroyed, or when it runs out of energy. The end screen shows your rank; press Space to return to the title.

Your final score determines your rank (from "Galactic Cook" to "Star Commander") and class (5 to 1). Score is based on:

- **+6** per Zylon ship destroyed
- **-3** per starbase you accidentally destroy
- **-18** per starbase lost to Zylon siege
- **-1** per time interval that passes, and per 100 units of energy used
- **Bonus** based on mission outcome and difficulty level

Higher difficulty levels (Novice, Pilot, Warrior, Commander) increase enemy aggressiveness, damage probability, and hyperwarp marker drift.

## Architecture

The port follows the original assembly structure closely:

```
src/
  main.ts                 # Bootstrap, input handling, frame loop
  constants.ts            # Hardware constants, object counts
  types.ts                # Enums: ViewMode, ShapeType, GameCommand, etc.
  core/
    GameLoop.ts           # 33-phase main loop (mirrors asm GAMELOOP)
    GameState.ts          # All mutable state (mirrors zero-page $62-$E3)
    Clock.ts              # 60 frames per second, drawing on every display refresh
    Pacer.ts              # Decides which frames have a game step
    Pace.ts               # How long the original worked on a game step
  math/
    PositionVector.ts     # 3-byte coordinate arithmetic
    Rotation.ts           # Minsky rotation (HAKMEM Item 149)
    Projection.ts         # 8-iteration binary division + MAPTO80
    FixedPoint.ts         # Integer helpers, random bytes
  assets/fonts/           # Inter, the font of modern graphics, with its licence
  data/                   # ~25 tables extracted verbatim from assembly
  display/                # Canvas renderers (playfield, sprites, HUD, chart)
    modern/               # Modern graphics: every screen as smooth shapes and text
  game/                   # Combat, AI, hyperwarp, docking, damage, scoring
  input/                  # Keyboard + Gamepad API
  audio/                  # Web Audio API synthesis (POKEY-style)
```

### Key design decisions

- **Integer arithmetic only** — no floats in game logic. Preserves 6502 overflow and truncation behavior exactly.
- **Coordinates and velocities** — positions use 3 bytes (sign + hi + lo): negative positions are two's complement with a separate sign byte (1 = positive, 0 = negative). Velocities use 1 byte of sign-magnitude (B7=sign, B6-0=magnitude).
- **Bug preservation** — the original torpedo forward-motion skip bug at $A3C1 is faithfully replicated.
- **State in one place** — `GameState` holds all mutable state. Renderers are pure functions of state.
- **Original pace** — the 1979 machine slowed down when much was on the screen, up to about five times. The port works out how long the original took for each game step and takes as long, on every display. Sound and input stay at 60 frames a second.

## Credits

- **Original game:** Doug Neubauer, Atari Inc., 1979
- **Assembly source:** Reverse-engineered and annotated by [Lorenz Wiest](https://github.com/lwiest/StarRaiders), used as the single source of truth for this port
- **TypeScript port:** Built with Claude Code
- **Font of modern graphics:** [Inter](https://github.com/rsms/inter) 4.1 by The Inter Project Authors, under the [SIL Open Font License](src/assets/fonts/Inter-LICENSE.txt)

## License

This is a fan preservation project for educational purposes. Star Raiders is a trademark of Atari. The original game code is copyright Atari Inc.
