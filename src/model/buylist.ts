import type { CutList } from './cutlist';
import { inches } from './fractions';
import { counted, fits, some } from './stock';
import type { Dimensions, LumberSize } from './types';

/**
 * The largest square an end-grain chess board can have from the lumber that is bought: stood on
 * end, a square is as long as the wood is thick less what is flattened off before the cut, so
 * the thickest lumber ticked, at what it mills to, makes squares that much bigger or smaller
 * than the wood now asked for does. `square` is the square's length now and `wood` the thickness
 * the strips are glued up at; `grid` is the design's rounding step, and the answer is rounded
 * down to it. `over` says the square now asked for is bigger than that. Null when no lumber is
 * ticked.
 */
export function squareFrom(square: number, wood: number, sizes: LumberSize[], grid: number): { quarters: number; size: number; over: boolean } | null {
  const thickest = sizes.filter((l) => l.use).sort((a, b) => b.milled - a.milled)[0];
  if (!thickest) return null;
  const exact = square + thickest.milled - wood;
  const size = grid > 0 ? Math.floor(exact / grid + 1e-6) * grid : exact;
  return { quarters: thickest.quarters, size, over: square > size + 1e-6 };
}

// What lumber to buy for a board. A cut list has a line for each size of piece; lumber is
// bought rough, by its wood and its thickness, at a width and a length. So every size of piece
// that comes from the same wood at the same thickness is cut from one board here, one after
// another along it, and the list has a row for each such board.

/** The thicknesses rough lumber is sold in, in quarters of an inch: 4/4 is 1 inch, 8/4 is 2. */
export const QUARTERS: readonly number[] = [4, 5, 6, 8, 10, 12, 16];
/** A board at least this wide is asked for where the pieces allow it: narrower lumber is mostly sapwood and offcuts. */
const USUAL_WIDTH = 6;
/** A board no wider than this is asked for where the pieces allow it: wider lumber is scarce, and dear. */
const WIDEST = 12;
/** A board no longer than this is asked for where a wider one makes that possible: 8 feet, which any yard has and most cars carry. */
export const USUAL_LENGTH = 96;
/**
 * The widest a thin piece can be and still be ripped off the edge of a board planed to that
 * thickness, which is a cut that deep: what 8/4 lumber planes to. A wider one is resawn from the
 * face of thinner lumber instead.
 */
const RIP_OFF_EDGE = 2;
/** The width of board left to hold against the fence when the last thin line has been ripped off its edge. */
export const HOLD = 1;

/**
 * One width of board a size of piece can be cut from: `across` strips side by side, in
 * `lengths` rows one after another along `length` of the board, which leaves room for `spare`
 * strips more in the last row.
 */
export interface BuyOption {
  across: number;
  lengths: number;
  spare: number;
  width: number;
  length: number;
}

/** One size of piece in the cut list, as it comes out of lumber. */
export interface BuyLine {
  species: string;
  /** The lumber's thickness in quarters (8 for 8/4), or 0 when the piece is thicker than any lumber the person buys mills to. */
  quarters: number;
  /** The thickest lumber the person buys, in quarters, or 0 when they buy none: what a piece too thick is said to be thicker than. */
  most: number;
  /** That thickness in inches; for a piece thicker than lumber is sold, the quarter above what it needs. */
  thick: number;
  /**
   * How the pieces come out of the lumber. `milled`: ripped at their rough width from lumber as
   * thick as they are. `edge`: too thin to mill, so ripped off the edge of a board planed to
   * their other side. `resawn`: too thin to mill and too wide for that, so strips as wide as
   * they are are ripped and each is resawn into `per` of them. `turned`: a strip of a glue-up
   * taller than any lumber bought mills to, so ripped as wide as it is tall from lumber that mills
   * to its width, and turned on edge.
   */
  how: 'milled' | 'edge' | 'resawn' | 'turned';
  /** How many pieces, and how long each is cut, rough. */
  count: number;
  each: number;
  /** The width the saw is set to for each strip: the rough width of a milled or resawn piece, the thickness of a thin line. */
  rip: number;
  /** How many strips are ripped, and how many pieces each gives: one, unless it is resawn. */
  strips: number;
  per: number;
  /** The pieces' thickness when they are thin lines or resawn, and for a thin line the thickness its board is planed to. */
  thin: number;
  planed: number;
  /** The widths it can be cut from, narrowest first: each the least width for its number of rows. */
  options: BuyOption[];
  use: string;
}

/** One size of piece on the board it is cut from, at the width that board is bought. */
export interface BuyPart {
  line: BuyLine;
  option: BuyOption;
}

