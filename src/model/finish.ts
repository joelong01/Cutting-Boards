import { bbox, box, clip, dot, faceNormal, normalize, volume, type Box3 } from './geometry';
import { inches } from './fractions';
import { gapOver, grooveBare, grooveBroken, grooveEnds, grooveRuns, grooveTurns } from './groove';
import { inlayOf, NO_INLAY } from './inlay';
import { TEMPLATE_WOOD } from './species';
import type { BoardSide, Design, EdgeProfile, Finish, FinishPart, FinishTouch, GroovePath, Piece, Plane, SideCut, SidePlan, Vec3 } from './types';

/** The order the finishing steps are done in unless a design says another. The side detail is first: it is the first cut the Shaper Origin makes in the board. */
export const TOUCH_ORDER: FinishTouch[] = ['sides', 'inlay', 'corners', 'chamfer', 'roundover', 'groove'];

/**
 * An order of the finishing steps made whole: each step once, any that is missing put after the
 * rest in the usual order, and the corners before both edge details. An edge detail follows the
 * corners round, so one cut before them would leave the corners without it. An order saved
 * before there were inlays has none: the inlay goes first in it, where it is usually done. One
 * saved before there were side details has none of those either: the side detail goes ahead of
 * everything, where it is done unless it is moved.
 */
export function orderOf(raw: unknown): FinishTouch[] {
  const given = Array.isArray(raw) ? raw.filter((p): p is FinishTouch => TOUCH_ORDER.includes(p as FinishTouch)) : [];
  const order = [...new Set([...(given.includes('sides') ? [] : ['sides' as const]), ...(given.includes('inlay') ? [] : ['inlay' as const]), ...given, ...TOUCH_ORDER])];
  const edge = Math.min(order.indexOf('chamfer'), order.indexOf('roundover'));
  const corners = order.indexOf('corners');
  if (corners > edge) {
    order.splice(corners, 1);
    order.splice(edge, 0, 'corners');
  }
  return order;
}

/** The order with one step moved a place earlier (-1) or later (1), or null when it cannot go there. */
export function moved(order: FinishTouch[], part: FinishTouch, by: -1 | 1): FinishTouch[] | null {
  const at = order.indexOf(part), to = at + by;
  if (at < 0 || to < 0 || to >= order.length) return null;
  const next = [...order];
  [next[at], next[to]] = [next[to], next[at]];
  const whole = orderOf(next);
  return whole.join() === next.join() ? whole : null;
}

/** The usual finishing touches at ordinary sizes, all on unless turned off. */
export const DEFAULT_FINISH: Required<Finish> = {
  groove: { on: true, inset: 0.75, width: 0.5, depth: 0.25, cornerRadius: 0, align: true },
  chamfer: { on: true, size: 0.25 },
  corners: { on: true, radius: 0.5 },
  roundover: { on: true, radius: 0.125 },
  template: { on: false, stripWidth: 2, thickness: 0.5 },
  // Off unless asked for. The sizes are those of the common brass-and-rubber screw-on feet.
  feet: { on: false, diameter: 0.82, height: 0.35, inset: 1 },
  // Off unless asked for, and then nothing in any side until one is picked. A handle goes 1/2″ into the side. The pan is a quarter sheet pan, as they are commonly sold: 13″ × 9 1/2″ and 1″ tall.
  sides: { on: false, each: { endA: 'none', endB: 'none', edgeA: 'none', edgeB: 'none' }, depth: 0.5, pan: { length: 13, width: 9.5, height: 1 }, reach: 0.5 },
  inlay: NO_INLAY,
  order: TOUCH_ORDER,
};

export const NO_FINISH: Finish = {
  groove: { ...DEFAULT_FINISH.groove, on: false },
  chamfer: { ...DEFAULT_FINISH.chamfer, on: false },
  corners: { ...DEFAULT_FINISH.corners, on: false },
  roundover: { ...DEFAULT_FINISH.roundover, on: false },
  template: { ...DEFAULT_FINISH.template, on: false },
  feet: { ...DEFAULT_FINISH.feet, on: false },
  sides: { ...DEFAULT_FINISH.sides, on: false },
  inlay: NO_INLAY,
};

/** The finishing options of a design, with the defaults filled in for designs that predate them. */
export function finishOf(design: Pick<Design, 'finish'>): Required<Finish> {
  return {
    template: { ...DEFAULT_FINISH.template, ...design.finish?.template },
    feet: { ...DEFAULT_FINISH.feet, ...design.finish?.feet },
    // What is cut in each side is one of three things: anything else saved for a side is nothing.
    sides: {
      on: !!design.finish?.sides?.on, each: eachSide(design.finish?.sides?.each),
      depth: design.finish?.sides?.depth ?? DEFAULT_FINISH.sides.depth, reach: design.finish?.sides?.reach ?? DEFAULT_FINISH.sides.reach,
      pan: { ...DEFAULT_FINISH.sides.pan, ...design.finish?.sides?.pan },
      // The space is emptied with the Origin's clearing bit unless the juice groove's bit is asked for.
      ...(design.finish?.sides?.panBit === 'groove' ? { panBit: 'groove' as const } : {}),
      // It is cut through its side, the board stood up, unless the bottom face is asked for.
      ...(design.finish?.sides?.panFace === true ? { panFace: true } : {}),
    },
    groove: { ...DEFAULT_FINISH.groove, ...design.finish?.groove },
    chamfer: { ...DEFAULT_FINISH.chamfer, ...design.finish?.chamfer },
    corners: { ...DEFAULT_FINISH.corners, ...design.finish?.corners },
    roundover: { ...DEFAULT_FINISH.roundover, ...design.finish?.roundover },
    inlay: inlayOf(design.finish?.inlay),
    order: orderOf(design.finish?.order),
  };
}

/** The plane each face of a piece lies in, as unit normal and offset. */
export function planesOf(piece: Piece): Plane[] {
  return piece.faces.map((f) => {
    const n = normalize(faceNormal(f));
    return { n, d: dot(n, f[0]) };
  });
}

/**
 * Remove a convex region from a convex piece. The region is the set of points on the inner side
 * of every plane (n.p <= d). What is left is not convex, so it comes back as several convex
 * parts: for each plane in turn, the part of the remaining piece outside that plane is split off
 * and kept. A piece the region does not touch comes back as itself, the same object.
 *
 * Each part remembers the planes of the piece it was cut from, so the view can tell the block's
 * real edges from the seams this splitting adds.
 */
export function subtractConvex(piece: Piece, region: Plane[]): Piece[] {
  const parts: Piece[] = [];
  let rest: Piece | null = piece;
  for (const { n, d } of region) {
    if (!rest) break;
    const outside = clip(rest, [-n[0], -n[1], -n[2]], -d);
    if (outside === rest) {
      // Wholly outside this plane, so wholly outside the region.
      parts.push(rest);
      rest = null;
      break;
    }
    if (outside && volume(outside) > 1e-9) parts.push(outside);
    rest = clip(rest, n, d);
  }
  if (parts.length === 1 && parts[0] === piece) return parts;
  const origin = piece.origin ?? planesOf(piece);
  return parts.map((p) => ({ ...p, origin }));
}

const K = Math.SQRT1_2;
/** Flat facets used to draw a quarter circle, for the corners and for the rounded top edge. */
const CORNER_FACETS = 6;
const EDGE_FACETS = 3;
/** The furthest lining up may move a side of the groove from where it was asked for, in inches. */
const ALIGN_REACH = 1.25;
/** Wedges used to draw the groove where it turns a corner. */
const GROOVE_WEDGES = 5;

/** Cross-section of the groove: (offset across it, height relative to the top), left to right. */
function grooveProfile(width: number, depth: number): [number, number][] {
  const a = width / 2;
  return [[-a, 0], [-K * a, -K * depth], [0, -depth], [K * a, -K * depth], [a, 0]];
}

/**
 * The regions the groove removes where it turns one corner: what a round-bottomed bit cuts as its
 * centre swings a quarter turn of radius `pathRadius` about the upright axis through (cx, cz),
 * starting at angle `startDeg` (from +X toward +Z). The quarter turn is cut into wedges, each a
 * convex region bounded by its two upright planes through the axis and by the groove's profile
 * laid along the wedge's middle direction.
 *
 * With `pathRadius` zero the bit simply pivots on the corner of a square path, and the wedges
 * make the rounded outside corner a rail-guided router leaves.
 */
