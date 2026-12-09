import { DEFAULT_ALLOWANCE, THIN, buildCutList } from './cutlist';
import { Defaults } from './defaults';
import { DEFAULT_DIMENSIONS, layupOf, makeDesign, unfitted, withLayup, woodSetsThickness } from './design';
import { fitThickness, fitToTarget } from './fit';
import { inches } from './fractions';
import { bbox, box, boxSize } from './geometry';
import { grainOf, withGrain, type Grain } from './grain';
import { newId } from './ids';
import { withAutoName, woodsOf } from './naming';
import { run } from './pipeline';
import { PRESETS, basketWeave, catalog, levelOf, type Level } from './presets';
import { BUILTIN_SPECIES, speciesById } from './species';
import type { Allowance, Design, Dimensions, RoughBoard, Species, Stage, Step, Stock, StockUse } from './types';

// Starting a board from the wood on hand: the rough boards a person has, how each is broken down
// into the pieces a recipe mills, and which designs that wood can make.
//
// A design here is found the way the rest of the app finds one, by fitting it to a size
// (`fitToTarget`); what is new is the check that the pieces its cut list asks for can really be
// sawn out of the boards listed (`breakDown`), and the search for the biggest board, and the
// most copies of it, that pass that check.
//
// A rough board thick enough for two or more layers of the strips' thickness is resawn into
// them first (`prepare`), and a design is made a little thinner where that is what lets a board
// be resawn (`thinnedTo`). Resawing and planing to thickness are operations of their own at the
// head of the recipe (`withPrep`).

/** One kind of piece to be sawn from the wood on hand: `count` of them, at the rough size the cut list gives. */
export interface Need {
  species: string;
  count: number;
  thickness: number;
  width: number;
  length: number;
  /** What the pieces are for, as the cut list says it. */
  use: string;
}

/**
 * One group of pieces sawn from one row of the wood on hand. The board (or what is left of one)
 * is cross cut into `lengths` pieces `length` long; `strips` strips `stripWidth` wide are ripped
 * from them in all; and, when `perStrip` is more than one, each strip is laid on its side and
 * ripped again into that many pieces `pieceThickness` thick.
 */
export interface Cut {
  /** Which row of the wood on hand, by its place in the list. */
  board: number;
  length: number;
  lengths: number;
  stripWidth: number;
  strips: number;
  pieceThickness: number;
  perStrip: number;
  /** How many of the pieces wanted these cuts make. */
  made: number;
  use: string;
  /** True when a rip is deeper than the saw cuts, so it is made in two passes, turning the wood over between them. */
  twoPass: boolean;
  /**
   * Set when these come from what was left of a length beside strips already ripped from it:
   * how long that leftover was. The board is not cross cut again for them, though the leftover
   * is cut shorter when the pieces are.
   */
  rest?: number;
}

/** Wood still whole when everything has been sawn: `count` pieces of one size. */
export interface Offcut {
  species: string;
  thickness: number;
  width: number;
  length: number;
  count: number;
}

/**
 * What the wood on hand could not give: `count` pieces short, and why. `none`: no such wood is
 * listed. `few`: there is not enough of it. `short`: no board of it is as long as the pieces.
 * `thin`: no board of it is thick enough for the pieces' cross-section.
 */
export interface Short {
  species: string;
  count: number;
  why: 'none' | 'few' | 'short' | 'thin';
  /** The rough size of the pieces that are short. */
  thickness: number;
  width: number;
  length: number;
}

/**
 * How one row of the wood on hand is resawn before anything is cut from it: each board is stood
 * on edge and sawn into `layers` thinner boards, `thickness` thick as they leave the saw. A board
 * wider than the saw reaches through from both edges is first ripped into `parts` pieces
 * `partWidth` wide, and each of those is resawn.
 */
export interface Prep {
  /** Which row of the wood on hand, by its place in the list. */
  board: number;
  /** How many boards of the row are resawn: all of them as `prepare` gives it, and only those cut into as `breakDown` does. */
  count: number;
  parts: number;
  partWidth: number;
  layers: number;
  thickness: number;
  /** True when the resaw is deeper than the saw cuts, so it is made from both edges. */
  twoPass: boolean;
  /** True when the rip into `parts` is deeper than the saw cuts, so it is made from both faces. */
  ripTwoPass: boolean;
}

/** How the wood on hand is sawn into the pieces wanted; see `breakDown`. */
export interface Breakdown {
  /** True when every piece wanted can be sawn from the wood listed. */
  ok: boolean;
  /** The rows that are resawn into thinner boards first; the cuts are then made from those. */
  preps: Prep[];
  cuts: Cut[];
  short: Short[];
  offcuts: Offcut[];
  /** For each row of the wood on hand, by its place in the list, how many of its boards are cut into: the rest stay whole. */
  used: number[];
}

/** What the saw and the shop allow when rough boards are broken down. */
export interface Shop {
  /** The wood the blade turns to dust at each cut. */
  kerf: number;
  /** The deepest cut the saw makes; see `Defaults.DeepestCut`. */
  deepestCut: number;
}

/** A piece of rough wood not yet sawn up: a whole board, a shortened one, or the strip left beside a rip. */
interface Blank {
  board: number;
  /** Which board of its row it is, or came from. */
  of: number;
  species: string;
  t: number;
  w: number;
  l: number;
  /** True for what is left of a length beside strips already ripped from it. */
  rest?: boolean;
}

/** How pieces of one cross-section come out of a blank: strips ripped across its width, each perhaps ripped again on its side. */
interface Way {
  stripWidth: number;
  pieceThickness: number;
  strips: number;
  perStrip: number;
  twoPass: boolean;
}

/** How many pieces `size` long, or thick, fit in `room`, with a saw kerf between each. */
export const fits = (room: number, size: number, kerf: number): number => Math.max(0, Math.floor((room + kerf + 1e-9) / (size + kerf)));

/**
 * The best way to saw pieces `a` by `b` in cross-section out of a blank, or null when it cannot
 * be done. The blank is ripped into strips `a` wide, which takes a cut as deep as the blank is
 * thick; a strip thick enough for two or more pieces is laid on its side and ripped into pieces
 * `b` thick, which takes a cut as deep as the strip is wide. A cut deeper than the saw makes is
 * made in two passes, and one more than twice as deep cannot be made. Both ways round are tried
 * and the one that gives more pieces is kept.
 */
