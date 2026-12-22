import { fitToBit, type FitMark } from './bitfit';
import { after, boxOf, movedPath, type Matrix, type SvgDrawing } from './svg';
import type { GroovePath, Inlay, InlayArt, InlayShape } from './types';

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
  return { on: r.on === true, depth: depth > 0 ? depth : INLAY_DEPTH, stock: stock > 0 ? stock : INLAY_STOCK, art, ...(r.round === false ? { round: false } : {}), ...(r.turned === true ? { turned: true } : {}), ...(r.test === true ? { test: true } : {}) };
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
  /** Set when the bit cannot get into it anywhere, so fitting it to the bit leaves nothing: it cannot be cut at all, fitted or as drawn. */
  lost?: true;
  /** Set when fitting left it in more pieces than it was drawn in: a neck thinner than the bit has gone. */
  apart?: true;
  /**
   * Each place on the board where the bit cannot follow this outline as it was drawn (`FitMark`),
   * whether or not the outline is fitted: fitted, it is changed there; cut as drawn, its piece
   * binds there. Absent when there is none, or no bit was given.
   */
  marks?: FitMark[];
}

/**
 * The box round the outlines of one drawing as they are placed, which is what is measured from
 * the board's edges: the outlines that are left in it, as they will be cut. Null when none of
 * `shapes` is that drawing's.
 */
export function outlinesBox(shapes: Placed[], art: string): Box | null {
  const own = shapes.filter((s) => s.art === art);
  if (!own.length) return null;
  const x0 = Math.min(...own.map((s) => s.box.x)), y0 = Math.min(...own.map((s) => s.box.y));
  return { x: x0, y: y0, width: Math.max(...own.map((s) => s.box.x + s.box.width)) - x0, height: Math.max(...own.map((s) => s.box.y + s.box.height)) - y0 };
}

/** What a drawing's place is measured from: a rectangle on the top of the board, the board's own edges or the inside of its juice groove. */
export interface Frame { x0: number; y0: number; x1: number; y1: number }

/** The edges of a board as what a drawing is measured from. */
export const boardFrame = (size: [number, number]): Frame => ({ x0: 0, y0: 0, x1: size[0], y1: size[1] });

/**
 * The inside edge of a juice groove in the top of the board, as what a drawing is measured
 * from: on a board with a groove that is the boundary the eye sees, not the board's edge. Null
 * for a groove in the bottom face, which the top does not show.
 */
export function grooveFrame(path: GroovePath | undefined): Frame | null {
  if (!path || path.bottom) return null;
  const a = path.width / 2;
  return { x0: path.x0 + a, y0: path.z0 + a, x1: path.x1 - a, y1: path.z1 - a };
}

/**
 * A move of a drawing by the pointer, brought onto the design's step: along the board and across
 * it, the distance from whichever edge the drawing ends up nearer is made a whole number of
 * `step`, so the distance that matters reads as a round figure and can be typed again. `box` is
 * the box round the drawing's outlines before the move (`outlinesBox`), `by` how far the pointer
 * has taken it. Without a step the move is as it was. With `frame` the distances are those from
 * its sides, the inside of a juice groove say, and not from the board's edges.
 */
export function snappedMove(box: Box, by: { x: number; y: number }, size: [number, number], step: number, frame: Frame = boardFrame(size)): { x: number; y: number } {
  if (!(step > 0)) return by;
  /** One way of the board: where the box starts, how long it is, and where what it is measured from starts and ends. */
  const along = (start: number, length: number, lo: number, hi: number, moved: number) => {
    const near = start + moved - lo, far = hi - (start + moved) - length;
    return (near <= far ? lo + Math.round(near / step) * step : hi - length - Math.round(far / step) * step) - start;
  };
  return { x: along(box.x, box.width, frame.x0, frame.x1, by.x), y: along(box.y, box.height, frame.y0, frame.y1, by.y) };
}

/** The key of an outline: see `Placed.key`. */
export const shapeKey = (art: string, shape: string) => `${art}/${shape}`;

/** Whether an inlay's outlines are fitted to the bit before they are cut: yes unless the design says not. */
export const rounds = (inlay: Inlay) => inlay.round !== false;

/**
 * Every outline of an inlay where it is on the top of a board `size` (length, width), in the
 * order drawn. Given the size of the bit that cuts them (`bit`), and unless the inlay says not
 * (`Inlay.round`), each is the outline as it will be cut: fitted to that bit, with how far that
 * moved it. One the bit cannot get into at all stays as drawn, marked as lost, and that is so
 * when the outlines are cut as drawn too. The fitting is done at
 * the drawing's size before it is turned and moved to its place, which change nothing in it, so
 * moving a drawing about does not fit it afresh. The places the bit cannot follow are found the
 * same way, and are given even when the outlines are cut as drawn: that is where they will bind.
 */