function grooveCorner(cx: number, cz: number, startDeg: number, pathRadius: number, top: number, width: number, depth: number): Plane[][] {
  const a = width / 2;
  const profile = grooveProfile(width, depth);
  const C: Vec3 = [cx, 0, cz];
  const wedges: Plane[][] = [];
  for (let k = 0; k < GROOVE_WEDGES; k++) {
    const t1 = ((startDeg + (k * 90) / GROOVE_WEDGES) * Math.PI) / 180;
    const t2 = ((startDeg + ((k + 1) * 90) / GROOVE_WEDGES) * Math.PI) / 180;
    const tm = (t1 + t2) / 2;
    const e: Vec3 = [Math.cos(tm), 0, Math.sin(tm)];
    /** The direction of increasing angle at angle t; a point is past that angle when its dot with this is positive. */
    const turn = (t: number): Vec3 => [-Math.sin(t), 0, Math.cos(t)];
    const s1 = turn(t1), s2 = turn(t2);
    const region: Plane[] = [
      { n: [-s1[0], 0, -s1[2]], d: -dot(s1, C) },
      { n: s2, d: dot(s2, C) },
      { n: [-e[0], 0, -e[2]], d: -(dot(e, C) + pathRadius - a) },
      { n: e, d: dot(e, C) + pathRadius + a },
    ];
    for (let i = 0; i < profile.length - 1; i++) {
      const [u1, y1] = profile[i], [u2, y2] = profile[i + 1];
      // Outward (downward) normal of this facet, in (distance from the axis, height), is (dy, -du).
      const n = normalize([e[0] * (y2 - y1), -(u2 - u1), e[2] * (y2 - y1)]);
      const point: Vec3 = [cx + e[0] * (pathRadius + u1), top + y1, cz + e[2] * (pathRadius + u1)];
      region.push({ n, d: dot(n, point) });
    }
    wedges.push(region);
  }
  return wedges;
}

/**
 * The region one straight run of juice groove removes: a channel with a rounded bottom, drawn
 * as five flat facets, open at the top. `axis` is the direction the run goes (0 = X, 2 = Z),
 * `centre` its position on the other axis, and `from`..`to` its extent along its own axis.
 * End planes come first so pieces beyond the ends are set aside whole and not split.
 */
function grooveRun(axis: 0 | 2, centre: number, from: number, to: number, top: number, width: number, depth: number): Plane[] {
  const across = axis === 0 ? 2 : 0;
  const a = width / 2;
  /** A plane from a normal given as (along the run, up, across the run). */
  const plane = (along: number, up: number, side: number, point: [number, number, number]): Plane => {
    const n: Vec3 = [0, up, 0];
    n[axis] = along;
    n[across] = side;
    const p: Vec3 = [0, point[1], 0];
    p[axis] = point[0];
    p[across] = point[2];
    const unit = normalize(n);
    return { n: unit, d: dot(unit, p) };
  };
  const profile = grooveProfile(width, depth);
  const region: Plane[] = [
    plane(-1, 0, 0, [from, top, centre]),
    plane(1, 0, 0, [to, top, centre]),
    plane(0, 0, -1, [from, top, centre - a]),
    plane(0, 0, 1, [from, top, centre + a]),
  ];
  for (let i = 0; i < profile.length - 1; i++) {
    const [u1, y1] = profile[i], [u2, y2] = profile[i + 1];
    // Outward (downward) normal of this facet in the cross-section is (dy, -du).
    region.push(plane(0, -(u2 - u1), y2 - y1, [from, top + y1, centre + u1]));
  }
  return region;
}

/**
 * Where the board's pattern has a line running the whole way across: the positions along `axis`
 * (0 = X, 2 = Z) of glue faces that are continuous over most of the board's other dimension,
 * together with the two edges of the board. Between two neighbours in this list lies one row of
 * blocks, or one accent strip. A pattern with no straight lines that way (brick joints, chevrons)
 * gives just the two edges.
 */
export function patternLines(pieces: Piece[], axis: 0 | 2, size: number, otherSize: number): number[] {
  const other = axis === 0 ? 2 : 0;
  const weight = new Map<number, number>();
  for (const p of pieces) {
    const b = bbox([p]);
    const span = b.max[other] - b.min[other];
    for (const at of [b.min[axis], b.max[axis]]) {
      const key = Math.round(at * 1e4);
      weight.set(key, (weight.get(key) ?? 0) + span);
    }
  }
  const lines = new Set<number>([0, Math.round(size * 1e4)]);
  // A glue face is counted from both sides, so a line right across the board weighs twice its length.
  for (const [key, w] of weight) if (w >= 1.2 * otherSize) lines.add(key);
  return [...lines].sort((a, b) => a - b).map((k) => k / 1e4);
}

/** A groove lined up with the pattern is set this many steps to the inch from the edge: eighths, which a rule and a jig can be set to. */
const GROOVE_STEP = 8;

/**
 * The best place, near `want`, for the centre line of a groove of the given width running along
 * one side of the board: the middle of a row of blocks or of an accent strip, so the groove sits
 * evenly on the pattern instead of shaving one side of a line. `lines` comes from patternLines;
 * `fromLowEdge` says which edge of the board this side of the groove is measured from. Places
 * that would leave less than `minWall` between the groove and that edge are not considered, and
 * nor are places more than ALIGN_REACH from where the groove was asked for: lining up is a nudge,
 * not a move across the board. Returns `want` unchanged when the pattern offers nothing nearby,
 * as on a board with no lines running that way.
 */
