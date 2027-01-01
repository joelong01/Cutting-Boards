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
  /** Each place where a round bit cannot follow the outline as drawn: see `FitMark`. None when the outline suits the bit. */
  marks: FitMark[];
}

/**
 * One place where a bit cannot follow an outline as it is drawn: a corner too sharp, or a part
 * thinner than the bit. Fitting the outline to the bit changes it there. Cut as drawn, the piece
 * keeps wood there that its pocket does not have room for, and binds.
 */
export interface FitMark {
  /** Where: the point of the drawn outline, or of the fitted one, that is farthest from the other. */
  x: number;
  y: number;
  /** How far apart the two outlines are there, in inches. */
  by: number;
  /** Whether fitting takes the shape away here (a point, a tab, a corner that sticks out) or fills it in (a notch, a corner that points inward). */
  kind: 'off' | 'in';
}

/**
 * A difference between an outline and itself fitted that is smaller than this is not marked.
 * Three thousandths is enough to stop a piece going into its pocket, and is what an octagon's
 * corner loses to a 1/16″ bit; under two, a curve drawn as short lines begins to show as
 * differences that are not there (and `SAME` calls the outline unchanged).
 */
const MARK = 0.003;
/** A place stands clear of the other outline, and so belongs to a mark, from this far off: under `MARK`, so that a run of corners is not broken where it dips. */
const CLEAR = 0.002;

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

/**
 * For each of some outlines, how many of the others it lies inside: 0 for one set straight into
 * the board, 1 for one set into another piece (the eye of a frog, in its head), 2 for one inside
 * that. An outline is inside another when every place looked at along it is in the other's wood;
 * one in the hole of another (the middle of a letter O) is not inside it. The view draws a piece
 * above the piece it is set into by this, so that the two are never drawn at one height.
 */
export function depthsOf(outlines: string[]): number[] {
  const all = outlines.map((d) => {
    const rings = ringsOf(d);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const ring of rings) for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    // A few places along each ring are enough to tell: outlines of pieces do not cross.
    const some = rings.flatMap((ring) => ring.filter((_, i) => i % Math.max(1, Math.floor(ring.length / 12)) === 0));
    return { rings, some, box: [x0, y0, x1, y1] };
  });
  /** Whether a point is in the wood of an outline: inside an odd number of its rings. */
  const inWood = (pt: Pt, rings: Pt[][]) => rings.filter((ring) => inside(pt, ring)).length % 2 === 1;
  return all.map((a, i) => all.filter((b, k) => k !== i && a.some.length > 0
    && a.box[0] >= b.box[0] && a.box[1] >= b.box[1] && a.box[2] <= b.box[2] && a.box[3] <= b.box[3]
    && a.some.every((pt) => inWood(pt, b.rings))).length);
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

/** Rings as Clipper takes them: whole numbers, `SCALE` to the inch. */
const scaled = (rings: Pt[][]): clipperModule.Paths => rings.map((ring) => ring.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) })));

/**
 * Where an outline and itself fitted to a bit differ by more than `MARK`: each place that only
 * one of them covers, marked at its point farthest from the other outline, with how far that is
 * (or the size of the place itself, when it is smaller than that). `start` is the
 * outline as Clipper holds it, `rings` the same as drawn, `fitted` the fitted rings. The widest
 * difference comes first.
 *
 * A patch that only one outline covers is often several places joined by a hairline: along a
 * straight edge the two outlines all but touch, so the slivers at the two corners of that edge
 * come back as one patch. So a patch is read corner by corner: each run of its corners that
 * stand clear of the other outline, joined by edges that stand clear of it too, is one place.
 */
