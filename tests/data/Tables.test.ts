import { describe, it, expect } from 'vitest';
import { PLSHAP1TAB, PLSHAP2TAB } from '../../src/data/ShapeTables';
import { PLSHAPOFFTAB, PLSHAPHEIGHTTAB, PLSHAPCOLORTAB, PLSHAPBRITTAB } from '../../src/data/ShapeMetadata';
import { PFCOLORTAB, FOURCOLORPIXEL, PIXELMASKTAB } from '../../src/data/ColorTables';
import { VELOCITYTAB, DRAINRATETAB, WARPENERGYTAB } from '../../src/data/VelocityTables';
import { MAPTO80, MAPTOBCD99 } from '../../src/data/MapTo80';
import { CHARSET } from '../../src/data/CharacterSet';
import { RANKTAB, CLASSTAB, BONUSTAB } from '../../src/data/RankTables';
import { HOMVELTAB, HITMAXZTAB, HITMINZTAB } from '../../src/data/CombatTables';
import { COMPASSOFFTAB, MOVEPROBTAB } from '../../src/data/GalaxyTables';

describe('Data Table Integrity', () => {
  describe('Shape tables', () => {
    it('PLSHAP1TAB starts with 0x00 and has correct first torpedo row', () => {
      expect(PLSHAP1TAB[0]).toBe(0x00);
      expect(PLSHAP1TAB[1]).toBe(0x18); // First row of photon torpedo
    });

    it('PLSHAP2TAB starts with 0x00 and has correct first fighter row', () => {
      expect(PLSHAP2TAB[0]).toBe(0x00);
      expect(PLSHAP2TAB[1]).toBe(0x81); // First row of Zylon fighter
    });

    it('PLSHAP1TAB has correct Hyperwarp marker data at $C1', () => {
      expect(PLSHAP1TAB[0xC1]).toBe(0x28); // First row of marker
      expect(PLSHAP1TAB[0xC5]).toBe(0xEE); // Cross-bar
      expect(PLSHAP1TAB[0xCC]).toBe(0x28); // Last row
    });
  });

  describe('Shape metadata', () => {
    it('PLSHAPOFFTAB has 10 shape types × 8 cells', () => {
      expect(PLSHAPOFFTAB.length).toBe(10);
      for (const row of PLSHAPOFFTAB) {
        expect(row.length).toBe(8);
      }
    });

    it('PLSHAPHEIGHTTAB has 10 shape types × 8 cells', () => {
      expect(PLSHAPHEIGHTTAB.length).toBe(10);
      for (const row of PLSHAPHEIGHTTAB) {
        expect(row.length).toBe(8);
      }
    });

    it('PLSHAPCOLORTAB has 10 entries', () => {
      expect(PLSHAPCOLORTAB.length).toBe(10);
    });

    it('PLSHAPBRITTAB has 16 entries', () => {
      expect(PLSHAPBRITTAB.length).toBe(16);
    });
  });

  describe('Color tables', () => {
    it('PFCOLORTAB has 10 entries (5 normal + 5 DLI)', () => {
      expect(PFCOLORTAB.length).toBe(10);
    });

    it('FOURCOLORPIXEL has 32 entries', () => {
      expect(FOURCOLORPIXEL.length).toBe(32);
    });

    it('PIXELMASKTAB has 4 entries', () => {
      expect(PIXELMASKTAB.length).toBe(4);
      expect(PIXELMASKTAB[0]).toBe(0xC0);
      expect(PIXELMASKTAB[3]).toBe(0x03);
    });
  });

  describe('Velocity tables', () => {
    it('VELOCITYTAB has 10 entries for speed 0-9', () => {
      expect(VELOCITYTAB.length).toBe(10);
      expect(VELOCITYTAB[0]).toBe(0);    // Speed 0
      expect(VELOCITYTAB[9]).toBe(112);  // Speed 9
    });

    it('DRAINRATETAB has 10 entries', () => {
      expect(DRAINRATETAB.length).toBe(10);
      expect(DRAINRATETAB[0]).toBe(0);
      expect(DRAINRATETAB[9]).toBe(60);
    });

    it('WARPENERGYTAB has 24 entries', () => {
      expect(WARPENERGYTAB.length).toBe(24);
      expect(WARPENERGYTAB[0]).toBe(10);
      expect(WARPENERGYTAB[23]).toBe(250);
    });
  });

  describe('MAPTO80 lookup', () => {
    it('has 256 entries', () => {
      expect(MAPTO80.length).toBe(256);
    });

    it('maps 0 → 0', () => {
      expect(MAPTO80[0]).toBe(0);
    });

    it('maps 255 → approximately 80', () => {
      // 255 * 81 / 256 ≈ 80.7, so table[255] should be ~80
      expect(MAPTO80[255]).toBeGreaterThanOrEqual(78);
      expect(MAPTO80[255]).toBeLessThanOrEqual(80);
    });

    it('values are monotonically non-decreasing', () => {
      for (let i = 1; i < 256; i++) {
        expect(MAPTO80[i]).toBeGreaterThanOrEqual(MAPTO80[i - 1]);
      }
    });
  });

  describe('MAPTOBCD99 lookup', () => {
    it('has 256 entries', () => {
      expect(MAPTOBCD99.length).toBe(256);
    });

    it('maps 0 → 0x00 (BCD 00)', () => {
      expect(MAPTOBCD99[0]).toBe(0x00);
    });

    it('values are valid BCD (each nibble 0-9)', () => {
      for (let i = 0; i < 256; i++) {
        const v = MAPTOBCD99[i];
        const lo = v & 0x0F;
        const hi = (v >> 4) & 0x0F;
        expect(lo).toBeLessThanOrEqual(9);
        expect(hi).toBeLessThanOrEqual(9);
      }
    });
  });

  describe('Character set', () => {
    it('has 31 characters × 8 bytes', () => {
      expect(CHARSET.length).toBe(31);
      for (const ch of CHARSET) {
        expect(ch.length).toBe(8);
      }
    });

    it('space character is all zeros', () => {
      // Character index 10 = space
      expect(CHARSET[10].every(b => b === 0)).toBe(true);
    });
  });

  describe('Rank tables', () => {
    it('RANKTAB has 19 entries', () => {
      expect(RANKTAB.length).toBe(19);
    });

    it('CLASSTAB has 16 entries with values 1-5', () => {
      expect(CLASSTAB.length).toBe(16);
      for (const c of CLASSTAB) {
        expect(c).toBeGreaterThanOrEqual(1);
        expect(c).toBeLessThanOrEqual(5);
      }
    });

    it('BONUSTAB has 3 outcomes × 4 levels', () => {
      expect(BONUSTAB.length).toBe(3);
      for (const row of BONUSTAB) {
        expect(row.length).toBe(4);
      }
    });
  });

  describe('Combat tables', () => {
    it('HOMVELTAB has 8 entries, monotonically increasing', () => {
      expect(HOMVELTAB.length).toBe(8);
      for (let i = 1; i < 8; i++) {
        expect(HOMVELTAB[i]).toBeGreaterThanOrEqual(HOMVELTAB[i - 1]);
      }
    });

    it('HITMAXZTAB and HITMINZTAB have 8 entries each', () => {
      expect(HITMAXZTAB.length).toBe(8);
      expect(HITMINZTAB.length).toBe(8);
    });
  });

  describe('Galaxy tables', () => {
    it('COMPASSOFFTAB has 9 entries (8 directions + center)', () => {
      expect(COMPASSOFFTAB.length).toBe(9);
      expect(COMPASSOFFTAB[8]).toBe(0); // Center = no move
    });

    it('MOVEPROBTAB has 5 entries', () => {
      expect(MOVEPROBTAB.length).toBe(5);
      expect(MOVEPROBTAB[0]).toBe(0);   // Empty sector: 0%
    });
  });
});
