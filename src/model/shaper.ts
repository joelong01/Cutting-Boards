import { inches } from './fractions';
import { box } from './geometry';
import { inlayWoods, offBoard, placedShapes, rounds, type Placed } from './inlay';
import { movedPath } from './svg';
import { leftOf, reachOf } from './bitfit';
import { FLUTES, type Flute, type ShaperSetup } from './tools';
import type { GroovePath, Inlay, OriginScreen, Slice, Stage, StockLine } from './types';

/**
 * An inlay at the bench, cut with a Shaper Origin: the steps, each written out one action at a
 * time for someone who has never used the tool, and the files the tool is given. The pieces are
 * cut first and the pockets after, so that every piece can be tried in its pocket while the board
 * is still scanned and a tight pocket can be cut a little wider.
 *
 * The names of the tool's buttons, the tape, the grid, the cut types and the offsets are those of
 * Shaper's own guides. Shaper publishes no written method for inlays, so the depth of the pocket,
 * how far a piece stands above the board, the corners, the glue and making flush are ordinary
 * practice, not Shaper's word.
 */

type Names = (speciesId: string) => string;

/**
 * A number typed into the Origin that is too fine for a rule: an offset, or a depth a hundredth
 * over. It is written in decimal inches and marked "inch", not with the inch mark of a size, so
 * that it is never rounded to a fraction; `showStep` writes it in millimetres for an Origin set to them.
 */
const typed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 1000) / 1000)} inch`;

/**
 * The diameter of a bit as it is typed into the Origin: in decimal inches, marked ⌀ so that
 * `showStep` writes it exactly, 3.175 mm for a 1/8″ bit and never 3.2 mm. A bit is still called
 * by its size, "the 1/8″ bit"; this is only the number the tool is given. It is kept to a
 * millionth of an inch, so that a bit set in millimetres comes back as it was set: 6 mm, not 5.999.
 */
const across = (bit: number) => `⌀${Math.round(bit * 1e6) / 1e6} inch`;

/**
 * How far short of the wood's thickness the rough cuts round a piece stop. The skin of wood left
 * holds the piece, and its thin parts, until the clean cut goes through.
 */
const SKIN = 1 / 64;

/** How far above the board an inlay's pieces may stand before the card says so: more is a lot to take down, with the thin parts standing unsupported. */
const PROUD_MOST = 1 / 16;

/** How much deeper than the wood is thick a cut that frees a piece goes: Shaper's own example cuts 0.51″ through 0.5″. */
const THROUGH = 0.01;
/**
 * The wood left between a piece and the edge of the sheet it is cut from. The bit and the rough
 * cut's offset take about 3/16″ of it, and what is left has to hold together as a frame until
 * the last pass frees the piece: half an inch left a frame that thin wood could crack.
 */
const SHEET_EDGE = 1;

/**
 * The depths to set, one for each pass, so that no pass takes more than `most` and the last is
 * at `depth`. They are kept to sixty-fourths where that still holds; with a pass depth too fine
 * for that (one set in millimetres, say) they are the even steps, to a ten-thousandth.
 */
export function passes(depth: number, most: number): number[] {
  const n = Math.max(1, Math.ceil(depth / most - 1e-9));
  const even = Array.from({ length: n }, (_, i) => (i === n - 1 ? depth : ((i + 1) * depth) / n));
  const ruled = even.map((d, i) => (i === n - 1 ? d : Math.round(d * 64) / 64));
  const fits = ruled.every((d, i) => d > (i ? ruled[i - 1] : 0) && d - (i ? ruled[i - 1] : 0) <= most + 1e-9);
  return fits ? ruled : even.map((d, i) => (i === n - 1 ? d : Math.round(d * 1e4) / 1e4));
}

/** A depth to set for a pass: as a size where it is one a rule has, and typed out in decimals where `passes` had to go finer. */
const depthOf = (d: number) => (Math.abs(d * 64 - Math.round(d * 64)) < 1e-6 ? inches(d) : `${Math.round(d * 1e4) / 1e4} inch`);

/** Whether a bit `bit` across can cut an outline at all: not one narrower than the bit, nor one that fitting to it left nothing of. */
const cuts = (shape: Placed, bit: number) => !shape.lost && Math.min(shape.box.width, shape.box.height) >= bit + 0.005;

/** A bit larger than the detail bit clears a pocket only if it can reach this much of it: less, and the change of bit saves little. */
const ENOUGH = 0.8;
/** And only if what it reaches is this many squares of its own width: room for it to move, not just to plunge. */
const ROOM = 4;
/** A pocket with less than this standing in it, in square inches, after a larger bit and the cut round the wall, is empty: it is how finely a curve is stepped. */
const EMPTY = 1e-3;
/** The depth of the first cut round a pocket's wall with a bit that lifts the wood's fibres. */
const SCORE = 1 / 32;

/** A bit as the steps name it: its size and how its flutes are wound, as "1/8″ down-spiral". A straight bit is named by its size alone. */
const bitName = (bit: number, flute: Flute) => `${inches(bit)}${flute === 'straight' ? '' : ` ${FLUTES.find((f) => f.flute === flute)!.name}`}`;
/** Whether a bit lifts the wood's fibres at the top edge of a shallow cut: an up-spiral bit, and a compression bit, whose tip is one. */
const lifts = (flute: Flute) => flute === 'up' || flute === 'compression';

/**
 * How far back from the line the Origin keeps a bit when it clears a pocket (cut type "Pocket"),
 * as a part of the bit's diameter: it leaves that much wood at the wall for a cut round the wall
 * to take. A quarter is the figure in Shaper's own pocketing procedure, for the Origin's software
 * from the release it calls Napa on; before that it was a sixth. It has not been measured here.
 * Taking it to be there when it is not costs one more clearing
 * pass with the small bit. Taking it not to be there when it is leaves wood standing in every
 * part of a pocket too narrow for the larger bit and its margin, and the piece will not go in.
 */
const POCKET_MARGIN = 0.25;

/** How much of an outline's pocket a bit clears as the Origin pockets it, kept back from the wall (`POCKET_MARGIN`), from 0 to 1. */
const reach = (shape: Placed, bit: number) => {
  const r = reachOf(shape.d, bit, POCKET_MARGIN * bit);
  return r.area > 0 ? r.reached / r.area : 0;
};

/**
 * The bit that empties the middle of one outline's pocket: the widest of the wide bit and the
 * clearing bit that can reach most of the pocket (`ENOUGH`) with room to move in it (`ROOM`),
 * and the detail bit when neither can. It goes by what the bit can reach inside the outline, not
 * by the box round it: a horse fills a box five inches square, and a bit 5/8″ across cannot get
 * into its legs or its neck.
 */
export function clearingBit(shape: Placed, setup: ShaperSetup): number {
  for (const bit of [setup.wideBit, setup.clearBit].filter((b) => b > setup.detailBit).sort((a, b) => b - a)) {
    const r = reachOf(shape.d, bit);
    if (r.area > 0 && r.reached >= ENOUGH * r.area && r.reached >= ROOM * bit * bit) return bit;
  }
  return setup.detailBit;
}

/** How a pocket is cut: see `pocketKind`. */
export type PocketKind = 'large' | 'small' | 'tiny' | 'never';

/**
 * How one outline's pocket is cut. A large one is cleared with a larger bit first: one that
 * such a bit can reach most of (`clearingBit`). A tiny one, no more than two of the small bit across, is
 * emptied by the cut round its wall alone. One narrower than the small bit cannot be cut at all,
 * and nor can one that fitting to the bit left nothing of.
 */
export function pocketKind(shape: Placed, setup: ShaperSetup): PocketKind {
  const narrow = Math.min(shape.box.width, shape.box.height);
  if (!cuts(shape, setup.detailBit)) return 'never';
  if (narrow <= 2 * setup.detailBit + 0.005) return 'tiny';
  return clearingBit(shape, setup) > setup.detailBit ? 'large' : 'small';
}

/** Up to the next quarter of an inch: a size that can be cut. A thousandth over, which is only how finely an outline is written, does not count. */
const up = (v: number) => Math.ceil(v * 4 - 4e-3) / 4;

/** One wood's pieces laid out on the piece of wood they are cut from. */
export interface Sheet {
  wood: string;
  /** The size of the wood: `length` along its grain, which is the way the board's length runs. */
  length: number;
  width: number;
  /** Each piece: which outline it is, and its outline on the sheet in inches from the sheet's top left corner. */
  pieces: { shape: Placed; d: string; x: number; y: number }[];
}

/**
 * The pieces of one wood laid out to be cut from one piece of it: in rows, the tallest first,
 * with room between them for the bit to pass twice and a margin round the edge to hold the wood
 * down by. Each piece lies as it will on the board, so its grain runs the way the board's does.
 * An outline the small bit cannot cut is not on it.
 */
export function sheetFor(wood: string, shapes: Placed[], setup: ShaperSetup): Sheet {
  const mine = shapes.filter((s) => s.wood === wood && cuts(s, setup.detailBit)).sort((a, b) => b.box.height - a.box.height);
  const gap = Math.max(0.375, 3 * setup.detailBit);
  const widest = Math.max(0, ...mine.map((s) => s.box.width));
  const limit = Math.max(widest, 6);
  const pieces: Sheet['pieces'] = [];
  let x = 0, y = 0, row = 0, length = 0;
  for (const s of mine) {
    if (x > 0 && x + s.box.width > limit + 1e-9) {
      x = 0;
      y += row + gap;
      row = 0;
    }
    const px = SHEET_EDGE + x, py = SHEET_EDGE + y;
    pieces.push({ shape: s, x: px, y: py, d: movedPath(s.d, [1, 0, 0, 1, px - s.box.x, py - s.box.y]) });
    x += s.box.width + gap;
    row = Math.max(row, s.box.height);
    length = Math.max(length, x - gap);
  }
  return { wood, length: up(length + 2 * SHEET_EDGE), width: up(y + row + 2 * SHEET_EDGE), pieces };
}

/** A number in an SVG file: millimetres to a thousandth. */
const mm = (v: number) => String(Math.round(v * 25.4 * 1000) / 1000);
/** Text made safe to sit inside an attribute. */
const attr = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The opening of an SVG file of a real size, in millimetres, with Shaper's namespace for the depth of a cut. */
const svgOpen = (width: number, height: number, more = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:shaper="http://www.shapertools.com/namespaces/shaper" width="${mm(width)}mm" height="${mm(height)}mm" viewBox="0 0 ${mm(width)} ${mm(height)}"${more}>`;