function wayOf(blank: Blank, a: number, b: number, shop: Shop): Way | null {
  const ways = [[a, b], [b, a]].map(([stripWidth, pieceThickness]): Way | null => {
    if (pieceThickness > blank.t + 1e-9 || blank.t > 2 * shop.deepestCut + 1e-9) return null;
    const strips = fits(blank.w, stripWidth, shop.kerf);
    if (!strips) return null;
    // Ripping a strip again on its side is only possible when the saw reaches through it.
    const again = stripWidth <= 2 * shop.deepestCut + 1e-9 ? fits(blank.t, pieceThickness, shop.kerf) : 1;
    const perStrip = Math.max(1, again);
    return { stripWidth, pieceThickness, strips, perStrip, twoPass: blank.t > shop.deepestCut + 1e-9 || (perStrip > 1 && stripWidth > shop.deepestCut + 1e-9) };
  }).filter((w): w is Way => !!w);
  if (!ways.length) return null;
  return ways.reduce((best, w) => (w.strips * w.perStrip > best.strips * best.perStrip ? w : best));
}

/**
 * Which rows of the wood on hand are resawn, and how, for strips to be milled `height` thick: a
 * row is resawn when it is thick enough for two or more layers of that thickness and its milling
 * allowance, with a kerf between them, and it is sawn into as many as it holds. A board wider
 * than twice the deepest cut is ripped into the fewest equal pieces the saw can reach through.
 * Rows left out, and wood too thick to rip at all, are not resawn.
 */
export function prepare(boards: RoughBoard[], height: number, shop: Shop, allowance: Allowance = DEFAULT_ALLOWANCE): Prep[] {
  const need = height + (height < THIN ? 0 : allowance.thickness);
  const preps: Prep[] = [];
  if (!(height > 0)) return preps;
  boards.forEach((b, board) => {
    const t = Math.min(b.thickness, b.width), w = Math.max(b.thickness, b.width);
    if (b.use === 'out' || !(b.count > 0) || t > 2 * shop.deepestCut + 1e-9) return;
    const layers = fits(t, need, shop.kerf);
    if (layers < 2) return;
    const reach = 2 * shop.deepestCut;
    const parts = w <= reach + 1e-9 ? 1 : Math.ceil((w + shop.kerf - 1e-9) / (reach + shop.kerf));
    // Sizes a fence can be set to: a sixteenth under what the wood would give exactly, where that is still enough.
    const partWidth = parts > 1 ? sixteenths((w - (parts - 1) * shop.kerf) / parts) : w;
    const exact = (t - (layers - 1) * shop.kerf) / layers;
    preps.push({
      board, count: Math.floor(b.count), parts, partWidth, layers, thickness: sixteenths(exact) >= need - 1e-9 ? sixteenths(exact) : exact,
      twoPass: partWidth > shop.deepestCut + 1e-9, ripTwoPass: parts > 1 && t > shop.deepestCut + 1e-9,
    });
  });
  return preps;
}

/**
 * Saw the pieces wanted out of the wood on hand, and say how: which board each kind of piece
 * comes from, the cuts that make it, what could not be made, and what is left whole.
 *
 * It is a plan a person could follow with a saw, not the best possible packing. Long pieces are
 * placed first. Each kind goes to the wood that wastes least of its cross-section, with wood
 * already cut into before a fresh board. A board is cross cut to the pieces' length, and each
 * length is ripped into strips; the part of a length not needed is kept as a blank for smaller
 * pieces. Every cut costs a kerf. Boards marked as left out are not touched. A row with a
 * `Prep` is cut from the thinner boards it is resawn into, not from the board as listed; only
 * the boards of the row that are cut into are resawn (the `Prep` that comes back says how many),
 * and the rest are left whole, as they were listed.
 */
export function breakDown(boards: RoughBoard[], needs: Need[], shop: Shop, preps: Prep[] = []): Breakdown {
  const blanks: Blank[] = [];
  boards.forEach((b, board) => {
    if (b.use === 'out') return;
    const prep = preps.find((p) => p.board === board);
    const sides = prep ? [prep.thickness, prep.partWidth] : [b.thickness, b.width];
    const each = prep ? prep.parts * prep.layers : 1;
    for (let i = 0; i < Math.max(0, Math.floor(b.count)) * each; i++) blanks.push({ board, of: Math.floor(i / each), species: b.species, t: Math.min(...sides), w: Math.max(...sides), l: b.length });
  });
  /** The boards cut into, as row and place in the row. */
  const touched = new Set<string>();
  const whole = blanks.map((b) => ({ ...b }));
  const cuts: Cut[] = [], short: Short[] = [];
  const order = [...needs].filter((n) => n.count > 0).sort((p, q) => q.length - p.length || q.thickness * q.width - p.thickness * p.width);
  for (const need of order) {
    let left = need.count;
    while (left > 0) {
      // The blank that wastes least of its cross-section on these pieces; of equals, the smallest, so offcuts are used before fresh boards.
      let pick: { blank: Blank; way: Way; waste: number } | null = null;
      for (const blank of blanks) {
        if (blank.species !== need.species || blank.l + 1e-9 < need.length) continue;
        const way = wayOf(blank, need.thickness, need.width, shop);
        if (!way) continue;
        const waste = 1 - (way.strips * way.perStrip * need.thickness * need.width) / (blank.t * blank.w);
        if (!pick || waste < pick.waste - 1e-9 || (Math.abs(waste - pick.waste) < 1e-9 && blank.t * blank.w * blank.l < pick.blank.t * pick.blank.w * pick.blank.l)) pick = { blank, way, waste };
      }
      if (!pick) break;
      const { blank, way } = pick;
      const before = blank.l;
      const perLength = way.strips * way.perStrip;
      const lengths = Math.min(fits(blank.l, need.length, shop.kerf), Math.ceil(left / perLength));
      const made = Math.min(left, lengths * perLength);
      // The last length may not be needed whole: what is beside the strips ripped from it stays a blank.
      const lastMade = made - (lengths - 1) * perLength;
      const lastStrips = Math.ceil(lastMade / way.perStrip);
      const beside = blank.w - lastStrips * (way.stripWidth + shop.kerf);
      if (beside > 0.5) blanks.push({ board: blank.board, of: blank.of, species: blank.species, t: blank.t, w: beside, l: need.length, rest: true });
      touched.add(`${blank.board}:${blank.of}`);
      blank.l -= lengths * (need.length + shop.kerf);
      cuts.push({
        board: blank.board, length: need.length, lengths, stripWidth: way.stripWidth, strips: (lengths - 1) * way.strips + lastStrips,
        pieceThickness: way.pieceThickness, perStrip: way.perStrip, made, use: need.use, twoPass: way.twoPass, ...(blank.rest ? { rest: before } : {}),
      });
      left -= made;
    }
    if (left > 0) {
      const mine = whole.filter((b) => b.species === need.species);
      const ever = mine.some((b) => b.l + 1e-9 >= need.length && wayOf(b, need.thickness, need.width, shop));
      const why = !mine.length ? 'none' : ever ? 'few' : mine.every((b) => b.l + 1e-9 < need.length) ? 'short' : 'thin';
      short.push({ species: need.species, count: left, why, thickness: need.thickness, width: need.width, length: need.length });
    }
  }
  // What is worth keeping: a piece at least 2 inches long and half an inch wide.
  const offcuts: Offcut[] = [];
  /** Count one more piece left over of this size. */
  const keep = (species: string, t: number, w: number, l: number) => {
    if (l < 2 || w < 0.5) return;
    const same = offcuts.find((o) => o.species === species && Math.abs(o.thickness - t) < 1e-6 && Math.abs(o.width - w) < 1e-6 && Math.abs(o.length - l) < 1e-6);
    if (same) same.count++;
    else offcuts.push({ species, thickness: t, width: w, length: l, count: 1 });
  };
  const resawn = new Set(preps.map((p) => p.board));
  // A board of a resawn row that nothing was cut from is not resawn: it is left as it was listed.
  const untouched = new Set<string>();
  for (const b of blanks) {
    const key = `${b.board}:${b.of}`;
    if (!resawn.has(b.board) || touched.has(key)) keep(b.species, b.t, b.w, b.l);
    else if (!untouched.has(key)) {
      untouched.add(key);
      const row = boards[b.board];
      keep(row.species, Math.min(row.thickness, row.width), Math.max(row.thickness, row.width), row.length);
    }
  }
  offcuts.sort((p, q) => q.thickness * q.width * q.length - p.thickness * p.width * p.length);
  const used = preps
    .map((p) => ({ ...p, count: [...touched].filter((key) => key.startsWith(`${p.board}:`)).length }))
    .filter((p) => p.count > 0);
  /** How many boards of a row are cut into. */
  const cutInto = (row: number) => [...touched].filter((key) => key.startsWith(`${row}:`)).length;
  return { ok: short.length === 0, preps: used, cuts, short, offcuts, used: boards.map((_, row) => cutInto(row)) };
}