function marksOf(start: clipperModule.Paths, rings: Pt[][], fitted: Pt[][]): FitMark[] {
  const fit = Clipper.Clipper.SimplifyPolygons(scaled(fitted), Clipper.PolyFillType.pftEvenOdd);
  /** The patches of one that the other does not cover, each with its farthest point from `other`. */
  const only = (a: clipperModule.Paths, b: clipperModule.Paths, other: Pt[][], kind: FitMark['kind']): FitMark[] => {
    const clip = new Clipper.Clipper();
    clip.AddPaths(a, Clipper.PolyType.ptSubject, true);
    clip.AddPaths(b, Clipper.PolyType.ptClip, true);
    const patches: clipperModule.Paths = [];
    clip.Execute(Clipper.ClipType.ctDifference, patches, Clipper.PolyFillType.pftNonZero, Clipper.PolyFillType.pftNonZero);
    return patches.flatMap((patch) => {
      const far = patch.map((q) => {
        const pt: Pt = [q.X / SCALE, q.Y / SCALE];
        return { pt, by: farFrom(pt, other) };
      });
      const n = far.length, clear = CLEAR;
      /** Whether the patch's edge from corner `i` to the next stays clear of the other outline: at both ends and in its middle. */
      const joined = (i: number) => {
        const a = far[i], b = far[(i + 1) % n];
        return a.by >= clear && b.by >= clear && farFrom([(a.pt[0] + b.pt[0]) / 2, (a.pt[1] + b.pt[1]) / 2], other) >= clear;
      };
      // Read from just after a break, so that no run is cut in two by where the ring happens to begin.
      const from = (far.findIndex((_v, i) => !joined(i)) + 1) % n;
      // Each run, as the places of its corners in the patch.
      const runs: number[][] = [];
      let run: number[] = [];
      for (let k = 0; k < n; k++) {
        const i = (from + k) % n;
        if (far[i].by >= clear) run.push(i);
        if (run.length && !joined(i)) {
          runs.push(run);
          run = [];
        }
      }
      if (run.length) runs.push(run);
      return runs.flatMap((at) => {
        const best = at.map((i) => far[i]).reduce((a, b) => (b.by > a.by ? b : a));
        if (best.by < MARK) return [];
        // A place is no bigger than itself: a sliver that fitting takes away whole is far from everything that is left,
        // and that distance is not how much of it there is. So the size is held to the longer side of the box round the place:
        // its own corners and the one on either side of them, where it meets the other outline (a sharp corner is one corner standing clear).
        const r = (at.length >= n ? at : [(at[0] - 1 + n) % n, ...at, (at[at.length - 1] + 1) % n]).map((i) => far[i]);
        const xs = r.map((v) => v.pt[0]), ys = r.map((v) => v.pt[1]);
        const across = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
        return [{ x: best.pt[0], y: best.pt[1], by: Math.max(MARK, Math.min(best.by, across)), kind }];
      });
    });
  };
  return [...only(start, fit, fitted, 'off'), ...only(fit, start, rings, 'in')].sort((p, q) => q.by - p.by);
}

// What growing an outline gave, by distance and outline: a card that draws where the bit goes asks for the same ones every time it is drawn.
const offsets = new Map<string, string>();

/**
 * An outline grown by `by` inches all round (shrunk, when it is negative), as path data: where
 * the middle of a bit runs when it cuts outside the outline, or inside it. Empty when shrinking
 * leaves nothing. What it gave is kept, so asking again costs nothing.
 */
export function offsetPath(d: string, by: number): string {
  const key = `${by}|${d}`;
  const seen = offsets.get(key);
  if (seen !== undefined) return seen;
  const start = Clipper.Clipper.SimplifyPolygons(scaled(ringsOf(d)), Clipper.PolyFillType.pftEvenOdd);
  /** A number of the path, to a hundred-thousandth of an inch. */
  const n = (v: number) => String(Math.round((v / SCALE) * 1e5) / 1e5);
  const out = (Math.abs(by) < 1e-9 ? start : grown(start, by)).filter((p) => p.length > 2).map((p) => `M${p.map((q) => `${n(q.X)} ${n(q.Y)}`).join('L')}Z`).join('');
  if (offsets.size > 2000) offsets.clear();
  offsets.set(key, out);
  return out;
}

/** Rings as path data of M, L and Z, to a hundred-thousandth of an inch: empty when there is none. */
const written = (paths: clipperModule.Paths): string =>
  paths.filter((p) => p.length > 2).map((p) => `M${p.map((q) => `${Math.round((q.X / SCALE) * 1e5) / 1e5} ${Math.round((q.Y / SCALE) * 1e5) / 1e5}`).join('L')}Z`).join('');

/** What two sets of rings both cover ('and'), what the first covers and the second does not ('less'), or what either covers ('or'). */
function cutBy(a: clipperModule.Paths, b: clipperModule.Paths, how: 'and' | 'less' | 'or'): clipperModule.Paths {
  const clip = new Clipper.Clipper();
  clip.AddPaths(a, Clipper.PolyType.ptSubject, true);
  clip.AddPaths(b, Clipper.PolyType.ptClip, true);
  const out: clipperModule.Paths = [];
  clip.Execute(how === 'and' ? Clipper.ClipType.ctIntersection : how === 'or' ? Clipper.ClipType.ctUnion : Clipper.ClipType.ctDifference, out, Clipper.PolyFillType.pftNonZero, Clipper.PolyFillType.pftNonZero);
  return out;
}

