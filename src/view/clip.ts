import { grooveLeft } from '../model/groove';
import type { Stage } from '../model/types';

/**
 * Cutting flat shapes down to boxes, for the view: an inlay is not drawn where a juice groove has
 * cut it away. Plain arithmetic on points, with no canvas in it.
 */

/** A box in the plane of the top, from (x0, y0) to (x1, y1); a side at infinity is open. */
export type Box2 = [number, number, number, number];

/**
 * The parts of the top a juice groove leaves: the field inside its inner edge, and the rim
 * outside its outer edge as four boxes that do not overlap. The band between is taken as square
 * at its corners, which is how the inside of a groove is; outside, the little the round of the
 * bit leaves in each corner is not counted. A groove with a gap in it (`GroovePath.gaps`)
 * also leaves the stretch of that band in each gap (`grooveLeft`).
 */
export function clearOfGroove(g: NonNullable<Stage['groovePath']>): Box2[] {
  const a = g.width / 2, far = Infinity;
  const o: Box2 = [g.x0 - a, g.z0 - a, g.x1 + a, g.z1 + a];
  return [
    [g.x0 + a, g.z0 + a, g.x1 - a, g.z1 - a],
    [-far, -far, o[0], far], [o[2], -far, far, far], [o[0], -far, o[2], o[1]], [o[0], o[3], o[2], far],
    ...grooveLeft(g),
  ];
}

/** A polygon in the plane cut down to a box: each side of the box in turn keeps what lies inside it. */
export function clipToBox(poly: [number, number][], [x0, y0, x1, y1]: Box2): [number, number][] {
  const sides: [0 | 1, number, 1 | -1][] = [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]];
  let out = poly;
  for (const [k, at, sign] of sides) {
    if (!Number.isFinite(at)) continue;
    const from = out;
    out = [];
    for (let i = 0; i < from.length; i++) {
      const p = from[i], q = from[(i + 1) % from.length];
      const pin = (p[k] - at) * sign >= 0, qin = (q[k] - at) * sign >= 0;
      if (pin) out.push(p);
      if (pin !== qin) {
        const t = (at - p[k]) / (q[k] - p[k]);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    if (out.length < 3) return [];
  }
  return out;
}
