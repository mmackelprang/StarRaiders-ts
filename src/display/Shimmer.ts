/**
 * Random-looking numbers for flickering colours. They depend only on `n`, so drawing a frame
 * twice gives the same picture, and the game's own random numbers are never used.
 *
 * @returns 0 up to, but not including, 1
 */
export function shimmer(n: number): number {
  let h = Math.imul(n ^ 0x5BD1E995, 0x9E3779B1);
  h = Math.imul(h ^ (h >>> 15), 0x85EBCA6B);
  return ((h ^ (h >>> 13)) >>> 0) / 0x100000000;
}
