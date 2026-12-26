import type { BoardSide, GrooveGap, GroovePath } from './types';

/**
 * Where a juice groove runs, worked out once from its line (`GroovePath`) for everything that
 * needs it: the wood it removes, the line in its file, the picture of it and what it would cut
 * through. A groove is a rectangle on the face of the board. Where the board has a space for a
 * sheet pan under one of its sides and the groove is not to be cut over it, the rectangle has a
 * gap there (`GroovePath.gaps`): the groove comes round the corner, runs along that side as far
 * as the space, stops, and starts again past it.
 */

/** The four sides in the order a groove goes round them: along edge A from end A to end B, along end B to edge B, back along edge B, and along end A to where it began. */
export const GROOVE_ROUND: BoardSide[] = ['edgeA', 'endB', 'edgeB', 'endA'];

/**
 * One side of a groove's rectangle: the direction it runs (`axis`, 0 along the board's length
 * and 2 across it), where it is on the other axis (`at`), the two corners of the rectangle it
 * joins (`lo` and `hi` along its axis), and whether the groove goes round the board along it
 * toward `hi` or back toward `lo` (`on`).
 */
interface Side { side: BoardSide; axis: 0 | 2; at: number; lo: number; hi: number; on: boolean }

/** The four sides of a groove's rectangle, in the order of `GROOVE_ROUND`. */
const sidesOf = ({ x0, x1, z0, z1 }: GroovePath): Side[] => [
  { side: 'edgeA', axis: 0, at: z0, lo: x0, hi: x1, on: true },
  { side: 'endB', axis: 2, at: x1, lo: z0, hi: z1, on: true },
  { side: 'edgeB', axis: 0, at: z1, lo: x0, hi: x1, on: false },
  { side: 'endA', axis: 2, at: x0, lo: z0, hi: z1, on: false },
];

/**
 * Where the centre of the bit is kept out of one side of a groove, as stretches along that side
 * in order, none overlapping: for each gap, from half a bit short of it to half a bit past it,
 * so that the round end the bit leaves comes just to the gap and not into it. Two gaps that leave
 * no length of groove between them are one stretch. A stretch is kept
 * to the straight part of the side, between the two corners the groove turns: a gap that would
 * reach into a corner stops where the corner begins, and one that lies wholly in a corner is no
 * stretch at all.
 */
