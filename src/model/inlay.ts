import { fitToBit } from './bitfit';
import { after, boxOf, movedPath, type Matrix, type SvgDrawing } from './svg';
import type { Inlay, InlayArt, InlayShape } from './types';

/**
 * Inlays: drawings brought in as SVG files, placed on the top of the board, each outline given a
 * wood. This file is the placing and the picking: where a drawing sits, what its outlines are on
 * the board, and the changes the editor makes. Nothing here draws or reads a file from disk;
 * `readSvg` (svg.ts) turns a file's text into the outlines this starts from. The steps at the
 * bench and the files for the Shaper Origin are in shaper.ts.
 */

/**
 * How deep the pockets are cut and how thick the wood for the pieces is, unless the design says.
 * A quarter of an inch is the thinnest most planers make, and a pocket a sixteenth shallower
 * leaves each piece that much above the board to be made flush.
 */
export const INLAY_DEPTH = 0.1875, INLAY_STOCK = 0.25;
/** The smallest and largest a drawing can be scaled. */
const LEAST_SCALE = 0.01, MOST_SCALE = 100;

/** A box on the top of the board, or in a drawing: inches, y down the page (toward edge B on the board). */
export interface Box { x: number; y: number; width: number; height: number }

/** An inlay with nothing in it, turned off. */
export const NO_INLAY: Inlay = { on: false, depth: INLAY_DEPTH, stock: INLAY_STOCK, art: [] };

/**
 * A saved inlay made whole: anything missing or not understood is left out or given its usual
 * value, so a file from an older version, or one changed by hand, cannot break the board. A
 * drawing with no outline left is dropped.
 */
export function inlayOf(raw: unknown): Inlay {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Inlay>;
  /** A number that is one, or the usual value. */
  const num = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
  const art: InlayArt[] = [];
  for (const a of Array.isArray(r.art) ? r.art : []) {
    if (!a || typeof a !== 'object') continue;
    const shapes: InlayShape[] = (Array.isArray(a.shapes) ? a.shapes : [])
      .filter((s) => s && typeof s.id === 'string' && typeof s.d === 'string' && s.d && typeof s.wood === 'string')
      .map((s) => ({ id: s.id, d: s.d, wood: s.wood, ...(typeof s.role === 'string' && s.role ? { role: s.role } : {}) }));
    if (!shapes.length || !(num(a.width, 0) > 0) || !(num(a.height, 0) > 0)) continue;
    const turn = ((Math.round(num(a.turn, 0)) % 4) + 4) % 4;
    art.push({
      id: typeof a.id === 'string' && a.id ? a.id : `art-${art.length + 1}`,
      name: typeof a.name === 'string' ? a.name : 'Drawing',
      width: a.width, height: a.height, x: num(a.x, 0), y: num(a.y, 0),
      scale: Math.max(LEAST_SCALE, Math.min(MOST_SCALE, num(a.scale, 1) || 1)),
      ...(turn ? { turn } : {}),
      shapes,
    });
  }
  const depth = num(r.depth, INLAY_DEPTH), stock = num(r.stock, INLAY_STOCK);
  return { on: r.on === true, depth: depth > 0 ? depth : INLAY_DEPTH, stock: stock > 0 ? stock : INLAY_STOCK, art, ...(r.round === false ? { round: false } : {}) };
}

/** A name for a wood as a file may write it ("Black Walnut", "walnut"), in a form to compare: lower case, letters and digits only. */
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * A drawing read from a file, made ready to place on a board `length` by `width`.
 *
 * Its outlines are kept at the size the file says, measured from the corner of the box round
 * them. A file that carries a guide the size of the board (see `readSvg`) was drawn for this
 * board, so it goes where its guide says. Any other is put in the middle; one too big for the
 * board is made smaller until it fits with a margin, since a drawing from elsewhere often has no
 * true size.
 *
 * Each outline takes the wood the file names for it (`data-wood`) when that is one of `woods`,
 * by id or by name; otherwise `wood`, to be changed in the editor.
 */
