import { describe, expect, it } from 'vitest';
import { fitToBit, ringsOf } from './bitfit';
import { boxOf } from './svg';

/** The area inside an outline's rings, holes taken off: by the shoelace rule on the biggest ring less the rest. */
function areaOf(d: string): number {
  const areas = ringsOf(d).map((ring) => Math.abs(ring.reduce((sum, [x, y], i) => {
    const [px, py] = ring[(i + ring.length - 1) % ring.length];
    return sum + (px * y - x * py);
  }, 0)) / 2).sort((a, b) => b - a);
  return areas[0] - areas.slice(1).reduce((a, b) => a + b, 0);
}

const BIT = 0.125, R = BIT / 2;
/** A circle as SVG writes one, which `ringsOf` reads through the path reader. */
const circle = (cx: number, cy: number, r: number) => `M${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}Z`;

describe('fitting an outline to a bit', () => {
  it('rounds the corners of a square to the radius of the bit and keeps its size', () => {
    const f = fitToBit('M0 0L1 0L1 1L0 1Z', BIT);
    const box = boxOf(f.d);
    expect(box.width).toBeCloseTo(1, 3);
    expect(box.height).toBeCloseTo(1, 3);
    // Each corner is cut back to an arc: the point of it moves the diagonal of the radius less the radius.
    expect(f.moved).toBeCloseTo(R * (Math.SQRT2 - 1), 3);
    // Four corners each lose the square of the radius less a quarter of its circle.
    expect(areaOf(f.d)).toBeCloseTo(1 - 4 * (R * R - (Math.PI * R * R) / 4), 3);
    expect(f.parts).toBe(1);
  });

  it('fills a corner that points inward, which the bit could not cut on the piece', () => {
    const el = 'M0 0L2 0L2 1L1 1L1 2L0 2Z';
    const f = fitToBit(el, BIT);
    // Five corners point outward and lose wood, one points inward and gains the same amount.
    expect(areaOf(f.d)).toBeCloseTo(3 - 4 * (R * R - (Math.PI * R * R) / 4), 3);
    // The inward corner itself is no longer on the outline.
    expect(f.d).not.toMatch(/(^|L|M)1 1(L|Z)/);
  });

  it('leaves an outline that already suits the bit exactly as it was given, curves and all', () => {
    const dot = circle(1, 1, 0.125);
    expect(fitToBit(dot, BIT)).toEqual({ d: dot, moved: 0, parts: 1, drawn: 1 });
  });

  it('gives the same outline when what it made is fitted again', () => {
    const once = fitToBit('M0 0L3 0.4L0 0.8Z', BIT);
    expect(once.moved).toBeGreaterThan(0.05);
    expect(fitToBit(once.d, BIT).d).toBe(once.d);
  });

  it('takes off a sliver thinner than the bit', () => {
    // A square with a spike 0.05 wide standing 1 above it.
    const f = fitToBit('M0 0L1 0L1 1L0.55 1L0.55 2L0.5 2L0.5 1L0 1Z', BIT);
    // All that is left of it is what the round of the bit reaches into its foot: a few thousandths.
    expect(boxOf(f.d).height).toBeLessThan(1.01);
    expect(f.moved).toBeGreaterThan(0.9);
  });

  it('says an outline narrower than the bit cannot be cut, and one with a thin neck comes apart', () => {
    expect(fitToBit('M0 0L1 0L1 0.05L0 0.05Z', BIT).parts).toBe(0);
    // Two squares joined by a neck 0.05 wide.
    const f = fitToBit('M0 0L1 0L1 0.5L2 0.5L2 0L3 0L3 1L2 1L2 0.55L1 0.55L1 1L0 1Z', BIT);
    expect(f.parts).toBe(2);
    expect(f.drawn).toBe(1);
  });

  it('counts a path drawn as several pieces as that many, and a piece inside a hole as one more', () => {
    // Two squares apart in one path: two pieces before and after, so nothing has come apart.
    const two = fitToBit('M0 0L1 0L1 1L0 1ZM2 0L3 0L3 1L2 1Z', BIT);
    expect([two.drawn, two.parts]).toEqual([2, 2]);
    // A frame with a square standing in its hole.
    const nested = fitToBit('M0 0L4 0L4 4L0 4ZM1 1L3 1L3 3L1 3ZM1.5 1.5L2.5 1.5L2.5 2.5L1.5 2.5Z', BIT);
    expect([nested.drawn, nested.parts]).toEqual([2, 2]);
  });

  it('keeps a hole as a hole, its corners rounded too', () => {
    const f = fitToBit('M0 0L2 0L2 2L0 2ZM0.5 0.5L1.5 0.5L1.5 1.5L0.5 1.5Z', BIT);
    expect(f.parts).toBe(1);
    // The outside loses four corners; the hole's corners point into the wood, so each is filled by as much: the area is as it was.
    expect(areaOf(f.d)).toBeCloseTo(3, 3);
    expect(f.moved).toBeCloseTo(R * (Math.SQRT2 - 1), 3);
    expect(ringsOf(f.d).length).toBe(2);
  });

  it('changes nothing for a bit of no size', () => {
    expect(fitToBit('M0 0L1 0L1 1L0 1Z', 0).moved).toBe(0);
  });
});
