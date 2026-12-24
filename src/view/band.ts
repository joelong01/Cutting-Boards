/**
 * A line drawn with a width, for the view: the cut a bit makes round an outline. Plain arithmetic
 * on points, with no canvas in it.
 */

/**
 * A closed line of points as a band `width` wide with the line down its middle: triangles, as
 * x and y three points at a time. Each side of the line is a strip, and where two sides meet
 * the gap that opens on the outside of the turn is filled straight across. The triangles overlap
 * on the inside of a turn, so the band is for a paint that hides what is under it. A point given
 * twice running, or the first given again at the end, is taken once; fewer than two points give
 * nothing.
 */
export function band(points: [number, number][], width: number): number[] {
  /** Whether two points are one place. */
  const same = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1e-9;
  const line = points.filter((p, i) => i === 0 || !same(p, points[i - 1]));
  if (line.length > 1 && same(line[0], line[line.length - 1])) line.pop();
  if (line.length < 2 || !(width > 0)) return [];
  const h = width / 2, n = line.length;
  /** How far to step off the line to the left of the side that leaves point i, to reach the edge of the band. */
  const off = (i: number): [number, number] => {
    const p = line[i], q = line[(i + 1) % n], long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(-(q[1] - p[1]) / long) * h, ((q[0] - p[0]) / long) * h];
  };
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = line[i], q = line[(i + 1) % n], a = off(i), b = off((i + 1) % n);
    // The side from p to q, as two triangles.
    out.push(p[0] + a[0], p[1] + a[1], q[0] + a[0], q[1] + a[1], q[0] - a[0], q[1] - a[1]);
    out.push(p[0] + a[0], p[1] + a[1], q[0] - a[0], q[1] - a[1], p[0] - a[0], p[1] - a[1]);
    // The turn at q, on both hands: one of the two fills the gap, and the other lies in the band already.
    out.push(q[0], q[1], q[0] + a[0], q[1] + a[1], q[0] + b[0], q[1] + b[1]);
    out.push(q[0], q[1], q[0] - a[0], q[1] - a[1], q[0] - b[0], q[1] - b[1]);
  }
  return out;
}
