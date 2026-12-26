import { describe, expect, it } from 'vitest';
import { depthsOf, fitToBit, offsetPath, ringsOf } from './bitfit';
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
    expect(fitToBit(dot, BIT)).toEqual({ d: dot, moved: 0, parts: 1, drawn: 1, marks: [] });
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

  it('marks every place the bit cannot follow, one for each: the slivers at two corners of one edge are two places, not one', () => {
    const { marks } = fitToBit('M0 0L8 0L8 8L0 8Z', BIT);
    // Each corner of the square, by what rounding it to the bit's radius takes off its point: r(√2 − 1).
    expect(marks).toHaveLength(4);
    expect(marks.map((k) => `${Math.round(k.x)},${Math.round(k.y)}`).sort()).toEqual(['0,0', '0,8', '8,0', '8,8']);
    for (const k of marks) {
      expect(k.kind).toBe('off');
      expect(k.by).toBeCloseTo(R * (Math.SQRT2 - 1), 3);
    }
    // A corner that points inward is filled in, not taken away: an L has five corners that stick out and one that does not.
    const el = fitToBit('M0 0L4 0L4 2L2 2L2 4L0 4Z', BIT).marks;
    expect(el.filter((k) => k.kind === 'off')).toHaveLength(5);
    expect(el.filter((k) => k.kind === 'in')).toHaveLength(1);
    expect(el.find((k) => k.kind === 'in')!.x).toBeCloseTo(2, 1);
    // The widest difference is first, and an outline that already suits the bit has none.
    const spike = fitToBit('M0 0L3 0.4L0 0.8Z', BIT).marks;
    expect(spike[0].by).toBeGreaterThan(spike[1].by);
    expect(spike[0].x).toBeCloseTo(3, 3);
    expect(fitToBit(circle(1, 1, 0.5), BIT).marks).toEqual([]);
  });

  it('marks a corner that is only a little too sharp for the bit, and sizes a place by itself, not by how far it is from what is left', () => {
    // A six-sided and an eight-sided outline, 2″ a side: rounding a corner to the bit's radius takes r(1/cos(half its turn) − 1) off its point.
    // That is about a hundredth of an inch for six sides and half of that for eight, and it is still where a piece cut as drawn binds in its pocket.
    const k = Math.SQRT2, h = Math.sqrt(3);
    const hexagon = `M1 0L3 0L4 ${h}L3 ${2 * h}L1 ${2 * h}L0 ${h}Z`;
    const octagon = `M${k} 0L${k + 2} 0L${2 * k + 2} ${k}L${2 * k + 2} ${k + 2}L${k + 2} ${2 * k + 2}L${k} ${2 * k + 2}L0 ${k + 2}L0 ${k}Z`;
    const six = fitToBit(hexagon, BIT).marks, eight = fitToBit(octagon, BIT).marks;
    expect(six).toHaveLength(6);
    expect(eight).toHaveLength(8);
    for (const m of six) expect(m.by).toBeCloseTo(R * (1 / Math.cos(Math.PI / 6) - 1), 3);
    for (const m of eight) expect(m.by).toBeCloseTo(R * (1 / Math.cos(Math.PI / 8) - 1), 3);
    expect(Math.max(...eight.map((m) => m.by))).toBeLessThan(0.01);
    // A corner turned at a radius the bit can follow is no place at all, however many short lines it is drawn as.
    expect(fitToBit(circle(1, 1, 0.5), BIT).marks).toEqual([]);
    // A sliver 0.05″ wide and 1″ long, drawn 2″ away from a square: fitting takes it away whole. It is 2″ from everything
    // that is left, and that is not its size: the place is as big as the sliver is long.
    const [gone, ...corners] = fitToBit('M0 0L2 0L2 2L0 2ZM4 0L4.05 0L4.05 1L4 1Z', BIT).marks;
    expect(gone.kind).toBe('off');
    expect(gone.x).toBeGreaterThanOrEqual(4);
    expect(gone.by).toBeCloseTo(1, 6);
    expect(corners).toHaveLength(4);
  });

  it('gives where the middle of a bit runs: an outline grown by the bit\'s radius, or shrunk by it', () => {
    const out = boxOf(offsetPath('M0 0L2 0L2 1L0 1Z', R)), inn = boxOf(offsetPath('M0 0L2 0L2 1L0 1Z', -R));
    expect([out.x, out.y, out.width, out.height].map((v) => Math.round(v * 1e4) / 1e4)).toEqual([-R, -R, 2 + BIT, 1 + BIT]);
    expect([inn.x, inn.y, inn.width, inn.height].map((v) => Math.round(v * 1e4) / 1e4)).toEqual([R, R, 2 - BIT, 1 - BIT]);
    // Shrunk by more than half its width there is nothing left; by nothing, it is the outline.
    expect(offsetPath('M0 0L2 0L2 1L0 1Z', -0.6)).toBe('');
    expect(boxOf(offsetPath('M0 0L2 0L2 1L0 1Z', 0))).toEqual({ x: 0, y: 0, width: 2, height: 1 });
  });
});

describe('a piece of an inlay set into another piece', () => {
  it('counts for each outline how many of the others it lies inside', () => {
    const body = 'M0 0L10 0L10 10L0 10Z', eye = 'M2 2L4 2L4 4L2 4Z', pupil = 'M2.5 2.5L3.5 2.5L3.5 3.5L2.5 3.5Z';
    const beside = 'M12 0L14 0L14 2L12 2Z', across = 'M9 4L11 4L11 6L9 6Z';
    // The eye is in the body and the pupil in both; one beside the body, or only partly over it, is in neither.
    expect(depthsOf([body, eye, pupil, beside, across])).toEqual([0, 1, 2, 0, 0]);
    // The order they are given in does not matter.
    expect(depthsOf([pupil, beside, eye, body])).toEqual([2, 0, 1, 0]);
  });

  it('does not count an outline in the hole of another as inside it', () => {
    const ring = 'M0 0L10 0L10 10L0 10ZM3 3L7 3L7 7L3 7Z', inHole = 'M4 4L6 4L6 6L4 6Z', inWood = 'M0.5 0.5L2 0.5L2 2L0.5 2Z';
    expect(depthsOf([ring, inHole, inWood])).toEqual([0, 0, 1]);
  });

  it('gives two of the same outline neither as inside the other', () => {
    const square = 'M0 0L4 0L4 4L0 4Z';
    expect(depthsOf([square, square])).toEqual([0, 0]);
    expect(depthsOf([])).toEqual([]);
  });
});
