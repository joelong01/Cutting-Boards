import { bbox, box, clip, dot, faceNormal, normalize, volume, type Box3 } from './geometry';
import { inches } from './fractions';
import { inlayOf, NO_INLAY } from './inlay';
import { TEMPLATE_WOOD } from './species';
import type { Design, EdgeProfile, Finish, FinishPart, FinishTouch, GroovePath, Piece, Plane, Vec3 } from './types';

/** The order the finishing steps are done in unless a design says another. */
export const TOUCH_ORDER: FinishTouch[] = ['inlay', 'corners', 'chamfer', 'roundover', 'groove'];

/**
 * An order of the finishing steps made whole: each step once, any that is missing put after the
 * rest in the usual order, and the corners before both edge details. An edge detail follows the
 * corners round, so one cut before them would leave the corners without it. An order saved
 * before there were inlays has none: the inlay goes first in it, where it is usually done.
 */
export function orderOf(raw: unknown): FinishTouch[] {
  const given = Array.isArray(raw) ? raw.filter((p): p is FinishTouch => TOUCH_ORDER.includes(p as FinishTouch)) : [];
  const order = [...new Set([...(given.includes('inlay') ? [] : ['inlay' as const]), ...given, ...TOUCH_ORDER])];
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
  inlay: NO_INLAY,
};

/** The finishing options of a design, with the defaults filled in for designs that predate them. */
export function finishOf(design: Pick<Design, 'finish'>): Required<Finish> {
  return {
    template: { ...DEFAULT_FINISH.template, ...design.finish?.template },
    feet: { ...DEFAULT_FINISH.feet, ...design.finish?.feet },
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
}

/** The finishing touches, in the order they are checked against each other. The order they are done in at the bench is the design's (`orderOf`). */
export const FINISH_PARTS: FinishPart[] = ['corners', 'chamfer', 'roundover', 'template', 'groove'];

/**
 * Cut the finishing touches that are turned on in `finish` into a panel `size` big made of the
 * pieces `before`: the corner detail (rounded corners), the bottom edge detail and the top edge
 * detail (each a chamfer or a roundover) and a juice groove. They are worked out together because each depends on the ones before it. A touch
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
      // Four straight runs between the corners, then the four corners, each a quarter turn.
      const regions: { region: Plane[]; min: Vec3; max: Vec3 }[] = [
        { region: grooveRun(0, z0, x0 + rc, x1 - rc, T, width, depth), min: [x0 + rc, T - depth, z0 - a], max: [x1 - rc, T, z0 + a] },
        { region: grooveRun(0, z1, x0 + rc, x1 - rc, T, width, depth), min: [x0 + rc, T - depth, z1 - a], max: [x1 - rc, T, z1 + a] },
        { region: grooveRun(2, x0, z0 + rc, z1 - rc, T, width, depth), min: [x0 - a, T - depth, z0 + rc], max: [x0 + a, T, z1 - rc] },
        { region: grooveRun(2, x1, z0 + rc, z1 - rc, T, width, depth), min: [x1 - a, T - depth, z0 + rc], max: [x1 + a, T, z1 - rc] },
      ];
      const reach = rc + a;
      const turns: [number, number, number][] = [[x1 - rc, z1 - rc, 0], [x0 + rc, z1 - rc, 90], [x0 + rc, z0 + rc, 180], [x1 - rc, z0 + rc, 270]];
      for (const [cx, cz, start] of turns) {
        for (const region of grooveCorner(cx, cz, start, rc, T, width, depth)) {
          regions.push({ region, min: [cx - reach, T - depth, cz - reach], max: [cx + reach, T, cz + reach] });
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
      if (finish.groove.on) groovePath = { x0, x1, z0, z1, rc, width, depth, ...(bottom ? { bottom } : {}) };
      if (finish.groove.on) say(`${bottom ? 'With the board bottom face up, rout a juice groove in the bottom face' : 'Rout a juice groove in the top'} with a ${inches(width)} round-bottomed bit, ${inches(depth)} deep, `
        + `its outer edge ${inches(wall)} in from the edge of the board all round. `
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

  return { pieces, done, skipped, template, groovePath };
}
