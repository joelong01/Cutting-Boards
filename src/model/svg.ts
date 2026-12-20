/**
 * Reading an SVG drawing as outlines to inlay: any drawing, from a design program or downloaded,
 * not one made for this app. Nothing here draws. The file's text is read into closed outlines in
 * inches, with every transform and unit worked out, so the rest of the model only ever sees
 * shapes of a known size. There is no browser in the model or its tests, so the file is read
 * here as text and not by the browser's own parser.
 */

/** A point transform: x' = a x + c y + e, y' = b x + d y + f, as SVG writes a matrix. */
export type Matrix = [number, number, number, number, number, number];

/** One outline read from a drawing. */
export interface SvgShape {
  /** The element's own id, or one made up from its place in the file, so a shape can be told from the rest. */
  id: string;
  /**
   * Its outline as SVG path data, in inches from the drawing's top left corner, x to the right
   * and y down: only M, L, C and Z, all absolute. A shape with holes is several closed runs.
   */
  d: string;
  /** The wood the file names for it (`data-wood`), if it names one. */
  wood?: string;
  /** What the file says it is part of (`data-role`): a border, a letter. Shapes are picked together by it. */
  role?: string;
  /** The box round it, in inches from the drawing's top left corner. */
  box: { x: number; y: number; width: number; height: number };
}

/** A drawing read from an SVG file. */
export interface SvgDrawing {
  /** The size the file says it is, in inches. */
  width: number;
  height: number;
  /** The outlines that can be inlaid, in the order the file draws them. */
  shapes: SvgShape[];
  /** A guide rectangle the file carries for lining the drawing up, as its box in inches: not cut. */
  guide?: { x: number; y: number; width: number; height: number };
  /** What was in the file and could not be an inlay, counted by kind, for telling the person. */
  left: { open: number; text: number; images: number; other: number };
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
/** Two transforms as one: `m` done first, then `n`. */
export const after = (n: Matrix, m: Matrix): Matrix => [
  n[0] * m[0] + n[2] * m[1], n[1] * m[0] + n[3] * m[1],
  n[0] * m[2] + n[2] * m[3], n[1] * m[2] + n[3] * m[3],
  n[0] * m[4] + n[2] * m[5] + n[4], n[1] * m[4] + n[3] * m[5] + n[5],
];
/** A point moved by a transform. */
const moved = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** How many inches one of a unit is. A bare number is a CSS pixel, 96 to the inch. */
const UNITS: Record<string, number> = { in: 1, mm: 1 / 25.4, cm: 1 / 2.54, pt: 1 / 72, pc: 1 / 6, px: 1 / 96, '': 1 / 96 };

/** A length as SVG writes one ("457.2mm", "18in", "640"), in inches, or null when it is not a length that says a size (a percentage, or nothing). */
export function svgLength(text: string | undefined): number | null {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(in|mm|cm|pt|pc|px)?\s*$/i.exec(text ?? '');
  if (!m) return null;
  return Number(m[1]) * UNITS[(m[2] ?? '').toLowerCase()];
}

/** The numbers in a list as SVG writes them: separated by spaces or commas, or run together ("1.5.5", "1-2"). */
const numbers = (text: string): number[] => (text.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? []).map(Number);

/** A `transform` attribute as one matrix: its functions are done right to left, as SVG has it. */
export function svgTransform(text: string | undefined): Matrix {
  let out = IDENTITY;
  for (const [, name, args] of (text ?? '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^()]*)\)/g)) {
    const n = numbers(args);
    /** Degrees as radians. */
    const rad = (deg: number) => (deg * Math.PI) / 180;
    let m: Matrix = IDENTITY;
    if (name === 'matrix' && n.length === 6) m = n as Matrix;
    else if (name === 'translate') m = [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0];
    else if (name === 'scale') m = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0];
    else if (name === 'rotate') {
      const c = Math.cos(rad(n[0] ?? 0)), s = Math.sin(rad(n[0] ?? 0));
      const turn: Matrix = [c, s, -s, c, 0, 0];
      // A turn about a point is a move to it, the turn, and the move back.
      m = n.length >= 3 ? after([1, 0, 0, 1, n[1], n[2]], after(turn, [1, 0, 0, 1, -n[1], -n[2]])) : turn;
    } else if (name === 'skewX') m = [1, 0, Math.tan(rad(n[0] ?? 0)), 1, 0, 0];
    else if (name === 'skewY') m = [1, Math.tan(rad(n[0] ?? 0)), 0, 1, 0, 0];
    out = after(out, m);
  }
  return out;
}

/** One run of an outline: where it starts, its pieces (a line to a point, or a curve by two control points to a point), and whether it closes. */
interface Run { start: [number, number]; parts: number[][]; closed: boolean }

/**
 * An elliptical arc from one point to another, as SVG path data gives it, turned into curves:
 * each a quarter turn or less, as [x1, y1, x2, y2, x, y]. An arc with no radius is a line.
 */
function arcCurves(x0: number, y0: number, rx: number, ry: number, turn: number, large: boolean, sweep: boolean, x: number, y: number): number[][] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry || (x0 === x && y0 === y)) return [[x, y]];
  const phi = (turn * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  // The arc's centre, from its two ends: the conversion the SVG specification gives.
  const dx = (x0 - x) / 2, dy = (y0 - y) / 2;
  const px = cos * dx + sin * dy, py = -sin * dx + cos * dy;
  const over = (px * px) / (rx * rx) + (py * py) / (ry * ry);
  if (over > 1) {
    rx *= Math.sqrt(over);
    ry *= Math.sqrt(over);
  }
  const top = rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top) / (rx * rx * py * py + ry * ry * px * px));
  const cxp = (k * rx * py) / ry, cyp = (-k * ry * px) / rx;
  const cx = cos * cxp - sin * cyp + (x0 + x) / 2, cy = sin * cxp + cos * cyp + (y0 + y) / 2;
  /** The angle of a direction. */
  const angle = (ux: number, uy: number) => Math.atan2(uy, ux);
  const a0 = angle((px - cxp) / rx, (py - cyp) / ry);
  let sweepBy = angle((-px - cxp) / rx, (-py - cyp) / ry) - a0;
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI;
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI;
  const steps = Math.max(1, Math.ceil(Math.abs(sweepBy) / (Math.PI / 2) - 1e-9));
  const each = sweepBy / steps, handle = (4 / 3) * Math.tan(each / 4);
  /** A point on the ellipse, and the direction it is going in, at an angle. */
  const at = (a: number) => {
    const ex = rx * Math.cos(a), ey = ry * Math.sin(a), tx = -rx * Math.sin(a), ty = ry * Math.cos(a);
    return { p: [cos * ex - sin * ey + cx, sin * ex + cos * ey + cy], t: [cos * tx - sin * ty, sin * tx + cos * ty] };
  };
  const out: number[][] = [];
  for (let i = 0; i < steps; i++) {
    const from = at(a0 + i * each), to = at(a0 + (i + 1) * each);
    out.push([from.p[0] + handle * from.t[0], from.p[1] + handle * from.t[1], to.p[0] - handle * to.t[0], to.p[1] - handle * to.t[1], i === steps - 1 ? x : to.p[0], i === steps - 1 ? y : to.p[1]]);
  }
  return out;
}