/** One outline as a path in a file for the Origin, in millimetres, coloured as the cut it is and carrying its depth and what it is. */
function cutPath(d: string, shape: Placed, cut: 'inside' | 'outside', depth: number): string {
  const fill = cut === 'inside' ? '#ffffff' : '#000000';
  return `<path d="${movedPath(d, [25.4, 0, 0, 25.4, 0, 0])}" fill="${fill}" stroke="#000000" stroke-width="0.05" shaper:cutDepth="${mm(depth)}mm" id="${attr(shape.key)}" data-wood="${attr(shape.wood)}"${shape.role ? ` data-role="${attr(shape.role)}"` : ''} />`;
}

/**
 * The file of the pockets, for the Origin: the whole top of the board at its true size, end A on
 * the left and edge B at the bottom, with the board's outline in blue, which the Origin reads as
 * a guide and does not cut, and every pocket as an inside cut (white with a black line) at the
 * pocket's depth. Placed with its bottom left corner on the board's, every pocket is where the
 * design has it. With the size of the bit that cuts them (`bit`) the pockets are fitted to it,
 * as the pieces are (see `placedShapes`), and one that bit cannot cut is left out. For a board
 * turned end for end at the Origin (`Inlay.turned`) the whole drawing is turned the same half
 * turn: end B is on the left and edge A at the bottom, as the board then lies.
 */
export function pocketsSvg(inlay: Inlay, size: [number, number], bit = 0): string {
  const shapes = placedShapes(inlay, size, bit).filter((s) => !(bit > 0) || cuts(s, bit));
  return [
    svgOpen(size[0], size[1]),
    `<path d="M0 0H${mm(size[0])}V${mm(size[1])}H0Z" fill="none" stroke="#0000ff" stroke-width="0.05" id="board" data-role="guide" />`,
    ...shapes.map((s) => cutPath(inlay.turned ? movedPath(s.d, [-1, 0, 0, -1, size[0], size[1]]) : s.d, s, 'inside', inlay.depth)),
    '</svg>', '',
  ].join('\n');
}

/**
 * Whether turning the board end for end at the Origin would bring the inlay nearer the person
 * ('turn'), or it is turned now and would be nearer left as it is drawn ('back'). It goes by the
 * middle of the box round every outline: in the quarter of the board farthest from the person
 * and from the corner the grid is set from, the other way up is the better one. Nothing in between.
 */
export function turnAdvice(inlay: Inlay, size: [number, number]): 'turn' | 'back' | undefined {
  const shapes = placedShapes(inlay, size);
  if (!shapes.length) return undefined;
  const cx = (Math.min(...shapes.map((s) => s.box.x)) + Math.max(...shapes.map((s) => s.box.x + s.box.width))) / 2;
  const cy = (Math.min(...shapes.map((s) => s.box.y)) + Math.max(...shapes.map((s) => s.box.y + s.box.height))) / 2;
  // As drawn, the person stands at edge B (the bottom of the drawing) with end A on the left.
  const farAsDrawn = cx > size[0] / 2 && cy < size[1] / 2, farTurned = cx < size[0] / 2 && cy > size[1] / 2;
  if (!inlay.turned && farAsDrawn) return 'turn';
  if (inlay.turned && farTurned) return 'back';
  return undefined;
}

/** The wood left round the pockets of a trial cut, between them and the edge of the scrap: room for the bit and for a clamp. */
const TEST_EDGE = 1;

/**
 * The pockets alone, moved together into the corner of a piece of scrap: the size of that scrap,
 * to the quarter of an inch above, and each outline on it in inches from its top left corner.
 * They keep their places beside each other, so a drawing of several outlines is tried whole.
 * Nothing when the bit can cut none of them.
 */
export function testPockets(inlay: Inlay, size: [number, number], bit = 0): { length: number; width: number; shapes: Placed[] } | undefined {
  const shapes = placedShapes(inlay, size, bit).filter((s) => !(bit > 0) || cuts(s, bit));
  if (!shapes.length) return undefined;
  const x0 = Math.min(...shapes.map((s) => s.box.x)), y0 = Math.min(...shapes.map((s) => s.box.y));
  const x1 = Math.max(...shapes.map((s) => s.box.x + s.box.width)), y1 = Math.max(...shapes.map((s) => s.box.y + s.box.height));
  const dx = TEST_EDGE - x0, dy = TEST_EDGE - y0;
  return {
    length: up(x1 - x0 + 2 * TEST_EDGE), width: up(y1 - y0 + 2 * TEST_EDGE),
    shapes: shapes.map((s) => ({ ...s, d: movedPath(s.d, [1, 0, 0, 1, dx, dy]), box: { ...s.box, x: s.box.x + dx, y: s.box.y + dy } })),
  };
}

/**
 * The file of a trial cut, for the Origin: the same pockets as the pockets file, at the same
 * depth and fitted to the same bit, but on a piece of scrap just big enough for them and not on
 * the whole board. Its outline is a guide in blue, as the board's is. Routed into scrap first,
 * it shows whether the pieces fit before the board is cut. Empty when there is no pocket to cut.
 */
export function testPocketsSvg(inlay: Inlay, size: [number, number], bit = 0): string {
  const test = testPockets(inlay, size, bit);
  if (!test) return '';
  return [
    svgOpen(test.length, test.width),
    `<path d="M0 0H${mm(test.length)}V${mm(test.width)}H0Z" fill="none" stroke="#0000ff" stroke-width="0.05" id="scrap" data-role="guide" />`,
    ...test.shapes.map((s) => cutPath(s.d, s, 'inside', inlay.depth)),
    '</svg>', '',
  ].join('\n');
}

/** The file of one wood's pieces, for the Origin: the sheet at its true size, every piece an outside cut (black) deep enough to cut it free. */
export function piecesSvg(sheet: Sheet, inlay: Inlay): string {
  return [
    svgOpen(sheet.length, sheet.width, ` data-stock="${attr(sheet.wood)}"`),
    ...sheet.pieces.map((p) => cutPath(p.d, p.shape, 'outside', inlay.stock + THROUGH)),
    '</svg>', '',
  ].join('\n');
}

