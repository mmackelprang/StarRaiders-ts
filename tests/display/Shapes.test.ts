import { describe, expect, it } from 'vitest';
import { PLSHAPOFFTAB, SHAPE_USES_TABLE1, shapeLines } from '../../src/data/ShapeMetadata';
import { PLSHAP1TAB, PLSHAP2TAB } from '../../src/data/ShapeTables';
import { OUTLINES, Outline, shapeColumns } from '../../src/display/modern/Shapes';
import { shimmer } from '../../src/display/Shimmer';
import { ShapeType } from '../../src/types';

const SINGLE: [string, ShapeType][] = [
  ['fighter', ShapeType.ZylonFighter], ['cruiser', ShapeType.ZylonCruiser], ['basestar', ShapeType.ZylonBasestar],
  ['transfer vessel', ShapeType.TransferVessel], ['meteor', ShapeType.Meteor],
];

const ends = (outline: Outline) => outline.edges.map(edge => edge.slice(-2) as [number, number]);

function span(values: number[]): number {
  return Math.max(...values) - Math.min(...values);
}

/** Columns from the first to the last set pixel of any line */
function spriteWidth(shape: ShapeType, cell: number): number {
  const table = SHAPE_USES_TABLE1[shape] ? PLSHAP1TAB : PLSHAP2TAB;
  const start = PLSHAPOFFTAB[shape][cell];
  const bits = table.slice(start, start + shapeLines(shape, cell)).reduce((all, line) => all | line, 0);
  return bits.toString(2).replace(/0+$/, '').length;
}

describe('outlines', () => {
  it.each(SINGLE)('has the size of the largest sprite: %s', (_, shape) => {
    const outline = OUTLINES[shape]!;
    const points = ends(outline);
    expect(outline.columns).toBe(spriteWidth(shape, 0));
    expect(Math.abs(span(points.map(p => p[0])) - outline.columns)).toBeLessThan(0.5);
    expect(Math.abs(span(points.map(p => p[1])) - shapeLines(shape, 0))).toBeLessThan(1.1);
  });

  it('joins the starbase centre and both wings in one outline', () => {
    const points = ends(OUTLINES[ShapeType.StarbaseCenter]!);
    expect(span(points.map(p => p[0]))).toBe(8 + 2 * spriteWidth(ShapeType.StarbaseRight, 0));
    expect(OUTLINES[ShapeType.StarbaseRight]).toBeUndefined();
  });

  it('is symmetrical, except the meteor', () => {
    for (const shape of [ShapeType.ZylonFighter, ShapeType.ZylonCruiser, ShapeType.ZylonBasestar, ShapeType.StarbaseCenter, ShapeType.TransferVessel]) {
      const points = ends(OUTLINES[shape]!);
      for (const [x, y] of points) {
        expect(points.some(p => Math.abs(p[0] + x) < 1e-9 && p[1] === y)).toBe(true);
      }
    }
  });
});

describe('size', () => {
  it.each([...SINGLE, ['torpedo', ShapeType.PhotonTorpedo] as [string, ShapeType]])(
    'equals the classic sprite in the middle of each step: %s', (_, shape) => {
      for (let cell = 0; cell < 7; cell++) {
        expect(shapeColumns(shape, cell * 0x200 + 0x100)).toBeCloseTo(Math.max(0.5, spriteWidth(shape, cell)));
      }
      expect(shapeColumns(shape, 0x1700)).toBeCloseTo(Math.max(0.5, spriteWidth(shape, 7)));
    });

  it('never gets smaller than the smallest classic sprite', () => {
    for (const [, shape] of SINGLE) {
      for (let distance = 0x1700; distance < 0x2000; distance += 32) {
        expect(shapeColumns(shape, distance)).toBeGreaterThanOrEqual(spriteWidth(shape, 7));
      }
    }
  });

  it('changes without jumps and never shrinks while an object approaches', () => {
    for (const shape of [...SINGLE.map(([, s]) => s), ShapeType.StarbaseCenter, ShapeType.PhotonTorpedo]) {
      for (let distance = 0x1FFF; distance > 0; distance -= 16) {
        const growth = shapeColumns(shape, distance - 16) - shapeColumns(shape, distance);
        expect(growth, `shape ${shape} at ${distance}`).toBeGreaterThanOrEqual(-1e-9);
        expect(growth).toBeLessThan(0.5);
      }
    }
  });
});

it('shimmers evenly between 0 and 1, the same for the same number', () => {
  const values = Array.from({ length: 1000 }, (_, n) => shimmer(n));
  expect(values.every(v => v >= 0 && v < 1)).toBe(true);
  expect(values.reduce((a, b) => a + b) / 1000).toBeCloseTo(0.5, 1);
  expect(shimmer(5)).toBe(values[5]);
});