/** How many numbers each path command takes. */
const TAKES: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/** Path data read into runs of lines and curves, every point absolute. Data that stops making sense is read as far as it does, as browsers do. */
export function pathRuns(d: string): Run[] {
  const runs: Run[] = [];
  let run: Run | null = null;
  let x = 0, y = 0, startX = 0, startY = 0;
  // The last control point, for the smooth commands that mirror it.
  let ctrl: [number, number] | null = null;
  let last = '';
  for (const [, letter, args] of d.matchAll(/([mlhvcsqtaz])([^mlhvcsqtaz]*)/gi)) {
    const cmd = letter.toLowerCase(), rel = letter !== letter.toUpperCase();
    let n = numbers(args);
    // An arc's two flags may be written with no space after them ("a1 1 0 01 2 2"): read them one digit each.
    if (cmd === 'a') {
      const found: number[] = [];
      // Both are looked for only where reading has got to (sticky), so a long run of spaces is passed over once.
      const re = /[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/iy, flagAt = /[\s,]*([01])/y;
      let pos = 0;
      while (pos < args.length) {
        const k = found.length % 7;
        if (k === 3 || k === 4) {
          flagAt.lastIndex = pos;
          const flag = flagAt.exec(args);
          if (!flag) break;
          found.push(Number(flag[1]));
          pos = flagAt.lastIndex;
        } else {
          re.lastIndex = pos;
          const num = re.exec(args);
          if (!num) break;
          found.push(Number(num[1]));
          pos = re.lastIndex;
        }
      }
      n = found;
    }
    if (cmd === 'z') {
      if (run) run.closed = true;
      x = startX;
      y = startY;
      run = null;
      ctrl = null;
      last = cmd;
      continue;
    }
    const take = TAKES[cmd];
    for (let i = 0; i + take <= n.length || (i === 0 && take === 0); i += take) {
      const a = n.slice(i, i + take);
      // After the first pair, the rest of a move's numbers are lines.
      const now = cmd === 'm' && i > 0 ? 'l' : cmd;
      const ox = rel ? x : 0, oy = rel ? y : 0;
      if (now === 'm') {
        x = a[0] + ox;
        y = a[1] + oy;
        startX = x;
        startY = y;
        run = { start: [x, y], parts: [], closed: false };
        runs.push(run);
        ctrl = null;
        last = now;
        continue;
      }
      // Drawing with no move before it starts where the last run ended.
      if (!run) {
        run = { start: [x, y], parts: [], closed: false };
        runs.push(run);
        startX = x;
        startY = y;
      }
      if (now === 'l') { x = a[0] + ox; y = a[1] + oy; run.parts.push([x, y]); ctrl = null; }
      else if (now === 'h') { x = a[0] + ox; run.parts.push([x, y]); ctrl = null; }
      else if (now === 'v') { y = a[0] + oy; run.parts.push([x, y]); ctrl = null; }
      else if (now === 'c') {
        run.parts.push([a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy, a[4] + ox, a[5] + oy]);
        ctrl = [a[2] + ox, a[3] + oy];
        x = a[4] + ox;
        y = a[5] + oy;
      } else if (now === 's') {
        const first: [number, number] = ctrl && (last === 'c' || last === 's') ? [2 * x - ctrl[0], 2 * y - ctrl[1]] : [x, y];
        run.parts.push([first[0], first[1], a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy]);
        ctrl = [a[0] + ox, a[1] + oy];
        x = a[2] + ox;
        y = a[3] + oy;
      } else if (now === 'q' || now === 't') {
        // A curve with one control point is the same curve with two, each two thirds of the way to it.
        const q: [number, number] = now === 'q' ? [a[0] + ox, a[1] + oy] : ctrl && (last === 'q' || last === 't') ? [2 * x - ctrl[0], 2 * y - ctrl[1]] : [x, y];
        const ex = (now === 'q' ? a[2] : a[0]) + ox, ey = (now === 'q' ? a[3] : a[1]) + oy;
        run.parts.push([x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y), ex + (2 / 3) * (q[0] - ex), ey + (2 / 3) * (q[1] - ey), ex, ey]);
        ctrl = q;
        x = ex;
        y = ey;
      } else if (now === 'a') {
        const ex = a[5] + ox, ey = a[6] + oy;
        run.parts.push(...arcCurves(x, y, a[0], a[1], a[2], !!a[3], !!a[4], ex, ey));
        x = ex;
        y = ey;
        ctrl = null;
      }
      last = now;
    }
  }
  return runs;
}