/** A list of every piece, as a table to open in a spreadsheet: its wood, its size, and where its middle is on the board (from end A and from edge A) and on its sheet, in millimetres. */
export function piecesCsv(inlay: Inlay, size: [number, number], setup: ShaperSetup): string {
  const shapes = placedShapes(inlay, size, setup.detailBit).filter((s) => cuts(s, setup.detailBit));
  const where = new Map<string, { x: number; y: number }>();
  for (const { wood } of inlayWoods(inlay)) for (const p of sheetFor(wood, shapes, setup).pieces) where.set(p.shape.key, { x: p.x + p.shape.box.width / 2, y: p.y + p.shape.box.height / 2 });
  /**
   * A cell, quoted when it has a comma or a quote in it. One that a spreadsheet would take for a
   * formula (a drawing from elsewhere names its own parts) is led by an apostrophe, which makes it text.
   */
  const cell = (said: string) => {
    const text = /^[=+\-@\t\r]/.test(said) ? `'${said}` : said;
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = shapes.map((s) => {
    const at = where.get(s.key)!;
    return [cell(s.key), cell(s.wood), cell(s.role ?? ''), mm(s.box.width), mm(s.box.height), mm(s.box.x + s.box.width / 2), mm(s.box.y + s.box.height / 2), mm(at.x), mm(at.y)].join(',');
  });
  return ['id,wood,role,width_mm,height_mm,board_x_mm,board_y_mm,sheet_x_mm,sheet_y_mm', ...rows, ''].join('\n');
}

/** A file to hand to the Origin or keep with it. */
export interface ShaperFile { name: string; text: string; type: string }

/** A board's name as the start of a file name: what is not a letter, a digit, a dot or a dash becomes a dash, the rule a design's own file is named by. */
export const fileBase = (name: string) => name.trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'board';

/** What the pockets file is called, after the board: the instructions name the same files the export writes. */
export const pocketsName = (board: string) => `${board} - pockets.svg`;
/** What the file of the trial cut is called, after the board. */
export const testName = (board: string) => `${board} - test pockets.svg`;
/** A wood's name as part of a file name: what no file name may hold becomes a dash. A wood can be named anything, a slash and all. */
const fileWord = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[\s.-]+|[\s.-]+$/g, '') || 'wood';
/** What a wood's pieces file is called, after the board and the wood (`wood` is its name as `woodWords` gives it). */
export const piecesName = (board: string, wood: string) => `${board} - ${wood} pieces.svg`;

/**
 * What each wood is called in a file name: its own name made safe for one, with a number after
 * it where two woods would otherwise share a name, so that no file is written over another.
 */
export function woodWords(woods: string[], names: Names): Names {
  const words = new Map<string, string>();
  for (const wood of woods) {
    const word = fileWord(names(wood));
    let mine = word;
    for (let n = 2; [...words.values()].some((w) => w.toLowerCase() === mine.toLowerCase()); n++) mine = `${word} ${n}`;
    words.set(wood, mine);
  }
  return (wood) => words.get(wood) ?? fileWord(names(wood));
}

/** Every file an inlay needs at the Origin: the pockets, the same pockets alone for a trial cut in scrap, one of pieces for each wood that has a piece the bit can cut, and the list of pieces. `board` starts each name. */
export function shaperFiles(inlay: Inlay, size: [number, number], setup: ShaperSetup, names: Names, board: string): ShaperFile[] {
  const shapes = placedShapes(inlay, size, setup.detailBit);
  if (!shapes.length) return [];
  const called = woodWords(inlayWoods(inlay).map((w) => w.wood), names);
  const test = testPocketsSvg(inlay, size, setup.detailBit);
  return [
    { name: pocketsName(board), text: pocketsSvg(inlay, size, setup.detailBit), type: 'image/svg+xml' },
    ...(test ? [{ name: testName(board), text: test, type: 'image/svg+xml' }] : []),
    ...inlayWoods(inlay).map(({ wood }) => sheetFor(wood, shapes, setup)).filter((sheet) => sheet.pieces.length)
      .map((sheet) => ({ name: piecesName(board, called(sheet.wood)), text: piecesSvg(sheet, inlay), type: 'image/svg+xml' })),
    { name: `${board} - inlay pieces.csv`, text: piecesCsv(inlay, size, setup), type: 'text/csv' },
  ];
}

/** "1 piece" or "3 pieces". */
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What is wrong with an inlay as it is placed and set up, in a sentence each, or nothing. */
export function inlayProblems(inlay: Inlay, size: [number, number, number], setup: ShaperSetup): string | undefined {
  const shapes = placedShapes(inlay, [size[0], size[2]], setup.detailBit);
  const out: string[] = [];
  const off = offBoard(shapes, [size[0], size[2]]);
  if (off.length) out.push(`${count(off.length, 'outline is', 'outlines are')} not wholly on the board: move or size the drawing.`);
  const never = shapes.filter((s) => pocketKind(s, setup) === 'never');
  if (never.length) out.push(`${count(never.length, 'outline is', 'outlines are')} narrower than the ${inches(setup.detailBit)} bit and cannot be cut, and ${never.length === 1 ? 'is' : 'are'} left out of the files and the steps: make the drawing bigger, or set a smaller bit under Tools.`);
  const apart = shapes.filter((s) => s.apart);
  if (apart.length) out.push(`${count(apart.length, 'outline comes', 'outlines come')} apart into separate pieces where a neck is thinner than the ${inches(setup.detailBit)} bit: make the drawing bigger, or set a smaller bit under Tools.`);
  if (inlay.stock - inlay.depth > PROUD_MOST + 1e-4) out.push(`The pieces would stand more than ${inches(PROUD_MOST)} above the board, which is a lot to take down, with their thin parts unsupported while it is done: a deeper pocket or thinner wood would leave less.`);
  if (inlay.stock <= inlay.depth) out.push(`The inlay wood, ${inches(inlay.stock)} thick, would sit below the top of a pocket ${inches(inlay.depth)} deep: make the pocket shallower than the wood is thick.`);
  if (inlay.depth > size[1] - 0.25) out.push(`A pocket ${inches(inlay.depth)} deep leaves less than 1/4″ of a board ${inches(size[1])} thick under it.`);
  return out.length ? out.join(' ') : undefined;
}

/**
 * What fitting the outlines to the bit has changed, in a sentence or two for the inlay's card:
 * how many outlines, the radius their corners now have, and the most any of them moved. Nothing
 * when the inlay is cut as drawn (`Inlay.round` off) or has no outline.
 */
export function fitNote(inlay: Inlay, size: [number, number], setup: ShaperSetup): string | undefined {
  if (!rounds(inlay)) return undefined;
  const shapes = placedShapes(inlay, size, setup.detailBit);
  if (!shapes.length) return undefined;
  const changed = shapes.filter((s) => s.moved);
  if (!changed.length) return `Every outline can be cut with the ${inches(setup.detailBit)} bit as drawn.`;
  const most = Math.max(...changed.map((s) => s.moved!));
  return `${count(changed.length, 'outline is', 'outlines are')} changed to suit the ${inches(setup.detailBit)} bit: every corner is rounded to ${inches(setup.detailBit / 2)}, and anything thinner than the bit is left out. The most any outline moves is ${most < 1 / 64 ? 'less than 1/64″' : `about ${inches(Math.round(most * 64) / 64)}`}. The pockets and the pieces are cut from the same changed outlines.`;
}

/**
 * A pocket that narrows may be more than one place the bit can be: the Origin keeps the bit back
 * from the wall, so a neck narrower than that shuts off what lies beyond it (a tail, a leg). Each
 * such place is plunged into on its own, or wood is left standing in it.
 */
const APART = 'Look for parts of a pocket shut off from the rest by a narrow neck, a tail or a leg: the Origin will not carry the bit through the neck. At every depth, lift the bit and plunge again in each such part.';

/**
 * A size measured with a rule to check a placing, marked ≈ so that `showStep` rounds it for the
 * rule that will be used: to 1/32″, or to half a millimetre of the size itself. Rounded to 1/32″
 * here and converted afterward, 44.2 mm would be written 44.45.
 */