function kept(path: GroovePath, s: Side): [number, number][] {
  const a = path.width / 2, lo = s.lo + path.rc, hi = s.hi - path.rc;
  const out: [number, number][] = [];
  for (const g of [...(path.gaps ?? [])].filter((gap) => gap.side === s.side).sort((p, q) => p.from - q.from)) {
    const from = Math.max(lo, g.from - a), to = Math.min(hi, g.to + a), last = out[out.length - 1];
    if (to - from <= 1e-9) continue;
    if (last && from - last[1] <= 1e-9) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

/** Whether a groove has a gap in it that takes anything away: one that falls on the straight part of a side. */
export const grooveBroken = (path: GroovePath): boolean => sidesOf(path).some((s) => kept(path, s).length > 0);

/** The sides of a groove that have a gap in them, in the order the sides are always named: ends before edges. */
export const grooveGapped = (path: GroovePath): BoardSide[] =>
  (['endA', 'endB', 'edgeA', 'edgeB'] as BoardSide[]).filter((side) => sidesOf(path).some((s) => s.side === side && kept(path, s).length > 0));

/**
 * One straight run of a juice groove, along one side of the board: the direction it runs (`axis`,
 * 0 along the board's length and 2 across it), where it is on the other axis (`at`), and from
 * where to where the centre of the bit goes along it. `stops` says of each of those two ends
 * whether the groove stops there, its end rounded by the bit, and not turns a corner into the
 * next run. A run may have no length: a groove that stops just where it has come round a corner.
 */
export interface GrooveRun { side: BoardSide; axis: 0 | 2; at: number; from: number; to: number; stops: [boolean, boolean] }

/**
 * The straight runs of a groove, in the order of `GROOVE_ROUND`: along each side one run between
 * the two corners, each end of it short of the rectangle's corner by the radius the centre of the
 * bit turns it at (`rc`), or where the side has a gap the runs either side of it.
 */
export function grooveRuns(path: GroovePath): GrooveRun[] {
  return sidesOf(path).flatMap((s) => {
    const runs: GrooveRun[] = [];
    let from = s.lo + path.rc, stopped = false;
    for (const [g0, g1] of kept(path, s)) {
      runs.push({ side: s.side, axis: s.axis, at: s.at, from, to: g0, stops: [stopped, true] });
      from = g1;
      stopped = true;
    }
    runs.push({ side: s.side, axis: s.axis, at: s.at, from, to: s.hi - path.rc, stops: [stopped, false] });
    return runs;
  });
}

/**
 * The four corners a groove turns: the point the centre of the bit swings about, and the angle
 * its quarter turn starts at, from the board's length toward its width.
 */
export function grooveTurns({ x0, x1, z0, z1, rc }: GroovePath): { cx: number; cz: number; start: number }[] {
  return [
    { cx: x1 - rc, cz: z1 - rc, start: 0 },
    { cx: x0 + rc, cz: z1 - rc, start: 90 },
    { cx: x0 + rc, cz: z0 + rc, start: 180 },
    { cx: x1 - rc, cz: z0 + rc, start: 270 },
  ];
}

/**
 * The round ends of a groove with a gap in it: the point the centre of the bit stops at, and the
 * angle (as `grooveTurns` gives one) at which the half circle the bit leaves there starts. It
 * faces on along the run, into the gap.
 */
export function grooveEnds(path: GroovePath): { x: number; z: number; start: number }[] {
  return grooveRuns(path).flatMap((r) => {
    /** A point of the run, given how far along it. */
    const point = (along: number) => (r.axis === 0 ? { x: along, z: r.at } : { x: r.at, z: along });
    // Facing back along the board's length the half circle starts at 90°, and on along it at 270°; back across the board at 180°, and on across it at 0°.
    const [back, on] = r.axis === 0 ? [90, 270] : [180, 0];
    return [...(r.stops[0] ? [{ ...point(r.from), start: back }] : []), ...(r.stops[1] ? [{ ...point(r.to), start: on }] : [])];
  });
}

/**
 * The line the centre of the bit follows, as the corners it would turn if they were square: for
 * a groove all the way round, nothing, since that line is a rectangle with no end; otherwise one
 * list of points for each stretch of groove that is in one piece, from the end it starts at,
 * through each corner of the rectangle it turns, to the end it stops at. They go round the board
 * as `GROOVE_ROUND` does. A groove with one gap is one such line, and one with two is two.
 */
export function grooveChains(path: GroovePath): [number, number][][] {
  /** A place on the line: where the groove stops and where it starts again, either side of a gap, or a corner of the rectangle. */
  type Mark = { stop: [number, number]; start: [number, number] } | { corner: [number, number] };
  const marks: Mark[] = [];
  for (const s of sidesOf(path)) {
    /** A point of this side, given how far along it. */
    const point = (along: number): [number, number] => (s.axis === 0 ? [along, s.at] : [s.at, along]);
    // Going round the board, the gaps of a side are met in order along it, or in the other order where the groove comes back along the side.
    const gaps = kept(path, s);
    for (const [g0, g1] of s.on ? gaps : [...gaps].reverse()) marks.push(s.on ? { stop: point(g0), start: point(g1) } : { stop: point(g1), start: point(g0) });
    marks.push({ corner: point(s.on ? s.hi : s.lo) });
  }
  const first = marks.findIndex((m) => 'stop' in m);
  if (first < 0) return [];
  /** Whether two points are the same place. */
  const same = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-9;
  const chains: [number, number][][] = [];
  let chain: [number, number][] = [];
  // From where the groove starts again after the first gap, right round to where it stops at that gap.
  for (let k = 0; k <= marks.length; k++) {
    const m = marks[(first + k) % marks.length];
    if ('corner' in m) {
      // A groove that stops just where it has come round a corner has that corner for its end.
      if (!chain.length || !same(chain[chain.length - 1], m.corner)) chain.push(m.corner);
      continue;
    }
    if (k > 0) {
      if (!same(chain[chain.length - 1], m.stop)) chain.push(m.stop);
      if (chain.length > 1) chains.push(chain);
    }
    chain = [m.start];
  }
  return chains;
}

/**
 * What a groove cuts of the face it is in, taken as boxes [x0, z0, x1, z1]: for each run the
 * strip the bit clears along it, the corner it turns into and the end it stops at counted in and
 * taken as square. Together they are the band between the groove's outer and inner edges, less
 * what is left in each gap.
 */
export function grooveStrips(path: GroovePath): [number, number, number, number][] {
  const a = path.width / 2;
  return grooveRuns(path).map((r) => {
    // A run that turns a corner goes on to the outside of the next run; one that stops goes half a bit past where the centre of the bit stops.
    const from = r.from - (r.stops[0] ? 0 : path.rc) - a, to = r.to + (r.stops[1] ? 0 : path.rc) + a;
    return r.axis === 0 ? [from, r.at - a, to, r.at + a] : [r.at - a, from, r.at + a, to];
  });
}

/**
 * The stretches of a groove's sides that are left with no groove, one for each gap: the side, and
 * from where to where along it the wood is whole, between the two round ends the bit leaves.
 * Nothing for a groove all the way round.
 */
export function grooveBare(path: GroovePath): GrooveGap[] {
  const a = path.width / 2;
  return sidesOf(path).flatMap((s) => kept(path, s).map(([g0, g1]) => ({ side: s.side, from: g0 + a, to: g1 - a })));
}

/**
 * The wood a groove leaves in its gaps, of the band between its outer and inner edges, as boxes
 * [x0, z0, x1, z1]: for each gap the stretch between the two round ends (`grooveBare`), which are
 * taken as square. Nothing for a groove all the way round.
 */
export function grooveLeft(path: GroovePath): [number, number, number, number][] {
  const a = path.width / 2, sides = sidesOf(path);
  return grooveBare(path).map((b): [number, number, number, number] => {
    const s = sides.find((side) => side.side === b.side)!;
    return s.axis === 0 ? [b.from, s.at - a, b.to, s.at + a] : [s.at - a, b.from, s.at + a, b.to];
  });
}

/** A gap as a design's own is made: over a space for a sheet pan under a side, from where the space begins along that side to where it ends. */
export const gapOver = (side: BoardSide, from: number, long: number): GrooveGap => ({ side, from, to: from + long });