/** A number as path data writes it: to a ten-thousandth of an inch, with no trailing zeros. */
const num = (v: number): string => String(Math.round(v * 1e4) / 1e4 || 0);

/** Runs written as path data, every point moved by `m`. Only runs that close are written. */
function written(runs: Run[], m: Matrix): string {
  const out: string[] = [];
  for (const r of runs) {
    if (!r.closed || !r.parts.length) continue;
    out.push(`M${moved(m, r.start[0], r.start[1]).map(num).join(' ')}`);
    for (const p of r.parts) {
      const pts: string[] = [];
      for (let i = 0; i < p.length; i += 2) pts.push(...moved(m, p[i], p[i + 1]).map(num));
      out.push(`${p.length === 2 ? 'L' : 'C'}${pts.join(' ')}`);
    }
    out.push('Z');
  }
  return out.join('');
}

/** An outline given as path data, every point moved by a transform: scaled, turned, shifted. What comes back is M, L, C and Z, all absolute. */
export const movedPath = (d: string, m: Matrix): string => written(pathRuns(d), m);

/** Where along a curve (0 to 1) one coordinate of it turns back, given that coordinate of its four points: the roots of its derivative. */
function turnsOf(a: number, b: number, c: number, d: number): number[] {
  // The derivative of a cubic curve is a quadratic: qa t^2 + qb t + qc.
  const qa = -a + 3 * b - 3 * c + d, qb = 2 * (a - 2 * b + c), qc = b - a;
  if (Math.abs(qa) < 1e-12) return Math.abs(qb) < 1e-12 ? [] : [-qc / qb].filter((t) => t > 0 && t < 1);
  const disc = qb * qb - 4 * qa * qc;
  if (disc < 0) return [];
  const root = Math.sqrt(disc);
  return [(-qb + root) / (2 * qa), (-qb - root) / (2 * qa)].filter((t) => t > 0 && t < 1);
}