const ruled = (v: number) => `≈${Math.round(v * 1e4) / 1e4} inch`;

/** The actions that tape and scan a piece of work, whatever it is. `where` says what the tape goes on. */
const tapeAndScan = (where: string): string[] => [
  `Lay ShaperTape ${where}, in strips side by side running left to right as you stand at the work, no more than 3″ apart and none overlapping. The tape must be at the height of the surface being cut, and reach 6″ to 12″ past the cuts on the side away from you: the Origin's camera looks forward, away from you, and must always see tape.`,
  'On the Origin tap "Scan", then "New Scan", then "Start Scan". Move the Origin slowly over all the tape until every domino on the screen has turned blue, then press the green button on the right handle to finish.',
  'Look at the tape indicator, the domino at the top right of the screen: it should count 15 or more wherever a cut will be made. With fewer than 8, add tape and scan again.',
];

/**
 * The actions that bring a piece of work fixed to the Shelf of a Shaper Workstation level with
 * the Workstation's own tape and scan it: no tape is laid. `what` is the work, and `spare` where
 * tape can be added if the Origin sees too little of the Workstation's.
 */
const levelAndScan = (what: string, spare: string): string[] => [
  `Bring the top of the ${what} level with the Workstation's tape: set the Support Bar as an end stop above the Shelf, move the Lock Handle to "Adjustable", slide the Shelf up until the top of the ${what} touches the Support Bar, move the Lock Handle to "Locked", and take the Support Bar away.`,
  `On the Origin tap "Scan", then "New Scan", then "Start Scan". Move the Origin slowly over the Workstation's tape and over the ${what} until every domino on the screen has turned blue, then press the green button on the right handle to finish.`,
  `Look at the tape indicator, the domino at the top right of the screen, with the Origin over each place a cut will be made: it should count 15 or more. With fewer than 8, lay strips of ShaperTape ${spare}, tap "Scan" and then "Add to Scan", and scan them in.`,
];

/** The actions that put a bit in and tell the Origin about it. `kind` says what sort of bit when it is not a plain straight one: how its flutes are wound, or words of its own led by a space. */
const fitBit = (bit: number, speed: number, kind: Flute | string = 'straight'): string[] => [
  `Switch the spindle off and unplug it, fit the ${FLUTES.some((f) => f.flute === kind) ? bitName(bit, kind as Flute) : `${inches(bit)}${kind}`} bit, and put the spindle back and plug it in.`,
  `Tap "Cut". Tap the bit diameter and set it to ${across(bit)}, exactly. If you have measured what this bit really cuts, set that.`,
  'With the Origin sitting flat on the work and your hands off the handles, tap "Z Touch" and wait for the green tick. This is done every time a bit is changed.',
  `Turn the speed dial on the spindle to ${speed}.`,
];

/** How a cut is made once it is set: the same words every time, so each action stands on its own. */
const CUT = 'Switch the spindle on, put the Origin over the outline, press the green button to plunge, wait for the bar on the screen to go, and follow the dashed line right round, keeping the small dot inside the circle. Press the orange button on the left handle to lift the bit.';

/**
 * How the board is fixed down and shown to the Origin, on the bench with tape laid on it or on a
 * Workstation: a title, a sentence and the actions. `near` is the edge toward the person and
 * `left` the end on their left. Top face up that is edge B and end A, or edge A and end B with
 * the board turned end for end (`Inlay.turned`). Bottom face up, the board is turned over on its
 * length: edge A is toward the person and end A stays on the left.
 */
const scanBoard = (setup: ShaperSetup, size: [number, number], near: 'A' | 'B' = 'B', left: 'A' | 'B' = 'A'): { title: string; summary: string; actions: string[] } => (setup.workstation ? {
  title: 'scan the board on the Workstation',
  summary: 'Fix the board to the Workstation and show it to the Origin. The Workstation has its own tape, so none is laid on the board.',
  actions: [
    `Fix the board to the Shelf of the Workstation ${near === 'B' || left === 'B' ? 'top' : 'bottom'} face up, with edge ${near === 'B' ? 'A' : 'B'} toward the Workstation's tape, edge ${near} toward you and end ${left} on your left: thin double-sided tape under it, or clamps kept clear of where the Origin will run. Where the board, ${inches(size[0])} × ${inches(size[1])}, is bigger than the Shelf, prop up whatever hangs past the Shelf so that the board cannot tip or move.`,
    ...levelAndScan('board', 'across the face of the board, clear of the cuts'),
  ],
} : {
  title: 'tape and scan the board',
  summary: 'Fix the board down and show it to the Origin.',
  actions: [
    `Lay the board on the bench ${near === 'B' || left === 'B' ? 'top' : 'bottom'} face up, with edge ${near} toward you and end ${left} on your left, and clamp or wedge it so that it cannot move. Keep the clamps clear of where the Origin will run.`,
    ...tapeAndScan(`across the face of the board, over where the cuts go as well, and on scraps of the same thickness set against edge ${near === 'B' ? 'A' : 'B'}, the edge away from you, for the tape to reach past the board`),
  ],
});

/**
 * The actions that set the Origin's grid from the edge toward the person (`near`) and the end on
 * their left (`left`, see `scanBoard`), so that a drawing of the whole face can be placed by
 * numbers: the grid's zero is the corner where that end meets that edge.
 */
const gridFrom = (near: 'A' | 'B', left: 'A' | 'B' = 'A'): string[] => GRID_B
  .map((a) => (near === 'B' ? a : a.replace(/edge B/g, 'edge @').replace(/edge A/g, 'edge B').replace(/edge @/g, 'edge A')))
  .map((a) => (left === 'A' ? a : a.replace(/end B/g, 'end @').replace(/end A/g, 'end B').replace(/end @/g, 'end A')));
/** Those actions with the top face up and the board as it is drawn: edge B toward the person and end A on their left. */
const GRID_B = [
  'Switch the spindle off and unplug it. Fit the engraving bit upside down, its smooth shank pointing down: that is the probe. The spindle stays switched off for all of this step.',
  `Tap "Design", then "Grid". Check the bit diameter on the screen reads ${across(0.25)}.`,
  'Hold the Origin at each of the three places it is about to touch, the points below, and look at the tape indicator, the domino at the top right of the screen: the Origin must see tape at each as it must where it cuts. Where it does not, add tape and scan again.',
  'Hold the Origin with the probe just off edge B. Press the green button to lower the probe until it is beside the edge, then tap "Set Depth".',
  'Point 1: slide the Origin until the probe touches edge B gently, near end A, and press the green button.',
  'Point 2: touch edge B again, near end B, as far from point 1 as you can, and press the green button.',
  'Point 3: touch end A, near edge B, and press the green button.',
  'Look at the grid on the screen: its zero should be at the corner where end A meets edge B, with X running along edge B toward end B and Y running toward edge A. If it is not, tap "Grid" and probe again.',
];

/** The actions that put a file of a whole face of the board on the grid, its corner on the grid's zero. `check` is what to measure before it is placed. */
const placeFile = (file: string, check: string): string[] => [
  `Tap "Import", then "My Files", and choose "${file}".`,
  'Tap "Anchor" and choose the bottom left corner.',
  'Tap "Position". Tap "X" and type 0, then tap "Y" and type 0.',
  `Check it before placing it: the blue outline on the screen should lie on the edges of the board${check}.`,
  'Press the green button to place it.',
];

/**
 * Whether a juice groove cut in the top runs through an inlay: whether any outline reaches into
 * the band the bit cuts, taken as the ring between the groove's outer and inner edges. A groove
 * in the bottom never does.
 */
export function grooveCrossesInlay(path: GroovePath, inlay: Inlay, size: [number, number]): boolean {
  if (path.bottom) return false;
  const a = path.width / 2;
  return placedShapes(inlay, size).some(({ box: b }) => {
    const reaches = b.x < path.x1 + a && b.x + b.width > path.x0 - a && b.y < path.z1 + a && b.y + b.height > path.z0 - a;
    const within = b.x >= path.x0 + a && b.x + b.width <= path.x1 - a && b.y >= path.z0 + a && b.y + b.height <= path.z1 - a;
    return reaches && !within;
  });
}

