import { describe, it, expect } from 'vitest';
import {
  coordFromSigned,
  coordToSigned,
  coordAbsolute,
  coordZero,
  coordAdd,
  coordSub,
} from '../../src/math/PositionVector';
import { POS_SIGN_POS, POS_SIGN_NEG } from '../../src/constants';

describe('PositionVector', () => {
  describe('coordFromSigned / coordToSigned round-trip', () => {
    const testValues = [0, 1, 15, 16, 255, 256, 4095, 4096, 65535, -1, -15, -16, -255, -256, -4095, -4096, -65536];

    for (const val of testValues) {
      it(`round-trips ${val}`, () => {
        const coord = coordFromSigned(val);
        expect(coordToSigned(coord)).toBe(val);
      });
    }
  });

  describe('sign-magnitude encoding matches assembly examples', () => {
    // From asm lines 245-263
    it('+65535 = sign:1 hi:FF lo:FF', () => {
      const c = coordFromSigned(65535);
      expect(c.sign).toBe(POS_SIGN_POS);
      expect(c.hi).toBe(0xFF);
      expect(c.lo).toBe(0xFF);
    });

    it('+4096 = sign:1 hi:10 lo:00', () => {
      const c = coordFromSigned(4096);
      expect(c.sign).toBe(POS_SIGN_POS);
      expect(c.hi).toBe(0x10);
      expect(c.lo).toBe(0x00);
    });

    it('+0 = sign:1 hi:00 lo:00', () => {
      const c = coordFromSigned(0);
      expect(c.sign).toBe(POS_SIGN_POS);
      expect(c.hi).toBe(0x00);
      expect(c.lo).toBe(0x00);
    });

    it('-1 = sign:0 hi:FF lo:FF', () => {
      const c = coordFromSigned(-1);
      expect(c.sign).toBe(POS_SIGN_NEG);
      expect(c.hi).toBe(0xFF);
      expect(c.lo).toBe(0xFF);
    });

    it('-256 = sign:0 hi:FF lo:00', () => {
      const c = coordFromSigned(-256);
      expect(c.sign).toBe(POS_SIGN_NEG);
      expect(c.hi).toBe(0xFF);
      expect(c.lo).toBe(0x00);
    });

    it('-4096 = sign:0 hi:F0 lo:00', () => {
      const c = coordFromSigned(-4096);
      expect(c.sign).toBe(POS_SIGN_NEG);
      expect(c.hi).toBe(0xF0);
      expect(c.lo).toBe(0x00);
    });

    it('-65536 = sign:0 hi:00 lo:00', () => {
      const c = coordFromSigned(-65536);
      expect(c.sign).toBe(POS_SIGN_NEG);
      expect(c.hi).toBe(0x00);
      expect(c.lo).toBe(0x00);
    });
  });

  describe('coordAbsolute', () => {
    it('|+4096| = 4096', () => {
      expect(coordAbsolute(coordFromSigned(4096))).toBe(4096);
    });

    it('|-4096| = 4096', () => {
      expect(coordAbsolute(coordFromSigned(-4096))).toBe(4096);
    });

    it('|+0| = 0', () => {
      expect(coordAbsolute(coordZero())).toBe(0);
    });

    it('|-65536| = 65536', () => {
      expect(coordAbsolute(coordFromSigned(-65536))).toBe(65536);
    });
  });

  describe('coordAdd', () => {
    it('100 + 200 = 300', () => {
      const a = coordFromSigned(100);
      const b = coordFromSigned(200);
      const result = coordAdd(a, b);
      expect(coordToSigned(result)).toBe(300);
    });

    it('-100 + (-200) = -300', () => {
      const a = coordFromSigned(-100);
      const b = coordFromSigned(-200);
      const result = coordAdd(a, b);
      expect(coordToSigned(result)).toBe(-300);
    });
  });

  describe('coordSub', () => {
    it('300 - 100 = 200', () => {
      const a = coordFromSigned(300);
      const b = coordFromSigned(100);
      const result = coordSub(a, b);
      expect(coordToSigned(result)).toBe(200);
    });

    it('100 - 300 = -200', () => {
      const a = coordFromSigned(100);
      const b = coordFromSigned(300);
      const result = coordSub(a, b);
      expect(coordToSigned(result)).toBe(-200);
    });
  });
});