/** One board to buy: every size of piece that comes from one wood at one thickness of lumber, one after another along it. */
export interface BuyRow {
  species: string;
  quarters: number;
  /** As `BuyLine.most`. */
  most: number;
  /** The least width to ask for, and the length at that width: each part's, and a kerf between parts. */
  width: number;
  length: number;
  boardFeet: number;
  parts: BuyPart[];
  /** The next width up that needs less length, when there is one. */
  wider?: { width: number; length: number };
}

/**
 * Every thickness of lumber sold, each with whether the person buys it and what it mills to: as
 * set in the Starting wood tile (`Dimensions.lumber`), and for any thickness not set there,
 * bought, and milling to its rough thickness less `planing`, the allowance for planing.
 */
export function lumberSizes(dimensions: Pick<Dimensions, 'lumber'> | undefined, planing: number): LumberSize[] {
  return QUARTERS.map((quarters) => {
    const set = dimensions?.lumber?.find((l) => l.quarters === quarters);
    return set && typeof set.milled === 'number' && Number.isFinite(set.milled) && set.milled > 0 ? { quarters, use: set.use !== false, milled: set.milled } : { quarters, use: set ? set.use !== false : true, milled: quarters / 4 - planing };
  });
}

/**
 * The lumber the wood of a board whose slices lie flat comes from, and what the next thinner
 * lumber would make, or the lumber its strips are turned on edge from. `start` is the thickness the wood goes into the first glue-up at, `finished`
 * what the board finishes at from it, `sizes` the lumber (`lumberSizes`), of which only what the
 * person buys counts, and `grid` the design's rounding step. `quarters` is the thinnest lumber
 * that mills to the wood, or 0 when none does. `thinner` is the lumber one size down, or the
 * thickest there is when none holds the wood, and the thickest board it makes with the same
 * flattening, on the rounding step: 8/4 milling to 1 7/8, less two flattenings of 1/16, makes
 * 1 3/4. It is left out when there is no thinner lumber.
 *
 * `widest` is the widest strip of the first glue-up, when the wood is strips. Wood thicker than
 * any lumber bought mills to is then no dead end: a strip is ripped as wide as the wood is
 * thick and turned on edge, and the lumber has only to mill to the strip's width. The answer is
 * then the thinnest lumber that mills to the widest strip, with `turned` set and no `thinner`:
 * there is no need to finish thinner.
 */
export function lumberFor(start: number, finished: number, sizes: LumberSize[], grid: number, widest?: number): { quarters: number; turned?: true; thinner?: { quarters: number; finishes: number } } {
  const bought = sizes.filter((l) => l.use).sort((a, b) => a.quarters - b.quarters);
  const from = bought.find((l) => l.milled >= start - 1e-9);
  const onEdge = !from && widest !== undefined && widest > 0 ? bought.find((l) => l.milled >= widest - 1e-9) : undefined;
  if (onEdge) return { quarters: onEdge.quarters, turned: true };
  const quarters = from?.quarters ?? 0;
  // The lumber that mills thickest of what does not hold the wood.
  const below = bought.filter((l) => l.milled < start - 1e-9).reduce<LumberSize | undefined>((best, l) => (!best || l.milled > best.milled ? l : best), undefined);
  if (!below) return { quarters };
  const finishes = boardFrom(below.milled, start, finished, grid);
  return finishes >= 0.25 ? { quarters, thinner: { quarters: below.quarters, finishes } } : { quarters };
}

/**
 * The thickest board wood `milled` thick makes, on the rounding step, given that wood `start`
 * thick finishes `finished` thick: the same flattening comes off whatever the wood.
 */
export function boardFrom(milled: number, start: number, finished: number, grid: number): number {
  const most = milled - (start - finished);
  return grid > 0 ? Math.floor(most / grid + 1e-9) * grid : most;
}

/**
 * Each line of a cut list as it comes out of lumber. Lines that ask for nothing are left out,
 * and so are spacer strips, which are sawn out again and are made of any scrap.
 *
 * Lumber is chosen from `sizes` (`lumberSizes`), of which only what the person buys counts: the
 * thinnest sold that mills to what the piece needs. A strip of a glue-up comes from lumber that
 * mills to the thickness it is glued up at, however narrow it is ripped (`StockLine.wood`); when
 * no lumber bought mills that thick, it is ripped as wide as that thickness from lumber that
 * mills to its width, and turned on edge (`turned`). Any
 * other piece that is milled comes from lumber that mills to its thickness and is ripped at its
 * rough width. A piece too thin to mill is ripped off the edge of a board planed to its other
 * dimension: its lumber mills to that, each piece takes its own thickness and a kerf of the
 * board's width, and an inch of width is left to hold when the last is ripped. A thin piece
 * wider than that cut reaches (`RIP_OFF_EDGE`) is resawn from the face of the thinnest lumber
 * that mills to at least one: strips are ripped at its width, and each is sawn into as many
 * pieces as fit, with a kerf between them. A kerf that is not a size counts as none.
 *
 * A board `across` strips wide is that many rip widths, a kerf between each, and one milling
 * allowance of width to straighten the first edge; the length it takes is the pieces' rough
 * length once for each row, with a kerf at each cross cut. Only the narrowest width for each
 * number of rows is kept: a wider one that needs the same length buys wood that is ripped off.
 */