/** The box round an outline given as path data of M, L, C and Z: each curve is taken at its ends and wherever it turns back, so the box is the outline's exactly and not its control points'. */
export function boxOf(d: string): { x: number; y: number; width: number; height: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  /** Widen the box to take in a point. */
  const take = (x: number, y: number) => {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  };
  for (const r of pathRuns(d)) {
    let [x, y] = r.start;
    take(x, y);
    for (const p of r.parts) {
      if (p.length === 2) take(p[0], p[1]);
      else {
        for (const t of [1, ...turnsOf(x, p[0], p[2], p[4]), ...turnsOf(y, p[1], p[3], p[5])]) {
          const u = 1 - t;
          take(u * u * u * x + 3 * u * u * t * p[0] + 3 * u * t * t * p[2] + t * t * t * p[4], u * u * u * y + 3 * u * u * t * p[1] + 3 * u * t * t * p[3] + t * t * t * p[5]);
        }
      }
      x = p[p.length - 2];
      y = p[p.length - 1];
    }
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : { x: 0, y: 0, width: 0, height: 0 };
}

/**
 * The path data that draws one of SVG's basic shapes, in the element's own coordinates, or null
 * for an element that is not a shape or has no size. `view` is the width and height of the
 * drawing in those coordinates, which a size given as a percentage is a part of.
 */
function shapeData(tag: string, at: Record<string, string>, view: [number, number]): string | null {
  /**
   * One of the element's sizes or places, in the drawing's own units. A bare number is one
   * already; a length with a unit is 96 to the inch, as SVG has it; a percentage is of the
   * drawing's width for a size across, its height for one down, and of the two together for a radius.
   */
  const n = (name: string): number => {
    const text = (at[name] ?? '').trim();
    if (text.endsWith('%')) {
      const of = /^(x|cx|x1|x2|width|rx)$/.test(name) ? view[0] : /^(y|cy|y1|y2|height|ry)$/.test(name) ? view[1] : Math.sqrt((view[0] * view[0] + view[1] * view[1]) / 2);
      return ((Number.parseFloat(text) || 0) / 100) * of;
    }
    const sized = svgLength(text);
    return sized === null ? Number.parseFloat(text) || 0 : sized * 96;
  };
  if (tag === 'path') return at.d ?? null;
  if (tag === 'circle' || tag === 'ellipse') {
    const rx = tag === 'circle' ? n('r') : n('rx'), ry = tag === 'circle' ? n('r') : n('ry');
    if (!(rx > 0) || !(ry > 0)) return null;
    const cx = n('cx'), cy = n('cy');
    return `M${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}Z`;
  }
  if (tag === 'rect') {
    const w = n('width'), h = n('height'), x = n('x'), y = n('y');
    if (!(w > 0) || !(h > 0)) return null;
    // One corner radius given stands for both; neither is more than half the side it is on.
    const rx = Math.min(w / 2, at.rx !== undefined ? n('rx') : n('ry')), ry = Math.min(h / 2, at.ry !== undefined ? n('ry') : n('rx'));
    if (!(rx > 0) || !(ry > 0)) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
  }
  if (tag === 'polygon' || tag === 'polyline') {
    const p = numbers(at.points ?? '');
    if (p.length < 4) return null;
    const pts: string[] = [];
    for (let i = 0; i + 1 < p.length; i += 2) pts.push(`${p[i]} ${p[i + 1]}`);
    return `M${pts.join('L')}${tag === 'polygon' ? 'Z' : ''}`;
  }
  if (tag === 'line') return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
  return null;
}

/** Elements whose contents are not drawn where they are written: definitions to be used elsewhere, and things that are not pictures. */
const NOT_DRAWN = new Set(['defs', 'clippath', 'mask', 'symbol', 'pattern', 'marker', 'lineargradient', 'radialgradient', 'filter', 'metadata', 'title', 'desc', 'style', 'script']);
const SHAPES = new Set(['path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line']);

/** A colour as written in a file, in a form two spellings of one colour share: lower case, a short hex written long. */
const colour = (text: string | undefined): string => {
  const c = (text ?? '').trim().toLowerCase();
  return /^#[0-9a-f]{3}$/.test(c) ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : c === 'blue' ? '#0000ff' : c;
};

/** The longest text read as a drawing: far more than a drawing to inlay has, and little enough to read at once. */
const MOST_TEXT = 20_000_000;

/**
 * The tags of an SVG document in the order written, each as whether it closes an element, its
 * name, its attributes as written, and whether it is whole in itself (`<path … />`). Comments,
 * CDATA, processing instructions and the DOCTYPE are passed over. The text is gone through once,
 * a character at a time, so a file that is damaged, or made to be slow to read, takes no longer
 * than a sound one of its length: reading stops at the first thing that never ends.
 */
function tagsOf(text: string): { close: boolean; name: string; attrs: string; whole: boolean }[] {
  const out: { close: boolean; name: string; attrs: string; whole: boolean }[] = [];
  const n = text.length, nameAt = /[A-Za-z][\w:.-]*/y;
  let i = 0;
  while (i < n) {
    const lt = text.indexOf('<', i);
    if (lt < 0) break;
    // What is not an element ends at its own closing mark.
    const ends = text.startsWith('<!--', lt) ? '-->' : text.startsWith('<![CDATA[', lt) ? ']]>' : text.startsWith('<?', lt) ? '?>' : '';
    if (ends) {
      const end = text.indexOf(ends, lt + 2);
      if (end < 0) break;
      i = end + ends.length;
      continue;
    }
    let j = lt + 1;
    if (text[j] === '!') {
      // A DOCTYPE may hold a part in square brackets, with tags of its own inside.
      let depth = 0;
      for (; j < n; j++) {
        const c = text[j];
        if (c === '[') depth++;
        else if (c === ']') depth--;
        else if (c === '>' && depth <= 0) break;
      }
      if (j >= n) break;
      i = j + 1;
      continue;
    }
    const close = text[j] === '/';
    if (close) j++;
    nameAt.lastIndex = j;
    const name = nameAt.exec(text);
    if (!name) {
      i = lt + 1;
      continue;
    }
    // To the bracket that ends the tag: one inside a quoted value does not.
    const from = nameAt.lastIndex;
    let quote = '';
    for (j = from; j < n; j++) {
      const c = text[j];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '>') break;
    }
    if (j >= n) break;
    const attrs = text.slice(from, j), whole = attrs.endsWith('/');
    out.push({ close, name: name[0], attrs: whole ? attrs.slice(0, -1) : attrs, whole });
    i = j + 1;
  }
  return out;
}