/** A piece with a line of another wood round it: see `outlined`. Each is path data in inches. */
export interface Outlined {
  /** The pocket that takes both pieces: the outline grown by the line's width, with the outline's own openings still in it. */
  pocket: string;
  /** The band that goes round the piece: the pocket, less the piece and its openings. */
  rim: string;
  /** The piece itself, in its own wood: the outline as it was given. */
  core: string;
  /**
   * With the openings lined too, what goes into each opening of the piece, in the line's wood: a band against the wall of the opening
   * with the board's wood left standing inside it, or, where the opening has no room for that, a filling the shape of the opening.
   */
  inner: { d: string; fills: boolean }[];
}

// What outlining gave, by width, bit and outline.
const bands = new Map<string, Outlined | null>();

/**
 * An outline (path data, in inches) with a line `width` across added round the outside of it.
 * The piece is not made smaller to make room: it is the outline as it was given, and the band
 * lies outside it, so the pocket is the outline grown by the line's width and takes the two.
 *
 * The band follows the outside of the outline only. An opening in the outline (the eye of a
 * frog, where the board shows through) is not lined: it is as big as it was, in the piece and
 * in the pocket.
 *
 * The outside of the band is cut with a bit, as a pocket and as a piece: with a `bit` (its
 * diameter) it is fitted to it as an outline is (`fitToBit`). Growing closes what is between
 * two parts of an outline, and where that leaves a gap narrower than the bit (between two toes)
 * the gap is filled: it is all band there. The outline given should itself suit the bit, since
 * the bit cuts the opening in the band that the piece goes into. Null when there is no outline
 * or no width.
 *
 * With `inside` the openings are lined as well, each with a band `width` across against its
 * wall: the pocket grows into the opening, and the board's wood left standing in it is smaller
 * by the line all round. What is left standing has to be cut round with the bit and is fitted to
 * it. An opening with nothing left after that (a mouth too narrow for two lines and the bit) is
 * filled: the whole of it is the line's wood, and the pocket has no opening there.
 */
export function outlined(d: string, width: number, bit = 0, inside = false): Outlined | null {
  const key = `${width}|${bit}|${inside}|${d}`;
  const seen = bands.get(key);
  if (seen !== undefined) return seen;
  let out: Outlined | null = null;
  const whole = Clipper.Clipper.SimplifyPolygons(scaled(ringsOf(d)), Clipper.PolyFillType.pftEvenOdd);
  if (width > 0 && whole.length) {
    // The outline with its openings filled in: the line follows the outside of this, and no opening.
    const solid = whole.filter((p) => Clipper.Clipper.Orientation(p));
    let around = grown(solid, width);
    if (bit > 0) {
      const r = bit / 2;
      // Fitted to the bit as an outline is, and never less than the piece it goes round.
      around = cutBy(Clipper.Clipper.CleanPolygons(grown(grown(grown(grown(around, -r), r), r), -r), ARC * SCALE).filter((p) => p.length > 2), solid, 'or');
    }
    const rim = cutBy(around, solid, 'less').filter((p) => p.length > 2);
    // The openings of the piece, each on its own, and what of the board is left standing in them: all of each, unless they are lined.
    const openings = whole.filter((p) => !Clipper.Clipper.Orientation(p)).map((p) => [[...p].reverse()]);
    const r = bit / 2;
    const standing = openings.map((open) => {
      if (!inside) return open;
      const left = grown(open, -width);
      return (bit > 0 ? Clipper.Clipper.CleanPolygons(grown(grown(grown(grown(left, -r), r), r), -r), ARC * SCALE) : left).filter((p) => p.length > 2);
    });
    const inner = inside ? openings.map((open, i) => ({ d: written(cutBy(open, standing[i], 'less')), fills: standing[i].length === 0 })).filter((p) => p.d) : [];
    // The pocket is the band and the piece and what lines its openings: what is inside the band's outside, less the wood left standing.
    const pocket = cutBy(around, standing.flat(), 'less').filter((p) => p.length > 2);
    if (rim.length && pocket.length) out = { pocket: written(pocket), rim: written(rim), core: d, inner };
  }
  if (bands.size > 2000) bands.clear();
  bands.set(key, out);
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
  /** The outline left exactly as drawn, in `parts` pieces: nothing moved, and nowhere marked. */
  const whole = (parts: number): Fitted => ({ d, moved: 0, parts, drawn, marks: [] });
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
        : { d: fitted.map((ring) => `M${ring.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`).join(''), moved, parts, drawn, marks: marksOf(start, rings, fitted) };
    }
  }
  if (known.size > 2000) known.clear();
  known.set(key, out);
  return out;
}