export function buyLines(cutList: CutList, asked: number, sizes?: LumberSize[]): BuyLine[] {
  const { allowance } = cutList;
  const kerf = Number.isFinite(asked) && asked > 0 ? asked : 0;
  // The lumber the person buys, thinnest sold first, and the one of them that mills thickest.
  const bought = (sizes ?? lumberSizes(undefined, allowance.thickness)).filter((l) => l.use).sort((a, b) => a.quarters - b.quarters);
  const most = bought.reduce((best, l) => (l.milled > best.milled ? l : best), { quarters: 0, milled: 0 }).quarters;
  return cutList.lines.filter((l) => l.count > 0 && !l.spacer).map((l): BuyLine => {
    // The cut list names the smaller side of a piece its thickness, so that is the thin one.
    const planed = l.width;
    const cut: BuyLine['how'] = !l.ripped ? 'milled' : planed + allowance.thickness <= RIP_OFF_EDGE + 1e-9 ? 'edge' : 'resawn';
    /** How many resawn pieces a strip of lumber that mills to `milled` gives. */
    const sawn = (milled: number) => fits(milled, l.thickness, kerf);
    // A strip of the first glue-up taller than it is wide is ripped from wood of the starting thickness, not from thinner wood stood on edge.
    const stood = cut === 'milled' && l.wood !== undefined && l.wood > l.thickness + 1e-9;
    // Unless no lumber bought mills to the starting thickness and some mills to the strip's width: then the strip is ripped as wide as
    // the wood is thick from that lumber, and turned on edge.
    const how: BuyLine['how'] = stood && !bought.some((b) => b.milled >= l.wood! - 1e-9) && bought.some((b) => b.milled >= l.thickness - 1e-9) ? 'turned' : cut;
    // What the lumber has to mill to: the wood's thickness, for a strip turned on edge its width, or for a thin piece the board it is ripped off the edge of.
    const need = how === 'turned' ? l.thickness : stood ? l.wood! : how === 'milled' ? l.thickness : planed;
    const from = how === 'resawn' ? bought.find((b) => sawn(b.milled) >= 1) : bought.find((b) => b.milled >= need - 1e-9);
    const quarters = from?.quarters ?? 0;
    const per = how === 'resawn' && from ? Math.max(1, sawn(from.milled)) : 1;
    const strips = Math.max(1, Math.ceil(l.count / per));
    const rip = how === 'edge' ? l.thickness : how === 'turned' ? l.wood! + allowance.width : stood ? l.thickness + allowance.width : l.rough.width;
    // A thin line has a kerf after every one, the last between it and what is held, and that inch beyond.
    const edge = allowance.width + (how === 'edge' ? kerf + HOLD : 0);
    const options: BuyOption[] = [];
    for (let across = 1; across <= strips; across++) {
      const lengths = Math.ceil(strips / across);
      if (across !== Math.ceil(strips / lengths)) continue;
      options.push({ across, lengths, spare: across * lengths - strips, width: across * rip + (across - 1) * kerf + edge, length: lengths * l.rough.length + (lengths - 1) * kerf });
    }
    return {
      species: l.species, quarters, most, thick: (quarters || Math.ceil(((how === 'resawn' ? l.thickness : need) + allowance.thickness) * 4 - 1e-9)) / 4, how, count: l.count, each: l.rough.length, rip, strips, per,
      thin: l.thickness, planed, options, use: l.use,
    };
  });
}

/**
 * The buy list for a cut list: a row for each wood at each thickness of lumber, with every size
 * of piece that comes from it (`buyLines`) cut one after another along the one board, a kerf
 * between them.
 *
 * At a width of board, each size of piece takes the most strips side by side that fit, and so
 * the least length. The width asked for is the narrowest usual width of board (6 to 12 inches)
 * that brings the whole length within 8 feet; when none does, the widest of them, which needs
 * the least length; when the pieces never fill 6 inches, the widest they use; and when one
 * piece alone is wider than 12, that piece's width. A row also says the next usual width up
 * that needs less length.
 */
