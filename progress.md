# Progress Log

## Current Session
**Started:** 2026-02-16

### Completed
- Initialized planning files (task_plan.md, findings.md, progress.md)
- Full codebase exploration and research
  - Identified project as reverse-engineered 6502 assembly of 1979 Atari Star Raiders
  - Mapped file structure, architecture, key subroutines, and memory layout
  - Documented findings in findings.md

### Screen Inspection & Fixes (2026-02-16)
- Used Playwright to capture screenshots of all game views
- **Fix 1 — GC panel ROM charset**: GCTXTTAB uses Atari ROM internal codes (0x21-0x3A) but was rendered via custom CHARSET[] (only 31 entries). Added `renderRomCharGrid()` to GalacticChartRenderer that converts internal→ASCII (+0x20) before lookup.
- **Fix 2 — ROM code collisions**: Fixed ROM.COLON (0x14→0x1A) and ROM.DOT (0x10→0x0E) in PanelLayout.ts — they were aliasing digit codes.
- **Fix 3 — View name title phrases**: Added TITLE_PHRASES entries at 0xF0-0xF3 for FRONT VIEW, AFT VIEW, LONG RANGE SCAN, GALACTIC CHART. Set `state.newTitlePhrase` on view switch in main.ts.
- **Fix 4 — Startup/title screen**: Added canvas-rendered title screen with "STAR RAIDERS" (double-height), difficulty selector (arrow keys cycle NOVICE/PILOT/WARRIOR/COMMANDER), "PRESS SPACE TO START", and credits. App state machine: 'title' | 'playing'.
- All 176 tests pass after all changes.
- Screenshots verified: all 4 views render correctly, GC panel shows "WARP ENERGY:", "TARGETS:", "STAR DATE:00.00", title bar shows view names and action messages.

### Blocked / Errors
- (none)
