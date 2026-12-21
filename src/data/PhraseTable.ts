/**
 * Title message phrase and word tables — extracted from asm lines 10792-10954.
 *
 * The phrase system works as follows:
 * - PHRASETAB contains sequences of word indices with flags (EOP, EOS, LONG)
 * - WORDTAB contains the actual text for each word index
 * - Special tokens $FC and $FD are placeholders for class and rank
 */

/** Phrase flags */
export const EOP = 0x40;  // End of phrase
export const EOS = 0x80;  // End of segment (line break)
export const LONG = 0xC0; // Display for a long time

/** Phrase table — each phrase is an array of word tokens with flags */
// prettier-ignore
export const PHRASETAB: readonly (readonly number[])[] = [
  /* $00 */ [0x00],                   // (unused)
  /* $01 */ [0x05, 0x06, 0x02 | EOP], // "ATTACK COMPUTER ON"
  /* $04 */ [0x05, 0x06, 0x03 | EOP], // "ATTACK COMPUTER OFF"
  /* $07 */ [0x04, 0x02 | EOP],       // "SHIELDS ON"
  /* $09 */ [0x04, 0x03 | EOP],       // "SHIELDS OFF"
  /* $0B */ [0x06, 0x07, 0x02 | EOP], // "COMPUTER TRACKING ON"
  /* $0E */ [0x07, 0x03 | EOP],       // "TRACKING OFF"
  /* $10 */ [0x08 | EOP],             // "WHATS WRONG?"
  /* $11 */ [0x09, 0x0A | EOP],       // "HYPERWARP ENGAGED"
  /* $13 */ [0x0B, 0x0D | LONG],      // "STARBASE SURROUNDED"
  /* $15 */ [0x0B, 0x0C | LONG],      // "STARBASE DESTROYED"
  /* $17 */ [0x09, 0x0E | EOP],       // "HYPERWARP ABORTED"
  /* $19 */ [0x09, 0x0F | EOP],       // "HYPERWARP COMPLETE"
  /* $1B */ [0x10 | LONG],            // "HYPERSPACE"
  /* $1C */ [0x11, 0x12 | EOS],       // "ORBIT ESTABLISHED"
  /* $1E */ [0x16 | EOP],             // "STANDBY"
  /* $1F */ [0x13, 0x0E | EOP],       // "DOCKING ABORTED"
  /* $21 */ [0x15, 0x0F | EOP],       // "TRANSFER COMPLETE"
  /* $75 */ [0x01 | LONG],            // "RED ALERT"
];

/**
 * Word table — word index → string.
 * Asm: WORDTAB at line 10897.
 */
export const WORDTAB: readonly string[] = [
  '',                     // $00 (unused)
  '    RED ALERT',        // $01
  'ON',                   // $02
  'OFF',                  // $03
  'SHIELDS',              // $04
  'ATTACK',               // $05
  'COMPUTER',             // $06
  'TRACKING',             // $07
  'WHATS WRONG?',         // $08
  'HYPERWARP',            // $09
  'ENGAGED',              // $0A
  'STARBASE',             // $0B
  'DESTROYED',            // $0C
  'SURROUNDED',           // $0D
  'ABORTED',              // $0E
  'COMPLETE',             // $0F
  'HYPERSPACE',           // $10
  'ORBIT',                // $11
  'ESTABLISHED',          // $12
  'DOCKING',              // $13
  'ENERGY',               // $14
  'TRANSFER',             // $15
  'STANDBY',              // $16
  'STAR FLEET TO',        // $17
  'STAR CRUISER 7',       // $18
  'ALL UNITS',            // $19
  'MISSION',              // $1A
  '   STAR RAIDERS',      // $1B
  'ZERO',                 // $1C
  'BY ZYLON FIRE',        // $1D
  'POSTHUMOUS',           // $1E
  'RANK IS:',             // $1F
  'COPYRIGHT ATARI 1979', // $20
  'SUB-SPACE RADIO',      // $21
  'SECTOR SCAN',          // $22
  'ENGINES',              // $23
  'NEW',                  // $24
  'CLASS',                // $25
  'CONGRATULATIONS',      // $26
  'REPORT TO BASE',       // $27
  'FOR TRAINING',         // $28
  'GALACTIC COOK',        // $29
  'GARBAGE SCOW CAPTAIN', // $2A
  'ROOKIE',               // $2B
  'NOVICE',               // $2C
  'ENSIGN',               // $2D
  'PILOT',                // $2E
  'ACE',                  // $2F
  'LIEUTENANT',           // $30
  'WARRIOR',              // $31
  'CAPTAIN',              // $32
  'COMMANDER',            // $33
  'DAMAGE',               // $34
  'DAMAGED',              // $35
  'CONTROL',              // $36
  'PHOTONS',              // $37
  ' ',                    // $38 (space/blank line)
  'STAR COMMANDER',       // $39
];

/** Title phrase offset → text mapping for convenience */
export const TITLE_PHRASES: Record<number, string> = {
  0x01: 'ATTACK COMPUTER ON',
  0x04: 'ATTACK COMPUTER OFF',
  0x07: 'SHIELDS ON',
  0x09: 'SHIELDS OFF',
  0x0B: 'COMPUTER TRACKING ON',
  0x0E: 'TRACKING OFF',
  0x10: 'WHATS WRONG?',
  0x11: 'HYPERWARP ENGAGED',
  0x13: 'STARBASE SURROUNDED',
  0x15: 'STARBASE DESTROYED',
  0x17: 'HYPERWARP ABORTED',
  0x19: 'HYPERWARP COMPLETE',
  0x1B: 'HYPERSPACE',
  0x1C: 'ORBIT ESTABLISHED',
  0x1E: 'STANDBY',
  0x1F: 'DOCKING ABORTED',
  0x21: 'TRANSFER COMPLETE',
  0x23: 'SHIP DESTROYED',
  0x35: 'MISSION COMPLETE',
  0x75: 'RED ALERT',
  // View names (custom additions for the TypeScript port)
  0xF0: 'FRONT VIEW',
  0xF1: 'AFT VIEW',
  0xF2: 'LONG RANGE SCAN',
  0xF3: 'GALACTIC CHART',
};