export function buyRows(cutList: CutList, kerf: number, sizes?: LumberSize[]): BuyRow[] {
  const groups = new Map<string, BuyLine[]>();
  for (const line of buyLines(cutList, kerf, sizes)) {
    const key = `${line.species}|${line.quarters}|${line.thick}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  return [...groups.values()].map((lines): BuyRow => {
    /** The board at one width: each size of piece at its widest that fits, and the length that takes. */
    const at = (width: number) => {
      const parts = lines.map((line) => ({ line, option: [...line.options].reverse().find((o) => o.width <= width + 1e-9) ?? line.options[0] }));
      return { width, parts, length: parts.reduce((sum, p) => sum + p.option.length, 0) + (parts.length - 1) * kerf };
    };
    // Every width worth asking for: one at which some size of piece gains a strip, and no narrower than the widest single strip.
    const least = Math.max(...lines.map((line) => line.options[0].width));
    const widths = [...new Set(lines.flatMap((line) => line.options.map((o) => o.width)).filter((w) => w >= least - 1e-9))].sort((a, b) => a - b);
    const boards = widths.map(at);
    const usual = boards.filter((b) => b.width >= USUAL_WIDTH - 1e-9 && b.width <= WIDEST + 1e-9);
    const pick = usual.find((b) => b.length <= USUAL_LENGTH + 1e-9) ?? usual[usual.length - 1]
      ?? [...boards].reverse().find((b) => b.width < USUAL_WIDTH) ?? boards[0];
    const wider = boards.find((b) => b.width > pick.width + 1e-9 && b.width <= WIDEST + 1e-9 && b.length < pick.length - 1e-9);
    return {
      species: lines[0].species, quarters: lines[0].quarters, most: lines[0].most, width: pick.width, length: pick.length, parts: pick.parts,
      boardFeet: lines[0].thick * pick.width * pick.length / 144,
      ...(wider ? { wider: { width: wider.width, length: wider.length } } : {}),
    };
  });
}

/** How the strips of one option lie in its board, in words; nothing for a single strip. */
function layout(o: BuyOption): string {
  if (o.across === 1) return o.lengths > 1 ? 'one after another along the board' : '';
  return `${counted(o.across)} side by side${o.spare ? `, with room for ${counted(o.spare)} more` : ''}`;
}

/** One row of the buy list in the words its table is made of. */
export interface BuyWords {
  /** The lumber by its thickness: "8/4", or that it is thicker than lumber is sold. */
  lumber: string;
  /** For each size of piece cut from the board: what it is for, and what is cut and how the strips lie. */
  parts: { use: string; text: string }[];
  /** What else to know before buying: that the length is more than one board, and the next width up that needs less. Empty when there is nothing. */
  more: string;
}

/**
 * The words for one row of the buy list: see `BuyWords`. Sizes are written in inches, for
 * `showText` to put in the design's units. Where several sizes of piece share the board, each
 * says how much of its length it takes.
 */
export function buyWords(row: BuyRow): BuyWords {
  const parts = row.parts.map(({ line, option }) => {
    const extra = line.strips * line.per - line.count;
    const pieces = line.how === 'edge' ? `${some(line.count, 'line')} ${inches(line.thin)} thick, ripped off the edge of a board planed to ${inches(line.planed)}`
      : line.how === 'resawn' ? `${some(line.count, 'piece')} ${inches(line.thin)} thick, resawn ${line.per === 1 ? 'one from each of' : `${counted(line.per)} to a strip from`} ${some(line.strips, 'strip')} ripped at ${inches(line.rip)}${extra ? `, which makes ${counted(extra)} more than is wanted` : ''}`
        : line.how === 'turned' ? `${some(line.count, 'piece')} ripped at ${inches(line.rip)} and turned on edge, then milled ${inches(line.thin)} wide`
          : `${some(line.count, 'piece')} ripped at ${inches(line.rip)}`;
    const lie = layout(option);
    return { use: line.use, text: `${pieces}${lie ? `, ${lie}` : ''}${row.parts.length > 1 ? `, from ${inches(option.length)} of the length` : ''}.` };
  });
  const more = [
    row.length > USUAL_LENGTH + 1e-9 ? 'That is longer than most boards come: buy it as several, each a whole number of rows long.' : '',
    row.wider ? `A board ${inches(row.wider.width)} wide needs only ${inches(row.wider.length)} of length.` : '',
  ].filter(Boolean).join(' ');
  return {
    lumber: row.quarters ? `${row.quarters}/4`
      : row.most === QUARTERS[QUARTERS.length - 1] ? `thicker than ${row.most}/4, which is not sold as lumber and has to be glued up`
        : row.most ? `thicker than ${row.most}/4 mills to, the thickest lumber ticked under Starting wood` : 'no lumber is ticked under Starting wood',
    parts, more,
  };
}
