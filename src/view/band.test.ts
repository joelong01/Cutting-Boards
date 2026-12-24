import { describe, expect, it } from 'vitest';
import { band } from './band';

/** Whether a point lies in any of a list of triangles (x and y, three points at a time). */
function covered(tris: number[], [x, y]: [number, number]): boolean {
  /** Which side of the line from a to b the point is on. */
  const side = (ax: number, ay: number, bx: number, by: number) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  for (let i = 0; i < tris.length; i += 6) {
    const [ax, ay, bx, by, cx, cy] = tris.slice(i, i + 6);
    const d = [side(ax, ay, bx, by), side(bx, by, cx, cy), side(cx, cy, ax, ay)];
    if (d.every((v) => v >= -1e-12) || d.every((v) => v <= 1e-12)) {
      // A triangle with no area covers nothing.
      if (Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) > 1e-12) return true;
    }
  }
  return false;
}

/** How far a point is from a closed line of points. */
function away(line: [number, number][], [x, y]: [number, number]): number {
  let least = Infinity;
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length], dx = q[0] - p[0], dy = q[1] - p[1];
    const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy)));
    least = Math.min(least, Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy));
  });
  return least;
}

describe('the cut round an outline, drawn as a band', () => {
  // A square 2 by 2 with a band 1/2 wide on its line: 1/4 to each hand.
  const square: [number, number][] = [[1, 1], [3, 1], [3, 3], [1, 3]];
  const tris = band(square, 0.5);

  it('covers both hands of every side out to half its width, and no further', () => {
    for (const at of [[2, 0.8], [2, 1.2], [3.2, 2], [2.8, 2], [2, 3.2], [2, 2.8], [0.8, 2], [1.2, 2]] as [number, number][]) expect(covered(tris, at), String(at)).toBe(true);
    for (const at of [[2, 0.7], [2, 1.3], [3.3, 2], [2.7, 2], [2, 2], [0.7, 2]] as [number, number][]) expect(covered(tris, at), String(at)).toBe(false);
    // No point of it is further from the line than half the width.
    for (let i = 0; i < tris.length; i += 2) expect(away(square, [tris[i], tris[i + 1]])).toBeLessThanOrEqual(0.25 + 1e-9);
  });

  it('is filled across the outside of a corner, where the two sides would leave a notch', () => {
    // Just outside the corner at (3, 3), on the diagonal: beyond the end of both sides' strips.
    expect(covered(tris, [3.1, 3.1])).toBe(true);
    // The fill is straight across, so the point of the corner itself is not reached.
    expect(covered(tris, [3.24, 3.24])).toBe(false);
  });

  it('takes a point given twice once, and gives nothing for no line or no width', () => {
    const twice: [number, number][] = [[1, 1], [3, 1], [3, 1], [3, 3], [1, 3], [1, 1]];
    expect(band(twice, 0.5)).toEqual(tris);
    expect(band([[1, 1]], 0.5)).toEqual([]);
    expect(band([], 0.5)).toEqual([]);
    expect(band(square, 0)).toEqual([]);
  });
});
