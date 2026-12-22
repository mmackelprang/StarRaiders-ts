import { describe, it, expect } from 'vitest';
import {
  clampByte, clampWord, velSign, velMag, makeVel, negVel,
  velToSigned, signedToVel, seedRandom, randomByte,
} from '../../src/math/FixedPoint';

describe('FixedPoint', () => {
  describe('clampByte', () => {
    it('clamps 256 to 0', () => expect(clampByte(256)).toBe(0));
    it('clamps -1 to 255', () => expect(clampByte(-1)).toBe(255));
    it('passes 0', () => expect(clampByte(0)).toBe(0));
    it('passes 255', () => expect(clampByte(255)).toBe(255));
    it('wraps 512 to 0', () => expect(clampByte(512)).toBe(0));
  });

  describe('clampWord', () => {
    it('clamps 65536 to 0', () => expect(clampWord(65536)).toBe(0));
    it('passes 65535', () => expect(clampWord(65535)).toBe(65535));
  });

  describe('velocity sign-magnitude', () => {
    it('0x00 = +0', () => {
      expect(velSign(0x00)).toBe(0);
      expect(velMag(0x00)).toBe(0);
      expect(velToSigned(0x00)).toBe(0);
    });

    it('0x7F = +127', () => {
      expect(velSign(0x7F)).toBe(0);
      expect(velMag(0x7F)).toBe(127);
      expect(velToSigned(0x7F)).toBe(127);
    });

    it('0x80 = -0', () => {
      expect(velSign(0x80)).toBe(1);
      expect(velMag(0x80)).toBe(0);
      expect(velToSigned(0x80)).toBe(0);
    });

    it('0xFF = -127', () => {
      expect(velSign(0xFF)).toBe(1);
      expect(velMag(0xFF)).toBe(127);
      expect(velToSigned(0xFF)).toBe(-127);
    });

    it('0x90 = -16', () => {
      expect(velToSigned(0x90)).toBe(-16);
    });
  });

  describe('makeVel', () => {
    it('+16 = 0x10', () => expect(makeVel(false, 16)).toBe(0x10));
    it('-16 = 0x90', () => expect(makeVel(true, 16)).toBe(0x90));
  });

  describe('negVel', () => {
    it('negates +16 to -16', () => expect(negVel(0x10)).toBe(0x90));
    it('negates -16 to +16', () => expect(negVel(0x90)).toBe(0x10));
  });

  describe('signedToVel', () => {
    it('16 → 0x10', () => expect(signedToVel(16)).toBe(0x10));
    it('-16 → 0x90', () => expect(signedToVel(-16)).toBe(0x90));
    it('0 → 0x00', () => expect(signedToVel(0)).toBe(0x00));
  });

  describe('randomByte', () => {
    it('produces values in 0..255', () => {
      seedRandom(42);
      for (let i = 0; i < 100; i++) {
        const r = randomByte();
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(255);
      }
    });

    it('gives every value about equally often', () => {
      seedRandom(1);
      const counts = new Array(256).fill(0);
      for (let i = 0; i < 256 * 400; i++) counts[randomByte()]++;
      expect(Math.min(...counts)).toBeGreaterThan(300);
      expect(Math.max(...counts)).toBeLessThan(500);
    });

    it('does not tell the next values by the last one', () => {
      seedRandom(1);
      const next = new Set<string>();
      for (let i = 0; i < 20000; i++) if (randomByte() === 3) next.add([randomByte(), randomByte()].join());
      expect(next.size).toBeGreaterThan(40);
    });

    it('starts differently for each seed, also a large one, 0 or a negative one', () => {
      const starts = [0, -1, 1, 257, 1.8e12, 1.8e12 + 1, 0x5BD1E995, ...Array.from({ length: 500 }, (_, n) => n + 1000)].map(seed => {
        seedRandom(seed);
        return Array.from({ length: 6 }, randomByte).join();
      });
      expect(new Set(starts).size).toBe(starts.length);
    });
  });
});
