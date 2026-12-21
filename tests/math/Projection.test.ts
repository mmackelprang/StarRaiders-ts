import { describe, it, expect } from 'vitest';
import { projection } from '../../src/math/Projection';
import { ViewMode } from '../../src/types';

describe('Projection', () => {
  it('returns 255 when z is 0 (division by zero)', () => {
    const result = projection(0x10, 0x00, 0x00, 0x00, 1, ViewMode.Front);
    expect(result).toBe(255);
  });

  it('returns 0 when x/y is 0 (object at center)', () => {
    const result = projection(0x00, 0x00, 0x10, 0x00, 1, ViewMode.Front);
    expect(result).toBe(0);
  });

  it('returns value in 0..80 for normal inputs', () => {
    // x=1024, z=4096 → should project to about 20 pixels from center
    const result = projection(0x04, 0x00, 0x10, 0x00, 1, ViewMode.Front);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(80);
  });

  it('nearby objects project larger than distant objects', () => {
    // Same x, different z
    const near = projection(0x04, 0x00, 0x04, 0x00, 1, ViewMode.Front);
    const far = projection(0x04, 0x00, 0x20, 0x00, 1, ViewMode.Front);
    // near should be a larger pixel offset (closer = bigger angle)
    expect(near).toBeGreaterThan(far);
  });

  it('handles Aft view (negates z)', () => {
    // In Aft view, z is negated internally
    const result = projection(0x04, 0x00, 0x10, 0x00, 0, ViewMode.Aft);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(80);
  });
});
