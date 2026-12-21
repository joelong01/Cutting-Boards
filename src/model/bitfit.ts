import * as clipperModule from 'clipper-lib';
import { pathRuns } from './svg';

/**
 * Fitting an outline to a router bit, so that both the pocket and the piece that goes in it can
 * be cut. A bit is round: cutting a pocket it cannot reach into a corner that points outward, and
 * cutting a piece it cannot reach into one that points inward. So every corner is rounded to the
 * bit's radius, whichever way it points, and what is thinner than the bit (a sliver of the shape,
 * or a gap in it) goes. The pocket and the piece are cut from the same fitted outline, so they
 * still match.
 *
 * It is done by shrinking the outline by the bit's radius and growing it back, which takes off
 * what the bit cannot cut round inside, then growing and shrinking, which fills what it cannot
 * cut round outside. Shrinking comes first so that a thin sliver goes cleanly, leaving no bump
 * where it stood. The growing and shrinking are the Clipper library's.
 */

// The library is written as a CommonJS module: bundled it arrives whole, in Node under `default`.
const Clipper: typeof clipperModule = (clipperModule as unknown as { default?: typeof clipperModule }).default ?? clipperModule;

/** Clipper works in whole numbers: an inch is this many of them, so a step is a hundred-thousandth of an inch. */
const SCALE = 1e5;
/** How far a rounded corner drawn as short straight lines may stand off the true arc. */
const ARC = 0.00025;
/** How long a straight line standing for part of a curve may be. */
const CHORD = 0.01;
/** An outline that fitting moves by less than this is as it was: it is how finely a curve is stepped, not a change. */
const SAME = 0.002;

type Pt = [number, number];

/** An outline fitted to a bit: see `fitToBit`. */
export interface Fitted {
  /** The outline to cut, as path data of M, L, C and Z: the one given, when it already suits the bit. */
  d: string;
  /** The furthest the outline has moved anywhere, in inches: 0 when it is as given. */
  moved: number;
  /** How many separate pieces it is now: 0 when the bit cannot cut it at all, more than `drawn` when a thin neck has gone. */
  parts: number;
  /** How many separate pieces it was as drawn: a path may hold several. */
  drawn: number;
}

/** Each closed run of an outline as a ring of points, its curves stepped along in short lines. */
export function ringsOf(d: string): Pt[][] {
  const rings: Pt[][] = [];
  for (const r of pathRuns(d)) {
    if (!r.closed || !r.parts.length) continue;
    const ring: Pt[] = [[r.start[0], r.start[1]]];
    let [x, y] = r.start;
    for (const p of r.parts) {
      if (p.length === 2) ring.push([p[0], p[1]]);
      else {
        const along = Math.hypot(p[0] - x, p[1] - y) + Math.hypot(p[2] - p[0], p[3] - p[1]) + Math.hypot(p[4] - p[2], p[5] - p[3]);
        const n = Math.max(4, Math.min(400, Math.ceil(along / CHORD)));
        for (let i = 1; i <= n; i++) {
          const t = i / n, u = 1 - t;
          ring.push([u * u * u * x + 3 * u * u * t * p[0] + 3 * u * t * t * p[2] + t * t * t * p[4], u * u * u * y + 3 * u * u * t * p[1] + 3 * u * t * t * p[3] + t * t * t * p[5]]);
        }
      }
      x = p[p.length - 2];
      y = p[p.length - 1];
    }
    rings.push(ring);
  }
  return rings;
}

/** How far a point is from the nearest point of any of some rings' edges. */
function farFrom(pt: Pt, rings: Pt[][]): number {
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j], [bx, by] = ring[i];
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((pt[0] - ax) * dx + (pt[1] - ay) * dy) / len)) : 0;
      const ex = ax + t * dx - pt[0], ey = ay + t * dy - pt[1];
      best = Math.min(best, ex * ex + ey * ey);
    }
  }
  return Math.sqrt(best);
}

/** The furthest any corner of one set of rings lies from the edges of another, and the other way: how different two outlines are. */
function apart(a: Pt[][], b: Pt[][]): number {
  let most = 0;
  for (const ring of a) for (const pt of ring) most = Math.max(most, farFrom(pt, b));
  for (const ring of b) for (const pt of ring) most = Math.max(most, farFrom(pt, a));
  return most;
}

/** Rings grown by `by` inches (shrunk, when it is negative), their corners rounded. */
function grown(paths: clipperModule.Paths, by: number): clipperModule.Paths {
  const offset = new Clipper.ClipperOffset(2, ARC * SCALE);
  offset.AddPaths(paths, Clipper.JoinType.jtRound, Clipper.EndType.etClosedPolygon);
  const out: clipperModule.Paths = [];
  offset.Execute(out, by * SCALE);
  return out;
}

/** Whether a point is inside a ring: the even-odd rule. */
function inside(pt: Pt, ring: Pt[]): boolean {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
}

/** How many separate pieces some rings make: a ring inside an even number of the others is a piece, and one inside an odd number is a hole in one. */
const pieces = (rings: Pt[][]): number => rings.filter((ring, i) => rings.filter((other, k) => k !== i && inside(ring[0], other)).length % 2 === 0).length;

/** How much of an outline a bit can cut: see `reachOf`. */
export interface Reach {
  /** The area inside the outline, in square inches. */
  area: number;
  /** The area of it the bit can cut without crossing the line. */
  reached: number;
}

