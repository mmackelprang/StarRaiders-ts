/**
 * Star Raiders — Hardware and game constants.
 * Mirrors Atari 8-bit hardware limits and game-specific sizes.
 */

// === Display geometry ===
/** Native PLAYFIELD width in pixels (GRAPHICS 7 = 160 pixels wide) */
export const PF_WIDTH = 160;
/** Native PLAYFIELD height in pixels (96 rows of GR7 visible) */
export const PF_HEIGHT = 96;
/** Scan lines per PLAYFIELD row (a GR7 row is 2 lines tall, a PLAYER shape row 1: asm lines 9458-9460) */
export const LINES_PER_ROW = 2;
/** PLAYFIELD height in scan lines */
export const PF_LINES = PF_HEIGHT * LINES_PER_ROW; // 192
/** Total screen height in scan lines: 16 title + 192 playfield + 16 panel */
export const SCREEN_HEIGHT = 224;
/** Y offset where playfield starts (after title) */
export const PF_Y_OFFSET = 16;
/** Y offset where control panel starts */
export const PANEL_Y_OFFSET = 208;
/** Height of title area in scan lines (GR2 = 16 scan lines) */
export const TITLE_HEIGHT = 16;
/** Height of control panel area in scan lines (2 GR1 rows × 8) */
export const PANEL_HEIGHT = 16;
/** PLAYFIELD center column (pixel 80 of 0..159) */
export const PF_CENTER_X = 80;
/** PLAYFIELD center row (pixel 48 of 0..95) */
export const PF_CENTER_Y = 48;
/** Atari pixel aspect ratio correction (approx 12:7 for NTSC) */
export const PIXEL_ASPECT = 12 / 7;
/** Bytes per PLAYFIELD row (160px / 4px-per-byte = 40 bytes) */
export const PF_BYTES_PER_ROW = 40;
/** Number of PLAYFIELD rows for GR7 mode */
export const PF_ROWS = 96;

// === Space object counts ===
/** Total space objects: 5 PLAYER + 12 stars + 32 explosion/trail */
export const MAX_SPACE_OBJECTS = 49;
/** PLAYER objects (indices 0..4) */
export const NUM_PLAYER_OBJECTS = 5;
/** Lines of the largest photon torpedo */
export const TORPEDO_LINES = 16;
/** Star objects (indices 5..16) */
export const NUM_STAR_OBJECTS = 12;
/** Explosion/trail objects (indices 17..48) */
export const NUM_FRAGMENT_OBJECTS = 32;
/** Normal max space object index (no explosion) */
export const NUMSPCOBJ_NORM = 17; // 0..16
/** Extended max space object index (during explosion/hyperwarp) */
export const NUMSPCOBJ_ALL = 49; // 0..48

// === Position vector ===
/** Sign byte for positive coordinate (B16=1) */
export const POS_SIGN_POS = 1;
/** Sign byte for negative coordinate (B16=0) */
export const POS_SIGN_NEG = 0;
/** Maximum unsigned mantissa value */
export const POS_MAX_MANTISSA = 0xFFFF;

// === Velocity ===
/** Velocity sign bit mask (B7) */
export const VEL_SIGN_BIT = 0x80;
/** Velocity magnitude mask (B6..B0) */
export const VEL_MAG_MASK = 0x7F;

// === Galactic Chart ===
/** Chart width in sectors */
export const GC_COLUMNS = 16;
/** Chart height in sectors */
export const GC_ROWS = 8;
/** Total sectors */
export const GC_SECTORS = GC_COLUMNS * GC_ROWS;

// === Timing ===
/** Target frame rate (NTSC) */
export const FRAME_RATE = 60;
/** Milliseconds per frame */
export const FRAME_MS = 1000 / FRAME_RATE;
/** Star date clock ticks per increment */
export const CLOCK_PERIOD = 40;
/** Initial Zylon unit movement timer (asm lines 8512-8513). Also after a starbase was surrounded (line 9001) */
export const ZYLON_TIMER_INIT = 99;
/** Zylon unit movement timer reset value (asm line 8890) */
export const ZYLON_TIMER_RESET = 49;
/** Turns until the Zylon units pick a starbase to hunt again (asm line 8946) */
export const HUNT_TIMER_RESET = 7;

// === Energy ===
/** Starting energy in BCD units (9999) */
export const STARTING_ENERGY = 9999;
/** Energy cost per torpedo launch */
export const TORPEDO_ENERGY_COST = 10;
/** Energy subunits per displayed unit */
export const ENERGY_SUBUNITS = 256;

// === Combat ===
/** Maximum active torpedoes */
export const MAX_TORPEDOES = 2;
/** Explosion initial lifetime */
export const EXPLOSION_INIT_LIFE = 0x80;

// === Game loop ===
/** Number of phases in the main game loop */
export const GAME_LOOP_PHASES = 33;

// === Negative velocity helper (NEG prefix in assembly) */
export const NEG = 0x80;