export function alignGroove(lines: number[], want: number, width: number, minWall: number, fromLowEdge: boolean): number {
  const size = lines[lines.length - 1];
  let best = want, bestGap = Infinity;
  for (let i = 0; i < lines.length - 1; i++) {
    const middle = (lines[i] + lines[i + 1]) / 2;
    const wall = (fromLowEdge ? middle : size - middle) - width / 2;
    if (wall < minWall - 1e-9) continue;
    const gap = Math.abs(middle - want);
    if (gap > ALIGN_REACH) continue;
    if (gap < bestGap - 1e-9) {
      best = middle;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * How clear of the pattern's lines a groove `width` wide lies along one side of the board, its
 * outer edge `margin` in from that side's edge: the distance from either edge of the groove to
 * the nearest line, the edge of the board among them. `lines` comes from patternLines and
 * `fromLowEdge` says which edge the margin is measured from. A line inside the groove is not
 * counted: the groove takes it whole, as it does an accent line it is centred on.
 */
export function grooveClearance(lines: number[], margin: number, width: number, fromLowEdge: boolean): number {
  const size = lines[lines.length - 1];
  let clear = Infinity;
  for (const line of lines) {
    const at = fromLowEdge ? line : size - line;
    if (at > margin + 1e-9 && at < margin + width - 1e-9) continue;
    clear = Math.min(clear, Math.abs(at - margin), Math.abs(at - margin - width));
  }
  return clear;
}

/**
 * What to say under a juice groove's choices when its margin is taken from the board's pattern:
 * the margin the pattern gave, which is the distance from every edge of the board to the groove's
 * outer edge, and how the value typed led to it. `path` is the groove as it is cut. Nothing for a
 * groove whose margin is the value typed: the field already says where it is.
 */
export function grooveMarginNote(path: GroovePath, groove: Finish['groove']): string | undefined {
  if (!groove.align) return undefined;
  const margin = path.x0 - path.width / 2;
  return `From the pattern, the groove's outer edge is ${inches(margin)} in from every edge of the board`
    + (Math.abs(margin - groove.inset) < 1e-6
      ? ', which is the value typed.'
      : `, not the ${inches(groove.inset)} typed. That value is where it aims: the margin is on the nearest 1/8″, where the groove sits evenly on the pattern on as many sides of the board as it can.`);
}

/**
 * Where a juice groove with a gap in it is, said for a step: how far in it is all round, that it
 * is not cut over each space for a sheet pan, and where it stops. Sentences of their own, which
 * stand where "Its outer edge is 1/2″ in from the edge of the board all round." does for a groove
 * that goes round. Nothing for a groove that does go all the way round.
 */
export function grooveGapWords(path: GroovePath): string {
  const bare = grooveBare(path);
  if (!bare.length) return '';
  const wall = inches(path.x0 - path.width / 2);
  /** Several things as a list in a sentence. */
  const listed = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
  // The sides are named in the order they always are, ends before edges, and those left bare for the same length are said together.
  const sides = BOARD_SIDES.filter((s) => bare.some((b) => b.side === s));
  const lengths = [...new Set(sides.map((s) => inches(bare.filter((b) => b.side === s).reduce((sum, b) => sum + b.to - b.from, 0))))];
  const stops = lengths.map((length) => {
    const these = sides.filter((s) => inches(bare.filter((b) => b.side === s).reduce((sum, b) => sum + b.to - b.from, 0)) === length);
    return `along ${listed(these.map(sideName))} it leaves the middle ${length} of ${these.length === 1 ? 'the side' : 'each side'} with no groove`;
  });
  return `Its outer edge is ${wall} in from the edge of the board all round, but it is not cut over the ${sides.length === 1 ? 'space' : 'spaces'} for a sheet pan under ${listed(sides.map(sideName))}, where the pan catches what runs off the board. `
    + `The groove comes round the corner, stops in a round end where ${sides.length === 1 ? 'the' : 'a'} space begins, and starts again where it ends: ${listed(stops)}.`;
}

/**
 * Where a router is stopped for a juice groove with a gap in it, said for the step that cuts it
 * with a router: nothing guides the router to a stop, so the places are marked on the board
 * first. Each is given along its side from the side's A corner, both from the one corner so
 * that one rule laid once marks both. Nothing for a groove that goes all the way round. The
 * Origin's steps do not say this: its file has the line stop.
 */
export function grooveStopWords(path: GroovePath): string {
  const bare = grooveBare(path);
  if (!bare.length) return '';
  const marks = BOARD_SIDES.flatMap((s) => bare.filter((b) => b.side === s))
    .map((b) => `along ${sideName(b.side)}, ${inches(b.from)} and ${inches(b.to)} from ${b.side === 'edgeA' || b.side === 'edgeB' ? 'end A' : 'edge A'}`);
  return `Mark where it stops before routing, with a pencil line across the path of the groove at each place: ${marks.join('; ')}. `
    + 'The groove comes up to each line and no further: stop the router short of the line, ease the bit up to it, and start again at the next line.';
}

/** Whether two boxes overlap by more than a hair. */
function overlaps(a: Box3, min: Vec3, max: Vec3): boolean {
  for (let k = 0; k < 3; k++) if (a.max[k] <= min[k] + 1e-9 || a.min[k] >= max[k] - 1e-9) return false;
  return true;
}

/**
 * The upright planes that bound the board seen from above, as outward normal and offset: its four
 * sides and, when the corners are rounded, the flat facets that stand in for each quarter circle.
 * Edge treatments (chamfer, roundover) are then applied to every one of these, so they follow the
 * rounded corners instead of stopping at them.
 */
function sidePlanes(X: number, Z: number, cornerRadius: number): { sides: Plane[]; facets: Plane[] } {
  const sides: Plane[] = [
    { n: [-1, 0, 0], d: 0 },
    { n: [1, 0, 0], d: X },
    { n: [0, 0, -1], d: 0 },
    { n: [0, 0, 1], d: Z },
  ];
  const facets: Plane[] = [];
  if (cornerRadius > 0) {
    const r = cornerRadius;
    // Each corner: the circle's centre, and the angle (from +X toward +Z) its arc starts at.
    const corners: [number, number, number][] = [[X - r, Z - r, 0], [r, Z - r, 90], [r, r, 180], [X - r, r, 270]];
    for (const [cx, cz, start] of corners) {
      for (let i = 0; i < CORNER_FACETS; i++) {
        const t = ((start + ((i + 0.5) * 90) / CORNER_FACETS) * Math.PI) / 180;
        const n: Vec3 = [Math.cos(t), 0, Math.sin(t)];
        // Tangent to the circle, so the facets sit just outside the true curve.
        facets.push({ n, d: n[0] * cx + n[2] * cz + r });
      }
    }
  }
  return { sides, facets };
}

/** The radii corner radius jigs commonly come in, in millimetres. */
export const JIG_RADII = [5, 10, 15, 20, 25, 30, 35, 40, 50];

/** A radius in inches as a corner radius jig marks it: R and whole millimetres, as in R15. */
export const jigMark = (radius: number) => `R${Math.round(radius * 25.4)}`;

/** A panel with finishing touches cut into it, and what to say about each. */
export interface Finished {
  pieces: Piece[];
  /** The instruction for each touch that was done. */
  done: Partial<Record<FinishPart, string>>;
  /** Why each touch that was asked for and does not fit was left off. */
  skipped: Partial<Record<FinishPart, string>>;
  /** The pieces of the groove's template, lying on top of the board, when one is asked for and fits. They are not part of the board. */
  template?: Piece[];
  /** The line the centre of the bit follows, when a groove is cut. */
  groovePath?: GroovePath;
  /** The cuts of the side detail that fit, in the order they are made, when there are any. */
  sides?: SidePlan[];
}

/** The finishing touches, in the order they are checked against each other. The order they are done in at the bench is the design's (`orderOf`). */
export const FINISH_PARTS: FinishPart[] = ['corners', 'chamfer', 'roundover', 'template', 'groove', 'sides'];

/** How much longer than the side of the pan that goes in a sheet pan's space is, so that the pan slides in easily: 1/4″ to spare at each end. */
export const PAN_PLAY = 0.5;
/**
 * How much deeper than the pan is tall its space is cut, so that the board never rests on the rim of the pan, and so that a pan a little
 * taller than the one typed still goes in: quarter sheet pans are sold as 13″ × 9 1/2″ × 1″, and one maker gives its own as 13″ × 9.6″ × 1.1″
 * (`SOURCES`). 3/16″ over the 1″ typed takes that pan with room to spare.
 */
export const PAN_CLEAR = 0.1875;
/** The bit a sheet pan's space is taken to be cut with when the cut is not told one: the 1/4″ bit an Origin clears with. */
export const PAN_BIT = 0.25;
/** How many flat facets stand for each rounded upper corner of a sheet pan's space, and for the round a round-bottomed bit leaves where the back of the space meets its walls. */
const PAN_FACETS = 3;
/** The least board left at each end of a sheet pan's space, between it and the corner. */
const PAN_SHOULDER = 1;
/** The least wood left over a sheet pan, and the least left between one cut of a side detail and another, or a juice groove that passes it. */
const LEAST_LIP = 0.25, LEAST_WEB = 0.125;
/** The narrowest handle worth routing: a slot no bit commonly fitted is narrower than. */
const LEAST_SLOT = 0.125;
/** How much narrower than a slot the bit that cuts it has to be, in inches: with none, an "Inside" cut has nowhere to go. It is the room the Origin's bit is given in an inlay's pocket. */
export const BIT_ROOM = 0.005;
/** Flat facets used to draw each rounded end of a handle. */
const SLOT_FACETS = 4;

/** The four sides of a board, in the order they are written. */
export const BOARD_SIDES: BoardSide[] = ['endA', 'endB', 'edgeA', 'edgeB'];
/** What a side of the board is called in the steps. */
export const sideName = (at: BoardSide): string => ({ endA: 'end A', endB: 'end B', edgeA: 'edge A', edgeB: 'edge B' })[at];
/** Whether a side of the board is one of its two ends. */
export const isEnd = (at: BoardSide): boolean => at === 'endA' || at === 'endB';
/** The side of the board across from another. */
export const acrossFrom = (at: BoardSide): BoardSide => (({ endA: 'endB', endB: 'endA', edgeA: 'edgeB', edgeB: 'edgeA' }) as const)[at];

/** What is cut in each side of a board, from what a design has saved: anything that is not a handle or a space for a sheet pan is nothing. */
export function eachSide(saved?: Partial<Record<BoardSide, unknown>>): Record<BoardSide, SideCut> {
  /** The cut saved for one side. */
  const cut = (at: BoardSide): SideCut => (saved?.[at] === 'handle' || saved?.[at] === 'pan' ? saved[at] as SideCut : 'none');
  return { endA: cut('endA'), endB: cut('endB'), edgeA: cut('edgeA'), edgeB: cut('edgeB') };
}

/**
 * The choices for the four sides with one of them changed. A handle picked for a side is picked
 * for the side across from it too: a board is lifted by two. Anything else changes its own side
 * alone, so the second handle can be taken off again, or made a space for a sheet pan.
 */
export function withSide(each: Record<BoardSide, SideCut>, at: BoardSide, cut: SideCut): Record<BoardSide, SideCut> {
  return { ...each, [at]: cut, ...(cut === 'handle' ? { [acrossFrom(at)]: 'handle' } : {}) };
}

/**
 * The order a side detail's cuts are made in: the handles first and then the spaces for a sheet
 * pan, each with the board stood up with that side up. The owner's order: the handles in the
 * short sides, and then the space. Last come the spaces cut through the bottom face, the board
 * lying face down (`FACE_ORDER`): the one under edge A is the last of those, since with one
 * under edge B too the board is turned round for it (`panLies` in `shaper.ts`).
 */
const HANDLE_ORDER: BoardSide[] = ['endA', 'endB', 'edgeA', 'edgeB'], PAN_ORDER: BoardSide[] = HANDLE_ORDER, FACE_ORDER: BoardSide[] = ['endA', 'endB', 'edgeB', 'edgeA'];

/** How long a side of a board `size` big is. */
const sideLength = (size: Vec3, at: BoardSide): number => (isEnd(at) ? size[2] : size[0]);

/** Whether a side of a board `size` big is longer than the shop can stand up (`Finish.sides.stand`): nothing is cut in it with the board stood up. */
export const tooLongToStand = (size: Vec3, sides: Pick<NonNullable<Finish['sides']>, 'stand'>, at: BoardSide): boolean =>
  sides.stand !== undefined && sideLength(size, at) > sides.stand + 1e-6;

/**
 * Whether a space for a sheet pan under a side is cut through the bottom face, the board lying
 * face down, and not through the side with the board stood up: where that was picked
 * (`panFace`), and where the side is too long to stand up whatever was picked.
 */
export const cutThroughFace = (size: Vec3, sides: Pick<NonNullable<Finish['sides']>, 'stand' | 'panFace'>, at: BoardSide): boolean =>
  !!sides.panFace || tooLongToStand(size, sides, at);

/** The sides of a board `size` big whose space for a sheet pan is cut through the bottom face, as a side detail has them. */
export const facedPans = (size: Vec3, sides: Pick<NonNullable<Finish['sides']>, 'stand' | 'panFace' | 'each'>): BoardSide[] =>
  FACE_ORDER.filter((at) => sides.each[at] === 'pan' && cutThroughFace(size, sides, at));

/** The cuts of a side detail a kind at a time, which are the same size: the handles in the ends, those in the edges, the spaces for a sheet pan under the ends, and those under the edges. */
const sideGroups = (plans: SidePlan[]): SidePlan[][] =>
  (['handle', 'pan'] as const).flatMap((cut) => [true, false].map((ends) => plans.filter((p) => p.cut === cut && isEnd(p.at) === ends))).filter((group) => group.length > 0);

/** One cut of a side detail as a sentence names it. */
const cutName = (plan: SidePlan) => (plan.cut === 'handle' ? `the handle in ${sideName(plan.at)}` : `the space for a sheet pan under ${sideName(plan.at)}`);

/**
 * What a side detail's cuts are, in a sentence for each kind (`sideGroups`). Cuts of a kind
 * are the same size, so one sentence gives it for all of them. `plans` may be some of the cuts:
 * the step that makes them says only those.
 */
export function sideWords(plans: SidePlan[]): string {
  return sideGroups(plans).map((group) => {
    const [p] = group, names = group.map((g) => sideName(g.at)).sort(), two = group.length > 1;
    if (p.cut === 'handle') return `Rout a handle in ${names.join(' and in ')}: a slot with rounded ends, ${inches(p.long)} long and ${inches(p.wide)} wide, ${inches(p.deep)} deep into the wood, in the middle of the side and of the board's thickness.`;
    const pan = p.pan!;
    return (pan.face
      ? `Rout ${two ? 'two spaces' : 'a space'} for a sheet pan in the bottom face, in the middle of ${names.join(' and of ')}: ${two ? 'each ' : ''}${inches(p.long)} long, ${inches(p.wide)} in from the edge and ${inches(p.deep)} deep, open to the edge. `
      : `Rout ${two ? 'two spaces' : 'a space'} for a sheet pan into ${names.join(' and into ')}, at the bottom of the side and open to the bottom face: ${two ? 'each ' : ''}${inches(p.long)} long in the middle of the side, ${inches(p.deep)} high from the bottom face and ${inches(p.wide)} deep into the wood. `)
      + `A pan ${inches(pan.big)} × ${inches(pan.small)} and ${inches(pan.tall)} tall slides under the edge ${pan.along === pan.big ? 'long' : 'short'} side first, with ${inches(pan.lip)} of the board over it${pan.lift > 0 ? `, the board standing on feet ${inches(pan.lift)} tall` : ''}. `
      + panBitWords(p, two);
  }).join(' ');
}

/**
 * What the bit leaves of a sheet pan's space, in a sentence. Cut through the side: the two upper corners seen on the side of the board
 * rounded to half the bit's width, and with a round-bottomed bit the back of the space rounded into the wood round it as well. Cut
 * through the bottom face: the two inside corners seen from below rounded so, and with a round-bottomed bit the walls rounded into the
 * wood over the pan. `two` is whether it is said of more than one space.
 */
function panBitWords(plan: SidePlan, two: boolean): string {
  const { bit, round, face } = plan.pan!;
  if (face) {
    return `The ${inches(bit)} ${round ? 'round-bottomed ' : ''}bit leaves the two inside corners of ${two ? 'each space' : 'the space'} rounded to a ${inches(Math.min(bit / 2, plan.wide, plan.long / 2))} radius`
      + (round ? `, and rounds ${two ? 'their' : 'its'} walls into the wood over the pan the same.` : '.');
  }
  const r = inches(Math.min(bit / 2, plan.long / 2));
  return `The ${inches(bit)} ${round ? 'round-bottomed ' : ''}bit leaves the two upper corners of ${two ? 'each space' : 'the space'} rounded to a ${r} radius`
    + (round ? `, and rounds the back of ${two ? 'each' : 'it'} into the wood round it the same.` : '.');
}

/**
 * What the card of a side detail says of its cuts, a sentence for each kind: the sizes the board
 * gave, and what each is a share of, or is more than. Of a sheet pan's space it also says how
 * much room the pan is given and that pans differ, which of the pan's two sides the space does
 * not depend on, and what the bit leaves.
 */
export function sideNotes(plans: SidePlan[]): string[] {
  return sideGroups(plans).map((group) => {
    const [p] = group, names = group.map((g) => sideName(g.at)).sort().join(' and '), two = group.length > 1;
    if (p.cut === 'handle') return `${two ? `The handles in ${names} are each` : `The handle in ${names} is`} ${inches(p.long)} long and ${inches(p.wide)} wide, a third of the side and a third of the board's thickness, and ${inches(p.deep)} deep.`;
    return (p.pan!.face
      ? `${two ? `The spaces under ${names} are each` : `The space under ${names} is`} ${inches(p.long)} long, ${inches(PAN_PLAY)} more than the pan, ${inches(p.wide)} in from the edge and ${inches(p.deep)} deep, ${inches(PAN_CLEAR)} more than the pan is tall${p.pan!.lift ? ' less the height of the feet' : ''}. That leaves ${inches(p.pan!.lip)} of the board over the pan. `
      : `${two ? `The spaces under ${names} are each` : `The space under ${names} is`} ${inches(p.long)} long, ${inches(PAN_PLAY)} more than the pan, ${inches(p.deep)} high, ${inches(PAN_CLEAR)} more than the pan is tall${p.pan!.lift ? ' less the height of the feet' : ''}, and ${inches(p.wide)} deep into the side. That leaves ${inches(p.pan!.lip)} of the board over the pan. `)
      + `Quarter sheet pans are not all one size: measure yours, rim and all, and type its sizes. `
      + (p.pan!.along === p.pan!.big ? 'It goes in long side first here, so its width changes nothing. ' : 'It goes in short side first here, the side having no room for its length. ')
      + panBitWords(p, two);
  });
}
/**
 * The cuts of a side detail on a board `size` big (`Finish.sides`), in the order they are made,
 * with the sentences that say them (`sideWords`) and, for each cut that does not fit, why
 * (`skips`). `clear` is what else is cut that they have to stay clear of: the radius of the
 * corners, the sizes of the bottom and top edge details, and the line of a juice groove.
 *
 * A handle is a slot a third of its side long and a third of the board's thickness wide, in the
 * middle of both, its ends rounded to half its width so that any bit no wider than it cuts it.
 * The third of the side is brought to the nearest 1/8″ and the third of the thickness to the
 * nearest 1/16″, so that both are sizes a rule reads.
 *
 * A sheet pan's space is cut into its side, at the bottom of it and open to the bottom face: the
 * pan goes under long side first where the side has room for that, and short side first where it
 * has not. Its height is the pan's height and a little, less what feet hold the board up
 * (`lift`): with feet as tall as the pan nothing need be cut at all. It is cut from the side,
 * with the board stood up as for a handle, so how far it goes in (`reach`) is the depth of the cut.
 * Where the bottom face was picked for it, or its side is longer than the shop can stand up
 * (`cutThroughFace`), the same space is cut through the bottom face with the board lying face
 * down, as deep as it is high. A handle can only be cut through its side: one in a side too
 * long to stand up is left off.
 *
 * A cut that would come too near one before it, a space that turns a corner into the next or a
 * deep handle that reaches one, is left off.
 */
export function sidePlans(size: Vec3, sides: NonNullable<Finish['sides']>, clear: { corner?: number; under?: number; over?: number; groove?: GroovePath } = {}): { plans: SidePlan[]; say: string; skips: string[] } {
  const [X, T, Z] = size;
  const { corner = 0, under = 0, over = 0, groove } = clear;
  const a = groove ? groove.width / 2 : 0;
  /** How far in from a side of the board the outer edge of the juice groove is. */
  const wallAt = (at: BoardSide) => (groove ? (at === 'endA' ? groove.x0 : at === 'endB' ? X - groove.x1 : at === 'edgeA' ? groove.z0 : Z - groove.z1) - a : Infinity);
  /** Whether the groove has a gap over the cut in a side (`GroovePath.gaps`): it stops where that cut begins and starts again past it. */
  const gapped = (at: BoardSide) => !!groove?.gaps?.some((g) => g.side === at);
  /**
   * Whether a cut in the middle of a side, starting `from` in from each end of that side and going `reach` into the board, comes under or
   * over the groove. It does as soon as it reaches the groove, unless the groove has a gap over it: then only the runs along the two
   * sides next to it come near, and they are over the cut only when it starts within them.
   */
  const meets = (at: BoardSide, from: number, reach: number) => {
    if (!groove || !(reach > wallAt(at) + 1e-9)) return false;
    if (!gapped(at)) return true;
    const beside: BoardSide[] = isEnd(at) ? ['edgeA', 'edgeB'] : ['endA', 'endB'];
    // A corner turned at a radius carries the groove that much further along the side before it can stop.
    return beside.some((next) => from < wallAt(next) + groove.width + groove.rc - 1e-9);
  };
  /** A handle in a side, or why not. */
  const handle = (at: BoardSide): SidePlan | string => {
    const ends = isEnd(at), side = ends ? Z : X, run = ends ? X : Z;
    const long = Math.round((side / 3) * 8) / 8, wide = Math.round((T / 3) * 16) / 16, deep = sides.depth;
    if (!(deep > 0)) return 'A handle needs a depth greater than zero.';
    if (tooLongToStand(size, sides, at)) return `A handle is cut with the board stood up, and a side ${inches(side)} long is more than the ${inches(sides.stand!)} a Workstation takes stood up: the handle${ends ? 's in the ends are' : 's in the edges are'} not cut.`;
    if (deep > run / 4) return `A handle ${inches(deep)} deep is too deep for a board ${inches(run)} ${ends ? 'long' : 'wide'}.`;
    if (wide < LEAST_SLOT - 1e-9 || long < 2 * wide) return `A handle a third as wide as a board ${inches(T)} thick is too narrow to rout.`;
    // A slot is cut with a bit narrower than itself, by a little: the same room an inlay's pocket is given (`BIT_ROOM`).
    if (sides.small !== undefined && sides.small + BIT_ROOM > wide + 1e-9) return `No bit of the Origin's cuts the handles: each is ${inches(wide)} wide, a third of the board's thickness, and the small bit is ${inches(sides.small)}.`;
    if (corner > (side - long) / 2 + 1e-9) return `Handles do not fit between corners rounded to a ${inches(corner)} radius on a side ${inches(side)} long.`;
    const edge = Math.max(under, over);
    if (edge > (T - wide) / 2 - 1 / 16 + 1e-9) return `A handle in the middle of a board ${inches(T)} thick would cut into its ${inches(edge)} edge detail.`;
    // A groove nearer the side than the handle is deep passes over it, or under it: what is left between the two is all that holds.
    const wall = wallAt(at), web = (T - wide) / 2 - (groove?.depth ?? 0);
    if (groove && meets(at, (side - long) / 2, deep) && web < LEAST_WEB - 1e-9) {
      return `A handle ${inches(deep)} deep would leave ${web > 1e-9 ? inches(web) : 'nothing'} of wood between it and the juice groove, which is ${inches(wall)} in from that side.`;
    }
    return { at, cut: 'handle', side, thick: T, long, from: (side - long) / 2, wide, deep };
  };
  /** A space for a sheet pan under a side, or why not. */
  const pan = (at: BoardSide): SidePlan | string => {
    const { length, width, height } = sides.pan, lift = Math.max(0, sides.lift ?? 0), reach = sides.reach;
    if (!(length > 0) || !(width > 0) || !(height > 0) || !(reach > 0)) return 'A space for a sheet pan needs the pan\'s three sizes and a depth, each greater than zero.';
    const ends = isEnd(at), side = ends ? Z : X, across = ends ? X : Z;
    const room = side - 2 * PAN_SHOULDER - PAN_PLAY;
    const [big, small] = [Math.max(length, width), Math.min(length, width)];
    const along = big <= room + 1e-9 ? big : small <= room + 1e-9 ? small : 0;
    if (!along) return `A sheet pan ${inches(big)} × ${inches(small)} does not fit under a side ${inches(side)} long: its space is ${inches(PAN_PLAY)} longer than the pan, and needs ${inches(PAN_SHOULDER)} of board at each end of it.`;
    const deep = height + PAN_CLEAR - lift;
    if (deep < 1e-9) return `No space is cut: the feet hold the board ${inches(lift)} off the counter, and a sheet pan ${inches(height)} tall slides under it as it is.`;
    const lip = T - deep;
    // Cut through the bottom face, the board lying face down, or through the side with the board stood up: the words for its sizes follow the cut.
    const face = cutThroughFace(size, sides, at);
    if (lip < LEAST_LIP - 1e-9) return `A space ${inches(deep)} ${face ? 'deep' : 'high'}, for a sheet pan ${inches(height)} tall, would leave ${lip > 1e-9 ? inches(lip) : 'nothing'} of a board ${inches(T)} thick over the pan. It needs ${inches(LEAST_LIP)}: a thicker board, or feet under it.`;
    // An edge detail on the top edges is cut out of the wood over the pan: one as big as that wood is thick leaves none of it at the edge.
    if (over > lip - 1e-9) return `The ${inches(over)} edge detail on the top edges would cut through the ${inches(lip)} of the board that is left over the sheet pan: a smaller edge detail, a thicker board, or feet under it.`;
    if (reach > across / 3 + 1e-9) return `A space for a sheet pan ${inches(reach)} ${face ? 'in from the edge' : 'deep'} goes too far into a board ${inches(across)} ${ends ? 'long' : 'wide'}.`;
    const tool = sides.bit && sides.bit.width > 0 ? sides.bit : { width: PAN_BIT };
    // Through the bottom face the bit stands upright at the edge: one wider than twice the distance in would have its middle off the board all the way along.
    if (face && tool.width / 2 > reach + 1e-9) return `A bit ${inches(tool.width)} wide does not cut a space for a sheet pan ${inches(reach)} in from the edge: the space has to go in at least half the width of the bit.`;
    // Through the side the bit comes in end on. A round-bottomed one is round for half its width: a space not that deep is narrower at its mouth than the bit.
    if (!face && tool.round && tool.width / 2 > reach + 1e-9) return `A round-bottomed bit ${inches(tool.width)} wide does not cut a space for a sheet pan ${inches(reach)} deep: the space has to go in at least half the width of the bit.`;
    const long = along + PAN_PLAY, from = (side - long) / 2;
    if (corner > from + 1e-9) return `A space ${inches(long)} long for a sheet pan does not fit between corners rounded to a ${inches(corner)} radius on a side ${inches(side)} long.`;
    // A groove nearer that side than the space reaches in passes over it, in the top, or is cut across by it, in the bottom.
    if (groove && meets(at, from, reach)) {
      if (groove.bottom) return 'The space for the sheet pan would cut across the juice groove in the bottom face.';
      const web = lip - groove.depth;
      if (web < LEAST_WEB - 1e-9) return `A space ${inches(deep)} ${face ? 'deep' : 'high'} for the sheet pan would leave ${web > 1e-9 ? inches(web) : 'nothing'} of wood under the juice groove that passes over it.`;
    }
    return { at, cut: 'pan', side, thick: T, long, from, wide: reach, deep, pan: { along, lip, lift, big, small, tall: height, bit: tool.width, round: !!tool.round, ...(face ? { face: true as const } : {}) } };
  };
  const plans: SidePlan[] = [], skips: string[] = [];
  /** Whether two cuts would leave less than the least wood between them. */
  const tooNear = (one: SidePlan, other: SidePlan) => {
    const p = sideRegion(size, one), q = sideRegion(size, other);
    return [0, 1, 2].every((i) => p.min[i] - LEAST_WEB < q.max[i] - 1e-9 && q.min[i] - LEAST_WEB < p.max[i] - 1e-9);
  };
  /** Keep a cut that fits, and the reason for one that does not: a reason is said once, however many sides share it. */
  const take = (made: SidePlan | string) => {
    const hit = typeof made === 'string' ? undefined : plans.find((p) => tooNear(p, made));
    const why = typeof made === 'string' ? made : hit ? `${cutName(made).replace(/^t/, 'T')} is not cut: it would run into ${cutName(hit)}.` : '';
    if (why) {
      if (!skips.includes(why)) skips.push(why);
    } else if (typeof made !== 'string') plans.push(made);
  };
  for (const at of HANDLE_ORDER) if (sides.each[at] === 'handle') take(handle(at));
  // The spaces cut with the board stood up, and then those cut with it lying face down.
  for (const at of PAN_ORDER) if (sides.each[at] === 'pan' && !cutThroughFace(size, sides, at)) take(pan(at));
  for (const at of facedPans(size, sides)) take(pan(at));
  return { plans, say: sideWords(plans), skips };
}

/**
 * The region one cut of a side detail removes from a board `size` big, which is convex, with the
 * box round it. A handle is a slot with rounded ends, drawn with flat facets; a sheet pan's space
 * is a box open to the bottom face and to the side, as the bit leaves it coming in through the
 * side: the two upper corners seen on the side rounded to half the bit's width, and with a
 * round-bottomed bit the back of the space rounded into its ends and into the wood over the pan
 * at the same radius, both drawn with flat facets. That is everywhere the middle of such a bit
 * can be, kept half the bit's width inside the outline on the side, with the bit round it: a
 * convex shape, so one region. A space cut through the bottom face (`SidePlan.pan.face`) is the
 * same box as an upright bit leaves it: its two inside corners, seen from below, rounded to half
 * the bit's width, and with a round-bottomed bit its walls rounded into the wood over the pan.
 * The plane across the cut comes first, so that pieces beyond it are set aside whole and not split.
 */
function sideRegion(size: Vec3, plan: SidePlan): { region: Plane[]; min: Vec3; max: Vec3 } {
  // The cut goes into the board along `into`, from its A side (`low`) or its B side, and runs along the side on `along`.
  const ends = isEnd(plan.at), low = plan.at === 'endA' || plan.at === 'edgeA';
  const into = ends ? 0 : 2, along = ends ? 2 : 0, far = size[into];
  /** A plane from a normal given as (into the board, up, along the side). */
  const plane = (ni: number, ny: number, na: number, d: number): Plane => {
    const n: Vec3 = [0, ny, 0];
    n[into] = ni;
    n[along] = na;
    return { n, d };
  };
  /** A corner of a box given the same way. */
  const point = (i: number, y: number, s: number): Vec3 => {
    const p: Vec3 = [0, y, 0];
    p[into] = i;
    p[along] = s;
    return p;
  };
  // How far in from its side the cut goes: a space for a sheet pan by its reach, a handle by its depth.
  const reach = plan.cut === 'pan' ? plan.wide : plan.deep;
  const across = low ? plane(1, 0, 0, reach) : plane(-1, 0, 0, -(far - reach));
  const [i0, i1] = low ? [0, reach] : [far - reach, far];
  if (plan.cut === 'pan' && plan.pan?.face) {
    // The bit stands upright over the bottom face. The radius it leaves is never more than the space has room for; into the board is toward its middle, whichever side the space is under.
    const q = Math.min((plan.pan.bit ?? 0) / 2, reach, plan.long / 2), s = low ? 1 : -1, wall = low ? reach : far - reach;
    const end = plan.from + plan.long;
    // The walls, each as the way out through it (into the board, along the side) and how far out it stands: the inside wall, the two ends, and the facets of the two corners between.
    const walls: [number, number, number][] = [[s, 0, s * wall], [0, -1, -plan.from], [0, 1, end]];
    for (let k = 0; q > 1e-9 && k < PAN_FACETS; k++) {
      // Planes tangent to each quarter circle, so the facets sit just outside the true curve.
      const t = ((k + 0.5) * Math.PI) / (2 * PAN_FACETS), cos = Math.cos(t), sin = Math.sin(t);
      walls.push([s * cos, -sin, cos * (s * wall - q) - sin * (plan.from + q) + q], [s * cos, sin, cos * (s * wall - q) + sin * (end - q) + q]);
    }
    const region: Plane[] = [...walls.map(([ni, na, d]) => plane(ni, 0, na, d)), plane(0, 1, 0, plan.deep)];
    // A round-bottomed bit: where each wall meets the wood over the pan, facets tangent to the quarter circle its tip leaves.
    for (let k = 0; plan.pan.round && q > 1e-9 && k < PAN_FACETS; k++) {
      const t = ((k + 0.5) * Math.PI) / (2 * PAN_FACETS), cos = Math.cos(t), sin = Math.sin(t);
      for (const [ni, na, d] of walls) region.push(plane(ni * cos, sin, na * cos, (d - q) * cos + (plan.deep - q) * sin + q));
    }
    return { region, min: point(i0, 0, plan.from), max: point(i1, plan.deep, end) };
  }
  if (plan.cut === 'pan') {
    // The bit comes in through the side of the board, so what it rounds is seen on that side: the two corners where the ends of the space
    // meet the wood over the pan. The radius is the bit's, and never more than half the length of the space.
    const q = Math.min((plan.pan?.bit ?? 0) / 2, plan.long / 2), end = plan.from + plan.long;
    // The outline on the side of the board, open to the bottom face: each wall as the way out through it (up, along the side) and how far
    // out it stands. The two ends, the wood over the pan, and the facets of the two corners between.
    const walls: [number, number, number][] = [[0, -1, -plan.from], [0, 1, end], [1, 0, plan.deep]];
    for (let k = 0; q > 1e-9 && k < PAN_FACETS; k++) {
      // Planes tangent to each quarter circle, so the facets sit just outside the true curve.
      const t = ((k + 0.5) * Math.PI) / (2 * PAN_FACETS), cos = Math.cos(t), sin = Math.sin(t);
      walls.push([cos, -sin, cos * (plan.deep - q) - sin * (plan.from + q) + q], [cos, sin, cos * (plan.deep - q) + sin * (end - q) + q]);
    }
    const region: Plane[] = [across, ...walls.map(([ny, na, d]) => plane(0, ny, na, d))];
    // A round-bottomed bit: where the back of the space meets each wall, facets tangent to the quarter circle its tip leaves. Into the
    // board is toward its middle, whichever side the space is in.
    const s = low ? 1 : -1, back = low ? reach : -(far - reach), tip = Math.min(q, reach);
    for (let k = 0; plan.pan?.round && tip > 1e-9 && k < PAN_FACETS; k++) {
      const t = ((k + 0.5) * Math.PI) / (2 * PAN_FACETS), cos = Math.cos(t), sin = Math.sin(t);
      for (const [ny, na, d] of walls) region.push(plane(s * sin, ny * cos, na * cos, (d - tip) * cos + (back - tip) * sin + tip));
    }
    return { region, min: point(i0, 0, plan.from), max: point(i1, plan.deep, end) };
  }
  const rho = plan.wide / 2, yc = plan.thick / 2;
  // The middles of the two rounded ends.
  const s0 = plan.from + rho, s1 = Math.max(s0, plan.from + plan.long - rho);
  const region: Plane[] = [across, plane(0, 1, 0, yc + rho), plane(0, -1, 0, -(yc - rho))];
  for (let k = 0; k < SLOT_FACETS; k++) {
    // Planes tangent to each half circle, so the facets sit just outside the true curve.
    const t = ((k + 0.5) * Math.PI) / SLOT_FACETS;
    const sin = Math.sin(t), cos = Math.cos(t);
    region.push(plane(0, cos, -sin, cos * yc - sin * s0 + rho), plane(0, cos, sin, cos * yc + sin * s1 + rho));
  }
  return { region, min: point(i0, yc - rho, plan.from), max: point(i1, yc + rho, plan.from + plan.long) };
}

/**
 * Cut the finishing touches that are turned on in `finish` into a panel `size` big made of the
 * pieces `before`: the corner detail (rounded corners), the bottom edge detail and the top edge
 * detail (each a chamfer or a roundover), a juice groove and a side detail (in each side a handle, a space for a sheet pan, or nothing: `sidePlans`). They are worked out together because each depends on the ones before it. A touch
 * that does not fit is left off and its reason given. The groove's template, when on, cuts nothing:
 * its pieces come back separately, placed from where the groove goes (which is worked out for it
 * even while the groove itself is not yet cut), and it changes how the groove turns its corners. Every piece that comes back carries
 * `origin`, the planes of its block before any of these cuts, which the view uses to tell real
 * edges and glue lines from the facets of a rounded edge.
 */
export function finishPanel(size: Vec3, before: Piece[], finish: Finish): Finished {
  const [X, T, Z] = size;
  const done: Finished['done'] = {};
  const skipped: Finished['skipped'] = {};
  // Which touch the sentences being written belong to.
  let part: FinishPart = 'corners';
  /** Record the instruction for the touch in hand. */
  const say = (text: string) => {
    done[part] = text;
  };
  /** Record why the touch in hand was left off. */
  const skip = (text: string) => {
    skipped[part] = text;
  };

  /** Whether a plane is one of the six faces of the whole board. */
  const isOuter = ({ n, d }: Plane) => {
    for (let k = 0; k < 3; k++) {
      if (Math.abs(Math.abs(n[k]) - 1) > 1e-9) continue;
      const far = [X, T, Z][k];
      return n[k] < 0 ? Math.abs(d) < 1e-6 : Math.abs(d - far) < 1e-6;
    }
    return false;
  };
  let pieces: Piece[] = before.map((p) => ({
    ...p,
    origin: planesOf(p).map((pl) => ({ ...pl, outer: isOuter(pl) })),
  }));

  // ---- which edge work fits
  let r = 0;
  if (finish.corners.on) {
    if (!(finish.corners.radius > 0) || finish.corners.radius > Math.min(X, Z) / 2 - 0.25) {
      skip(`Corners of ${inches(finish.corners.radius)} radius do not fit a board ${inches(Math.min(X, Z))} wide.`);
    } else {
      r = finish.corners.radius;
      say(finish.corners.by === 'jig'
        ? `Round the four corners with the ${jigMark(r)} corner radius jig: saw most of the waste off each corner first, then fix the jig on the corner and run it against a bearing-guided bit, in light passes.`
        : `Round the four corners to a ${inches(r)} radius: mark them from a template, saw outside the line and sand to it.`);
    }
  }
  part = 'chamfer';
  let c = 0;
  // What each edge detail cuts: the bottom a chamfer and the top a roundover, unless it says the other.
  const under: EdgeProfile = finish.chamfer.profile ?? 'chamfer', over: EdgeProfile = finish.roundover.profile ?? 'roundover';
  // A chamfer cut at the table saw: straight along the four sides, whatever the corners are.
  const sawUnder = under === 'chamfer' && finish.chamfer.by === 'saw', sawOver = over === 'chamfer' && finish.roundover.by === 'saw';
  /** How a chamfer is cut at the table saw. */
  const atSaw = (size: number) => `tilt the blade to 45° and set the thin rip jig so the cut takes ${inches(size)} off the face and ${inches(size)} off the edge. Cut the two ends first, then the two long edges, so the long cuts clean up any tear-out.`;
  if (finish.chamfer.on) {
    if (!(finish.chamfer.size > 0) || finish.chamfer.size > T / 2 || finish.chamfer.size > Math.min(X, Z) / 4) {
      skip(`A ${inches(finish.chamfer.size)} ${under} does not fit a board ${inches(T)} thick.`);
    } else {
      c = finish.chamfer.size;
      say(under === 'roundover'
        ? `Round over the bottom edges all the way round with a ${inches(c)} roundover bit.`
        : sawUnder
          ? `Chamfer the bottom edges ${inches(c)} at the table saw, so fingers can get under the board: ${atSaw(c)}`
          : `Chamfer the bottom edges ${inches(c)} at 45° all the way round, so fingers can get under the board.`);
    }
  }
  part = 'roundover';
  let ro = 0;
  if (finish.roundover.on) {
    if (!(finish.roundover.radius > 0) || finish.roundover.radius > T - c - 1 / 16 || finish.roundover.radius > Math.min(X, Z) / 4) {
      // Say what is in the way and the biggest bit that would work, so the next try is not a guess.
      const most = Math.floor(Math.min(T - c - 1 / 16, Math.min(X, Z) / 4) * 16) / 16;
      const why = c ? `a board ${inches(T)} thick with a ${inches(c)} ${under} underneath` : `a board ${inches(T)} thick`;
      skip(`Not cut: a ${inches(finish.roundover.radius)} ${over} does not fit ${why}. The largest that fits is ${inches(most)}.`);
    } else {
      ro = finish.roundover.radius;
      say(over === 'chamfer'
        ? sawOver ? `Chamfer the top edges ${inches(ro)} at the table saw: ${atSaw(ro)}` : `Chamfer the top edges ${inches(ro)} at 45° all the way round.`
        : `Round over the top edges all the way round with a ${inches(ro)} roundover bit.`);
    }
  }

  // ---- corners, chamfer and roundover are all plain cuts: keep the inner side of each plane
  const { sides, facets } = sidePlanes(X, Z, r);
  const cuts: Plane[] = [...facets];
  for (const [at, { n: h, d: D }] of [...sides, ...facets].entries()) {
    // The saw runs along the four sides only; a router bit follows the rounded corners too.
    const side = at < sides.length;
    // A chamfer cuts off everything closer than its size to this side and to the face at once.
    if (c && under === 'chamfer' && (side || !sawUnder)) cuts.push({ n: [h[0] * K, -K, h[2] * K], d: (D - c) * K });
    if (ro && over === 'chamfer' && (side || !sawOver)) cuts.push({ n: [h[0] * K, K, h[2] * K], d: (D + T - ro) * K });
    for (let i = 0; i < EDGE_FACETS; i++) {
      // Planes tangent to a quarter circle tucked into the top or the bottom edge of this side.
      const t = (((i + 0.5) * 90) / EDGE_FACETS) * (Math.PI / 180);
      const cos = Math.cos(t), sin = Math.sin(t);
      if (ro && over === 'roundover') cuts.push({ n: [h[0] * cos, sin, h[2] * cos], d: cos * (D - ro) + sin * (T - ro) + ro });
      if (c && under === 'roundover') cuts.push({ n: [h[0] * cos, -sin, h[2] * cos], d: cos * (D - c) - sin * c + c });
    }
  }
  if (cuts.length) {
    // Only pieces near the rim can be touched; skip the middle of the board.
    const m = Math.max(r, c, ro) + 1e-6;
    pieces = pieces.flatMap((p) => {
      const b = bbox([p]);
      if (b.min[0] > m && b.max[0] < X - m && b.min[2] > m && b.max[2] < Z - m) return [p];
      let q: Piece | null = p;
      for (const cut of cuts) q = q && clip(q, cut.n, cut.d);
      return q && volume(q) > 1e-9 ? [q] : [];
    });
  }

  // ---- juice groove
  part = 'groove';
  const tpl = finish.template?.on ? finish.template : undefined;
  let template: Piece[] | undefined;
  let groovePath: GroovePath | undefined;
  /** Leave the groove off, and with it the template that guides it. */
  const refuse = (why: string) => {
    if (finish.groove.on) skipped.groove = why;
    if (tpl) skipped.template = `No template: the groove it guides does not fit. ${why}`;
  };
  if (finish.groove.on || tpl) {
    const { inset, width, depth } = finish.groove;
    // The groove is worked out as if in the top, and turned over at the end when it goes in the bottom.
    const bottom = finish.groove.side === 'bottom';
    // The edge detail of its face that the groove stays clear of: the one cut already, or the one still to come.
    const edge = Math.max(bottom ? c : ro, finish.groove.clear ?? 0);
    const a = width / 2;
    // The path of the centre of the bit: a rectangle, its corners turned at radius rc. Each side
    // starts `inset` in from its edge and, when aligning, all four move together to sit evenly on the pattern.
    let x0 = inset + a, x1 = X - inset - a, z0 = inset + a, z1 = Z - inset - a;
    // A bearing rolling round the square corner of a template carries the centre of the bit round
    // it at the bearing's own radius, so with a template the path never turns tighter than that.
    const rc = Math.max(0, finish.groove.cornerRadius, tpl ? a : 0);
    if (finish.groove.align && width > 0) {
      const minWall = Math.max(0.375, edge + 1 / 16);
      const xs = patternLines(before, 0, X, Z), zs = patternLines(before, 2, Z, X);
      // The middle of a row is rarely a distance a jig can be set to (0.762″), so each one is moved
      // to the nearest 1/8″ from its edge, never closer to the edge than the wall allows. The
      // groove is drawn where the instruction says: at most 1/16″ off the true middle on a side
      // whose own distance is taken, and wherever that distance falls on a side that follows another.
      /** A distance from the edge to the groove's outer edge, on the nearest 1/8″ that leaves the wall. */
      const settable = (wall: number) => {
        const near = Math.round(wall * GROOVE_STEP) / GROOVE_STEP;
        return near < minWall - 1e-9 ? Math.ceil(minWall * GROOVE_STEP - 1e-9) / GROOVE_STEP : near;
      };
      // The four sides: the lines that run along each, how far across the board they are measured, and which edge each is measured from.
      const sides = [{ lines: xs, size: X, low: true }, { lines: xs, size: X, low: false }, { lines: zs, size: Z, low: true }, { lines: zs, size: Z, low: false }];
      /** Where the pattern puts one side of a groove asked for at a margin: the distance from that side's edge to the groove's outer edge. */
      const put = (s: typeof sides[number], m: number) => {
        const centre = alignGroove(s.lines, s.low ? m + a : s.size - m - a, width, minWall, s.low);
        return settable((s.low ? centre : s.size - centre) - a);
      };
      // Each side's own distance: a side the pattern does not move has the distance asked for.
      const lined = sides.map((s) => put(s, inset));
      // The margin is one distance all round, so every side takes that of one side. It is the one that sits evenly on the pattern on
      // the most sides: a side whose own distance it is, and any other side that the pattern would leave there. A side with no line
      // along it is free to follow one that has. Of those that sit on as many, it is the one that leaves the groove clearest of the
      // pattern's lines all round, so that no side of it shaves a line, and then the one nearest what was asked for.
      /** On how many sides a groove at a margin is where the pattern would put it. */
      const settled = (m: number) => sides.filter((s) => Math.abs(put(s, m) - m) < 1e-9).length;
      /** How clear of the pattern's lines the groove is on its worst side, at a margin. */
      const clear = (m: number) => Math.min(...sides.map((s) => grooveClearance(s.lines, m, width, s.low)));
      // A side's distance is no use on a board too small for it all round, or whose corners would then meet: the long sides of a narrow
      // board cannot follow its ends far in. With none that fits, the margin is the distance asked for, as it is with nothing to line up with.
      /** Whether a groove at a margin leaves the board its middle, and its corners room to turn. */
      const fits = (m: number) => {
        // Worked out as the refusals under this are, from the path the margin gives, so that the two never disagree.
        const span = Math.min((X - a - m) - (m + a), (Z - a - m) - (m + a));
        return !(span - width < 2) && !(rc > span / 2);
      };
      const margin = lined.filter(fits).sort((p, q) => {
        const more = settled(q) - settled(p), better = clear(q) - clear(p);
        return more || (Math.abs(better) > 1e-9 ? better : Math.abs(p - inset) - Math.abs(q - inset) || p - q);
      })[0] ?? settable(inset);
      x0 = z0 = margin + a;
      x1 = X - a - margin;
      z1 = Z - a - margin;
    }
    // Distance from every edge of the board to the groove's outer edge, as the jig must be set: the same on all four sides.
    const wall = x0 - a;
    const room = Math.min(x1 - x0, z1 - z0) - width;
    if (!(width > 0) || !(depth > 0) || !(inset >= 0) || room < 2 || depth > T - 0.25 || depth > width || wall < edge) {
      refuse(room < 2
        ? `A juice groove ${inches(wall)} in from the edge leaves no room on a board ${inches(Math.min(X, Z))} wide.`
        : wall < edge
          ? `A juice groove ${inches(wall)} from the edge would cut into the ${inches(edge)} ${(bottom ? under : over) === 'chamfer' ? 'chamfered' : 'rounded'} edge.`
          : `A juice groove ${inches(depth)} deep does not fit: it must be no deeper than it is wide and leave 1/4″ of board under it.`);
    } else if (rc > Math.min(x1 - x0, z1 - z0) / 2) {
      refuse(`A juice groove with ${inches(rc)} corners does not fit: the corners would meet.`);
    } else {
      // The line of the groove, with a gap over each space for a sheet pan when the groove is not to be cut over them. The spaces are
      // worked out here as the side detail works them out, from the side detail the design has, so the gaps are where the spaces
      // will be whichever is cut first. They are asked for with no groove in the way: a space is where it is whatever the groove does.
      const line: GroovePath = { x0, x1, z0, z1, rc, width, depth, ...(bottom ? { bottom } : {}) };
      const gaps = finish.groove.pans
        ? sidePlans(size, { ...finish.groove.pans, on: true, upTo: undefined }, { corner: r, under: c, over: ro }).plans.filter((p) => p.cut === 'pan').map((p) => gapOver(p.at, p.from, p.long))
        : [];
      if (gaps.length) line.gaps = gaps;
      const broken = grooveBroken(line);
      // A straight run along each side, or the runs either side of a gap, then the four corners, each a quarter turn. The runs are cut the two
      // edges first and then the two ends: the wood is the same in any order, but the pieces it is left in are not, and those are kept as they were.
      // A run with no length, where the groove stops just as it has come round a corner, cuts nothing of its own.
      const cutOrder: BoardSide[] = ['edgeA', 'edgeB', 'endA', 'endB'];
      const runs = grooveRuns(line).filter((run) => run.to - run.from > 1e-9).sort((p, q) => cutOrder.indexOf(p.side) - cutOrder.indexOf(q.side));
      const regions: { region: Plane[]; min: Vec3; max: Vec3 }[] = runs.map((r) => (r.axis === 0
        ? { region: grooveRun(0, r.at, r.from, r.to, T, width, depth), min: [r.from, T - depth, r.at - a], max: [r.to, T, r.at + a] }
        : { region: grooveRun(2, r.at, r.from, r.to, T, width, depth), min: [r.at - a, T - depth, r.from], max: [r.at + a, T, r.to] }));
      const reach = rc + a;
      for (const { cx, cz, start } of grooveTurns(line)) {
        for (const region of grooveCorner(cx, cz, start, rc, T, width, depth)) {
          regions.push({ region, min: [cx - reach, T - depth, cz - reach], max: [cx + reach, T, cz + reach] });
        }
      }
      // Where a run stops at a gap the bit leaves a half circle: two quarter turns about the point it stops at.
      for (const { x, z, start } of grooveEnds(line)) {
        for (const region of [...grooveCorner(x, z, start, 0, T, width, depth), ...grooveCorner(x, z, start + 90, 0, T, width, depth)]) {
          regions.push({ region, min: [x - a, T - depth, z - a], max: [x + a, T, z + a] });
        }
      }
      if (bottom) {
        // Turned over: every height h becomes T - h, so each plane's upward part changes sign.
        for (const g of regions) {
          g.region = g.region.map(({ n, d }) => ({ n: [n[0], -n[1], n[2]] as Vec3, d: d - n[1] * T }));
          g.min = [g.min[0], 0, g.min[2]];
          g.max = [g.max[0], depth, g.max[2]];
        }
      }
      for (const { region, min, max } of finish.groove.on ? regions : []) {
        const out: Piece[] = [];
        for (const p of pieces) {
          if (!overlaps(bbox([p]), min, max)) out.push(p);
          else for (const part of subtractConvex(p, region)) out.push(part);
        }
        pieces = out;
      }
      if (tpl) {
        // The bearing is taken to be the same diameter as the cutter, so the template's outside
        // edge is the groove's inner edge.
        const ix0 = x0 + a, ix1 = x1 - a, iz0 = z0 + a, iz1 = z1 - a;
        const L = ix1 - ix0, W = iz1 - iz0, w = tpl.stripWidth, th = tpl.thickness;
        if (!(w > 0) || !(th > 0)) skipped.template = 'The template needs a strip width and a thickness greater than zero.';
        else {
          // Strips too wide to leave a hole in the middle make one solid board.
          const solid = Math.min(L, W) <= 2 * w + 1e-9;
          /** One piece of the template, lying on the face of the board the groove is cut in. */
          const strip = (lo: [number, number], hi: [number, number], grain: Vec3, n: number) =>
            box([lo[0], bottom ? -th : T, lo[1]], [hi[0], bottom ? 0 : T + th, hi[1]], TEMPLATE_WOOD, grain, 0.3 + n / 8);
          template = solid
            ? [strip([ix0, iz0], [ix1, iz1], [1, 0, 0], 0)]
            : [
              strip([ix0, iz0], [ix1, iz0 + w], [1, 0, 0], 0),
              strip([ix0, iz1 - w], [ix1, iz1], [1, 0, 0], 1),
              strip([ix0, iz0 + w], [ix0 + w, iz1 - w], [0, 0, 1], 2),
              strip([ix1 - w, iz0 + w], [ix1, iz1 - w], [0, 0, 1], 3),
            ];
          const corners = rc - a > 1e-9 ? `its outside corners rounded to a ${inches(rc - a)} radius` : 'its outside corners left square';
          done.template = 'Make a template for the router to rest on and run round: '
            + (solid
              ? `a board ${inches(L)} × ${inches(W)} and ${inches(th)} thick, ${corners}. `
              : `a frame ${inches(L)} × ${inches(W)} of strips ${inches(w)} wide and ${inches(th)} thick, two ${inches(L)} long and two ${inches(W - 2 * w)} long between them, ${corners}. `)
            + `${bottom ? 'With the board bottom face up, stick it to the bottom face' : 'Stick it to the top of the board'} with double-sided tape, its outside edge ${inches(ix0)} in from the edge of the board all round. `
            + `The bit's bearing runs along that outside edge, which is the inner edge of the groove. `
            + `This is for a bit whose bearing is the same diameter as its cutter, ${inches(width)}: check yours.`;
        }
      }
      if (finish.groove.on) groovePath = line;
      if (finish.groove.on) say(`${bottom ? 'With the board bottom face up, rout a juice groove in the bottom face' : 'Rout a juice groove in the top'} with a ${inches(width)} round-bottomed bit, ${inches(depth)} deep`
        + (broken ? `. ${grooveGapWords(line)} ${grooveStopWords(line)} ` : `, its outer edge ${inches(wall)} in from the edge of the board all round. `)
        + (finish.groove.align ? 'That distance is taken from the pattern, on the nearest 1/8″. ' : '')
        + (tpl
          ? "Keep the router flat on the template with the bit's bearing against its outside edge, and take several light passes of 1/16″ to 1/8″. "
          : 'Use a jig or template and take several light passes of 1/16″ to 1/8″. ')
        + (tpl && rc <= a + 1e-9
          ? `Rolling round the template's square corners, the bit leaves the groove's outside corners rounded to a ${inches(width)} radius and the inside corners sharp.`
          : rc > 0
          ? `The centre of the bit turns each corner at a ${inches(rc)} radius.`
          : `Guided by straight rails, the bit leaves the groove's outside corners rounded to its own ${inches(a)} radius and the inside corners sharp.`));
    }
  }

  // ---- side detail: in each side a handle, a space for a sheet pan, or nothing
  part = 'sides';
  let sideCut: SidePlan[] | undefined;
  if (finish.sides?.on) {
    const made = sidePlans(size, finish.sides, { corner: r, under: c, over: ro, groove: groovePath });
    // Some sides may fit and others not: what is cut is said, and so is why the rest are not.
    if (made.skips.length) skip(made.skips.join(' '));
    if (made.plans.length) {
      sideCut = made.plans;
      say(made.say);
      // The cuts are made one after another: with `upTo` only the first of them are made yet.
      for (const { region, min, max } of made.plans.slice(0, finish.sides.upTo).map((plan) => sideRegion(size, plan))) {
        const out: Piece[] = [];
        for (const p of pieces) {
          if (!overlaps(bbox([p]), min, max)) out.push(p);
          else for (const left of subtractConvex(p, region)) out.push(left);
        }
        pieces = out;
      }
    }
  }

  return { pieces, done, skipped, template, groovePath, sides: sideCut };
}