// What a bit reaches, by bit and outline: asked for again every time the steps are written.
const reaches = new Map<string, Reach>();

/** The area some rings enclose, in square inches: holes, which are wound the other way, come off. */
const areaOf = (paths: clipperModule.Paths) => Math.abs(paths.reduce((sum, p) => sum + Clipper.Clipper.Area(p), 0)) / (SCALE * SCALE);

/**
 * How much of the inside of an outline (path data, in inches) a bit `bit` across can cut when
 * it must not cross the line, which is how the Origin clears a pocket. The outline shrunk by the
 * bit's radius is where the middle of the bit can go, and that grown back is what it cuts: a leg
 * or a neck narrower than the bit is not reached, however big the box round the outline is.
 * With `margin`, the bit is also kept that far back from the line, as the Origin keeps it when
 * it clears a pocket: what it cuts then stops short of the wall all the way round, and it gets
 * into nothing narrower than itself and twice the margin.
 */
export function reachOf(d: string, bit: number, margin = 0): Reach {
  const key = `${bit}|${margin}|${d}`;
  const seen = reaches.get(key);
  if (seen) return seen;
  const rings = ringsOf(d);
  const start = Clipper.Clipper.SimplifyPolygons(rings.map((ring) => ring.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }))), Clipper.PolyFillType.pftEvenOdd);
  const area = areaOf(start);
  const out: Reach = { area, reached: bit > 0 ? Math.min(area, areaOf(grown(grown(start, -bit / 2 - margin), bit / 2))) : area };
  if (reaches.size > 2000) reaches.clear();
  reaches.set(key, out);
  return out;
}

// What a bit and a cut round the wall leave, by both bits and outline.
const lefts = new Map<string, number>();

/**
 * The area, in square inches, still standing in a pocket after a bit `bit` across has cleared
 * what it can reach and a bit `wall` across has then been taken once round the wall: what is
 * neither reached by the first nor within the second's width of the line. A neck no wider than
 * twice the wall bit is emptied by the cut round the wall alone, and so is the wood a round bit
 * leaves in a corner, so neither counts. `margin` is how far back from the line the first bit
 * is kept (see `reachOf`): with one, a neck wider than twice the wall bit but too narrow for
 * the first bit and its margin keeps a strip of wood down its middle.
 */
export function leftOf(d: string, bit: number, wall: number, margin = 0): number {
  const key = `${bit}|${wall}|${margin}|${d}`;
  const seen = lefts.get(key);
  if (seen !== undefined) return seen;
  const start = Clipper.Clipper.SimplifyPolygons(ringsOf(d).map((ring) => ring.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }))), Clipper.PolyFillType.pftEvenOdd);
  const clip = new Clipper.Clipper();
  clip.AddPaths(grown(start, -wall), Clipper.PolyType.ptSubject, true);
  clip.AddPaths(grown(grown(start, -bit / 2 - margin), bit / 2), Clipper.PolyType.ptClip, true);
  const rest: clipperModule.Paths = [];
  clip.Execute(Clipper.ClipType.ctDifference, rest, Clipper.PolyFillType.pftNonZero, Clipper.PolyFillType.pftNonZero);
  const out = areaOf(rest);
  if (lefts.size > 2000) lefts.clear();
  lefts.set(key, out);
  return out;
}

// What fitting gave, by bit and outline: the same outlines are asked for again every time the board is drawn.
const known = new Map<string, Fitted>();

/**
 * An outline (path data, in inches) made cuttable with a bit `bit` across, for the pocket and for
 * the piece: its corners rounded to the bit's radius and anything thinner than the bit gone. An
 * outline that already suits the bit comes back as it was given, curves and all; one that is
 * changed comes back as short straight lines. With nothing of it left, the outline given comes
 * back with no parts, for the caller to say it cannot be cut.
 */
export function fitToBit(d: string, bit: number): Fitted {
  const key = `${bit}|${d}`;
  const seen = known.get(key);
  if (seen) return seen;
  const rings = ringsOf(d);
  /** The outline as it was given. */
  const drawn = pieces(rings);
  const whole = (parts: number): Fitted => ({ d, moved: 0, parts, drawn });
  let out: Fitted;
  if (!(bit > 0) || !rings.length) out = whole(drawn);
  else {
    const r = bit / 2;
    // Made into rings that do not cross themselves, each wound the way Clipper expects of an outline or a hole in one.
    const start = Clipper.Clipper.SimplifyPolygons(rings.map((ring) => ring.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }))), Clipper.PolyFillType.pftEvenOdd);
    const fitted = Clipper.Clipper.CleanPolygons(grown(grown(grown(grown(start, -r), r), r), -r), ARC * SCALE)
      .filter((p) => p.length > 2)
      .map((p) => p.map((q): Pt => [q.X / SCALE, q.Y / SCALE]));
    const parts = pieces(fitted);
    if (!fitted.length) out = whole(0);
    else {
      const moved = apart(rings, fitted);
      /** A number of the outline, to a hundred-thousandth of an inch. */
      const n = (v: number) => String(Math.round(v * 1e5) / 1e5);
      out = moved < SAME
        ? whole(parts)
        : { d: fitted.map((ring) => `M${ring.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`).join(''), moved, parts, drawn };
    }
  }
  if (known.size > 2000) known.clear();
  known.set(key, out);
  return out;
}
