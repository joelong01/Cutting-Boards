import { describe, expect, it } from 'vitest';
import { clearOfGroove, clipToBox } from './clip';

/** The area of a polygon, by the shoelace rule. */
const area = (p: [number, number][]) => Math.abs(p.reduce((sum, [x, y], i) => sum + p[(i + p.length - 1) % p.length][0] * y - x * p[(i + p.length - 1) % p.length][1], 0)) / 2;

describe('leaving an inlay off where a juice groove has cut it away', () => {
  // A groove 1/2″ wide whose centre line runs 1″ in from the edges of an 18 by 12 board.
  const groove = { x0: 1, x1: 17, z0: 1, z1: 11, rc: 0, width: 0.5, depth: 0.25 };
  const kept = clearOfGroove(groove);

  it('keeps the field inside the groove and the rim outside it, and nothing of the band between', () => {
    // A square 4 by 4 lying across the groove's side nearest end A: from x = 0 to x = 4.
    const square: [number, number][] = [[0, 4], [4, 4], [4, 8], [0, 8]];
    const left = kept.map((box) => clipToBox(square, box)).filter((p) => p.length);
    // The band from 0.75 to 1.25 is gone: what is left is 4 by 4 less 0.5 by 4.
    expect(left.reduce((sum, p) => sum + area(p), 0)).toBeCloseTo(16 - 2, 9);
    for (const p of left) for (const [x] of p) expect(x <= 0.75 + 1e-9 || x >= 1.25 - 1e-9).toBe(true);
  });

  it('leaves a shape wholly inside the groove as it is, and takes one lying in the groove away', () => {
    const inside: [number, number][] = [[5, 5], [6, 5], [6, 6], [5, 6]];
    expect(kept.map((box) => clipToBox(inside, box)).filter((p) => p.length)).toEqual([inside]);
    const inBand: [number, number][] = [[0.8, 5], [1.2, 5], [1.2, 6], [0.8, 6]];
    expect(kept.every((box) => clipToBox(inBand, box).length === 0)).toBe(true);
  });

  it('counts no part of a shape twice in the corner of the rim', () => {
    // A square over the corner at end A and edge A, out to the edges of the board.
    const corner: [number, number][] = [[0, 0], [3, 0], [3, 3], [0, 3]];
    const left = kept.map((box) => clipToBox(corner, box)).filter((p) => p.length);
    // Inside the groove 1.75 by 1.75 is left; outside it the two strips 0.75 wide, which meet in the corner once.
    expect(left.reduce((sum, p) => sum + area(p), 0)).toBeCloseTo(1.75 * 1.75 + 0.75 * 3 + 0.75 * 2.25, 9);
  });

  it('keeps what lies in a gap in the groove, between the two round ends, and still takes away what lies in the groove either side of it', () => {
    // The same groove, not cut over a space for a sheet pan under edge B from 3″ to 15″ along it.
    const gapped = clearOfGroove({ ...groove, gaps: [{ side: 'edgeB', from: 3, to: 15 }] });
    expect(gapped).toHaveLength(kept.length + 1);
    const total = (shape: [number, number][], boxes = gapped) => boxes.map((box) => clipToBox(shape, box)).filter((p) => p.length).reduce((sum, p) => sum + area(p), 0);
    // A square across the band in the middle of the gap is whole, where the groove all the way round takes a strip 1/2″ wide out of it.
    const inGap: [number, number][] = [[8, 10], [10, 10], [10, 12], [8, 12]];
    expect(total(inGap)).toBeCloseTo(4, 9);
    expect(total(inGap, kept)).toBeCloseTo(4 - 1, 9);
    // One across the band short of the gap, where the groove comes round the corner, loses its strip as before.
    const short: [number, number][] = [[1.5, 10], [2.5, 10], [2.5, 12], [1.5, 12]];
    expect(total(short)).toBeCloseTo(2 - 0.5, 9);
    // One across the end of the gap keeps only what is past where the groove stops.
    const across: [number, number][] = [[2, 10], [4, 10], [4, 12], [2, 12]];
    expect(total(across)).toBeCloseTo(4 - 0.5, 9);
  });
});
