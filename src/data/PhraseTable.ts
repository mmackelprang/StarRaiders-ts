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

/** Phrase table — one array of word tokens with flags per segment. $FC and $FD stand for class and rank */
// prettier-ignore
export const PHRASETAB: readonly (readonly number[])[] = [
  /* $00 */ [0x00],                   // (unused)
  /* $01 */ [0x05, 0x06, 0x02 | EOP],        // "ATTACK COMPUTER ON"
  /* $04 */ [0x05, 0x06, 0x03 | EOP],        // "ATTACK COMPUTER OFF"
  /* $07 */ [0x04, 0x02 | EOP],              // "SHIELDS ON"
  /* $09 */ [0x04, 0x03 | EOP],              // "SHIELDS OFF"
  /* $0B */ [0x06, 0x07, 0x02 | EOP],        // "COMPUTER TRACKING ON"
  /* $0E */ [0x07, 0x03 | EOP],              // "TRACKING OFF"
  /* $10 */ [0x08 | EOP],                    // "WHATS WRONG?"
  /* $11 */ [0x09, 0x0A | EOP],              // "HYPERWARP ENGAGED"
  /* $13 */ [0x0B, 0x0D | LONG],             // "STARBASE SURROUNDED"
  /* $15 */ [0x0B, 0x0C | LONG],             // "STARBASE DESTROYED"
  /* $17 */ [0x09, 0x0E | EOP],              // "HYPERWARP ABORTED"
  /* $19 */ [0x09, 0x0F | EOP],              // "HYPERWARP COMPLETE"
  /* $1B */ [0x10 | LONG],                   // "HYPERSPACE"
  /* $1C */ [0x11, 0x12 | EOS],              // "ORBIT ESTABLISHED"
  /* $1E */ [0x16 | EOP],                    // "STANDBY"
  /* $1F */ [0x13, 0x0E | EOP],              // "DOCKING ABORTED"
  /* $21 */ [0x15, 0x0F | EOP],              // "TRANSFER COMPLETE"
  /* $23 */ [0x38 | EOS],                    // " "
  /* $24 */ [0x17 | EOS],                    // "STAR FLEET TO"
  /* $25 */ [0x19 | EOS],                    // "ALL UNITS"
  /* $26 */ [0x18 | EOS],                    // "STAR CRUISER 7"
  /* $27 */ [0x0C | EOS],                    // "DESTROYED"
  /* $28 */ [0x1D | EOS],                    // "BY ZYLON FIRE"
  /* $29 */ [0x1E, 0x1F | EOS],              // "POSTHUMOUS RANK IS:"
  /* $2B */ [0xFD],                          // "<RANK>"
  /* $2C */ [0x25, 0xFC],                    // "CLASS <CLASS>"
  /* $2E */ [0x38 | EOP],                    // " "
  /* $2F */ [0x1B | EOS],                    // "STAR RAIDERS"
  /* $30 */ [0x20 | EOP],                    // "COPYRIGHT ATARI 1979"
  /* $31 */ [0x38 | EOS],                    // " "
  /* $32 */ [0x17 | EOS],                    // "STAR FLEET TO"
  /* $33 */ [0x18 | EOS],                    // "STAR CRUISER 7"
  /* $34 */ [0x1A, 0x0E | EOS],              // "MISSION ABORTED"
  /* $36 */ [0x1C, 0x14 | EOS],              // "ZERO ENERGY"
  /* $38 */ [0x24, 0x1F | EOS],              // "NEW RANK IS"
  /* $3A */ [0xFD],                          // "<RANK>"
  /* $3B */ [0x25, 0xFC],                    // "CLASS <CLASS>"
  /* $3D */ [0x27 | EOS],                    // "REPORT TO BASE"
  /* $3E */ [0x28 | EOP],                    // "FOR TRAINING"
  /* $3F */ [0x38 | EOS],                    // " "
  /* $40 */ [0x17 | EOS],                    // "STAR FLEET TO"
  /* $41 */ [0x18 | EOS],                    // "STAR CRUISER 7"
  /* $42 */ [0x1A, 0x0F | EOS],              // "MISSION COMPLETE"
  /* $44 */ [0x24, 0x1F | EOS],              // "NEW RANK IS:"
  /* $46 */ [0xFD],                          // "<RANK>"
  /* $47 */ [0x25, 0xFC],                    // "CLASS <CLASS>"
  /* $49 */ [0x26 | EOP],                    // "CONGRATULATIONS"
  /* $4A */ [0x2C, 0x1A | EOP],              // "NOVICE MISSION"
  /* $4C */ [0x2E, 0x1A | EOP],              // "PILOT MISSION"
  /* $4E */ [0x31, 0x1A | EOP],              // "WARRIOR MISSION"
  /* $50 */ [0x33, 0x1A | EOP],              // "COMMANDER MISSION"
  /* $52 */ [0x38 | EOS],                    // " "
  /* $53 */ [0x34, 0x36 | EOP],              // "DAMAGE CONTROL"
  /* $55 */ [0x37, 0x35 | EOS],              // "PHOTONS DAMAGED"
  /* $57 */ [0x38 | EOP],                    // " "
  /* $58 */ [0x37, 0x0C | EOS],              // "PHOTONS DESTROYED"
  /* $5A */ [0x38 | EOP],                    // " "
  /* $5B */ [0x23, 0x35 | EOS],              // "ENGINES DAMAGED"
  /* $5D */ [0x38 | EOP],                    // " "
  /* $5E */ [0x23, 0x0C | EOS],              // "ENGINES DESTROYED"
  /* $60 */ [0x38 | EOP],                    // " "
  /* $61 */ [0x04, 0x35 | EOS],              // "SHIELDS DAMAGED"
  /* $63 */ [0x38 | EOP],                    // " "
  /* $64 */ [0x04, 0x0C | EOS],              // "SHIELDS DESTROYED"
  /* $66 */ [0x38 | EOP],                    // " "
  /* $67 */ [0x06, 0x35 | EOS],              // "COMPUTER DAMAGED"
  /* $69 */ [0x38 | EOP],                    // " "
  /* $6A */ [0x06, 0x0C | EOS],              // "COMPUTER DESTROYED"
  /* $6C */ [0x38 | EOP],                    // " "
  /* $6D */ [0x22 | EOS],                    // "SECTOR SCAN"
  /* $6E */ [0x35 | EOP],                    // "DAMAGED"
  /* $6F */ [0x22 | EOS],                    // "SECTOR SCAN"
  /* $70 */ [0x0C | EOP],                    // "DESTROYED"
  /* $71 */ [0x21 | EOS],                    // "SUB-SPACE RADIO"
  /* $72 */ [0x35 | EOP],                    // "DAMAGED"
  /* $73 */ [0x21 | EOS],                    // "SUB-SPACE RADIO"
  /* $74 */ [0x0C | EOP],                    // "DESTROYED"
  /* $75 */ [0x01 | LONG],                   // "RED ALERT"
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
  // Damage reports. The empty segments make a repeated message blink
  0x52: '',
  0x53: 'DAMAGE CONTROL',
  0x55: 'PHOTONS DAMAGED',
  0x57: '',
  0x58: 'PHOTONS DESTROYED',
  0x5A: '',
  0x5B: 'ENGINES DAMAGED',
  0x5D: '',
  0x5E: 'ENGINES DESTROYED',
  0x60: '',
  0x61: 'SHIELDS DAMAGED',
  0x63: '',
  0x64: 'SHIELDS DESTROYED',
  0x66: '',
  0x67: 'COMPUTER DAMAGED',
  0x69: '',
  0x6A: 'COMPUTER DESTROYED',
  0x6C: '',
  0x6D: 'SECTOR SCAN',
  0x6E: 'DAMAGED',
  0x6F: 'SECTOR SCAN',
  0x70: 'DESTROYED',
  0x71: 'SUB-SPACE RADIO',
  0x72: 'DAMAGED',
  0x73: 'SUB-SPACE RADIO',
  0x74: 'DESTROYED',
  0x75: 'RED ALERT',
  // View names (custom additions for the TypeScript port)
  0xF0: 'FRONT VIEW',
  0xF1: 'AFT VIEW',
  0xF2: 'LONG RANGE SCAN',
  0xF3: 'GALACTIC CHART',
};
