# Findings

## Project Overview

**Star Raiders** — A complete reverse-engineering and documentation of the legendary 1979 Atari game by Douglas Neubauer. Reverse-engineered from the 8 KB ROM cartridge by Lorenz Wiest (completed September 2015).

- **Language:** 6502 Assembly (MAC/65 assembler syntax)
- **Target:** Atari 8-bit Home Computer (400/800), MOS 6502 CPU @ ~1.79 MHz
- **ROM Size:** 8 KB cartridge
- **No modern build system** — this is primarily a documentation/research project

## Key Files

| File | Lines | Purpose |
|------|-------|---------|
| `StarRaiders.source.txt` | 13,525 | Main documented source with extensive annotations |
| `StarRaiders.source.asm.txt` | 11,566 | Assembler-compatible version (MAC/65 input) |
| `README.md` | 43 | Project overview and external references |
| `extras/` | — | PDFs (color sheets, display lists), genome sequence PNG |

## Architecture

### 3D Engine (in 8 KB!)
- Left-handed coordinate system (x-right, y-up, z-forward)
- 17-bit signed position vectors, 8-bit signed velocity vectors
- Perspective projection without floating-point math
- Lookup tables for all calculations

### Space Objects (49 max)
- **PLAYER-based (0-4):** Zylon ships, meteors, torpedoes, starbase, hyperwarp marker
- **PLAYFIELD-based (5-48):** Stars, explosion fragments, star trails

### Main Game Loop (GAMELOOP @ $A1F3)
- 33 distinct phases per frame
- VBI sync, object erase/draw, physics, projection, rendering, input, collision, combat, docking, panel updates

### Display Modes
- GRAPHICS 7: 160x100 pixel playfield
- GRAPHICS 1/2: Text overlays for control panel
- Player/Missile Graphics: Scaled sprites
- Views: Front, Aft, Long-Range Scan, Galactic Chart

### Key Subroutines
- `ROTATION` — 3D coordinate rotations
- `PROJECTION` — Perspective projection
- `COLLISION` — Hit detection and damage
- `UPDPANEL` — Control panel display
- `SELECTWARP` — Hyperwarp target selection
- `MANEUVER` — Movement calculations
- `VBIHNDLR` — Vertical blank interrupt handler

## Open Questions
- What is the user's goal with this project?
- Any interest in porting, modernizing, or extending the documentation?
