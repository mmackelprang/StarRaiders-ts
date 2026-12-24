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
npm test              # single run (1090 tests)
npm run test:watch    # watch mode
```

**Play-testing in a real browser** (about 30 seconds; see [docs/uat/README.md](docs/uat/README.md)):

```bash
npm run uat
```

## Playing

**Play online:** https://mmackelprang.github.io/StarRaiders-ts/

**How to play:** the [player guide](https://mmackelprang.github.io/StarRaiders-ts/guide.html) has a quick start, every control and the full rules. In the game, the **How to play** button opens it over the game on the title screen, the end screen, while paused, or with the help open (**?** or **F1**). A running mission waits, paused. The guide's source is [`guide.html`](guide.html); its controls table is made from `src/input/KeyBindings.ts`, like the in-game help.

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