/**
 * The break-down with thick boards resawn first when that works, and from the boards as they
 * are when it does not: a piece thicker than a resawn layer (a border's, a second panel's) can
 * only come from the board whole. `height` is the thickness the first panel's strips are milled to.
 */
export function sawn(boards: RoughBoard[], needs: Need[], shop: Shop, height: number, allowance: Allowance = DEFAULT_ALLOWANCE): Breakdown {
  const preps = prepare(boards, height, shop, allowance);
  if (preps.length) {
    const resawn = breakDown(boards, needs, shop, preps);
    if (resawn.ok) return resawn;
  }
  return breakDown(boards, needs, shop);
}

const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** A count in words up to twelve, and in figures after that. */
export const counted = (n: number): string => COUNT[n] ?? String(n);
/** A count and its noun, in the singular for one: "one board", "two boards". */
export const some = (n: number, noun: string): string => `${counted(n)} ${noun}${n === 1 ? '' : 's'}`;

/** A rough board as a person names it: thickness × width × length and its wood. */
export function boardName(b: Pick<RoughBoard, 'species' | 'thickness' | 'width' | 'length'>, names: (id: string) => string): string {
  return `${inches(Math.min(b.thickness, b.width))} × ${inches(Math.max(b.thickness, b.width))} × ${inches(b.length)} ${names(b.species).toLowerCase()}`;
}

/** Said of a cut deeper than the saw makes. */
const TWO_PASSES = ', in two passes, turning the wood over between them';

/**
 * Which boards of a row an operation is done to, `n` of them: "the board", "each board", "two
 * of the boards"; with `name`, the board by its size and wood: "the 3 1/8 x 14 x 20 hard maple",
 * "each of the four boards of ...", "one of the four boards of ...".
 */
function ofRow(board: RoughBoard, n: number, name?: string): string {
  const all = Math.floor(board.count);
  if (all <= 1) return name ? `the ${name}` : 'the board';
  const row = name ? `the ${counted(all)} boards of ${name}` : 'the boards';
  if (n >= all) return name ? `each of ${row}` : 'each board';
  return `${counted(n)} of ${row}`;
}

/**
 * Resawing one row of the wood on hand, a sentence for each operation: the rip that brings a
 * wide board to widths the saw can reach through on edge (empty when it is not needed), and the
 * resaw. Each says when its cut is deeper than the saw makes. With `names` the board is named by
 * its size and wood, for a sentence that stands among other boards'; without, it is "the board".
 */
function prepText(p: Prep, board: RoughBoard, names?: (id: string) => string): { rip: string; resaw: string } {
  const which = ofRow(board, p.count, names && boardName(board, names));
  const piece = names ? `each ${inches(p.partWidth)} piece of ${names(board.species).toLowerCase()}` : 'each piece';
  const rip = p.parts > 1
    ? `Rip ${which} into ${some(p.parts, 'piece')} ${inches(p.partWidth)} wide, so the saw reaches through each one on edge.${p.ripTwoPass ? ' The wood is thicker than the saw cuts, so make each of these rips in two passes, turning it over between them.' : ''}`
    : '';
  return { rip, resaw: `Resaw ${p.parts > 1 ? piece : which} on edge into ${some(p.layers, 'board')} ${inches(p.thickness)} thick${p.twoPass ? TWO_PASSES : ''}.` };
}