export function placedShapes(inlay: Inlay, size: [number, number], bit = 0): Placed[] {
  const fit = bit > 0 && rounds(inlay);
  return inlay.art.flatMap((a) => {
    // The drawing at its size, and then its place: a turn and a move.
    const sized: Matrix = [a.scale, 0, 0, a.scale, 0, 0];
    const m = placing({ ...a, scale: 1, width: a.width * a.scale, height: a.height * a.scale }, size);
    return a.shapes.map((s) => {
      // Tried against the bit even when it is cut as drawn, for the places the bit cannot follow.
      const tried = bit > 0 ? fitToBit(movedPath(s.d, sized), bit) : null;
      const fitted = fit ? tried : null;
      const d = fitted ? movedPath(fitted.d, m) : movedPath(s.d, placing(a, size));
      const marks = (tried?.marks ?? []).map((k): FitMark => ({ ...k, x: m[0] * k.x + m[2] * k.y + m[4], y: m[1] * k.x + m[3] * k.y + m[5] }));
      return {
        key: shapeKey(a.id, s.id), art: a.id, id: s.id, wood: s.wood, ...(s.role ? { role: s.role } : {}), d, box: boxOf(d),
        ...(fitted && fitted.moved > 0 ? { moved: fitted.moved } : {}),
        // An outline the bit cannot get into at all cannot be cut, whether or not the outlines are fitted: a pocket has to have the bit in it.
        ...(tried && tried.parts === 0 ? { lost: true as const } : {}), ...(fitted && fitted.parts > fitted.drawn ? { apart: true as const } : {}),
        ...(marks.length ? { marks } : {}),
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

/**
 * An inlay with one of its drawings replaced by a newer reading of its file (`fresh`). It stays
 * where it was, at the scale and turn it had, and takes the new name, outlines and the box round
 * them, so a file redrawn bigger is bigger on the board; an outline the
 * old drawing also had, by its id, keeps the wood it was given. The same inlay when it has no
 * such drawing.
 */
export function withArtReplaced(inlay: Inlay, id: string, fresh: InlayArt): Inlay {
  const old = inlay.art.find((a) => a.id === id);
  if (!old) return inlay;
  const woods = new Map(old.shapes.map((s) => [s.id, s.wood]));
  const next: InlayArt = { ...old, name: fresh.name, width: fresh.width, height: fresh.height, shapes: fresh.shapes.map((s) => ({ ...s, wood: woods.get(s.id) ?? s.wood })) };
  return { ...inlay, art: inlay.art.map((a) => (a.id === id ? next : a)) };
}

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

/**
 * An inlay without the picked outlines (by `Placed.key`). The outlines left stay where they
 * are, since a drawing is placed by the box it came with; a drawing left with no outline goes
 * with its last one. The same inlay when none of the keys is an outline of it.
 */
export function withoutShapes(inlay: Inlay, keys: Iterable<string>): Inlay {
  const picked = new Set(keys);
  const art = inlay.art.map((a) => ({ ...a, shapes: a.shapes.filter((s) => !picked.has(shapeKey(a.id, s.id))) }));
  if (art.every((a, i) => a.shapes.length === inlay.art[i].shapes.length)) return inlay;
  return { ...inlay, art: art.filter((a) => a.shapes.length > 0) };
}

/** An id for a new drawing that none of the inlay's has. */
export function newArtId(inlay: Inlay): string {
  for (let n = inlay.art.length + 1; ; n++) if (!inlay.art.some((a) => a.id === `art-${n}`)) return `art-${n}`;
}

/** The outlines that are not wholly on the board, or closer than `margin` to its edge. */
export function offBoard(shapes: Placed[], size: [number, number], margin = 0): Placed[] {
  return shapes.filter((s) => s.box.x < margin - 1e-9 || s.box.y < margin - 1e-9 || s.box.x + s.box.width > size[0] - margin + 1e-9 || s.box.y + s.box.height > size[1] - margin + 1e-9);
}

/**
 * The inlay as it is cut when its wood was measured (`Design.built.inlay`, here `stock`): the
 * wood is the thickness measured, and the pocket is deeper or shallower by the difference, so
 * the pieces stand as far above the board as the design has them. A pocket is never made
 * shallower than 1/16″. With nothing measured, or the design's own thickness, it is the design's inlay.
 */
export function inlayAsBuilt(inlay: Inlay, stock: number | undefined): Inlay {
  if (stock === undefined || Math.abs(stock - inlay.stock) < 1e-4) return inlay;
  return { ...inlay, stock, depth: Math.max(1 / 16, inlay.depth + stock - inlay.stock) };
}