export function artFrom(drawing: SvgDrawing, name: string, board: { length: number; width: number }, woods: { id: string; name: string }[], wood: string, id: string): InlayArt {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of drawing.shapes) {
    x0 = Math.min(x0, s.box.x); y0 = Math.min(y0, s.box.y);
    x1 = Math.max(x1, s.box.x + s.box.width); y1 = Math.max(y1, s.box.y + s.box.height);
  }
  const width = x1 - x0, height = y1 - y0;
  /** The wood a file's word for one means, if it is one the design has. */
  const woodFor = (said: string | undefined) => {
    if (!said) return wood;
    const key = plain(said);
    return (woods.find((w) => plain(w.id) === key) ?? woods.find((w) => plain(w.name) === key) ?? woods.find((w) => plain(w.name).includes(key)))?.id ?? wood;
  };
  const shapes: InlayShape[] = drawing.shapes.map((s) => ({
    id: s.id, d: movedPath(s.d, [1, 0, 0, 1, -x0, -y0]), wood: woodFor(s.wood), ...(s.role ? { role: s.role } : {}),
  }));
  const g = drawing.guide;
  // A guide within a sixteenth of the board's size is the board.
  const drawnForBoard = !!g && Math.abs(g.width - board.length) < 0.0625 && Math.abs(g.height - board.width) < 0.0625;
  if (drawnForBoard) {
    return { id, name, width, height, x: (x0 + x1) / 2 - (g.x + g.width / 2), y: (y0 + y1) / 2 - (g.y + g.height / 2), scale: 1, shapes };
  }
  const MARGIN = 1;
  const room = Math.min((board.length - 2 * MARGIN) / width, (board.width - 2 * MARGIN) / height);
  // Kept to a round figure, so the size can be read and typed again.
  const scale = room >= 1 || !(room > 0) ? 1 : Math.max(LEAST_SCALE, Math.floor(room * 100) / 100);
  return { id, name, width, height, x: 0, y: 0, scale, shapes };
}

/** The transform that puts a drawing's outlines on the top of a board `size` (length, width): scaled, turned and moved to its place. */
export function placing(art: InlayArt, size: [number, number]): Matrix {
  const quarter = art.turn ?? 0;
  const c = [1, 0, -1, 0][quarter], s = [0, 1, 0, -1][quarter];
  const turned: Matrix = [c * art.scale, s * art.scale, -s * art.scale, c * art.scale, 0, 0];
  return after([1, 0, 0, 1, size[0] / 2 + art.x, size[1] / 2 + art.y], after(turned, [1, 0, 0, 1, -art.width / 2, -art.height / 2]));
}

/** The box a drawing takes up on the top of a board `size`, as placed. */
export function artBox(art: InlayArt, size: [number, number]): Box {
  const sideways = (art.turn ?? 0) % 2 === 1;
  const w = (sideways ? art.height : art.width) * art.scale, h = (sideways ? art.width : art.height) * art.scale;
  return { x: size[0] / 2 + art.x - w / 2, y: size[1] / 2 + art.y - h / 2, width: w, height: h };
}

/** One outline where it is on the board. */
export interface Placed {
  /** Which outline: its drawing's id and its own, as `art/shape`. Picking and setting wood go by this. */
  key: string;
  art: string;
  id: string;
  wood: string;
  role?: string;
  /** The outline on the top of the board, in inches: x from end A, y from edge A. */
  d: string;
  box: Box;
  /** How far fitting it to the bit moved the outline at most, in inches: absent when it is as drawn. */
  moved?: number;
  /** Set when fitting to the bit left nothing of it: the bit cannot cut it at all. */
  lost?: true;
  /** Set when fitting left it in more pieces than it was drawn in: a neck thinner than the bit has gone. */
  apart?: true;
}

/** The key of an outline: see `Placed.key`. */
export const shapeKey = (art: string, shape: string) => `${art}/${shape}`;

/** Whether an inlay's outlines are fitted to the bit before they are cut: yes unless the design says not. */
export const rounds = (inlay: Inlay) => inlay.round !== false;

/**
 * Every outline of an inlay where it is on the top of a board `size` (length, width), in the
 * order drawn. Given the size of the bit that cuts them (`bit`), and unless the inlay says not
 * (`Inlay.round`), each is the outline as it will be cut: fitted to that bit, with how far that
 * moved it. One the bit cannot cut at all stays as drawn, marked as lost. The fitting is done at
 * the drawing's size before it is turned and moved to its place, which change nothing in it, so
 * moving a drawing about does not fit it afresh.
 */