/** How much deeper than the groove the last pass is set, to clean up its bottom: a tenth of a millimetre. */
const GROOVE_CLEAN = 0.1 / 25.4;

/** What the juice groove's file is called, after the board. */
export const grooveName = (board: string) => `${board} - juice groove.svg`;

/**
 * The file of a juice groove, for the Origin: the whole face of the board at its true size, with
 * the board's outline in blue, which the Origin reads as a guide and does not cut, and the line
 * the centre of the bit follows in grey with no fill, which it reads as a cut on the line, at the
 * groove's depth. End A is on the left. For a groove in the top edge B is at the bottom; for one
 * in the bottom face the board is turned over on its length, so edge A is. Placed with its bottom
 * left corner on the board's, the groove is where the design has it, lined up with the pattern
 * or not. A corner turned at a radius is a quarter circle drawn as one curve.
 */
export function grooveSvg(path: GroovePath, size: [number, number]): string {
  const [X, Z] = size;
  // Down the file is from edge A to edge B for the top, and from edge B to edge A for the bottom.
  const y0 = path.bottom ? Z - path.z1 : path.z0, y1 = path.bottom ? Z - path.z0 : path.z1;
  const { x0, x1 } = path, r = Math.max(0, Math.min(path.rc, (x1 - x0) / 2, (y1 - y0) / 2)), k = r * 0.5522847498;
  /** Two numbers of the file, in millimetres. */
  const p = (x: number, y: number) => `${mm(x)} ${mm(y)}`;
  const d = r > 1e-9
    ? `M${p(x0 + r, y0)}L${p(x1 - r, y0)}C${p(x1 - r + k, y0)} ${p(x1, y0 + r - k)} ${p(x1, y0 + r)}L${p(x1, y1 - r)}C${p(x1, y1 - r + k)} ${p(x1 - r + k, y1)} ${p(x1 - r, y1)}L${p(x0 + r, y1)}C${p(x0 + r - k, y1)} ${p(x0, y1 - r + k)} ${p(x0, y1 - r)}L${p(x0, y0 + r)}C${p(x0, y0 + r - k)} ${p(x0 + r - k, y0)} ${p(x0 + r, y0)}Z`
    : `M${p(x0, y0)}L${p(x1, y0)}L${p(x1, y1)}L${p(x0, y1)}Z`;
  return [
    svgOpen(X, Z),
    `<path d="M0 0H${mm(X)}V${mm(Z)}H0Z" fill="none" stroke="#0000ff" stroke-width="0.05" id="board" data-role="guide" />`,
    `<path d="${d}" fill="none" stroke="#808080" stroke-width="0.05" shaper:cutDepth="${mm(path.depth)}mm" id="juice-groove" data-role="groove" data-bit="${mm(path.width)}mm" />`,
    '</svg>', '',
  ].join('\n');
}

/** The juice groove's file, named after the board: what the steps of a groove cut from a file name. */
export const grooveFile = (path: GroovePath, size: [number, number], board: string): ShaperFile => ({ name: grooveName(board), text: grooveSvg(path, size), type: 'image/svg+xml' });

/**
 * A juice groove cut with the Origin, in the order it is done: the board scanned, the grid set
 * from its edges, a rectangle drawn on the Origin itself and put on the grid, and the groove
 * routed inside that rectangle with a round-bottomed bit, a pass at a time and then once more a
 * hair deeper. No template is needed, and here no file. When the groove is the same distance from
 * every edge the rectangle is the board, on the grid's zero, and that distance is the offset;
 * otherwise, or when the groove turns its corners at a radius, the rectangle is the groove's
 * outer edge. `before` is the board as it comes to the groove and `cut` the stage that has the
 * groove in it, which says where it goes (`groovePath`).
 *
 * With `file`, the name of the groove's own file (`grooveFile`), nothing is drawn on the tool:
 * the file is put on the grid and the bit follows its line, which is the middle of the groove.
 * That is how a groove lined up with the pattern is cut, each of whose sides is its own distance
 * from its edge.
 */