/** What becomes of one row of the wood on hand that is resawn, as a sentence for the card that offers a board. */
export function resawnText(p: Prep, board: RoughBoard, names: (id: string) => string): string {
  const which = ofRow(board, p.count, boardName(board, names));
  const are = Math.floor(board.count) > 1 && p.count > 1 && p.count < Math.floor(board.count) ? 'are' : 'is';
  const into = `resawn into ${some(p.layers, 'board')} ${inches(p.thickness)} thick`;
  const text = p.parts > 1 ? `${which} ${are} ripped into ${some(p.parts, 'piece')}, and each piece is ${into}` : `${which} ${are} ${into}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** What breaking one row of the wood on hand down comes to: the board, and one sentence for each operation. */
export interface BoardPlan {
  board: string;
  steps: string[];
}

/**
 * The break-down written for the bench: for each row of the wood on hand that is cut into, one
 * sentence per operation. First, for a row that is resawn, the rip that brings a wide board to
 * widths the saw can reach through, and the resaw. Then the cross cuts that bring it to length, then for each kind of
 * piece the rip that makes its strips and, where a strip is ripped again on its side, that rip
 * as a sentence of its own. Cuts that are the same but for the length they come from are said
 * once, for all those lengths together. Sizes are rough sizes: the recipe's first step mills them.
 */
export function breakdownSteps(b: Breakdown, boards: RoughBoard[], names: (id: string) => string): BoardPlan[] {
  return boards.map((board, at): BoardPlan | null => {
    const mine: Cut[] = [];
    for (const c of b.cuts) {
      if (c.board !== at) continue;
      const same = mine.find((m) => m.rest === undefined && c.rest === undefined && m.length === c.length && m.stripWidth === c.stripWidth
        && m.pieceThickness === c.pieceThickness && m.perStrip === c.perStrip && m.twoPass === c.twoPass && m.use === c.use);
      if (same) Object.assign(same, { lengths: same.lengths + c.lengths, strips: same.strips + c.strips, made: same.made + c.made });
      else mine.push({ ...c });
    }
    if (!mine.length) return null;
    const lengths = new Map<number, number>();
    for (const c of mine) if (c.rest === undefined) lengths.set(c.length, (lengths.get(c.length) ?? 0) + c.lengths);
    const cross = [...lengths].sort((p, q) => q[0] - p[0]).map(([length, n]) => `${some(n, 'length')} of ${inches(length)}`);
    const prep = b.preps.find((p) => p.board === at);
    const said = prep && prepText(prep, board);
    const steps = said ? [said.rip, said.resaw].filter(Boolean) : [];
    if (cross.length) steps.push(`Cross cut ${prep ? 'the resawn boards' : board.count > 1 ? 'the boards' : 'the board'} into ${cross.join(', and ')}.`);
    for (const c of mine) {
      const passes = c.twoPass ? TWO_PASSES : '';
      let from = `${some(c.lengths, 'length')} of ${inches(c.length)}`;
      if (c.rest !== undefined) {
        from = `what is left of a ${inches(c.rest)} length`;
        // A leftover longer than the pieces is cut to their length first, which is an operation of its own.
        if (c.rest > c.length + 1e-9) {
          steps.push(`Cross cut what is left of a ${inches(c.rest)} length into ${some(c.lengths, 'length')} of ${inches(c.length)}.`);
          from = `${c.lengths === 1 ? 'that length' : `those ${counted(c.lengths)} lengths`}`;
        }
      }
      if (c.perStrip > 1) {
        steps.push(`From ${from}, rip ${some(c.strips, 'strip')} ${inches(c.stripWidth)} wide${passes}.`);
        steps.push(`Lay each of those ${inches(c.stripWidth)} strips on its side and rip it into ${some(c.perStrip, 'piece')} ${inches(c.pieceThickness)} thick: ${c.strips * c.perStrip > c.made ? `${counted(c.strips * c.perStrip)} in all, of which ${c.made === 1 ? 'one is' : `${counted(c.made)} are`}` : `${some(c.made, 'piece')}`} for "${c.use}".`);
      } else {
        steps.push(`From ${from}, rip ${some(c.strips, 'strip')} ${inches(c.stripWidth)} wide${passes}: ${some(c.made, 'piece')} for "${c.use}".`);
      }
    }
    return { board: `${board.count > 1 ? `${some(board.count, 'board')}, each ` : ''}${boardName(board, names)}`, steps };
  }).filter((p): p is BoardPlan => !!p);
}

/** Why the wood on hand cannot make a board, as a sentence: the first thing it is short of. */
export function shortText(s: Short, names: (id: string) => string): string {
  const wood = names(s.species).toLowerCase();
  if (s.why === 'none') return `It needs ${wood}, and none is listed.`;
  if (s.why === 'few') return `There is not enough ${wood}.`;
  if (s.why === 'short') return `The ${wood} is too short: it needs pieces ${inches(s.length)} long before milling.`;
  return `The ${wood} is too thin: it needs pieces ${inches(s.thickness)} × ${inches(s.width)} before milling.`;
}

/** What is left whole, in words: the biggest three pieces by name, and how many smaller ones. */
export function leftoverText(b: Breakdown, names: (id: string) => string): string {
  if (!b.offcuts.length) return 'Nothing worth keeping is left over.';
  const shown = b.offcuts.slice(0, 3).map((o) => `${some(o.count, 'piece')} ${boardName(o, names)}`);
  const more = b.offcuts.slice(3).reduce((n, o) => n + o.count, 0);
  return `Left over: ${shown.join('; ')}${more ? `; and ${some(more, 'smaller piece')}` : ''}.`;
}

/** One wood of the wood on hand: all the rough boards of it together. */
export interface Wood {
  species: string;
  /** Cubic inches of it, rough. */
  volume: number;
  use: StockUse;
}

/**
 * The woods on hand, in the order a design's woods are given them: one marked as the main wood
 * first, then the rest with the most plentiful first, and one marked as an accent last. Boards
 * marked as left out are not counted. Two rows of the same wood are one wood.
 */
export function woodsOnHand(boards: RoughBoard[]): Wood[] {
  const woods: Wood[] = [];
  for (const b of boards) {
    if (b.use === 'out' || !(b.count > 0)) continue;
    const volume = b.count * b.thickness * b.width * b.length;
    const same = woods.find((w) => w.species === b.species);
    if (same) {
      same.volume += volume;
      if (same.use === 'auto' && b.use) same.use = b.use;
    } else woods.push({ species: b.species, volume, use: b.use ?? 'auto' });
  }
  const rank = (w: Wood) => (w.use === 'main' ? 0 : w.use === 'accent' ? 2 : 1);
  return woods.sort((p, q) => rank(p) - rank(q) || q.volume - p.volume);
}

/** How light a wood's colour is, from 0 (black) to 1 (white). */
function lightness(color: string): number {
  const v = /^#?([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!v) return 0.5;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Whether two woods are different enough in colour for a pattern made of the two to show. */
export function contrasts(a: string, b: string, species: Species[] = BUILTIN_SPECIES): boolean {
  return Math.abs(lightness(speciesById(species, a).color) - lightness(speciesById(species, b).color)) >= 0.15;
}

/** What the person starting from the wood on hand is asked, beside the wood itself. */
export interface StockAsk {
  /** Which grain is on top. */
  grain: Grain;
  /** How thick the finished board is to be. */
  thickness: number;
  /** The biggest board wanted, or null for as big as the wood allows. */
  largest: { length: number; width: number } | null;
  /** The thinnest single piece that may be asked for; it becomes the board's Thinnest strip. */
  minStrip: number;
  /** The deepest cut the saw makes. */
  deepestCut: number;
  /** How the board that was open writes its sizes and how wide its saw cuts; the board started keeps them. Absent for the usual. */
  dimensions?: Dimensions;
}

/** What starting from the wood on hand begins with, before anything is typed. */
export const DEFAULT_ASK: StockAsk = { grain: 'end', thickness: 1.5, largest: null, minStrip: Defaults.ThinnestStrip, deepestCut: Defaults.DeepestCut };

/** The board sizes tried, smallest first: length and width. The biggest one the wood can make is the one offered. */
const LADDER: [number, number][] = [[8, 6], [10, 8], [12, 9], [14, 10], [16, 12], [18, 12], [20, 14], [20, 16], [24, 16], [24, 18]];
/** The most boards of one design that are counted from one pile of wood. */
const MOST_COPIES = 12;

/** The sizes to try for an ask, smallest first: the usual ones no bigger than the largest wanted, and that one itself. */
function sizesFor(ask: StockAsk): [number, number][] {
  if (!ask.largest) return LADDER;
  const { length, width } = ask.largest;
  const within = LADDER.filter(([l, w]) => l <= length + 1e-9 && w <= width + 1e-9);
  return within.some(([l, w]) => l === length && w === width) ? within : [...within, [length, width]];
}

/** Every wood named anywhere in a design changed by `to`: strips, accent strips, glued-on faces, borders and their lines. */
function withWoods<T>(value: T, to: (id: string) => string): T {
  if (Array.isArray(value)) return value.map((v) => withWoods(v, to)) as unknown as T;
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = (k === 'species' || k === 'lineSpecies') && typeof v === 'string' ? to(v) : withWoods(v, to);
  return out as T;
}

/**
 * Every piece of a contrasting wood in a design made at least `min` thick: a thin strip, an
 * accent strip put between slices, a face glued onto a plank, the line inside a border. Only
 * pieces that name their wood are touched, so the panel's own thickness is left alone.
 */
function atLeast<T>(value: T, min: number): T {
  if (Array.isArray(value)) return value.map((v) => atLeast(v, min)) as unknown as T;
  if (!value || typeof value !== 'object') return value;
  const o = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = atLeast(v, min);
  if (typeof o.species === 'string') {
    for (const k of ['width', 'thickness']) if (typeof o[k] === 'number' && (o[k] as number) < min) out[k] = min;
  }
  if (o.type === 'frame' && typeof o.line === 'number' && o.line > 0 && o.line < min) out.line = min;
  return out as T;
}

/** The widest strip, `height` tall in the panel, that rough boards of one wood can give once milled: laid flat when they are thick enough, turned on edge when not. */
function widestStrip(boards: RoughBoard[], species: string, height: number, allowance: Allowance, shop: Shop): number {
  let widest = 0;
  for (const b of boards) {
    if (b.species !== species || b.use === 'out') continue;
    const t = Math.min(b.thickness, b.width), w = Math.max(b.thickness, b.width);
    if (t > 2 * shop.deepestCut + 1e-9) continue;
    if (height + allowance.thickness <= t + 1e-9) widest = Math.max(widest, w - allowance.width);
    else if (height + allowance.thickness <= w + 1e-9) widest = Math.max(widest, t - allowance.width);
  }
  return widest;
}

/**
 * A design with its main strips no wider than its wood can give. A starter's strips are 1 to 2
 * inches wide and stand as tall as the panel is thick, which is more than ordinary 1 inch
 * lumber holds either way up. Where any main strip is wider than its wood allows at the
 * thickness its first step now gives the strips (the starter's own before the board is fitted,
 * the board's and its flattening after, on one whose slices lie flat), every main strip is brought down to the widest that all the woods can give, so
 * that strips which were equal stay equal; on a panel whose strips were about square in section
 * (the blocks of an end-grain board) the panel is made that thick too, so they stay square.
 * Thin lines, spacers and 3D boards are left as they are, and so is a board that does not hold a
 * target size (the chess board, the double border): its sizes are its pattern.
 */
function narrowed(design: Design, boards: RoughBoard[], allowance: Allowance, shop: Shop): Design {
  const layup = layupOf(design);
  if (layup.blocks || design.autoFit === false) return design;
  const main = layup.strips.filter((s) => !s.spacer && s.width >= Defaults.RipThinBelow);
  if (!main.length) return design;
  const most = Math.min(...main.map((s) => sixteenths(widestStrip(boards, s.species, layup.thickness, allowance, shop))));
  if (!(most >= Defaults.RipThinBelow) || main.every((s) => s.width <= most + 1e-9)) return design;
  const square = main.every((s) => Math.abs(s.width - layup.thickness) < 0.26);
  return withLayup(design, {
    strips: layup.strips.map((s) => (main.includes(s) ? { ...s, width: Math.min(s.width, most) } : s)),
    ...(square ? { thickness: most } : {}),
  });
}

/** A size brought down to a whole number of sixteenths. */
const sixteenths = (v: number) => Math.floor(v * 16 + 1e-6) / 16;

/**
 * How thick, once milled, the rough boards of one wood can make strips wanted `height` thick,
 * or null when no board of that wood comes near it (its strips are then cut on edge). A board
 * is taken to be sawn into as many layers as come within `Defaults.ResawGive` of the thickness
 * wanted: a 3 1/8 inch plank wanted for 1 1/2 inch strips is resawn down the middle into two
 * boards that plane to 1 3/8, which is twice the wood for 1/8 inch of thickness. The best board
 * of the wood decides.
 */
function gives(boards: RoughBoard[], species: string, height: number, allowance: Allowance, shop: Shop): number | null {
  const need = height + allowance.thickness;
  let best: number | null = null;
  for (const b of boards) {
    const t = Math.min(b.thickness, b.width);
    if (b.species !== species || b.use === 'out' || !(b.count > 0) || t > 2 * shop.deepestCut + 1e-9) continue;
    const layers = fits(t, need - Defaults.ResawGive, shop.kerf);
    if (!layers) continue;
    const milled = Math.min(height, sixteenths((t - (layers - 1) * shop.kerf) / layers - allowance.thickness));
    if (best === null || milled > best) best = milled;
  }
  return best;
}

/**
 * How thick the first panel's strips of a design can be milled from the wood on hand, when
 * that is less than the design asks: the least that any wood of its main strips gives (`gives`).
 * Null when the wood gives what is asked, and for a 3D board and a board that does not hold a
 * target size, whose sizes are their pattern.
 */
function thinnedTo(design: Design, boards: RoughBoard[], allowance: Allowance, shop: Shop): number | null {
  const layup = layupOf(design);
  if (layup.blocks || design.autoFit === false) return null;
  const main = layup.strips.filter((s) => !s.spacer && s.width >= Defaults.RipThinBelow);
  const got = main.map((s) => gives(boards, s.species, layup.thickness, allowance, shop)).filter((v): v is number => v !== null);
  if (!got.length) return null;
  const least = Math.min(...got);
  return least >= Defaults.RipThinBelow && least < layup.thickness - 1e-9 ? least : null;
}

/** A step as it is written here, before it has an id. Written out per member: Omit on the union itself would keep only the shared fields. */
type StepInit = Step extends infer S ? (S extends { id: string } ? Omit<S, 'id'> : never) : never;
/** A design's steps, each with an id of its own. */
const stepsOf = (...list: StepInit[]): Step[] => list.map((s) => ({ ...s, id: newId() }) as Step);

/**
 * A striped board made for the wood on hand, for when no other pattern suits it: wide and
 * narrow strips of the main wood with a strip of the second wood between each, the same from
 * both edges. Each strip is as wide as its wood can give at the panel's thickness, up to 1 1/2
 * inches for the wide ones and 3/4 inch for the rest, so thin stock turned on edge makes the
 * narrow stripes. With a third wood, that takes the place of the narrow main strips. Returns
 * the reason instead when the wood cannot make it. It is built as an edge-grain board; the
 * caller turns it to end grain.
 */
function stripes(woods: Wood[], boards: RoughBoard[], target: Design['target'], ask: StockAsk, allowance: Allowance, shop: Shop, species: Species[]): Design | string {
  if (woods.length < 2) return 'Stripes need two woods.';
  // How tall a strip stands in the first panel: the board's thickness and its flattening on an
  // edge-grain board, the length of a block along the board on an end-grain one.
  const height = ask.grain === 'end' ? 1.5 : target.thickness + 0.125;
  const [main, second, third] = woods.map((w) => w.species);
  const give = (id: string, most: number) => Math.min(most, sixteenths(widestStrip(boards, id, height, allowance, shop)));
  const wide = give(main, 1.5), accent = give(second, 0.75), between = third ? give(third, 0.75) : Math.min(wide, 0.75);
  for (const [id, w] of [[main, wide], [second, accent], [third ?? main, between]] as [string, number][]) {
    if (w < Math.max(ask.minStrip, 0.25) - 1e-9) return `The ${speciesById(species, id).name.toLowerCase()} is too thin to give a strip for a board this thick.`;
  }
  const strip = (species: string, width: number) => ({ id: newId(), species, width });
  return makeDesign({
    name: 'Stripes', style: 'stripes', autoName: true, target,
    layup: {
      length: target.length + 0.5, thickness: height, repeat: 3, closeWithFirst: true,
      strips: [strip(main, wide), strip(second, accent), strip(third ?? main, between), strip(second, accent)],
    },
    steps: stepsOf(
      { type: 'trim', auto: false, x0: 0.25, x1: 0.25, z0: 0, z1: 0 },
      { type: 'flatten', top: 0.0625, bottom: 0.0625 },
    ),
    customSpecies: [],
  });
}

/** The key of the striped board made for the wood on hand. */
export const STOCK_STRIPES = 'stock-stripes';
/**
 * The design for one choice at one size, in the woods on hand, or the reason it cannot be had.
 * The design's own woods, most used first, are given the woods on hand in their order
 * (`woodsOnHand`). Its thin lines are made no thinner than the minimum asked for, and its strips
 * no wider than the wood gives (`narrowed`). It is turned to the grain asked for and fitted to
 * the size, as any board is when it is opened; on a board whose slices lie flat the fit makes the
 * strips as thick as the board, so they are narrowed again for that and it is fitted again. It
 * keeps the way of writing sizes of the board that was open (`StockAsk.dimensions`), and
 * carries every wood on hand that is not one of the app's own (`species`) as a custom wood, so
 * the design names them wherever it is opened. Where its wood
 * comes a little thin for its strips (`thinnedTo`) the strips are made that thick: on a board
 * whose slices lie flat that makes the board itself thinner than asked, and on one stood on end
 * it makes the blocks shorter along the board and leaves its thickness alone. `again` is false
 * on the second pass that does this.
 */
function designFor(key: string, target: Design['target'], woods: Wood[], boards: RoughBoard[], ask: StockAsk, shop: Shop, allowance: Allowance, species: Species[], again = true): Design | string {
  let base: Design | string | undefined;
  if (key === STOCK_STRIPES) base = stripes(woods, boards, target, ask, allowance, shop, species);
  // The basket weave's lines are in three places that must agree, so it is made with them, not changed after.
  else if (key === 'basket-weave' && ask.minStrip > Defaults.ThinnestStrip) base = { ...basketWeave({ line: ask.minStrip }), style: 'basket weave', autoName: true };
  else if (key === 'double' && ask.minStrip > Defaults.ThinnestStrip) return 'Its lines cannot be made that thick yet.';
  else base = PRESETS.find((p) => p.key === key)?.make() ?? catalog(target).find((o) => o.key === key)?.make();
  if (!base) return 'No such design.';
  if (typeof base === 'string') return base;
  const own = woodsOf(base);
  if (own.length > woods.length) return `It needs ${some(own.length, 'wood')}; ${woods.length === 1 ? 'only one is' : `${counted(woods.length)} are`} listed.`;
  for (let i = 1; i < own.length; i++) {
    if (!contrasts(woods[0].species, woods[i].species, species)) return `The ${speciesById(species, woods[0].species).name.toLowerCase()} and the ${speciesById(species, woods[i].species).name.toLowerCase()} are too alike for the pattern to show.`;
  }
  // The striped board is already made of strips its wood can give.
  const suited = key === STOCK_STRIPES ? base : narrowed(atLeast(withWoods(base, (id) => (own.includes(id) ? woods[own.indexOf(id)].species : id)), ask.minStrip), boards, allowance, shop);
  const set: Design = {
    ...suited, target, allowance,
    dimensions: { ...DEFAULT_DIMENSIONS, ...ask.dimensions, minWidth: ask.minStrip, kerf: shop.kerf },
    customSpecies: species.filter((sp) => !BUILTIN_SPECIES.some((b) => b.id === sp.id) && woods.some((w) => w.species === sp.id)),
  };
  const turned = withGrain(set, ask.grain);
  if (!turned) return `It cannot be made with ${ask.grain === 'end' ? 'end' : 'edge'} grain on top.`;
  /** A design fitted to its size, unless its sizes are its pattern. */
  const fit = (d: Design) => (d.autoFit === false ? d : fitThickness(fitToTarget(d)));
  let fitted = fit(turned);
  if (key !== STOCK_STRIPES && woodSetsThickness(fitted)) {
    const plain = unfitted(fitted), slim = narrowed(plain, boards, allowance, shop);
    if (slim !== plain) fitted = fit(slim);
  }
  const thin = again ? thinnedTo(fitted, boards, allowance, shop) : null;
  if (thin !== null) {
    if (grainOf(fitted) === 'end') fitted = fit(withLayup(unfitted(fitted), { thickness: thin }));
    else {
      const less = designFor(key, { ...target, thickness: target.thickness - (layupOf(fitted).thickness - thin) }, woods, boards, ask, shop, allowance, species, false);
      if (typeof less !== 'string') return less;
    }
  }
  return withAutoName(fitted, species);
}

/** A choice worked out: the board the wood on hand makes of one design, or why it makes none. */
export interface StockResult {
  /** Absent when the wood cannot make this design; `reason` then says why. */
  design?: Design;
  /** The design's last stage, for its picture and its size. */
  final?: Stage;
  reason?: string;
  /** How many such boards the wood makes. */
  copies: number;
  /** How the wood is sawn for that many boards. */
  breakdown?: Breakdown;
  /** A sentence for each rough board that is resawn into thinner ones first. */
  resawn: string[];
  /** What is left over, in a sentence. */
  leftover: string;
  /** A sentence for each wood on hand the design does not use. */
  unused: string[];
}

/** One design offered from the wood on hand. Working it out takes a moment, so it is done when `make` is called. */
export interface StockChoice {
  key: string;
  label: string;
  blurb: string;
  level: Level;
  make: () => StockResult;
}

/** The pieces a design's cut list asks for, as wood to be sawn: rough sizes, for `copies` boards. Spacer strips, which any scrap will do for, are left out; other pieces of the same wood are not. */
export function needsOf(design: Design, stages: Stage[], copies = 1): Need[] {
  return buildCutList(stages, design).lines
    .filter((l) => !l.spacer)
    .map((l) => ({ species: l.species, count: l.count * copies, thickness: l.rough.thickness, width: l.rough.width, length: l.rough.length, use: l.use }));
}

/** The saw a design is cut with: its kerf, and the deepest cut its wood on hand was listed with. */
export function shopOf(design: Pick<Design, 'dimensions' | 'stock'>): Shop {
  return { kerf: design.dimensions?.kerf ?? Defaults.SawKerf, deepestCut: design.stock?.deepestCut ?? Defaults.DeepestCut };
}

/**
 * How an open board's wood on hand is sawn into what its recipe now asks for, or null for a
 * board that was not started from wood on hand. It is worked out afresh from the board as it
 * stands, so a change that needs more wood than there is shows as pieces short.
 */
export function breakdownOf(design: Design, stages: Stage[]): Breakdown | null {
  if (!design.stock || stages.some((s) => s.error)) return null;
  return sawn(design.stock.boards, needsOf(design, stages, Math.max(1, Math.floor(design.stock.copies) || 1)), shopOf(design), heightOf(stages), design.allowance);
}

/** How thick the first panel's strips are milled: the thickest piece the first step of a recipe asks for. */
export function heightOf(stages: Stage[]): number {
  return Math.max(0, ...(stages.find((s) => s.stock?.length)?.stock ?? []).map((l) => l.thickness));
}

/** The names of the operations that bring the wood on hand to thickness, at the head of a recipe. */
export const PREP_TITLES = { rip: 'Rip the wood to resaw it', resaw: 'Resaw the wood', plane: 'Plane the wood to thickness' };

/**
 * A recipe's stages with the operations that bring its wood on hand to thickness put first: the
 * rip that makes a wide board narrow enough to resaw, the resaw, and planing to the thickness
 * the strips are milled at. Each is a stage of its own, with the boards as they then lie on the
 * bench, and belongs to the recipe's first step. A row, resawn or not, is planed here only when
 * every piece cut from it lies flat in the board at that thickness: a board turned on edge for
 * narrow strips, or one whose strips are ripped again into thin lines, is thicknessed as those
 * are milled, and planing it here would take away wood they need. Only the boards of a row that
 * are cut into are resawn. The stages come back as they were for a board not started from wood
 * on hand, and for one whose wood needs none of this.
 */
export function withPrep(design: Design, stages: Stage[], breakdown: Breakdown | null, names: (id: string) => string): Stage[] {
  const boards = design.stock?.boards;
  if (!boards || !breakdown?.ok) return stages;
  const height = heightOf(stages);
  const rough = height + (height < THIN ? 0 : (design.allowance ?? DEFAULT_ALLOWANCE).thickness);
  /** One row's boards as they lie at each of the three operations, and the sentence for each. */
  const rows = boards.map((b, at) => {
    const mine = breakdown.cuts.filter((c) => c.board === at);
    const prep = breakdown.preps.find((p) => p.board === at);
    const t = Math.min(b.thickness, b.width), w = Math.max(b.thickness, b.width);
    const flat = mine.length > 0 && (prep ? prep.thickness : t) > height + 1e-9 && mine.every((c) => c.perStrip === 1 && Math.abs(c.pieceThickness - rough) < 1e-6);
    if (!mine.length || !(prep || flat)) return null;
    // Only the boards that are cut into are planed and drawn: the rest of the row stays on the rack.
    const name = boardName(b, names), all = Math.max(1, Math.min(Math.floor(b.count), breakdown.used[at] ?? Math.floor(b.count)));
    const said = prep ? prepText(prep, b, names) : { rip: '', resaw: '' };
    const made = prep ? prep.count * prep.parts * prep.layers : all;
    const plane = !flat ? ''
      : prep ? `Plane the ${some(made, `resawn ${names(b.species).toLowerCase()} board`).replace(/^one /, '')} flat on both faces, to ${inches(height)} thick.`
        : `Plane ${Math.floor(b.count) > all ? `${counted(all)} of the` : all > 1 ? `the ${counted(all)} boards of` : 'the'} ${name} to ${inches(height)} thick.`;
    return { b, prep, t, w, flat, all, ...said, plane };
  }).filter((r): r is NonNullable<typeof r> => !!r);
  if (!rows.length) return stages;
  /** The stage for one operation: every row's boards side by side across the bench, `count` of them, each `thick` and `wide`. */
  const stage = (title: string, summary: string, shape: (r: (typeof rows)[number]) => { thick: number; wide: number; count: number }): Stage => {
    const slices: Stage['slices'] = [];
    let z = 0, n = 0;
    for (const r of rows) {
      const { thick, wide, count } = shape(r);
      // Enough boards to show what is on the bench; a rack of fifty is not drawn one by one.
      for (let i = 0; i < Math.min(count, 24); i++, n++) {
        slices.push({ pieces: [box([0, 0, z], [r.b.length, thick, z + wide], r.b.species, [1, 0, 0], ((n * 37) % 7 - 3) / 100)] });
        z += wide;
      }
    }
    return { kind: 'strips', slices, size: boxSize(bbox(slices.flatMap((s) => s.pieces))), title, summary, step: 0 };
  };
  const said = (key: 'rip' | 'resaw' | 'plane') => rows.map((r) => r[key]).filter(Boolean).join(' ');
  /** A row's boards once resawn, or as they are when it is not: `thick` is given for the resawn ones. */
  const layers = (r: (typeof rows)[number], thick: number) => (r.prep ? { thick, wide: r.prep.partWidth, count: r.prep.count * r.prep.parts * r.prep.layers } : { thick: r.t, wide: r.w, count: r.all });
  const prep: Stage[] = [];
  if (said('rip')) prep.push(stage(PREP_TITLES.rip, said('rip'), (r) => (r.prep ? { thick: r.t, wide: r.prep.partWidth, count: r.prep.count * r.prep.parts } : { thick: r.t, wide: r.w, count: r.all })));
  if (said('resaw')) prep.push(stage(PREP_TITLES.resaw, said('resaw'), (r) => layers(r, r.prep?.thickness ?? r.t)));
  if (said('plane')) prep.push(stage(PREP_TITLES.plane, said('plane'), (r) => ({ ...layers(r, r.flat ? height : r.prep?.thickness ?? r.t), ...(r.flat ? { thick: height } : {}) })));
  return prep.length ? [...prep, ...stages] : stages;
}

/** Whether a recipe asks for a single piece thinner than its design's thinnest strip. */
function tooThin(design: Design, stages: Stage[]): boolean {
  const min = design.dimensions?.minWidth ?? 0;
  return stages.some((s) => (s.stock ?? []).some((l) => Math.min(l.thickness, l.width) < min - 1e-9));
}

/**
 * Work one choice out: the biggest size the wood on hand can make it at, and how many boards of
 * that size. The biggest size wanted is tried first, which is the answer whenever there is wood
 * to spare; failing that the smaller sizes are searched, taking it that a board the wood cannot
 * make at one size it cannot make at a bigger one.
 */
function worked(key: string, boards: RoughBoard[], ask: StockAsk, species: Species[]): StockResult {
  const names = (id: string) => speciesById(species, id).name;
  const woods = woodsOnHand(boards);
  const none: StockResult = { copies: 0, resawn: [], leftover: '', unused: [] };
  if (!woods.length) return { ...none, reason: 'No wood is listed.' };
  const allowance = DEFAULT_ALLOWANCE;
  const shop: Shop = { kerf: ask.dimensions?.kerf ?? Defaults.SawKerf, deepestCut: ask.deepestCut };
  const sizes = sizesFor(ask);
  let reason = '';
  /** The design at one size with its break-down, or null (and the reason kept) when the wood cannot make it. */
  const at = (i: number) => {
    const [length, width] = sizes[i];
    const design = designFor(key, { length, width, thickness: ask.thickness }, woods, boards, ask, shop, allowance, species);
    if (typeof design === 'string') { reason = design; return null; }
    const stages = run(design, names);
    const failed = stages.find((s) => s.error);
    if (failed) { reason = failed.error!; return null; }
    if (tooThin(design, stages)) { reason = 'It needs a piece thinner than the minimum strip thickness.'; return null; }
    const breakdown = sawn(boards, needsOf(design, stages), shop, heightOf(stages), allowance);
    if (!breakdown.ok) {
      reason = shortText(breakdown.short[0], names);
      return null;
    }
    return { design, stages, breakdown };
  };
  let found = at(sizes.length - 1);
  if (!found) {
    let lo = 0, hi = sizes.length - 2;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const tried = at(mid);
      if (tried) { found = tried; lo = mid + 1; } else hi = mid - 1;
    }
  }
  if (!found) return { ...none, reason };
  const { design, stages } = found;
  let copies = 1, breakdown = found.breakdown;
  while (copies < MOST_COPIES) {
    const more = sawn(boards, needsOf(design, stages, copies + 1), shop, heightOf(stages), allowance);
    if (!more.ok) break;
    copies++;
    breakdown = more;
  }
  const used = new Set(needsOf(design, stages).map((n) => n.species));
  const stock: Stock = { boards, deepestCut: ask.deepestCut, copies };
  return {
    design: { ...design, stock }, final: stages[stages.length - 1], copies, breakdown,
    resawn: breakdown.preps.map((p) => resawnText(p, boards[p.board], names)),
    leftover: leftoverText(breakdown, names),
    unused: woods.filter((w) => !used.has(w.species)).map((w) => `The ${names(w.species).toLowerCase()} is not used.`),
  };
}

/**
 * The designs offered from the wood on hand, each worked out when its `make` is called: first
 * the board made for the wood itself (stripes, with two woods or more; brick, with one), then
 * every design the board wizard offers, easiest first. One the wood cannot make comes back with
 * the reason, not a design.
 */
export function stockChoices(boards: RoughBoard[], ask: StockAsk, species: Species[] = BUILTIN_SPECIES): StockChoice[] {
  const several = woodsOnHand(boards).length > 1;
  const offers = catalog({ length: 16, width: 12, thickness: ask.thickness });
  // With one wood the brick board is the one made for it, so it comes first.
  const usual = several ? offers : [...offers.filter((o) => o.key === 'brick'), ...offers.filter((o) => o.key !== 'brick')];
  const own: StockChoice[] = several ? [{
    key: STOCK_STRIPES, label: 'Stripes from your wood', level: 'beginner',
    blurb: 'Wide and narrow strips of your main wood with your second wood between them, the same from both edges. Each strip is as wide as its wood can give.',
    make: () => worked(STOCK_STRIPES, boards, ask, species),
  }] : [];
  return [...own, ...usual.map((o) => ({ key: o.key, label: o.label, blurb: o.blurb, level: levelOf(o.key), make: () => worked(o.key, boards, ask, species) }))];
}