/**
 * Read the text of an SVG file as a drawing to inlay. Every shape that closes is an outline:
 * paths, circles, ellipses, rectangles and polygons, wherever they are in groups and whatever
 * moves, turns or scales them. The size comes from the file's `width` and `height`; a file that
 * gives none is read at 96 units to the inch, as browsers show it, and one that gives only one
 * takes the other from the shape of its view box. A view box of another shape than the size is
 * fitted inside it whole and centred, not stretched, as browsers do, unless the file asks for
 * stretching (`preserveAspectRatio="none"`).
 *
 * Left out, and counted: lines that do not close, which cannot be a piece of wood; text, which
 * has no outline until a drawing program turns it into one; pictures; and shapes drawn by
 * reference (`use`). A rectangle marked as a guide (`data-role="guide"`, or drawn in the blue
 * Shaper Origin reads as a guide) is not cut either: it is kept as the drawing's `guide`.
 *
 * Throws with a readable message when the text is not an SVG drawing or has nothing to inlay.
 */
export function readSvg(text: string): SvgDrawing {
  if (text.length > MOST_TEXT) throw new Error('This file is too big to be a drawing to inlay.');
  const tags = tagsOf(text);
  const root = tags.find((t) => !t.close && t.name.toLowerCase() === 'svg');
  if (!root) throw new Error('This is not an SVG drawing.');
  /** An element's attributes, with what its `style` says laid over them, as SVG has it. */
  const attrs = (src: string): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const m of src.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1]] = m[2] ?? m[3] ?? '';
    for (const part of (out.style ?? '').split(';')) {
      const at = part.indexOf(':');
      if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
    }
    return out;
  };
  const top = attrs(root.attrs);
  const box = numbers(top.viewBox ?? '');
  const hasBox = box.length === 4 && box[2] > 0 && box[3] > 0;
  // The size it says it is; failing that the size of its view box, or of the page a browser gives one with neither.
  // With only one of the two, the other is what keeps the shape of the view box.
  const saidWidth = svgLength(top.width), saidHeight = svgLength(top.height);
  const width = saidWidth ?? (hasBox ? (saidHeight !== null ? (saidHeight * box[2]) / box[3] : box[2] / 96) : 300 / 96);
  const height = saidHeight ?? (hasBox ? (saidWidth !== null ? (saidWidth * box[3]) / box[2] : box[3] / 96) : 150 / 96);
  if (!(width > 0) || !(height > 0)) throw new Error('This SVG drawing has no size.');
  // From the file's own units to inches: its view box fitted inside its size, the same scale both ways and centred, or 96 units to the inch.
  const stretch = (top.preserveAspectRatio ?? '').trim().startsWith('none');
  const sx = hasBox ? (stretch ? width / box[2] : Math.min(width / box[2], height / box[3])) : 1 / 96, sy = hasBox ? (stretch ? height / box[3] : sx) : 1 / 96;
  const toInches: Matrix = hasBox ? [sx, 0, 0, sy, (width - box[2] * sx) / 2 - box[0] * sx, (height - box[3] * sy) / 2 - box[1] * sy] : [1 / 96, 0, 0, 1 / 96, 0, 0];
  // The drawing's size in its own units, for sizes given as a part of it.
  const view: [number, number] = hasBox ? [box[2], box[3]] : [width * 96, height * 96];

  const drawing: SvgDrawing = { width, height, shapes: [], left: { open: 0, text: 0, images: 0, other: 0 } };
  /** What a group hands down to what is inside it. */
  interface Frame { tag: string; m: Matrix; wood?: string; role?: string; fill?: string; stroke?: string; hidden: boolean }
  const stack: Frame[] = [{ tag: 'svg', m: toInches, hidden: false }];
  const ids = new Set<string>();
  let started = false;
  for (const t of tags) {
    const tag = t.name.toLowerCase().replace(/^svg:/, '');
    if (t === root) {
      started = true;
      continue;
    }
    if (!started) continue;
    if (t.close) {
      if (stack.length > 1 && stack[stack.length - 1].tag === tag) stack.pop();
      continue;
    }
    const up = stack[stack.length - 1];
    const at = attrs(t.attrs);
    const frame: Frame = {
      tag, m: after(up.m, svgTransform(at.transform)),
      wood: at['data-wood'] ?? up.wood, role: at['data-role'] ?? up.role, fill: at.fill ?? up.fill, stroke: at.stroke ?? up.stroke,
      hidden: up.hidden || NOT_DRAWN.has(tag) || at.display === 'none' || at.visibility === 'hidden',
    };
    const closes = t.whole;
    if (!frame.hidden) {
      if (tag === 'text') drawing.left.text++;
      else if (tag === 'image') drawing.left.images++;
      else if (tag === 'use') drawing.left.other++;
      else if (SHAPES.has(tag)) {
        const data = shapeData(tag, at, view);
        const runs = data ? pathRuns(data) : [];
        const d = written(runs, frame.m);
        drawing.left.open += runs.filter((r) => !r.closed && r.parts.length).length;
        if (d) {
          const shapeBox = boxOf(d);
          const guide = frame.role === 'guide' || (colour(frame.stroke) === '#0000ff' && ['', 'none'].includes(colour(frame.fill))) || colour(frame.fill) === '#0000ff';
          if (guide) {
            // The largest guide is the one to line up by: a drawing may have others inside it.
            if (!drawing.guide || shapeBox.width * shapeBox.height > drawing.guide.width * drawing.guide.height) drawing.guide = shapeBox;
          } else if (shapeBox.width > 0 && shapeBox.height > 0) {
            let id = at.id || `shape-${drawing.shapes.length + 1}`;
            for (let n = 2; ids.has(id); n++) id = `${at.id || 'shape'}-${drawing.shapes.length + 1}-${n}`;
            ids.add(id);
            drawing.shapes.push({ id, d, ...(frame.wood ? { wood: frame.wood } : {}), ...(frame.role ? { role: frame.role } : {}), box: shapeBox });
          }
        }
      }
    }
    // An element with something inside it hands its settings down until it closes.
    if (!closes) stack.push(frame);
  }
  if (!drawing.shapes.length) {
    const why = drawing.left.open ? ' Its lines do not close into shapes.' : drawing.left.text ? ' Its text has to be turned into outlines in a drawing program first.' : drawing.left.images ? ' It is a picture, not a drawing.' : '';
    throw new Error(`There is nothing to inlay in this SVG drawing.${why}`);
  }
  return drawing;
}