export function grooveStages(before: Stage, cut: Stage, setup: ShaperSetup, file?: string): Stage[] {
  const path = cut.groovePath;
  if (!path) return [cut];
  const [X, , Z] = cut.size;
  const a = path.width / 2;
  /** A stage before the cut: the board as it comes, with what is said and done. Its sizes are written as the Origin is read. */
  const stage = (title: string, summary: string, actions: string[]): Stage => ({
    kind: 'panel', slices: before.slices, size: before.size, title: `Juice groove: ${title}`, summary, actions, finish: 'groove', finishing: before.finishing, job: 'groove',
    ...(before.inlay ? { inlay: before.inlay } : {}),
  });
  // Bottom face up, the board is turned over on its length: edge A is toward the person, and distances up the screen are from edge A.
  const near = path.bottom ? 'A' : 'B';
  const scan = scanBoard(setup, [X, Z], near);
  const grid = gridFrom(near);
  const rounded = before.finishing?.applied.corners.on;
  /** One distance if both are the same, otherwise both. */
  const pair = (v: number[]) => (Math.abs(v[0] - v[1]) < 1e-6 ? inches(v[0]) : `${inches(v[0])} and ${inches(v[1])}`);
  // From each edge of the board to the groove's outer edge: end A and end B, then edge A and edge B.
  const ends = [path.x0 - a, X - path.x1 - a], sides = [path.z0 - a, Z - path.z1 - a];
  const even = path.rc <= 1e-9 && [ends[1], sides[0], sides[1]].every((v) => Math.abs(v - ends[0]) < 1e-6);
  // The rectangle drawn on the Origin: the board itself, or the groove's outer edge.
  const box = even ? { w: X, h: Z, x: 0, y: 0, r: 0, offset: ends[0] } : { w: X - ends[0] - ends[1], h: Z - sides[0] - sides[1], x: ends[0], y: path.bottom ? sides[0] : sides[1], r: path.rc > 1e-9 ? path.rc + a : 0, offset: 0 };
  const corners = path.rc > 1e-9
    ? `The centre of the bit turns each corner at a ${inches(path.rc)} radius.`
    : `The ${file ? 'line' : 'rectangle'}'s corners are square, so the bit leaves the groove's outside corners rounded to its own ${inches(a)} radius and the inside corners sharp.`;
  const deep = passes(path.depth, setup.groovePass);
  const last = inches(path.depth + GROOVE_CLEAN);
  const round = 'Go all the way round, back to where the cut began.';
  /** The passes and the last one a hair deeper, by hand or with AutoPass: the same whatever line is followed. */
  const down = setup.autoPass ? [
    `Set "Depth" to ${inches(path.depth)}. Tap the AutoPass button at the top left of the screen so that it shows blue, tap the passes button beside it, and set "Pass Depth" to ${inches(setup.groovePass)}: ${deep.length} ${deep.length === 1 ? 'pass' : 'passes'}.`,
    `Switch the spindle on, put the Origin over the line, press the green button to plunge, and follow the dashed line round and round, keeping the small dot inside the circle. Each time you come back to where a pass began the Origin ramps down to the next depth by itself, and it lifts the bit after the last pass.`,
    `Final pass: tap the AutoPass button to turn it off, and set "Depth" to ${last}, a tenth of a millimetre deeper. ${CUT} ${round}`,
  ] : [
    ...deep.map((d, i) => `Pass ${i + 1} of ${deep.length}: set "Depth" to ${depthOf(d)}. ${CUT} ${round}`),
    `Final pass: set "Depth" to ${last}, a tenth of a millimetre deeper. ${CUT} ${round}`,
  ];
  /** What the screen reads for each of those cuts, given the cut type and offset of the line followed. */
  const screens = (type: OriginScreen['type'], offset: string): OriginScreen[] => {
    const set = { type, offset, bit: across(path.width) };
    return setup.autoPass
      ? [{ ...set, name: 'Every pass but the last', depth: inches(path.depth), auto: inches(setup.groovePass) }, { ...set, name: 'Final pass', depth: last }]
      : [...deep.map((d, i) => ({ ...set, name: `Pass ${i + 1} of ${deep.length}`, depth: depthOf(d) })), { ...set, name: 'Final pass', depth: last }];
  };
  const off = `Switch the spindle off. ${setup.workstation ? 'Take the board off the Workstation' : 'Peel off the ShaperTape and unclamp the board'}.`;
  if (file) {
    // The line in the file is the middle of the groove: from end A, and from the edge toward the person.
    const lineX = path.x0, lineY = path.bottom ? path.z0 : Z - path.z1;
    return [
      stage(scan.title, `${scan.summary} The board must not move until the groove is cut.`, scan.actions),
      stage('set the grid from the edges of the board',
        'Tell the Origin where the board is by touching two of its edges, so that the file can be placed by numbers.',
        rounded ? [...grid, 'The corners of the board are already rounded: make every touch on the straight part of an edge, clear of the curve.'] : grid),
      stage('place the juice groove file',
        `Put "${file}" on the grid. It is the whole ${path.bottom ? 'bottom face' : 'top'} of the board with the middle of the groove drawn on it, so with its corner on the grid's zero the groove is where the design has it.`,
        placeFile(file, `, and the groove's line should be ${ruled(lineX)} in from end A and ${ruled(lineY)} in from edge ${near}: measure it on the board`)),
      {
        ...cut, title: 'Juice groove: rout the groove', job: 'groove',
        summary: `Rout the juice groove in the ${path.bottom ? 'bottom face' : 'top'} with the Origin and a ${inches(path.width)} juice groove bit, ${inches(path.depth)} deep, along the line in the file all the way round${setup.autoPass ? ', with AutoPass taking it down a pass at a time' : ''}, then once more a hair deeper to clean up the bottom. `
          + `The line is the middle of the groove. Its outer edge is ${pair(ends)} in from the two ends and ${pair(sides)} in from the two long sides. ${corners}`,
        actions: [
          ...fitBit(path.width, setup.speed, ' juice groove (round-bottomed)'),
          'Tap the groove\'s line and check its cut type reads "On-line": the file marks it so. Set "Offset" to 0.',
          ...down,
          off,
        ],
        screens: screens('On-line', '0'),
      },
    ];
  }
  return [
    stage(scan.title, `${scan.summary} The board must not move until the groove is cut.`, scan.actions),
    stage('set the grid from the edges of the board',
      'Tell the Origin where the board is by touching two of its edges, so that the rectangle can be placed by numbers.',
      rounded ? [...grid, 'The corners of the board are already rounded: make every touch on the straight part of an edge, clear of the curve.'] : grid),
    stage('draw the rectangle on the Origin',
      even
        ? `Draw a rectangle the size of the board on the Origin and put its corner on the grid's zero. The groove is cut inside it, ${inches(box.offset)} in from its line.`
        : `Draw a rectangle on the Origin that is the outer edge of the groove, ${inches(box.w)} × ${inches(box.h)}, and put it on the grid by numbers. The groove is cut just inside its line.`,
      [
        'Tap "Design", then "Create", then "Rectangle".',
        `Tap "Width", type ${inches(box.w)} and tap "Done". Tap "Height", type ${inches(box.h)} and tap "Done". ${box.r > 0 ? `Tap "Radius", type ${inches(box.r)} and tap "Done".` : 'Leave "Radius" at 0.'} Width is the size along edge ${near}, the edge toward you.`,
        'Tap "Anchor" and choose the bottom left corner.',
        `Tap "Position". Tap "X" and type ${box.x ? inches(box.x) : '0'}, then tap "Y" and type ${box.y ? inches(box.y) : '0'}.`,
        even
          ? 'Check it before placing it: the rectangle on the screen should lie on the edges of the board all round.'
          : `Check it before placing it: the rectangle on the screen should sit ${ruled(box.x)} in from end A and ${ruled(box.y)} in from edge ${near}: measure it on the board.`,
        'Tap "Place".',
      ]),
    {
      ...cut, title: 'Juice groove: rout the groove', job: 'groove',
      summary: `Rout the juice groove in the ${path.bottom ? 'bottom face' : 'top'} with the Origin and a ${inches(path.width)} juice groove bit, ${inches(path.depth)} deep, inside the rectangle all the way round${setup.autoPass ? ', with AutoPass taking it down a pass at a time' : ''}, then once more a hair deeper to clean up the bottom. `
        + `Its outer edge is ${pair(ends)} in from the two ends and ${pair(sides)} in from the two long sides. ${corners}`,
      actions: [
        ...fitBit(path.width, setup.speed, ' juice groove (round-bottomed)'),
        `Tap the rectangle and set its cut type to "Inside". Set "Offset" to ${box.offset ? inches(box.offset) : '0'}.${box.offset ? ` The cut line on the screen should move inside the rectangle by that much, which puts the outer edge of the groove ${inches(box.offset)} from the edge of the board: if it moves outside instead, use the other sign.` : ''}`,
        ...down,
        off,
      ],
      screens: screens('Inside', box.offset ? inches(box.offset) : '0'),
    },
  ];
}

/**
 * The stages of an inlay, in the order they are done, following the stage `prev` (a flat glued
 * panel `prev.size` big). `board` is what the files are called after. Each stage has its actions
 * one by one. From the stage that cuts the pockets on, the stage carries the outlines for the
 * view to draw. An inlay with nothing in it gives no stages.
 */