export function placedShapes(inlay: Inlay, size: [number, number], bit = 0): Placed[] {
  const fit = bit > 0 && rounds(inlay);
  return inlay.art.flatMap((a) => {
    // The drawing at its size, and then its place: a turn and a move.
    const sized: Matrix = [a.scale, 0, 0, a.scale, 0, 0];
    const m = placing({ ...a, scale: 1, width: a.width * a.scale, height: a.height * a.scale }, size);
    return a.shapes.map((s) => {
      const fitted = fit ? fitToBit(movedPath(s.d, sized), bit) : null;
      const d = fitted ? movedPath(fitted.d, m) : movedPath(s.d, placing(a, size));
      return {
        key: shapeKey(a.id, s.id), art: a.id, id: s.id, wood: s.wood, ...(s.role ? { role: s.role } : {}), d, box: boxOf(d),
        ...(fitted && fitted.moved > 0 ? { moved: fitted.moved } : {}),
        ...(fitted && fitted.parts === 0 ? { lost: true as const } : {}), ...(fitted && fitted.parts > fitted.drawn ? { apart: true as const } : {}),
      };
    });
  });
}

/** The woods an inlay is cut from, with how many pieces of each, most first. */
export function inlayWoods(inlay: Inlay): { wood: string; count: number }[] {
  const count = new Map<string, number>();
  for (const a of inlay.art) for (const s of a.shapes) count.set(s.wood, (count.get(s.wood) ?? 0) + 1);
  return [...count].map(([wood, n]) => ({ wood, count: n })).sort((a, b) => b.count - a.count);
}

/** An inlay with another drawing added, and turned on: adding one is asking for it. */
export const withArt = (inlay: Inlay, art: InlayArt): Inlay => ({ ...inlay, on: true, art: [...inlay.art, art] });

/** An inlay without one of its drawings. */
export const withoutArt = (inlay: Inlay, id: string): Inlay => ({ ...inlay, art: inlay.art.filter((a) => a.id !== id) });

/** An inlay with one drawing moved, sized or turned. A scale outside what can be cut is brought inside it. */
export function withArtSet(inlay: Inlay, id: string, patch: Partial<Pick<InlayArt, 'x' | 'y' | 'scale' | 'turn'>>): Inlay {
  return {
    ...inlay,
    art: inlay.art.map((a) => {
      if (a.id !== id) return a;
      const next = { ...a, ...patch };
      next.scale = Math.max(LEAST_SCALE, Math.min(MOST_SCALE, Number.isFinite(next.scale) && next.scale > 0 ? next.scale : a.scale));
      const turn = ((Math.round(next.turn ?? 0) % 4) + 4) % 4;
      if (turn) next.turn = turn;
      else delete next.turn;
      return next;
    }),
  };
}

/** An inlay with the wood of the picked outlines (by `Placed.key`) changed. The same inlay when nothing would change. */
export function withWood(inlay: Inlay, keys: Iterable<string>, wood: string): Inlay {
  const picked = new Set(keys);
  let changed = false;
  const art = inlay.art.map((a) => ({
    ...a,
    shapes: a.shapes.map((s) => {
      if (!picked.has(shapeKey(a.id, s.id)) || s.wood === wood) return s;
      changed = true;
      return { ...s, wood };
    }),
  }));
  return changed ? { ...inlay, art } : inlay;
}

/** An id for a new drawing that none of the inlay's has. */
export function newArtId(inlay: Inlay): string {
  for (let n = inlay.art.length + 1; ; n++) if (!inlay.art.some((a) => a.id === `art-${n}`)) return `art-${n}`;
}

/** The outlines that are not wholly on the board, or closer than `margin` to its edge. */
export function offBoard(shapes: Placed[], size: [number, number], margin = 0): Placed[] {
  return shapes.filter((s) => s.box.x < margin - 1e-9 || s.box.y < margin - 1e-9 || s.box.x + s.box.width > size[0] - margin + 1e-9 || s.box.y + s.box.height > size[1] - margin + 1e-9);
}
