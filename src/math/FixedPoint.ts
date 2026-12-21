/**
 * Integer math helpers — preserves 6502 overflow/truncation behavior.
 * NO FLOATS in game logic. All operations use integer arithmetic.
 */

/** Clamp to unsigned 8-bit (0..255) */
export function clampByte(v: number): number {
  return v & 0xFF;
}

/** Clamp to unsigned 16-bit (0..65535) */
export function clampWord(v: number): number {
  return v & 0xFFFF;
}

/** Clamp to signed 8-bit (-128..127) using two's complement */
export function clampSByte(v: number): number {
  v = v & 0xFF;
  return v > 127 ? v - 256 : v;
}

/** Integer division truncating toward zero (matches 6502 unsigned div) */
export function idiv(a: number, b: number): number {
  if (b === 0) return 0;
  return Math.trunc(a / b);
}

/** Extract sign from a sign-magnitude velocity byte: 0=positive, 1=negative */
export function velSign(v: number): number {
  return (v >> 7) & 1;
}

/** Extract magnitude from a sign-magnitude velocity byte (B6..B0) */
export function velMag(v: number): number {
  return v & 0x7F;
}

/** Compose a sign-magnitude velocity byte */
export function makeVel(negative: boolean, magnitude: number): number {
  return ((negative ? 1 : 0) << 7) | (magnitude & 0x7F);
}

/** Negate a sign-magnitude velocity byte (flip B7) */
export function negVel(v: number): number {
  return v ^ 0x80;
}

/** Convert sign-magnitude velocity to signed integer (note: -0 → +0) */
export function velToSigned(v: number): number {
  const mag = v & 0x7F;
  if (mag === 0) return 0; // Avoid -0
  return (v & 0x80) ? -mag : mag;
}

/** Convert signed integer to sign-magnitude velocity byte */
export function signedToVel(s: number): number {
  if (s < 0) return 0x80 | ((-s) & 0x7F);
  return s & 0x7F;
}

/** Arithmetic shift right (preserves sign, matches ASR behavior) */
export function asr(v: number, bits: number): number {
  return v >> bits; // JS >> is arithmetic shift right for signed numbers
}

/**
 * Random byte (0..255) using a simple LFSR to mimic Atari RANDOM register.
 * State is module-level so it persists across calls.
 */
let randomState = 0x01;

export function randomByte(): number {
  // 8-bit LFSR with polynomial x^8 + x^6 + x^5 + x^4 + 1
  let bit = ((randomState >> 7) ^ (randomState >> 5) ^
             (randomState >> 4) ^ (randomState >> 3)) & 1;
  randomState = ((randomState << 1) | bit) & 0xFF;
  if (randomState === 0) randomState = 1; // prevent lockup
  return randomState;
}

/** Seed the random number generator */
export function seedRandom(seed: number): void {
  randomState = seed & 0xFF;
  if (randomState === 0) randomState = 1;
}