export function inlayStages(prev: Stage, inlay: Inlay, setup: ShaperSetup, names: Names, board: string): Stage[] {
  const size: [number, number] = [prev.size[0], prev.size[2]];
  if (!inlay.on) return [];
  const shapes = placedShapes(inlay, size, setup.detailBit);
  if (!shapes.length) return [];
  const woods = inlayWoods(inlay);
  const called = woodWords(woods.map((w) => w.wood), names);
  // A wood with no piece the bit can cut has no sheet: there is nothing to mill or rout for it.
  const sheets = woods.map(({ wood }) => sheetFor(wood, shapes, setup)).filter((s) => s.pieces.length);
  const kinds = new Map(shapes.map((s) => [s.key, pocketKind(s, setup)]));
  const cuttable = shapes.filter((s) => kinds.get(s.key) !== 'never');
  const large = cuttable.filter((s) => kinds.get(s.key) === 'large');
  /** The bit that clears each large pocket, and the larger bits used, the widest first: each is its own step. */
  const clears = new Map(large.map((s) => [s.key, clearingBit(s, setup)]));
  const clearBits = [...new Set(clears.values())].sort((a, b) => b - a);
  // What the small bit still has to empty: the pockets no larger bit cleared, and those where a
  // larger bit, kept back from the wall as the Origin keeps it, left wood that the cut round the
  // wall will not take either: a leg wider than twice the small bit but too narrow for the large one.
  const small = cuttable.filter((s) => kinds.get(s.key) === 'small' || (kinds.get(s.key) === 'large' && leftOf(s.d, clears.get(s.key)!, setup.detailBit, POCKET_MARGIN * clears.get(s.key)!) > EMPTY));
  const detail = bitName(setup.detailBit, setup.detailFlute);
  /** What to know about the dust of a down-spiral bit, which stays in the cut: a sentence for a step's summary. */
  const dust = (flute: Flute, where: string) => (flute === 'down' ? ` A down-spiral bit presses its dust down into ${where}: keep the dust extractor on, and vacuum ${where} out between passes.` : '');
  const proud = inlay.stock - inlay.depth;
  /** Outlines as the view draws them on the board: empty pockets, or filled with their woods. */
  const drawn = (which: Placed[], filled: boolean) => ({ shapes: which.map((s) => ({ d: s.d, wood: s.wood })), filled });
  let shown: Stage['inlay'];
  /** One stage of the inlay: the board as it is, with what is said and done. Its sizes are typed into the Origin, so they are written as the Origin is read. */
  const stage = (title: string, summary: string, actions: string[], more: Partial<Stage> = {}): Stage => ({
    kind: 'panel', slices: prev.slices, size: prev.size, title, summary, actions, finish: 'inlay', finishing: prev.finishing, job: 'inlay',
    ...(shown ? { inlay: shown } : {}), ...more,
  });
  const out: Stage[] = [];

  // ---- the wood for the pieces
  const stock: StockLine[] = sheets.map((s) => ({ species: s.wood, count: 1, thickness: inlay.stock, width: s.width, length: s.length, use: 'Inlay' }));
  /** A sheet as a piece of wood lying beside the board. */
  const beside = (which: Sheet[]): Slice[] => which.map((s, i) => ({ pieces: [box([0, 0, i * 0.01], [s.length, inlay.stock, s.width + i * 0.01], s.wood, [1, 0, 0], 0.5)] }));
  out.push(stage('Inlay: mill the wood for the pieces',
    `Mill a piece of each inlay wood ${inches(inlay.stock)} thick, its grain along its length: ${sheets.map((s) => `${names(s.wood)} ${inches(s.width)} wide and ${inches(s.length)} long`).join(', ')}. `
    + `They are in the cut list with the rest of the wood, and are best milled with it. Each is big enough for its pieces with room to spare all round, and thicker than the pockets are deep, so the pieces will stand a little above the board until they are made flush.`,
    // Milling is the planer's and the saw's work, not the Origin's: each size is written as its own tool is read.
    [], { stock, beside: beside(sheets), warning: inlayProblems(inlay, prev.size, setup), job: 'mill' }));

  /**
   * Holding a wood's piece to the scrap under it with painter's tape on both and CA glue between:
   * it holds against the bit, and peels away afterward without the force that breaks a thin part.
   * Carpet tape holds so hard that a thin part breaks before the tape lets go.
   */
  const stuckDown = (wood: string): string[] => [
    `Cover the whole bottom face of the ${wood} piece with painter's tape, and a patch of the scrap as big, and rub both tapes down hard.`,
    `Spread CA glue thinly over the tape on the scrap, press the ${wood} piece onto it tape to tape, and hold it for half a minute. This is all that holds each piece once it is cut free. Do not use carpet tape: it grips so hard that a thin part breaks when the piece is lifted.`,
  ];

  // ---- the pieces, a wood at a time
  const through = inlay.stock + THROUGH;
  // The rough cuts stop a little short of the wood's thickness: only the clean cut goes through.
  const downs = passes(Math.max(inlay.stock - SKIN, inlay.stock / 2), setup.pass);
  // The depth that leaves the skin is typed out in decimals: written as a size it would be rounded to the design's step, 15/64″ to 1/4″, and the skin with it.
  const short = typed(downs[downs.length - 1]).replace('+', '');
  for (const s of sheets) {
    const n = s.pieces.filter((p) => kinds.get(p.shape.key) !== 'never').length;
    out.push(stage(`Inlay: rout the ${names(s.wood)} pieces`,
      `Cut ${n === 1 ? `the ${names(s.wood)} piece` : `the ${n} ${names(s.wood)} pieces`} out of the ${names(s.wood)} milled for them, with the Origin and the ${detail} bit: a rough cut just outside each line, then a clean cut on it.`
      + dust(setup.detailFlute, 'the cut') + (setup.detailFlute === 'up' ? ' An up-spiral bit pulls upward on a piece as it comes free: press the wood hard onto its tape before you start.' : ''),
      [
        ...(setup.workstation ? [
          'Stick a thin flat piece of scrap to the Shelf Top of the Workstation with thin double-sided tape. The scrap keeps the bit out of the Shelf Top.',
          ...stuckDown(names(s.wood)),
          ...levelAndScan(`${names(s.wood)} piece`, 'on scraps of the same thickness as the piece, set against it'),
        ] : [
          'Clamp a flat board of scrap to the bench.',
          ...stuckDown(names(s.wood)),
          'Set scraps of the same thickness as the piece against it, on the side away from you and at both ends, for the ShaperTape to lie on.',
          ...tapeAndScan('on those scraps'),
        ]),
        `Tap "Import", then "My Files", and choose "${piecesName(board, called(s.wood))}". Move the Origin until every outline on the screen lies on the wood, then press the green button to place it.`,
        ...fitBit(setup.detailBit, setup.speed, setup.detailFlute),
        'Tap each outline and check its cut type reads "Outside": the file marks them so.',
        ...downs.map((d, i) => `Rough cut, pass ${i + 1} of ${downs.length}: set "Offset" to ${typed(setup.rough)} and "Depth" to ${i === downs.length - 1 ? short : depthOf(d)}${i === downs.length - 1 ? ', which stops just short of the bottom of the wood: the skin left holds every piece, and its thin parts, until the clean cut' : ''}. ${CUT} Do every outline.`),
        `Clean cut: set "Offset" to 0 and "Depth" to ${typed(through).replace('+', '')}, which is ${typed(THROUGH).replace('+', '')} more than the wood is thick. This is the cut that frees the pieces. ${CUT} Do every outline. Holding the green button down lets the Origin steer itself round a tight curve.`,
        'Switch the spindle off. Slide a thin blade flat under each piece, starting under its widest part and working out to the thin ones: a leg or a stem lifted by its end snaps across the grain.',
        'Peel the tape off the bottom face of each piece, and keep the pieces of this wood together.',
      ], {
        beside: beside([s]),
        screens: [
          ...downs.map((d, i) => ({ name: `Rough cut, pass ${i + 1} of ${downs.length}`, type: 'Outside' as const, offset: typed(setup.rough), depth: i === downs.length - 1 ? short : depthOf(d), bit: across(setup.detailBit) })),
          { name: 'Clean cut', type: 'Outside', offset: '0', depth: typed(through).replace('+', ''), bit: across(setup.detailBit) },
        ],
      }));
  }

  // ---- the board
  // Turned end for end, the board lies with edge A toward the person and end B on their left.
  const near = inlay.turned ? 'A' : 'B', left = inlay.turned ? 'B' : 'A';
  // From the scan to the fit the board stays where it lies at the Origin: each picture is drawn that way round, its edges named.
  const lies: Partial<Stage> = { lies: inlay.turned ? 'turned' : 'drawn' };
  const scan = scanBoard(setup, size, near, left);
  const test = testPockets(inlay, size, setup.detailBit);
  // The trial cut is offered, not ordered: it is the next steps done on scrap, with the file that has the pockets alone.
  const trial = test ? ` The fit can be tried in scrap before this: "${testName(board)}" is the same pockets alone, on a piece of scrap at least ${inches(test.length)} long and ${inches(test.width)} wide. Its blue outline is that piece, not the board, and the pockets are 1″ in from its corner.` : '';
  out.push(stage(`Inlay: ${scan.title}`, `${scan.summary}${inlay.turned ? ' The board is turned end for end for this. The inlay ends up where the design has it all the same.' : ''} From here until every piece fits, the board and ${setup.workstation ? 'the Shelf' : 'its tape'} must not move.${trial}`, scan.actions, lies));
  out.push(stage('Inlay: set the grid from the edges of the board',
    'Tell the Origin where the board is by touching two of its edges, so that the file can be placed by numbers.', gridFrom(near, left), lies));
  /** How far an outline is from the grid's zero, along the board and across it: from end A and edge B, or from end B and edge A with the board turned. */
  const fromZero = (s: Placed): [number, number] => (inlay.turned ? [size[0] - s.box.x - s.box.width, s.box.y] : [s.box.x, size[1] - s.box.y - s.box.height]);
  const first = [...cuttable].sort((a, b) => (fromZero(a)[0] + fromZero(a)[1]) - (fromZero(b)[0] + fromZero(b)[1]))[0];
  out.push(stage('Inlay: place the pockets file',
    `Put "${pocketsName(board)}" on the grid. It is the whole top of the board${inlay.turned ? ', drawn turned end for end as the board lies' : ''}, so with its corner on the grid's zero every pocket is where the design has it.`,
    placeFile(pocketsName(board), first ? `, and the pocket nearest the grid's zero should start ${ruled(fromZero(first)[0])} from end ${left} and ${ruled(fromZero(first)[1])} from edge ${near}: measure it on the board` : ''), lies));
  const deep = passes(inlay.depth, setup.pass);
  for (const bit of clearBits) {
    const mine = large.filter((s) => clears.get(s.key) === bit);
    // The wide bit is a bottom-cleaning one, with straight flutes; the clearing bit is wound as the setup says.
    const flute: Flute = bit === setup.clearBit ? setup.clearFlute : 'straight';
    const least = Math.round(Math.min(...mine.map((s) => reach(s, bit))) * 100);
    // The picture is this bit's pockets alone: the step says to tap the ones it shows.
    shown = drawn(mine, false);
    out.push(stage(clearBits.length > 1 ? `Inlay: clear the large pockets with the ${inches(bit)} bit` : 'Inlay: clear the large pockets',
      `Empty the middle of ${mine.length === 1 ? 'the large pocket' : `the ${mine.length} large pockets`}${clearBits.length > 1 ? ' this bit suits' : ''} with the ${bitName(bit, flute)} bit, ${depthOf(inlay.depth)} deep. `
      + (least < 99 ? `This clears ${mine.length === 1 ? `about ${least}% of it` : `${least}% or more of each`}: the Origin keeps the bit back from the wall all the way round, and out of any part narrower than the bit. ` : '')
      + `What is left is for the ${inches(setup.detailBit)} bit, in the next step.` + dust(flute, 'the pocket'),
      [
        ...fitBit(bit, setup.speed, flute),
        `Tap ${mine.length === 1 ? 'the large outline' : `each of the ${mine.length} large outlines`} shown in this step's picture, and set its cut type to "Pocket". Set "Offset" to 0.`,
        APART,
        ...deep.map((d, i) => `Pass ${i + 1} of ${deep.length}: set "Depth" to ${depthOf(d)}. Switch the spindle on, put the Origin over the pocket, press the green button to plunge, and move the bit back and forth until the whole pocket shows as cut. The Origin will not let the bit cross the line. Press the orange button on the left handle to lift the bit.`),
        'Switch the spindle off.',
      ], { ...lies, screens: deep.map((d, i) => ({ name: `Pass ${i + 1} of ${deep.length}`, type: 'Pocket', offset: '0', depth: depthOf(d), bit: across(bit) })) }));
  }
  shown = drawn(cuttable, false);
  // Which outlines the small bit clears, said so that each can be found: the ones a larger bit has been in, and the ones no larger bit suited.
  const again = small.filter((s) => kinds.get(s.key) === 'large'), fresh = small.filter((s) => kinds.get(s.key) !== 'large');
  const toClear = [
    ...(again.length ? [again.length === 1
      ? `the ${large.length === 1 ? 'large outline' : 'one large outline'} cleared ${clearBits.length > 1 ? 'with a larger bit' : 'in the last step'} that still has wood standing in its narrow parts`
      : `each of the ${again.length} large outlines cleared ${clearBits.length > 1 ? 'with a larger bit' : 'in the last step'} that still have wood standing in their narrow parts`] : []),
    ...(fresh.length ? [`${fresh.length === 1 ? 'the outline' : `each of the ${fresh.length} outlines`} ${large.length ? 'no larger bit has been in that is' : 'too wide for the bit to empty by going round the wall, those'} more than ${inches(2 * setup.detailBit)} across`] : []),
  ].join(', and ');
  // A bit that lifts the fibres goes round the wall shallow first, unless the pocket is no deeper than that.
  const walls = lifts(setup.detailFlute) && deep[0] > SCORE + 1e-9 ? [SCORE, ...deep] : deep;
  out.push(stage(large.length ? 'Inlay: rout the small pockets and every wall' : 'Inlay: rout the pockets',
    `Cut ${large.length ? (small.length ? 'the rest of the pockets, and the wall of every one,' : 'the wall of every pocket, and with it what a larger bit could not reach,') : cuttable.length === 1 ? 'the pocket' : `the ${cuttable.length} pockets`} with the ${detail} bit, ${depthOf(inlay.depth)} deep.`
    + (lifts(setup.detailFlute) ? ` ${setup.detailFlute === 'up' ? 'An up-spiral bit lifts' : 'The tip of a compression bit is up-spiral, and lifts'} the wood's fibres at the top edge of a cut, which is the edge that shows: the first cut round each wall is a shallow one, which lifts them least.` : '')
    + dust(setup.detailFlute, 'the pocket'),
    [
      ...fitBit(setup.detailBit, setup.speed, setup.detailFlute),
      ...(small.length ? [
        `Tap ${toClear}, and set its cut type to "Pocket". Set "Offset" to 0.`,
        APART,
        ...deep.map((d, i) => `Clearing, pass ${i + 1} of ${deep.length}: set "Depth" to ${depthOf(d)}. Switch the spindle on and, in each of those pockets, press the green button to plunge and move the bit back and forth until the whole pocket shows as cut. Press the orange button on the left handle to lift the bit.`),
      ] : []),
      `Tap every outline and set its cut type to "Inside". Set "Offset" to 0.`,
      ...walls.map((d, i) => `Wall, pass ${i + 1} of ${walls.length}: set "Depth" to ${depthOf(d)}${i === 0 && walls.length > deep.length ? ', a shallow cut that leaves the top edge clean' : ''}. ${CUT} Do every pocket.`),
      `Switch the spindle off. Leave the board${setup.workstation ? ' and the Shelf' : ', its clamps and its tape'} exactly as they are.`,
    ], {
      ...lies,
      screens: [
        ...(small.length ? deep.map((d, i): OriginScreen => ({ name: `Clearing, pass ${i + 1} of ${deep.length}`, type: 'Pocket', offset: '0', depth: depthOf(d), bit: across(setup.detailBit) })) : []),
        ...walls.map((d, i): OriginScreen => ({ name: `Wall, pass ${i + 1} of ${walls.length}`, type: 'Inside', offset: '0', depth: depthOf(d), bit: across(setup.detailBit) })),
      ],
    }));
  out.push(stage('Inlay: fit the pieces',
    'Try every piece in its pocket, dry, and cut wider any pocket that is too tight. A piece should start all the way round under light pressure from a finger, binding nowhere, and is not pushed home until there is glue under it. A piece that has to be forced breaks at its thin parts.',
    [
      `Clean the dust out of the pockets. Try each piece in its own pocket, turned the way its grain runs along the board${inlay.turned ? ', which is half a turn from the way it lay when it was cut, as the board is turned' : ''}, pushing it in only far enough to see that it starts.`,
      `If you cut a test pocket and found the offset that fits, set that "Offset" now, with the cut type at "Inside" and the "Depth" at ${depthOf(inlay.depth)}, and cut round every wall once more. If a piece is still tight after that, go on from that figure by the same small step as below, not from zero.`,
      `For a piece that will not start: tap its outline, leave the cut type at "Inside" and the "Depth" at ${depthOf(inlay.depth)}, set "Offset" to ${typed(-setup.fitStep)}, and cut round the wall again. Try the piece. If it is still tight, go to ${typed(-2 * setup.fitStep)}, then ${typed(-3 * setup.fitStep)}, and so on by the same small step. The screen shows the cut line moving outward from the outline: if it moves inward instead, use the other sign.`,
      // Outlines fitted to the bit have no corner the bit could not cut: only ones cut as drawn need a file or a chisel.
      ...(rounds(inlay) ? [] : [`Where an outline has a sharp corner, the bit has left the pocket's corner rounded to its own ${inches(setup.detailBit / 2)} radius, or left that much on the piece: ease the corner of the piece with a file, or pare the pocket square with a chisel.`]),
      `When every piece starts in its pocket, ${setup.workstation ? 'take the board off the Workstation' : 'peel off the ShaperTape and unclamp the board'}.`,
    ], lies));
  shown = drawn(cuttable, true);
  out.push(stage('Inlay: glue the pieces in',
    'Glue every piece into its pocket and leave it to set.',
    [
      'Brush a thin coat of wood glue over the bottom and the wall of a pocket.',
      'Set its piece in, its grain running along the board, and press it home with your fingers, working from its widest part out to the thin ones, until it sits on the bottom of the pocket. Do not hammer it: a thin part that is tight breaks before it goes in.',
      'Do the rest the same way, wiping off the glue that squeezes out as you go.',
      'Lay waxed paper and a flat board over the pieces, clamp it down, and leave it until the glue has set.',
    ]));
  out.push(stage('Inlay: make the pieces flush',
    `Take the pieces down to the top of the board: they stand ${inches(proud)} above it.`,
    [
      'Scribble pencil lines across every piece and the board round it.',
      'Sand or plane the pieces down until they are level with the board all over: light passes through a drum sander, or a block plane and then a sanding block. Stop when the pencil lines are gone from the pieces and from the board round them.',
    ]));
  return out;
}
