import { inches } from './fractions';
import { box } from './geometry';
import { inlayWoods, offBoard, placedShapes, rounds, type Placed } from './inlay';
import { movedPath } from './svg';
import { leftOf, reachOf } from './bitfit';
import { boardAt, exact, fitOut, freeReach, groovePlan, limitsOf, pocketPlan, RATING_WORDS, SIDE_WORDS, type PilotPlan, type PilotReach } from './pilot';
import { passFor, FLUTES, pilots, type Flute, type OriginUse, type ShaperSetup } from './tools';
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

/** How much deeper than the wood is thick a cut that frees a piece goes: Shaper's own example cuts 0.51″ through 0.5″. The step that measures that wood says how far off it may be from this (`measureStage` in pipeline.ts). */
export const INLAY_THROUGH = 0.01;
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

/**
 * A depth a file carries, as the Origin's screen shows it. It is compared with the screen, so it is
 * written exactly, to a hundredth of a millimetre or in decimal inches, and never rounded for a
 * rule: 6.35 mm and not 6.3 or 6.4.
 */
const fileDepth = (d: number) => `${Math.round(d * 1e4) / 1e4} inch`;

/**
 * A setting typed into the Origin that no rule measures: the most a pass takes down. It is
 * written in decimal inches and marked "inch", as an offset is (`typed`), so that `showStep`
 * writes it in the Origin's own units and never brings it onto the step the board is drawn on.
 * Written as a size, 3/32″ on a board drawn to sixteenths came out as 1/8″, and 1/64″ on one
 * drawn to the millimetre as 0 mm.
 */
const setting = (v: number) => `${Math.round(v * 1e4) / 1e4} inch`;

/**
 * A figure as it is on the Origin once it is entered, in inches: the figure as a step writes it,
 * to `places` decimals of an inch, and for an Origin read in millimetres the hundredth of a
 * millimetre `showStep` writes that as. The passes of a run are counted from these, so the count
 * a step gives is the count of the numbers it gives.
 */
const entered = (v: number, places: number, metric: boolean) => {
  const written = Math.round(v * 10 ** places) / 10 ** places;
  return metric ? Math.round(written * 2540) / 100 / 25.4 : written;
};

/** A depth as its file carries it, which is what the Origin cuts to, in inches: millimetres to a thousandth (`mm`). */
const filed = (d: number) => Math.round(d * 25.4 * 1000) / 1000 / 25.4;

/**
 * A pocket's depth in the words of the steps that cut it, for a step that speaks of it before
 * they do: the figure the file carries when BenchPilot cuts the inlay, and otherwise the depth as
 * it is set on the Origin by hand (`depthOf`). So the board is never given two depths for one pocket.
 */
export const pocketDepthWords = (depth: number, setup: OriginUse): string => (pilots(setup, 'inlay') ? fileDepth(depth) : depthOf(depth));

/** What the first of an inlay's steps is called: milling the wood its pieces are cut from, which is done before the board is measured (`build` in pipeline.ts). */
export const INLAY_MILL_TITLE = 'Inlay: mill the wood for the pieces';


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

/** What a juice groove's bit is called after its size, led by a space: it is no flute of `FLUTES`. */
const GROOVE_BIT = ' juice groove (round-bottomed)';

/**
 * A bit as the table of a cut's settings names it (`OriginScreen.kind`): its size and what sort of
 * bit it is, a straight one said to be so, since the table has no sentence round it to say it
 * for it. `kind` is how its flutes are wound, or words of its own led by a space, as `fitBit` takes it.
 */
const bitKind = (bit: number, kind: Flute | string): string => `${inches(bit)}${FLUTES.some((f) => f.flute === kind) ? ` ${FLUTES.find((f) => f.flute === kind)!.name}` : kind}`;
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

/**
 * One outline as a path in a file for the Origin, in millimetres, coloured as the cut it is and
 * carrying what it is. An inside cut is white with a black line and an outside cut black, as
 * Shaper's guide to drawing for the Origin has them. A pocket is grey with no line, which is how
 * that guide marks an outline to be emptied. With a `depth` the path carries it, and the Origin
 * cuts that depth whatever its screen is set to; without one the depth on the screen is the depth cut.
 */
function cutPath(d: string, shape: Placed, cut: 'inside' | 'outside' | 'pocket', depth?: number): string {
  const paint = cut === 'pocket' ? 'fill="#808080" stroke="none"' : `fill="${cut === 'inside' ? '#ffffff' : '#000000'}" stroke="#000000" stroke-width="0.05"`;
  return `<path d="${movedPath(d, [25.4, 0, 0, 25.4, 0, 0])}" ${paint}${depth === undefined ? '' : ` shaper:cutDepth="${mm(depth)}mm"`} id="${attr(shape.key)}" data-wood="${attr(shape.wood)}"${shape.role ? ` data-role="${attr(shape.role)}"` : ''} />`;
}

/**
 * The file of the pockets, for the Origin: the whole top of the board at its true size, end A on
 * the left and edge B at the bottom, with the board's outline in blue, which the Origin reads as
 * a guide and does not cut, and every pocket as an inside cut (white with a black line) at the
 * pocket's depth. Placed with its bottom left corner on the board's, every pocket is where the
 * design has it. With the size of the bit that cuts them (`bit`) the pockets are fitted to it,
 * as the pieces are (see `placedShapes`), and one that bit cannot cut is left out. For a board
 * turned end for end at the Origin (`Inlay.turned`) the whole drawing is turned the same half
 * turn: end B is on the left and edge A at the bottom, as the board then lies. For BenchPilot
 * (`pilot`) each pocket is marked as a pocket to be emptied and not as an inside cut: in Pilot
 * Mode one cut clears it and finishes its wall. The outlines are the same either way.
 */
export function pocketsSvg(inlay: Inlay, size: [number, number], bit = 0, pilot = false): string {
  const shapes = placedShapes(inlay, size, bit).filter((s) => !(bit > 0) || cuts(s, bit));
  return [
    svgOpen(size[0], size[1]),
    `<path d="M0 0H${mm(size[0])}V${mm(size[1])}H0Z" fill="none" stroke="#0000ff" stroke-width="0.05" id="board" data-role="guide" />`,
    ...shapes.map((s) => cutPath(inlay.turned ? movedPath(s.d, [-1, 0, 0, -1, size[0], size[1]]) : s.d, s, pilot ? 'pocket' : 'inside', inlay.depth)),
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
 * For BenchPilot (`pilot`) the pockets are marked as the pockets file marks them.
 */
export function testPocketsSvg(inlay: Inlay, size: [number, number], bit = 0, pilot = false): string {
  const test = testPockets(inlay, size, bit);
  if (!test) return '';
  return [
    svgOpen(test.length, test.width),
    `<path d="M0 0H${mm(test.length)}V${mm(test.width)}H0Z" fill="none" stroke="#0000ff" stroke-width="0.05" id="scrap" data-role="guide" />`,
    ...test.shapes.map((s) => cutPath(s.d, s, pilot ? 'pocket' : 'inside', inlay.depth)),
    '</svg>', '',
  ].join('\n');
}

/**
 * The file of one wood's pieces, for the Origin: the sheet at its true size, every piece an
 * outside cut (black) deep enough to cut it free. For BenchPilot (`pilot`) the pieces carry no
 * depth: they are cut in two runs to two depths, each set on the screen, and a depth in the file
 * would be cut on both, through the skin the first run leaves.
 */
export function piecesSvg(sheet: Sheet, inlay: Inlay, pilot = false): string {
  return [
    svgOpen(sheet.length, sheet.width, ` data-stock="${attr(sheet.wood)}"`),
    ...sheet.pieces.map((p) => cutPath(p.d, p.shape, 'outside', pilot ? undefined : inlay.stock + INLAY_THROUGH)),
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
/** What the steps of a trial in scrap lead their titles with (`Inlay.test`), as an inlay's own lead with "Inlay". */
export const TEST_INLAY = 'Test Inlay';

/** What the file of the trial cut is called, after the board. */
export const testName = (board: string) => `${board} - test pockets.svg`;
/** A wood's name as part of a file name: what no file name may hold becomes a dash. A wood can be named anything, a slash and all. */
const fileWord = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[\s.-]+|[\s.-]+$/g, '') || 'wood';
/** What a wood's pieces file is called, after the board and the wood (`wood` is its name as `woodWords` gives it). */
export const piecesName = (board: string, wood: string) => `${board} - ${wood} pieces.svg`;
/**
 * A file's name marked as BenchPilot's own. A file cut in Pilot Mode is not the file cut by hand:
 * its pockets are marked to be emptied and its pieces carry no depth. So it has its own name, and
 * the files cut by hand keep theirs and their contents, to the byte.
 */
export const pilotName = (name: string) => name.replace(/\.svg$/, ' for BenchPilot.svg');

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

/**
 * Every file an inlay needs at the Origin: the pockets, the same pockets alone for a trial cut in
 * scrap, one of pieces for each wood that has a piece the bit can cut, and the list of pieces.
 * `board` starts each name. When BenchPilot cuts the inlay the files are its own (`pilotName`):
 * the same outlines, marked for Pilot Mode. None at all when the bit can cut no outline: there
 * is then nothing to cut, the steps say so (`inlayStages`), and no file is offered that no step names.
 */
export function shaperFiles(inlay: Inlay, size: [number, number], setup: OriginUse, names: Names, board: string): ShaperFile[] {
  const shapes = placedShapes(inlay, size, setup.detailBit);
  if (!shapes.some((s) => cuts(s, setup.detailBit))) return [];
  const pilot = pilots(setup, 'inlay');
  /** A file's name, marked as BenchPilot's when that is what cuts it. */
  const named = (name: string) => (pilot ? pilotName(name) : name);
  const called = woodWords(inlayWoods(inlay).map((w) => w.wood), names);
  const test = testPocketsSvg(inlay, size, setup.detailBit, pilot);
  return [
    { name: named(pocketsName(board)), text: pocketsSvg(inlay, size, setup.detailBit, pilot), type: 'image/svg+xml' },
    ...(test ? [{ name: named(testName(board)), text: test, type: 'image/svg+xml' }] : []),
    ...inlayWoods(inlay).map(({ wood }) => sheetFor(wood, shapes, setup)).filter((sheet) => sheet.pieces.length)
      .map((sheet) => ({ name: named(piecesName(board, called(sheet.wood))), text: piecesSvg(sheet, inlay, pilot), type: 'image/svg+xml' })),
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
 * how many outlines, the radius their corners now have, the most any of them moved, and that
 * each place an outline changes is marked on the plan (`Placed.marks`). For an inlay cut as drawn
 * (`Inlay.round` off) nothing is changed, and it says where the pieces will bind: every place the
 * bit cannot follow the outline. How much of a pocket a bit covers cannot tell that: a tab the
 * bit cannot enter is a ten-thousandth of the pocket's area. Nothing when there is no outline, or
 * the outlines are cut as drawn and the bit can follow them all.
 */
export function fitNote(inlay: Inlay, size: [number, number], setup: ShaperSetup): string | undefined {
  const shapes = placedShapes(inlay, size, setup.detailBit);
  if (!shapes.length) return undefined;
  const marks = shapes.flatMap((s) => s.marks ?? []);
  if (!rounds(inlay)) {
    if (!marks.length) return undefined;
    const widest = Math.max(...marks.map((k) => k.by));
    return `Cut as drawn, the pieces will bind in ${count(marks.length, 'place')}, marked on the plan: the ${inches(setup.detailBit)} bit cannot follow the outline there, by ${widest < 1 / 64 ? 'less than 1/64″' : `about ${inches(Math.round(widest * 64) / 64)}`} at the most, so a piece and its pocket do not match. Fit the outlines to the bit, or ease each place by hand when the pieces are fitted.`;
  }
  const changed = shapes.filter((s) => s.moved);
  if (!changed.length) return `Every outline can be cut with the ${inches(setup.detailBit)} bit as drawn.`;
  const most = Math.max(...changed.map((s) => s.moved!));
  return `${count(changed.length, 'outline is', 'outlines are')} changed to suit the ${inches(setup.detailBit)} bit: every corner is rounded to ${inches(setup.detailBit / 2)}, and anything thinner than the bit is left out. The most any outline moves is ${most < 1 / 64 ? 'less than 1/64″' : `about ${inches(Math.round(most * 64) / 64)}`}. The pockets and the pieces are cut from the same changed outlines.${marks.length ? ` ${marks.length === 1 ? 'The place where an outline changes is' : `The ${marks.length} places where an outline changes are`} marked on the plan.` : ''}`;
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

/** Whether the Workstation has the larger shelf of Shaper's Shelf Upgrade Kit, which stands on a leg of its own. Tools offers the shelf with BenchPilot, so it is asked of a shop that has one. */
const kitShelf = (setup: ShaperSetup): boolean => setup.workstation && setup.pilot.have && setup.pilot.shelf === 'upgrade';

/**
 * The actions that bring a piece of work fixed to the Shelf of a Shaper Workstation level with
 * the Workstation's own tape and scan it: no tape is laid. `what` is the work, and `spare` where
 * tape can be added if the Origin sees too little of the Workstation's. With `kit` the Shelf is
 * the larger one of the Shelf Upgrade Kit (`kitShelf`), as its manual has it: the Shelf is pushed
 * up to the Support Bar and locked with its leg hanging, the leg is then stood on the floor, and
 * its dial takes out whatever gap is left under the bar.
 */
const levelAndScan = (what: string, spare: string, kit = false): string[] => [
  ...(kit ? [
    `Bring the top of the ${what} level with the Workstation's tape. With the Adjustable Support Leg hanging clear of the floor, fit the Support Bar in its levelling position above the Shelf and clamp it at both ends. Release the Lock Handle, push the whole Shelf up until the top of the ${what} bears firmly and evenly on the Support Bar, and fasten the Lock Handle.`,
    'Press the Coarse Adjustment Button on the Adjustable Support Leg and lower the leg until its Base stands on the floor.',
    `Take the Support Bar off and lay it across the Workstation's tape and the ${what}. Press down on the end of it that lies on the tape, and look from the side for a gap under the bar: turn the Fine Adjustment Dial on the leg until there is none, with a foot on the Base if the leg moves. Take the Support Bar away.`,
  ] : [
    `Bring the top of the ${what} level with the Workstation's tape: set the Support Bar as an end stop above the Shelf, move the Lock Handle to "Adjustable", slide the Shelf up until the top of the ${what} touches the Support Bar, move the Lock Handle to "Locked", and take the Support Bar away.`,
  ]),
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

// ---- BenchPilot
//
// What follows is written from Shaper's own pages on BenchPilot and Pilot Mode: docking, the
// "Pilot" button, the pass summary and its settings, "Preview Cuts", "Edit Selection", "Start
// Cut", that a path is given its cut type with the Origin over it, that one offset is set for a
// run and an "On-line" cut takes none, that a depth in the file is cut in place of the Origin's
// own, and that a run that was stopped goes on from where it stopped while what is already cut
// still shows on the screen. The spindle is switched on and off by hand: it never starts by
// itself. From Shaper's safety guide for BenchPilot: that it is checked to be fastened down
// before each cut, that the Origin takes its power through the Emergency Stop Box, that a run
// which jams stops by itself and is cleared with the spindle off, and that a cut is stopped to
// clear dust the extractor cannot keep up with. From its page of questions on BenchPilot: that
// the feed rate is set on the Origin's display or with the feedrate knob on the side of
// BenchPilot (`GROOVE_SCORCH` in hints.ts). Those pages do not name the control that stops a
// run, so no step does. Where they are silent a step says what to look for on the tool: what
// happens at a part narrower than the bit, and whether the grid can be probed with the Origin
// docked. None of it has been tried here on a BenchPilot.

/**
 * How many passes Pilot Mode takes to reach `depth` when no pass may be deeper than `most`. Both
 * are given as they are on the Origin (`entered`, `filed`) and not as the design holds them: a
 * pass of 3/32″ is entered as 2.38 mm on an Origin read in millimetres, and a pocket 3/16″ deep
 * then takes three passes, not two.
 */
const pilotPasses = (depth: number, most: number) => Math.max(1, Math.ceil(depth / most - 1e-9));

/** The passes of a run to a depth its file carries, with "Pass Depth" at `most`, on the Origin as `setup` has it read. */
const filePasses = (depth: number, most: number, setup: OriginUse) => pilotPasses(filed(depth), entered(most, 4, !!setup.metric));
/** The passes of a run to a depth typed on the screen, which is written to a thousandth of an inch (`typed`), the same way. */
const screenPasses = (depth: number, most: number, setup: OriginUse) => pilotPasses(entered(depth, 3, !!setup.metric), entered(most, 4, !!setup.metric));

/**
 * "Pass Depth" for a run in Pilot Mode with a bit `bit` wide, the inlay's small bit unless another is given: the width of the bit,
 * which is what the Origin itself starts it at and as deep as Shaper's guides take a pass, or the shop's own figure for BenchPilot
 * where that is less (`passFor`). A figure set for a 1/8″ bit would otherwise be cut with a 1/16″ one, with nobody's hand on the
 * tool to feel it.
 */
const pilotPass = (setup: ShaperSetup, bit = setup.detailBit) => passFor(setup.pilot.pass, bit);

/** What a run in Pilot Mode is set to beyond the cut's own settings (`OriginScreen.pilot`): `from` says whether its depth is the file's or the screen's. */
const pilotScreen = (file: string, paths: string, passes: number, most: number, from: 'file' | 'screen', setup: ShaperSetup): NonNullable<OriginScreen['pilot']> =>
  ({ file, paths, passes, pass: setting(most), depthFrom: from, adaptive: setup.pilot.adaptive });

/** The actions that clip the Origin into BenchPilot and bring up Pilot Mode. */
const dock = (setup: ShaperSetup): string[] => [
  `Dock the Origin in BenchPilot${setup.workstation ? ', resting its base on the Workstation\'s tape surface as it goes in,' : ''} and push it home until both latches close. Shake the Origin gently to check that it is held, and strap the Origin's power cord to the dust hose so that neither can catch as the Origin moves.`,
  'Wait for the "Cut" button at the bottom right of the screen to change to "Pilot", which takes 5 to 20 seconds, and tap "Pilot".',
];

/**
 * The action that sets how Pilot Mode takes a cut down: no roughing of its own, no pass deeper
 * than `most`, and Adaptive Speed as the shop has it. Pilot Mode's own roughing goes to the full
 * depth before its finishing pass, which is not what any cut here wants. The button that opens
 * the settings has a picture on it and no word, so it is told by where it is. With no figure of
 * the shop's own (`pilot.pass` null) the step says that `most` is the width of the bit, where the
 * Origin itself starts. `over` is the shop's own figure when the bit is narrower than it and the
 * pass is kept to the bit (`pilotPass`): the step then says why the figure is not the one under Tools.
 */
const pilotSettings = (most: number, setup: ShaperSetup, over = 0) =>
  `Tap the blue pill at the top left of the screen, which counts the passes, and then the settings button at the top right of the list of passes. Switch "Roughing Passes" off. Switch "Pass Depth" on and set it to ${setting(most)}${setup.pilot.pass === null ? ', the width of this bit, which is where the Origin itself starts it' : over > most ? `, the width of this bit, which is where the Origin itself starts it: the ${setting(over)} set under Tools is more than the bit is wide` : ''}. Switch "Adaptive Speed" ${setup.pilot.adaptive ? 'on' : 'off'}, if this Origin's software has it. Tap to the left of the settings to close them.`;

/**
 * The action that reads how many passes a run in Pilot Mode will take: `passes` of them, none
 * deeper than `most`. Shaper's pages do not say how the Origin divides a depth into passes, so a
 * count that is higher is said to be no harm: the passes are then shallower, not deeper.
 */
const pilotCount = (passes: number, most: number): string =>
  `Look at the blue pill at the top left of the screen: it should count ${count(passes, 'pass', 'passes')}, none deeper than ${setting(most)}. If it counts fewer, tap it and add passes with "+". If it counts more, leave it: the passes are only shallower.`;

/**
 * The action that tries the way before anything is cut, once in a step and before its first run.
 * BenchPilot can be pushed by hand whenever it is not moving the Origin itself, and the preview
 * shows what the settings rule out, not how far BenchPilot can carry the bit where the work lies.
 */
const PILOT_TRAVEL = 'With the spindle off, push the Origin by hand, docked as it is, right round the cut while you watch the screen: the bit must get to every part of every path, and the power cord and the dust hose must follow without catching on a clamp or anything else on the bench. BenchPilot can be pushed by hand whenever it is not moving the Origin itself.';

/** The action that makes a run in Pilot Mode. The spindle is switched on and off by hand, as it is for any cut, and the run is watched. */
const PILOT_START = 'Switch the dust extractor and the spindle on, tap "Start Cut" and take your hands off the Origin. Stay beside it until it stops, within reach of the Emergency Stop, which cuts the power to BenchPilot and to the Origin. Then switch the spindle off.';

/**
 * The action that checks BenchPilot itself before a run, which Shaper's safety guide has done
 * before each cut: that it is still fastened down, because one that is loose can tip when the
 * Origin is driven far toward the person, and that the Origin takes its power through the
 * Emergency Stop Box, which is the only way the Emergency Stop cuts the Origin's power.
 */
const PILOT_SECURE = 'Check that BenchPilot is still fastened down, by its mounting hardware or by clamps, and cannot rock or slide: driven far toward you, one that is loose can tip. Check that the Origin\'s power cord is plugged into the outlet on the Emergency Stop Box, and not into the wall or a dust extractor: only then does the Emergency Stop cut the power to the Origin.';

/**
 * The actions that check a run in Pilot Mode and make it, the same words every time so that each
 * stands on its own: BenchPilot checked, the passes counted, the preview read, and the cut
 * started, watched and switched off. `more` is added to the preview's action: what to look for
 * in this cut.
 */
const pilotRun = (passes: number, most: number, more = ''): string[] => [
  PILOT_SECURE,
  pilotCount(passes, most),
  `Press the green button on the right handle for "Preview Cuts" and look at every path. A path drawn in red cannot be cut as it is set: do not start until none is red.${more}`,
  PILOT_START,
];

/**
 * The actions for a run that stops before its end. One that stops by itself was stopped by
 * something, and Shaper's safety guide has the spindle switched off before it is cleared. A run
 * goes on from where it stopped only with nothing loose and nothing moved, and with what is
 * already cut still shown on the screen, which Shaper calls the Cut History. `moved` says what a
 * workpiece that has moved costs. A run that is gone on with is started, watched and switched off
 * as any run is (`PILOT_START`).
 */
const pilotStopped = (moved: string): string[] => [
  `If a run stops before its end, switch the spindle off and find out why before anything else is done. A run that stops by itself was stopped by something: wood come loose and caught under the Origin, or a clamp, the cord or the hose in its way. Clear it with the spindle off, and put right what caused it. ${moved}`,
  `To go on with a run that stopped, once nothing is loose and nothing has moved: press the green button on the right handle for "Preview Cuts", and check that what is already cut still shows in blue on the screen. The run goes on from where it stopped only while it does. Then s${PILOT_START.slice(1)}`,
];

/** What a board that has moved under the Origin costs (`pilotStopped`): it is placed by the grid, so it can be found again, and nothing is cut until it is. */
const boardMoved = (setup: ShaperSetup) =>
  `If the board${setup.workstation ? ' or the Shelf' : ', a clamp or the tape'} has moved at all, the Origin no longer knows where the board is: cut nothing more until the board has been scanned, the grid set and the file placed again.`;

/**
 * What to know about the dust of a down-spiral bit in Pilot Mode, as a sentence or two for a
 * step's summary. The passes of a run follow each other with nobody's hand on the tool, so there
 * is no moment between them to vacuum: a step of `runs` runs is vacuumed between those, and a run
 * is stopped, and the spindle switched off, when dust packs the cut.
 */
const pilotDust = (flute: Flute, where: string, runs: number) => (flute === 'down'
  ? ` A down-spiral bit presses its dust down into ${where}: keep the dust extractor on${runs > 1 ? `, and vacuum ${where} out between the runs, with the spindle off` : ''}. Pilot Mode makes the passes of a run one after another with no stop between them. If dust is packing ${where}, stop the run, switch the spindle off and wait for the bit to stop turning, vacuum, and go on with the run as a run that stopped is gone on with.`
  : '');

/** Taking the Origin out of BenchPilot, as the end of a sentence. The spindle is off by then: every run ends with it switched off. */
const undock = 'lift the latches on the left and right of the dock by their finger handles, and pull the Origin away';
/** The action that does it. */
const UNDOCK = `L${undock.slice(1)}.`;

/** Said where a board is scanned for BenchPilot: the Origin is used by hand until the file is placed. Shaper's pages do not say whether the grid can be probed with it docked. */
const UNDOCKED = 'The Origin is not docked in BenchPilot yet: the scan, the grid and the placing of the file are done by hand.';

/**
 * What a plan says of BenchPilot's reach, as a step's summary ends with it. A cut that cannot be
 * reached is the step's warning, in full, and the summary only names it.
 */
const verdict = (reach: PilotReach): { said: string; warning?: string } => (reach.rating === 'out'
  ? { said: ` BenchPilot's reach: ${RATING_WORDS.out}.`, warning: reach.text }
  : { said: ` BenchPilot's reach: ${RATING_WORDS[reach.rating]}. ${reach.text}` });

/**
 * The action that says where the board goes under BenchPilot, before it is fixed down. With the
 * limits measured it is the place Tools has for it, which is the place the reach was checked at.
 * Without them it is where the middle of the bit has to go, for the board to be put under the
 * middle of BenchPilot's travel.
 */
function pilotPlace(plan: PilotPlan, setup: ShaperSetup): string {
  const far = plan.near === 'B' ? 'A' : 'B';
  const corner = `the corner where end ${plan.left} meets edge ${far}, which is the corner away from you on your left`;
  // Limits that are not a measurement, and a place nobody has typed, say nothing of where the board goes.
  const at = limitsOf(setup) ? boardAt(setup) : null;
  if (at) {
    const [x, y] = at;
    const where = x < 1e-6 && y < 1e-6 ? 'on that point' : `${exact(x)} to the right of that point and ${exact(y)} toward you from it`;
    return `Before the board is fixed down, put it where Tools has it, measured from the point BenchPilot's limits were measured from: ${corner}, goes ${where}. The reach was checked with the board there.`;
  }
  const { span } = plan;
  return `Before the board is fixed down, put it so that the cut lies under the middle of BenchPilot's travel. The middle of the bit goes from ${ruled(span.x0)} to ${ruled(span.x1)} from end ${plan.left}, and from ${ruled(span.y0)} to ${ruled(span.y1)} from edge ${far}, the edge away from you.`;
}

/**
 * An inlay as BenchPilot is to cut it: the plan of its pockets in the board, and whether the
 * trial cut and each wood's pieces, which are put where they suit, are within reach. The steps
 * and the inlay's card are both made from it. Nothing when there is no pocket the bit can cut.
 */
export interface InlayPilot { pockets: PilotPlan; test?: PilotReach; pieces: { wood: string; reach: PilotReach }[] }

/** The plan of an inlay for BenchPilot (`InlayPilot`), on a board `size` with the Origin set up as `setup`. */
export function inlayPilot(inlay: Inlay, size: [number, number], setup: ShaperSetup & { metric?: boolean }): InlayPilot | undefined {
  const shapes = placedShapes(inlay, size, setup.detailBit);
  const cuttable = shapes.filter((s) => cuts(s, setup.detailBit));
  if (!inlay.on || !cuttable.length) return undefined;
  const test = testPockets(inlay, size, setup.detailBit);
  return {
    pockets: pocketPlan(cuttable.map((s) => s.d), size, !!inlay.turned, setup.detailBit, setup),
    // A pocket's cut keeps the bit inside the line, and the first cut that widens a tight one takes it out again by the fit step, in scrap as in
    // the board. A piece's rough run takes it outside by the bit's radius and the roughing offset.
    ...(test ? { test: freeReach('the pockets of the trial cut', test.shapes.map((s) => s.d), -setup.detailBit / 2 + fitOut(setup.fitStep, !!setup.metric), setup) } : {}),
    pieces: inlayWoods(inlay).map(({ wood }) => sheetFor(wood, shapes, setup)).filter((s) => s.pieces.length)
      .map((s) => ({ wood: s.wood, reach: freeReach('the pieces', s.pieces.map((p) => p.d), setup.detailBit / 2 + setup.rough, setup) })),
  };
}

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
    ...levelAndScan('board', 'across the face of the board, clear of the cuts', kitShelf(setup)),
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
 * The sizes of the edge details already cut on the board a stage is handed: the one on the face
 * that is up, then the one on the face that is down, each 0 where the edge is still square.
 * `bottomUp` is the board lying bottom face up.
 */
const shapedEdges = (stage: Stage, bottomUp = false): [number, number] => {
  const done = stage.finishing?.applied;
  const top = done?.roundover.on ? done.roundover.radius : 0, under = done?.chamfer.on ? done.chamfer.size : 0;
  return bottomUp ? [under, top] : [top, under];
};

/**
 * The actions that set the Origin's grid from the edge toward the person (`near`) and the end on
 * their left (`left`, see `scanBoard`), so that a drawing of the whole face can be placed by
 * numbers: the grid's zero is the corner where that end meets that edge. `shaped` is the size of
 * the edge details already cut (`shapedEdges`). A probe that meets a roundover or a chamfer
 * finds the edge short of where it is, so the probe is then lowered to the flat part of the edge
 * between them. That is ordinary practice: Shaper's pages say only to lower the probe until it
 * can touch the edge.
 */
const gridFrom = (near: 'A' | 'B', left: 'A' | 'B' = 'A', shaped: [number, number] = [0, 0]): string[] => GRID_B
  .map((a) => (near === 'B' ? a : a.replace(/edge B/g, 'edge @').replace(/edge A/g, 'edge B').replace(/edge @/g, 'edge A')))
  .map((a) => (left === 'A' ? a : a.replace(/end B/g, 'end @').replace(/end A/g, 'end B').replace(/end @/g, 'end A')))
  .map((a) => {
    const [up, down] = shaped;
    if (!(up > 0 || down > 0) || !a.includes(BESIDE)) return a;
    const where = [up > 0 ? `more than ${inches(up)} below the face that is up` : '', down > 0 ? `no nearer than ${inches(down)} to the face that is down` : ''].filter(Boolean).join(' and ');
    return `${a.replace(BESIDE, `until it is beside the flat part of the edge, ${where}, then`)} ${SHAPED}`;
  });
/** The words of the action that lowers the probe which change when the edges are shaped, and what is then said of why. */
const BESIDE = 'until it is beside the edge, then', SHAPED = 'The edges of the board are already shaped, and a probe that meets the shaped part finds the edge short of where it is.';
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
 * The juice groove's file for a design whose steps are `stages`, or nothing when its steps name
 * none. The Origin cuts a groove from a file when the groove is lined up with the pattern
 * (`aligned`) or BenchPilot cuts it; otherwise it cuts inside a rectangle drawn on the tool, and a
 * groove that is not the Origin's job is cut against a template. The file is made from the step
 * that cuts the groove, so it is the board as it was measured.
 */
export function grooveFileFor(stages: Stage[], aligned: boolean, setup: OriginUse, board: string): ShaperFile | undefined {
  if (!setup.groove || !(aligned || pilots(setup, 'groove'))) return undefined;
  const cut = stages.find((s) => s.finish === 'groove' && s.groovePath);
  return cut?.groovePath ? grooveFile(cut.groovePath, [cut.size[0], cut.size[2]], board) : undefined;
}

/**
 * Every file a design gives the Origin, as Export writes them together: the inlay's files
 * (`shaperFiles`) and then the juice groove's, when the groove is cut from one. They are every
 * file the steps name, so nothing the instructions ask for has to be fetched from somewhere else.
 */
export const filesForOrigin = (inlay: ShaperFile[], groove: ShaperFile | undefined): ShaperFile[] => [...inlay, ...(groove ? [groove] : [])];

/**
 * What that set of files is, in a sentence or two for the Export menu: how many, what each is
 * for, and that the inlay's are BenchPilot's own when they are (`pilotName`). Nothing when there
 * is no file.
 */
export function filesForOriginNote(inlay: ShaperFile[], groove: ShaperFile | undefined): string {
  const n = inlay.length + (groove ? 1 : 0);
  const parts = 'the pockets, the same pockets alone for a trial cut in scrap, the pieces of each wood, and a list of the pieces';
  const line = 'the juice groove, as the line the middle of the bit follows';
  if (!n) return '';
  if (!inlay.length) return `1 file: ${line}.`;
  const pilot = inlay.some((f) => f.name.endsWith(pilotName('.svg'))) ? ` The inlay's are made for BenchPilot, and named so.` : '';
  return (groove ? `${n} files. The inlay's ${inlay.length}: ${parts}. And ${line}.` : `The inlay's ${n} files: ${parts}.`) + pilot;
}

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
 *
 * With BenchPilot cutting the groove (`pilots`), which is always from the file, the Origin
 * follows that line by itself in Pilot Mode. The depth is the file's and nothing is cut deeper
 * than the groove is drawn, so there is no last pass a hair deeper: the passes are equal ones.
 */
export function grooveStages(before: Stage, cut: Stage, setup: OriginUse, file?: string): Stage[] {
  const path = cut.groovePath;
  if (!path) return [cut];
  const [X, , Z] = cut.size;
  const a = path.width / 2;
  /** A stage before the cut: the board as it comes, with what is said and done. Its sizes are written as the Origin is read. */
  const stage = (title: string, summary: string, actions: string[], more: Partial<Stage> = {}): Stage => ({
    kind: 'panel', slices: before.slices, size: before.size, title: `Juice groove: ${title}`, summary, actions, finish: 'groove', finishing: before.finishing, job: 'groove',
    ...(before.inlay ? { inlay: before.inlay } : {}), ...more,
  });
  // Bottom face up, the board is turned over on its length: edge A is toward the person, and distances up the screen are from edge A.
  const near = path.bottom ? 'A' : 'B';
  const scan = scanBoard(setup, [X, Z], near);
  const rounded = before.finishing?.applied.corners.on;
  // Every touch is on a straight and flat part of an edge: clear of a rounded corner, and of an edge detail already cut.
  const grid = [...gridFrom(near, 'A', shapedEdges(before, !!path.bottom)), ...(rounded ? ['The corners of the board are already rounded: make every touch on the straight part of an edge, clear of the curve.'] : [])];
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
  // By hand or with AutoPass the groove goes down by the shop's groove pass, and never by more than its bit is wide.
  const grooveMost = Math.min(setup.groovePass, path.width);
  const deep = passes(path.depth, grooveMost);
  const last = inches(path.depth + GROOVE_CLEAN);
  const round = 'Go all the way round, back to where the cut began.';
  /** The passes and the last one a hair deeper, by hand or with AutoPass: the same whatever line is followed. */
  const down = setup.autoPass ? [
    `Set "Depth" to ${inches(path.depth)}. Tap the AutoPass button at the top left of the screen so that it shows blue, tap the passes button beside it, and set "Pass Depth" to ${inches(grooveMost)}: ${deep.length} ${deep.length === 1 ? 'pass' : 'passes'}.`,
    `Switch the spindle on, put the Origin over the line, press the green button to plunge, and follow the dashed line round and round, keeping the small dot inside the circle. Each time you come back to where a pass began the Origin ramps down to the next depth by itself, and it lifts the bit after the last pass.`,
    `Final pass: tap the AutoPass button to turn it off, and set "Depth" to ${last}, a tenth of a millimetre deeper. ${CUT} ${round}`,
  ] : [
    ...deep.map((d, i) => `Pass ${i + 1} of ${deep.length}: set "Depth" to ${depthOf(d)}. ${CUT} ${round}`),
    `Final pass: set "Depth" to ${last}, a tenth of a millimetre deeper. ${CUT} ${round}`,
  ];
  /** What the screen reads for each of those cuts, given the cut type and offset of the line followed. */
  const screens = (type: OriginScreen['type'], offset: string): OriginScreen[] => {
    const set = { type, offset, bit: across(path.width), kind: bitKind(path.width, GROOVE_BIT) };
    return setup.autoPass
      ? [{ ...set, name: 'Every pass but the last', depth: inches(path.depth), auto: inches(grooveMost) }, { ...set, name: 'Final pass', depth: last }]
      : [...deep.map((d, i) => ({ ...set, name: `Pass ${i + 1} of ${deep.length}`, depth: depthOf(d) })), { ...set, name: 'Final pass', depth: last }];
  };
  const off = `Switch the spindle off. ${setup.workstation ? 'Take the board off the Workstation' : 'Peel off the ShaperTape and unclamp the board'}.`;
  // The line in the file is the middle of the groove: from end A, and from the edge toward the person.
  const lineX = path.x0, lineY = path.bottom ? path.z0 : Z - path.z1;
  if (file && pilots(setup, 'groove')) {
    const plan = groovePlan(path, [X, Z], setup);
    const said = verdict(plan.reach);
    // "Pass Depth" for the groove is Pilot Mode's own, as an inlay's is (`pilotPass`): the width of the groove's bit, or the shop's figure for BenchPilot where
    // that is less. The groove pass set for cutting by hand is not used: it is shallow so that a hand can feed the wide bit steadily, and BenchPilot feeds it.
    const most = pilotPass(setup, path.width), over = (setup.pilot.pass ?? 0) > most + 1e-9 ? setup.pilot.pass! : 0;
    const n = filePasses(path.depth, most, setup);
    // The depth as the Origin's screen shows it, which is the file's: the summary gives the same figure, so the step never says two depths.
    const reads = fileDepth(path.depth);
    const warning = [cut.warning, said.warning].filter(Boolean).join(' ');
    return [
      stage(scan.title, `${scan.summary} ${UNDOCKED} The board must not move until the groove is cut.`, [pilotPlace(plan, setup), ...scan.actions], said.warning ? { warning: said.warning } : {}),
      stage('set the grid from the edges of the board',
        'Tell the Origin where the board is by touching two of its edges, so that the file can be placed by numbers.',
        grid),
      stage('place the juice groove file',
        `Put "${file}" on the grid. It is the whole ${path.bottom ? 'bottom face' : 'top'} of the board with the middle of the groove drawn on it, so with its corner on the grid's zero the groove is where the design has it.`,
        placeFile(file, `, and the groove's line should be ${ruled(lineX)} in from end A and ${ruled(lineY)} in from edge ${near}: measure it on the board`)),
      {
        ...cut, title: 'Juice groove: cut the groove with BenchPilot', job: 'groove',
        summary: `Cut the juice groove in the ${path.bottom ? 'bottom face' : 'top'} with BenchPilot and a ${inches(path.width)} juice groove bit, ${reads} deep, along the line in the file all the way round, in ${count(n, 'pass', 'passes')}. The depth is the file's, and nothing is cut deeper than the groove is drawn. `
          + `The line is the middle of the groove. Its outer edge is ${pair(ends)} in from the two ends and ${pair(sides)} in from the two long sides. ${corners}${said.said}`,
        actions: [
          ...fitBit(path.width, setup.speed, GROOVE_BIT),
          'Set stock of the board\'s own thickness against every edge of the board that the Origin\'s base will hang past, and fix it so that it cannot move: the groove runs close to the edge, and the Origin rides on the work in BenchPilot as it does by hand.',
          ...dock(setup),
          pilotSettings(most, setup, over),
          `Groove run: push the Origin by hand over the groove's line and check that the cut type on the left of the screen reads "On-line", as the file marks it. An "On-line" cut takes no offset. "Depth" should read ${reads}: that is the depth in the file, and Pilot Mode cuts to it in place of the Origin's own depth. Leave it as it reads.`,
          PILOT_TRAVEL,
          ...pilotRun(n, most),
          ...pilotStopped(boardMoved(setup)),
          UNDOCK,
          `${setup.workstation ? 'Take the board off the Workstation' : 'Peel off the ShaperTape and unclamp the board'}.`,
        ],
        screens: [{ name: 'Groove run', type: 'On-line', offset: 'none', depth: reads, bit: across(path.width), kind: bitKind(path.width, GROOVE_BIT), pilot: pilotScreen(file, 'The groove\'s line', n, most, 'file', setup) }],
        ...(warning ? { warning } : {}),
      },
    ];
  }
  if (file) {
    return [
      stage(scan.title, `${scan.summary} The board must not move until the groove is cut.`, scan.actions),
      stage('set the grid from the edges of the board',
        'Tell the Origin where the board is by touching two of its edges, so that the file can be placed by numbers.',
        grid),
      stage('place the juice groove file',
        `Put "${file}" on the grid. It is the whole ${path.bottom ? 'bottom face' : 'top'} of the board with the middle of the groove drawn on it, so with its corner on the grid's zero the groove is where the design has it.`,
        placeFile(file, `, and the groove's line should be ${ruled(lineX)} in from end A and ${ruled(lineY)} in from edge ${near}: measure it on the board`)),
      {
        ...cut, title: 'Juice groove: rout the groove', job: 'groove',
        summary: `Rout the juice groove in the ${path.bottom ? 'bottom face' : 'top'} with the Origin and a ${inches(path.width)} juice groove bit, ${inches(path.depth)} deep, along the line in the file all the way round${setup.autoPass ? ', with AutoPass taking it down a pass at a time' : ''}, then once more a hair deeper to clean up the bottom. `
          + `The line is the middle of the groove. Its outer edge is ${pair(ends)} in from the two ends and ${pair(sides)} in from the two long sides. ${corners}`,
        actions: [
          ...fitBit(path.width, setup.speed, GROOVE_BIT),
          'Tap the groove\'s line and check its cut type reads "On-line": the file marks it so. An "On-line" cut takes no offset.',
          ...down,
          off,
        ],
        screens: screens('On-line', 'none'),
      },
    ];
  }
  return [
    stage(scan.title, `${scan.summary} The board must not move until the groove is cut.`, scan.actions),
    stage('set the grid from the edges of the board',
      'Tell the Origin where the board is by touching two of its edges, so that the rectangle can be placed by numbers.',
      grid),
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
        ...fitBit(path.width, setup.speed, GROOVE_BIT),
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
 *
 * With BenchPilot cutting the inlay (`pilots`) the order is the same and the cutting is not. Each
 * wood's pieces are cut in two runs from a file that carries no depth, the first stopping short
 * of the bottom of the wood. The pockets are one cut with the small bit alone, from a file that
 * marks them as pockets: Pilot Mode clears a pocket to its line and finishes its wall, so no
 * larger bit clears first and no cut round the wall follows. A tight pocket is cut wider one
 * outline at a time. Every such step says whether BenchPilot can reach its cut (`inlayPilot`).
 *
 * With a trial asked for (`Inlay.test`) the steps that fix the board down are led by a trial in
 * scrap, its titles led by "Test Inlay": the scrap is fixed and scanned, the file of test pockets
 * placed on it, the pockets cut as the board's are with the small bit, measured against the
 * design, and the pieces tried in them to find the offset that fits. Nothing else changes.
 */
export function inlayStages(prev: Stage, inlay: Inlay, setup: OriginUse, names: Names, board: string): Stage[] {
  const size: [number, number] = [prev.size[0], prev.size[2]];
  if (!inlay.on) return [];
  const shapes = placedShapes(inlay, size, setup.detailBit);
  if (!shapes.length) return [];
  // With BenchPilot cutting the inlay, its plan: the same one the inlay's card draws.
  const plan = pilots(setup, 'inlay') ? inlayPilot(inlay, size, setup) : undefined;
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
  // With no outline the bit can cut there is nothing to mill, rout, fit or glue: one step says so, and carries what is wrong for the inlay's card.
  if (!cuttable.length) {
    return [stage('Inlay: no outline the bit can cut',
      `No outline of the inlay can be cut with the ${inches(setup.detailBit)} bit, so the inlay has no steps and no files yet. Make the drawing bigger, or set a smaller bit under Tools.`,
      [], { warning: inlayProblems(inlay, prev.size, setup) })];
  }

  // ---- the wood for the pieces
  const stock: StockLine[] = sheets.map((s) => ({ species: s.wood, count: 1, thickness: inlay.stock, width: s.width, length: s.length, use: 'Inlay' }));
  /** A sheet as a piece of wood lying beside the board. */
  const beside = (which: Sheet[]): Slice[] => which.map((s, i) => ({ pieces: [box([0, 0, i * 0.01], [s.length, inlay.stock, s.width + i * 0.01], s.wood, [1, 0, 0], 0.5)] }));
  out.push(stage(INLAY_MILL_TITLE,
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
  const through = inlay.stock + INLAY_THROUGH;
  // The rough cuts stop a little short of the wood's thickness: only the clean cut goes through.
  const downs = passes(Math.max(inlay.stock - SKIN, inlay.stock / 2), passFor(setup.pass, setup.detailBit));
  // The depth that leaves the skin is typed out in decimals: written as a size it would be rounded to the design's step, 15/64″ to 1/4″, and the skin with it.
  const short = typed(downs[downs.length - 1]).replace('+', '');
  /** The actions that fix a wood's piece down over scrap and show it to the Origin, on a Workstation or on the bench. */
  const held = (wood: string): string[] => (setup.workstation ? [
    'Stick a thin flat piece of scrap to the Shelf Top of the Workstation with thin double-sided tape. The scrap keeps the bit out of the Shelf Top.',
    ...stuckDown(wood),
    ...levelAndScan(`${wood} piece`, 'on scraps of the same thickness as the piece, set against it', kitShelf(setup)),
  ] : [
    'Clamp a flat board of scrap to the bench.',
    ...stuckDown(wood),
    'Set scraps of the same thickness as the piece against it, on the side away from you and at both ends, for the ShaperTape to lie on.',
    ...tapeAndScan('on those scraps'),
  ]);
  /** Lifting the pieces off their tape once they are cut free. */
  const LIFT = 'Slide a thin blade flat under each piece, starting under its widest part and working out to the thin ones: a leg or a stem lifted by its end snaps across the grain.';
  const KEEP = 'Peel the tape off the bottom face of each piece, and keep the pieces of this wood together.';
  // "Pass Depth" in Pilot Mode: the width of the bit, or the shop's own figure for BenchPilot where it has typed one that is less. Not the one it cuts by hand at.
  const most = pilotPass(setup), over = (setup.pilot.pass ?? 0) > most + 1e-9 ? setup.pilot.pass! : 0;
  for (const s of sheets) {
    const n = s.pieces.filter((p) => kinds.get(p.shape.key) !== 'never').length;
    const pulls = setup.detailFlute === 'up' ? ' An up-spiral bit pulls upward on a piece as it comes free: press the wood hard onto its tape before you start.' : '';
    if (plan) {
      // Two runs, not Pilot Mode's own roughing: that goes to full depth before its finishing pass, and would cut through the skin.
      const file = pilotName(piecesName(board, called(s.wood)));
      const said = verdict(plan.pieces.find((p) => p.wood === s.wood)!.reach);
      const roughs = screenPasses(downs[downs.length - 1], most, setup), cleans = screenPasses(through, most, setup);
      out.push(stage(`Inlay: rout the ${names(s.wood)} pieces with BenchPilot`,
        `Cut ${n === 1 ? `the ${names(s.wood)} piece` : `the ${n} ${names(s.wood)} pieces`} out of the ${names(s.wood)} milled for ${n === 1 ? 'it' : 'them'}, with BenchPilot and the ${detail} bit, in two runs: a rough run just outside each line that stops short of the bottom of the wood, then a clean run on the line that goes through it.`
        + pilotDust(setup.detailFlute, 'the cut', 2) + pulls + said.said,
        [
          ...held(names(s.wood)),
          `Tap "Import", then "My Files", and choose "${file}". Move the Origin until every outline on the screen lies on the wood, then press the green button to place it.`,
          ...fitBit(setup.detailBit, setup.speed, setup.detailFlute),
          ...dock(setup),
          pilotSettings(most, setup, over),
          `Rough run: push the Origin by hand over each outline in turn and check that the cut type on the left of the screen reads "Outside", as the file marks it. Set "Offset" to ${typed(setup.rough)} and "Depth" to ${short}, which stops just short of the bottom of the wood: the skin left holds every piece, and its thin parts, until the clean run. This file carries no depth of its own, so the depth on the screen is the depth cut.`,
          PILOT_TRAVEL,
          ...pilotRun(roughs, most),
          `Clean run: set "Offset" to 0 and "Depth" to ${typed(through).replace('+', '')}, which is ${typed(INLAY_THROUGH).replace('+', '')} more than the wood is thick. This is the run that frees the pieces. Its first passes only shave what the rough run left.`,
          ...pilotRun(cleans, most),
          ...pilotStopped('If the wood has moved at all, the cuts already made no longer lie where the file has them: start again with fresh wood.'),
          UNDOCK,
          LIFT,
          KEEP,
        ], {
          beside: beside([s]),
          screens: [
            { name: 'Rough run', type: 'Outside', offset: typed(setup.rough), depth: short, bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: pilotScreen(file, 'Every outline', roughs, most, 'screen', setup) },
            { name: 'Clean run', type: 'Outside', offset: '0', depth: typed(through).replace('+', ''), bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: pilotScreen(file, 'Every outline', cleans, most, 'screen', setup) },
          ],
          ...(said.warning ? { warning: said.warning } : {}),
        }));
      continue;
    }
    out.push(stage(`Inlay: rout the ${names(s.wood)} pieces`,
      `Cut ${n === 1 ? `the ${names(s.wood)} piece` : `the ${n} ${names(s.wood)} pieces`} out of the ${names(s.wood)} milled for ${n === 1 ? 'it' : 'them'}, with the Origin and the ${detail} bit: a rough cut just outside each line, then a clean cut on it.`
      + dust(setup.detailFlute, 'the cut') + pulls,
      [
        ...held(names(s.wood)),
        `Tap "Import", then "My Files", and choose "${piecesName(board, called(s.wood))}". Move the Origin until every outline on the screen lies on the wood, then press the green button to place it.`,
        ...fitBit(setup.detailBit, setup.speed, setup.detailFlute),
        'Tap each outline and check its cut type reads "Outside": the file marks them so.',
        ...downs.map((d, i) => `Rough cut, pass ${i + 1} of ${downs.length}: set "Offset" to ${typed(setup.rough)} and "Depth" to ${i === downs.length - 1 ? short : depthOf(d)}${i === downs.length - 1 ? ', which stops just short of the bottom of the wood: the skin left holds every piece, and its thin parts, until the clean cut' : ''}. ${CUT} Do every outline.`),
        `Clean cut: set "Offset" to 0 and "Depth" to ${typed(through).replace('+', '')}, which is ${typed(INLAY_THROUGH).replace('+', '')} more than the wood is thick. This is the cut that frees the pieces. ${CUT} Do every outline. Holding the green button down lets the Origin steer itself round a tight curve.`,
        `Switch the spindle off. ${LIFT}`,
        KEEP,
      ], {
        beside: beside([s]),
        screens: [
          ...downs.map((d, i) => ({ name: `Rough cut, pass ${i + 1} of ${downs.length}`, type: 'Outside' as const, offset: typed(setup.rough), depth: i === downs.length - 1 ? short : depthOf(d), bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute) })),
          { name: 'Clean cut', type: 'Outside', offset: '0', depth: typed(through).replace('+', ''), bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute) },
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
  // The files BenchPilot cuts from are its own: the ones cut by hand keep their names and their contents.
  const pocketsFile = plan ? pilotName(pocketsName(board)) : pocketsName(board);
  const trial = test && !inlay.test ? ` The fit can be tried in scrap before this: "${plan ? pilotName(testName(board)) : testName(board)}" is the same pockets alone, on a piece of scrap at least ${inches(test.length)} long and ${inches(test.width)} wide. Its blue outline is that piece, not the board, and the pockets are 1″ in from its corner.`
    + (plan?.test?.rating === 'out' ? ' BenchPilot cannot reach the whole of it either.' : '') : '';
  const placed = plan ? verdict(plan.pockets.reach) : undefined;
  // The steps of a trial in scrap go in here, before the board is fixed down: they are written further on, with the cuts they share with the board's.
  const beforeScan = out.length;
  out.push(stage(`Inlay: ${scan.title}`,
    `${scan.summary}${inlay.turned ? ' The board is turned end for end for this. The inlay ends up where the design has it all the same.' : ''}${plan ? ` ${UNDOCKED}` : ''} From here until every piece fits, the board and ${setup.workstation ? 'the Shelf' : 'its tape'} must not move.${trial}`,
    plan ? [pilotPlace(plan.pockets, setup), ...scan.actions] : scan.actions, { ...lies, ...(placed?.warning ? { warning: placed.warning } : {}) }));
  out.push(stage('Inlay: set the grid from the edges of the board',
    'Tell the Origin where the board is by touching two of its edges, so that the file can be placed by numbers.', gridFrom(near, left, shapedEdges(prev)), lies));
  /** How far an outline is from the grid's zero, along the board and across it: from end A and edge B, or from end B and edge A with the board turned. */
  const fromZero = (s: Placed): [number, number] => (inlay.turned ? [size[0] - s.box.x - s.box.width, s.box.y] : [s.box.x, size[1] - s.box.y - s.box.height]);
  const first = [...cuttable].sort((a, b) => (fromZero(a)[0] + fromZero(a)[1]) - (fromZero(b)[0] + fromZero(b)[1]))[0];
  out.push(stage('Inlay: place the pockets file',
    `Put "${pocketsFile}" on the grid. It is the whole top of the board${inlay.turned ? ', drawn turned end for end as the board lies' : ''}, so with its corner on the grid's zero every pocket is where the design has it.`,
    placeFile(pocketsFile, first ? `, and the pocket nearest the grid's zero should start ${ruled(fromZero(first)[0])} from end ${left} and ${ruled(fromZero(first)[1])} from edge ${near}: measure it on the board` : ''), lies));
  /** What fitting the pieces is, by hand or with BenchPilot. */
  const FIT = 'Try every piece in its pocket, dry, and cut wider any pocket that is too tight. A piece should start all the way round under light pressure from a finger, binding nowhere, and is not pushed home until there is glue under it. A piece that has to be forced breaks at its thin parts.';
  const tryPieces = `Clean the dust out of the pockets. Try each piece in its own pocket, turned the way its grain runs along the board${inlay.turned ? ', which is half a turn from the way it lay when it was cut, as the board is turned' : ''}, pushing it in only far enough to see that it starts.`;
  // Outlines fitted to the bit have no corner the bit could not cut: only ones cut as drawn need a file or a chisel.
  const squared = rounds(inlay) ? [] : [`Where an outline has a sharp corner, the bit has left the pocket's corner rounded to its own ${inches(setup.detailBit / 2)} radius, or left that much on the piece: ease the corner of the piece with a file, or pare the pocket square with a chisel.`];
  /**
   * Where pockets are cut: in the board, or first in a piece of scrap for a trial (`Inlay.test`).
   * The cut is written once for both. `name` leads the step's title, `file` is the file the paths
   * come from, `left` is what is left as it lies when the cut is made, `moved` says what work that
   * has moved costs, and `more` is what else the step carries.
   */
  type Where = { scrap: boolean; name: string; file: string; left: string; moved: string; more: Partial<Stage> };
  /** What a step's title calls the pockets it cuts: the board's steps say "the pockets" whatever their number, and a trial of one pocket says "the pocket". */
  const titled = (w: Where) => (w.scrap && cuttable.length === 1 ? 'pocket' : 'pockets');
  const inBoard: Where = { scrap: false, name: 'Inlay', file: pocketsFile, left: `the board${setup.workstation ? ' and the Shelf' : ', its clamps and its tape'}`, moved: boardMoved(setup), more: lies };
  // In Pilot Mode the passes of a run are counted from the depth in the file, which is the figure the Origin's screen shows: the steps give that figure wherever they give the depth.
  const pilotN = filePasses(inlay.depth, most, setup), reads = fileDepth(inlay.depth);
  /**
   * The step in which BenchPilot cuts the pockets, in the board or in scrap: one cut with the
   * small bit empties every pocket and finishes its wall, and no larger bit clears first. `reach`
   * is whether BenchPilot can get to them where they lie.
   */
  const pilotPockets = (w: Where, reach: PilotReach): Stage => {
    const said = verdict(reach);
    // Cut as drawn, the bit cannot follow every outline: where it cannot, wood is left that no preview promises to clear.
    const binds = rounds(inlay) ? 0 : cuttable.reduce((sum, s) => sum + (s.marks?.length ?? 0), 0);
    // The board is drawn with its pockets from here on. A trial leaves the board as it is.
    if (!w.scrap) shown = drawn(cuttable, false);
    return stage(`${w.name}: cut the ${titled(w)} with BenchPilot`,
      `Cut ${cuttable.length === 1 ? 'the pocket' : `the ${cuttable.length} pockets`}${w.scrap ? ' in the scrap' : ''} with BenchPilot and the ${detail} bit alone, ${reads} deep. In Pilot Mode a "Pocket" cut is cleared right to its line and finished round its wall, so no larger bit clears first and no cut round the wall follows.`
      + (binds ? ` The bit cannot follow the outlines as they are drawn in ${count(binds, 'place')}, marked on the inlay's plan: wood is left there, and it is eased by hand when the pieces are fitted.` : '')
      + pilotDust(setup.detailFlute, 'the pocket', 1) + said.said,
      [
        ...fitBit(setup.detailBit, setup.speed, setup.detailFlute),
        ...dock(setup),
        pilotSettings(most, setup, over),
        `Pocket run: push the Origin by hand over each outline in turn and check that the cut type on the left of the screen reads "Pocket", as the file marks it. Set any that reads otherwise to "Pocket". Set "Offset" to 0. "Depth" should read ${reads}: that is the depth in the file, and Pilot Mode cuts to it in place of the Origin's own depth. Leave it as it reads.`,
        PILOT_TRAVEL,
        ...pilotRun(pilotN, most, ' Look hardest at the narrow parts, a tail or a leg: red there means the bit cannot clear that pocket as it is set.'),
        ...pilotStopped(w.moved),
        'Vacuum out the pockets and look at the floor of each before anything else is cut, hardest at the narrow parts: it should be flat and clean right to the wall, with no wood left standing.',
        'Where wood is left standing after a run that went to its end, the bit cannot get into that place, and the same cut would leave the same wood: pare it out with a narrow chisel, or fit a smaller bit as this one was fitted and make the run again.',
        `Leave ${w.left} exactly as they are, and the Origin docked.`,
      ], { ...w.more, screens: [{ name: 'Pocket run', type: 'Pocket', offset: '0', depth: reads, bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: pilotScreen(w.file, 'Every outline', pilotN, most, 'file', setup) }], ...(said.warning ? { warning: said.warning } : {}) });
  };
  // The passes of a cut made by hand with the small bit: each as deep as that bit is wide, or the shop's own figure where that is less.
  const deep = passes(inlay.depth, passFor(setup.pass, setup.detailBit));
  // A bit that lifts the fibres goes round the wall shallow first, unless the pocket is no deeper than that.
  const walls = lifts(setup.detailFlute) && deep[0] > SCORE + 1e-9 ? [SCORE, ...deep] : deep;
  /**
   * The step in which the small bit, by hand, empties what no larger bit has emptied and cuts
   * the wall of every pocket, in the board or in scrap. `bigger` is how many pockets a larger bit
   * has been in, `again` those of them that still have wood standing, and `fresh` the pockets no
   * larger bit has been in that are too wide to be emptied by the cut round the wall.
   */
  const handPockets = (w: Where, bigger: number, again: Placed[], fresh: Placed[]): Stage => {
    const clearing = again.length + fresh.length > 0;
    // Which outlines the small bit clears, said so that each can be found: the ones a larger bit has been in, and the ones no larger bit suited.
    const toClear = [
      ...(again.length ? [again.length === 1
        ? `the ${bigger === 1 ? 'large outline' : 'one large outline'} cleared ${clearBits.length > 1 ? 'with a larger bit' : 'in the last step'} that still has wood standing in its narrow parts`
        : `each of the ${again.length} large outlines cleared ${clearBits.length > 1 ? 'with a larger bit' : 'in the last step'} that still have wood standing in their narrow parts`] : []),
      ...(fresh.length ? [`${fresh.length === 1 ? 'the outline' : `each of the ${fresh.length} outlines`} ${bigger ? 'no larger bit has been in that is' : `too wide for the bit to empty by going round the wall, ${fresh.length === 1 ? 'the one' : 'those'}`} more than ${inches(2 * setup.detailBit)} across`] : []),
    ].join(', and ');
    if (!w.scrap) shown = drawn(cuttable, false);
    return stage(bigger ? `${w.name}: rout the small pockets and every wall` : `${w.name}: rout the ${titled(w)}`,
      `Cut ${bigger ? (clearing ? 'the rest of the pockets, and the wall of every one,' : 'the wall of every pocket, and with it what a larger bit could not reach,') : cuttable.length === 1 ? 'the pocket' : `the ${cuttable.length} pockets`}${w.scrap ? ' in the scrap' : ''} with the ${detail} bit, ${depthOf(inlay.depth)} deep.`
      + (w.scrap && large.length ? ` In scrap ${cuttable.length === 1 ? 'the pocket' : 'every pocket'} is cut with this bit alone, where ${cuttable.length === 1 ? 'the board\'s is' : `the board's large ${large.length === 1 ? 'pocket is' : 'pockets are'}`} cleared with a larger bit first: it is slower, and it tries what decides the fit, which is the wall this bit cuts.` : '')
      + (lifts(setup.detailFlute) ? ` ${setup.detailFlute === 'up' ? 'An up-spiral bit lifts' : 'The tip of a compression bit is up-spiral, and lifts'} the wood's fibres at the top edge of a cut, which is the edge that shows: the first cut round each wall is a shallow one, which lifts them least.` : '')
      + dust(setup.detailFlute, 'the pocket'),
      [
        ...fitBit(setup.detailBit, setup.speed, setup.detailFlute),
        ...(clearing ? [
          `Tap ${toClear}, and set its cut type to "Pocket". Set "Offset" to 0.`,
          APART,
          ...deep.map((d, i) => `Clearing, pass ${i + 1} of ${deep.length}: set "Depth" to ${depthOf(d)}. Switch the spindle on and, in each of those pockets, press the green button to plunge and move the bit back and forth until the whole pocket shows as cut. Press the orange button on the left handle to lift the bit.`),
        ] : []),
        `Tap every outline and set its cut type to "Inside". Set "Offset" to 0.`,
        ...walls.map((d, i) => `Wall, pass ${i + 1} of ${walls.length}: set "Depth" to ${depthOf(d)}${i === 0 && walls.length > deep.length ? ', a shallow cut that leaves the top edge clean' : ''}. ${CUT} Do every pocket.`),
        `Switch the spindle off. Leave ${w.left} exactly as they are.`,
      ], {
        ...w.more,
        screens: [
          ...(clearing ? deep.map((d, i): OriginScreen => ({ name: `Clearing, pass ${i + 1} of ${deep.length}`, type: 'Pocket', offset: '0', depth: depthOf(d), bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute) })) : []),
          ...walls.map((d, i): OriginScreen => ({ name: `Wall, pass ${i + 1} of ${walls.length}`, type: 'Inside', offset: '0', depth: depthOf(d), bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute) })),
        ],
      });
  };
  /**
   * The offset of the fit cut made `n` fit steps out, as it is typed into the Origin: `n` times the step as the Origin takes it (`fitOut`).
   * On an Origin read in millimetres a thousandth of an inch is entered as 0.03 mm, and the cuts after it are 0.06 mm and 0.09 mm: each is the
   * same step wider, where a thousandth of an inch rounded cut by cut would give 0.03, 0.05 and 0.08. In inches it is the step itself.
   */
  const fitAt = (n: number) => `−${Math.round(n * fitOut(setup.fitStep, !!setup.metric) * 1e5) / 1e5} inch`;
  /** A figure read on calipers, to a ten-thousandth of an inch (so that 1/16″ is 0.0625 and not 0.063) or, on a tool read in millimetres, a hundredth of a millimetre: never a fraction. */
  const figure = (v: number) => `${Math.round(v * 1e4) / 1e4} inch`;
  // A fit run with BenchPilot, said the same for the board and for a trial in scrap.
  const fitRun = `Fit run, for a piece that will not start: push the Origin by hand over that piece's outline, set its cut type, on the left of the screen, to "Inside", set "Offset" to ${fitAt(1)}, and leave "Depth" at ${reads}, which the file sets. A negative offset moves an "Inside" cut outward from the outline, and so makes the pocket bigger.`;
  const FIT_BY_HAND = 'With the spindle off, push the Origin by hand right round that outline while you watch the screen: a fit run takes the bit further out than any cut before it, by its offset, and the bit must still get to every part of the cut line. Do this before every fit run at an offset bigger than the last.';
  const CHOOSE_ONE = 'Choose that outline alone: press the green button on the right handle for "Preview Cuts", tap "Edit Selection", then "Deselect All". With the Origin still over the outline, press the green button on the right handle to select it, and tap "Confirm Selection". The preview should show the cut line just outside that outline, and no path in red.';
  const fitAgain = `Try the piece. If it is still tight, make the fit run again at ${fitAt(2)}, then ${fitAt(3)}, and so on by the same small step. Each figure is the whole offset from the outline as drawn and takes the place of the last one: an allowance already cut is not added again.`;
  // The same by hand: the wall cut again, a small step wider each time.
  const fitByHand = `For a piece that will not start: tap its outline, leave the cut type at "Inside" and the "Depth" at ${depthOf(inlay.depth)}, set "Offset" to ${fitAt(1)}, and cut round the wall again. Try the piece. If it is still tight, go to ${fitAt(2)}, then ${fitAt(3)}, and so on by the same small step. A negative offset moves an "Inside" cut outward from the outline, and so makes the pocket bigger.`;

  // ---- the trial in scrap, when the design asks for one: the same pockets, cut the same way, before the board is fixed down
  if (inlay.test && test) {
    const testFile = plan ? pilotName(testName(board)) : testName(board);
    const inScrap: Where = {
      scrap: true, name: TEST_INLAY, file: testFile, left: `the scrap${setup.workstation ? ' and the Shelf' : ', its clamps and its tape'}`,
      moved: 'If the scrap has moved at all, the cuts already made no longer lie where the file has them: start again on a fresh piece of scrap.', more: {},
    };
    // What the pockets measure from the outside of one to the outside of another, along the scrap and across it.
    const spanX = Math.max(...test.shapes.map((s) => s.box.x + s.box.width)) - Math.min(...test.shapes.map((s) => s.box.x));
    const spanY = Math.max(...test.shapes.map((s) => s.box.y + s.box.height)) - Math.min(...test.shapes.map((s) => s.box.y));
    const one = test.shapes.length === 1;
    const pockets = one ? 'pocket' : 'pockets';
    const off = setup.workstation ? 'take the scrap off the Workstation' : 'peel off the ShaperTape and unclamp the scrap';
    const tests: Stage[] = [
      stage(`${TEST_INLAY}: fix and scan the scrap`,
        `Before the board is touched, the ${pockets} ${one ? 'is' : 'are'} cut in a piece of scrap. The trial is there to find the "Offset" at which the pieces really fit: the ${pockets} ${one ? 'is' : 'are'} cut at 0, the size of the pieces themselves, and then wider a little at a time until a piece just starts. That figure changes with the bit, the wood and the shape, and it is the one the board's pockets are cut to. A pocket that comes out wrong in scrap costs an offcut. The same pocket in the board has to be repaired. `
        + `Take a flat piece of scrap at least ${inches(test.length)} long, ${inches(test.width)} wide and ${inches(Math.ceil((inlay.depth + 0.25) * 8 - 1e-6) / 8)} thick, of the board's own wood if there is some, since the fit changes with the wood. Fix it down and show it to the Origin.${plan ? ' The Origin is not docked in BenchPilot yet: the scan and the placing of the file are done by hand.' : ''}`,
        [...(plan ? [`Before the scrap is fixed down, put it under the middle of BenchPilot's travel: the ${pockets} ${one ? 'takes' : 'take'} a patch of the scrap about ${inches(spanX + 2 * setup.detailBit)} by ${inches(spanY + 2 * setup.detailBit)}, 1″ in from its corner, and BenchPilot has to carry the bit over all of it. A scrap fixed out of reach is fixed, scanned and placed over again.`] : []), ...(setup.workstation ? [
          'Fix the scrap to the Shelf of the Workstation, its length running left to right: thin double-sided tape under it, or clamps kept clear of where the Origin will run.',
          ...levelAndScan('scrap', 'across the face of the scrap, clear of the cuts', kitShelf(setup)),
        ] : [
          'Lay the scrap on the bench, its length running left to right, and clamp it so that it cannot move. Keep the clamps clear of where the Origin will run.',
          ...tapeAndScan('across the face of the scrap, over where the cuts go as well, and on scraps of the same thickness set against the side away from you, for the tape to reach past it'),
        ])]),
      stage(`${TEST_INLAY}: place the test pockets file`,
        `Put "${testFile}" on the scrap. It is the same ${pockets} alone, as deep as the board's. Its blue outline is the piece of scrap, not the board, and the ${one ? 'pocket is' : 'pockets are'} 1″ in from its corner.`,
        [`Tap "Import", then "My Files", and choose "${testFile}". Move the Origin until the blue outline on the screen lies on the scrap, with ${one ? 'the pocket' : 'every pocket'} on wood, then press the green button to place it.`]),
      plan
        ? pilotPockets(inScrap, plan.test ?? plan.pockets.reach)
        : handPockets(inScrap, 0, [], cuttable.filter((s) => kinds.get(s.key) === 'small' || kinds.get(s.key) === 'large')),
      stage(`${TEST_INLAY}: measure the ${pockets}`,
        `Measure what was really cut, with calipers, and write the figures down. They are this bit's and this Origin's own, and they are found here so that the board is cut by them and not by what the design hopes for.`,
        [
          `Vacuum the dust out of the ${pockets}.`,
          `Measure how deep ${one ? 'the pocket' : 'a pocket'} is, with the depth rod of the calipers, in two or three places, and write it down. The Origin was set to cut ${plan ? reads : depthOf(inlay.depth)}.`,
          `Measure how thick the pieces are: the app has their wood at ${figure(inlay.stock)}. Take the depth of the pocket from that. What is left is how far a piece will stand above the board until it is made flush, which the design has at ${figure(proud)}.`,
          `A piece has to stand above the board, by however little. If the ${one ? 'pocket is' : 'pockets are'} as deep as the pieces are thick, or deeper, do not cut the board: do "Z Touch" again with the Origin sitting flat on the scrap, and cut the ${pockets} again in fresh scrap.`,
          one
            ? `Measure the pocket from one side of its wall to the other, along the scrap and across it. The file has it ${figure(spanX)} by ${figure(spanY)}.`
            : `Measure the pockets from the outside of the one nearest one end of the scrap to the outside of the one nearest the other end, and the same across the scrap. The file has them ${figure(spanX)} by ${figure(spanY)}.`,
          `That is a check of the file and not of the fit. A file that came into the Origin at the wrong size is out by an amount a rule shows: if it is, do not cut the board, export the files again, and cut the new test pockets file in fresh scrap. A pocket that is only a hair small is no fault of the file: the fit is found by cutting the wall wider a little at a time.`,
        ]),
      stage(`${TEST_INLAY}: find the offset that fits`,
        `The ${one ? 'pocket in the scrap is' : 'pockets in the scrap are'} cut at "Offset" 0, the size of the pieces themselves, so a piece may well not go in yet: that is as it should be. Cut the wall wider by ${fitAt(1).slice(1)} at a time and try the piece after every cut. The first "Offset" at which it starts is the real allowance for this bit, this wood and these pieces, and the board's pockets are cut to it. Go by the small steps: a pocket cut too wide cannot be made tighter.${plan ? ' With BenchPilot a wall is cut wider one outline at a time.' : ''}`,
        [
          `Try each piece in its own pocket, dry, pushing it in only far enough to see that it starts. A piece that fits starts all the way round under light pressure from a finger, binding nowhere. Do not push it home: a piece pressed into a dry pocket may not come out whole.`,
          // Before any wall is cut wider: a sharp corner that the bit left round holds a piece out at every offset, and cutting wider for it leaves a gap all round.
          ...squared.map((s) => `${s} Do that before any wall is cut wider: a corner that holds a piece out is not a tight fit.`),
          ...(plan ? [fitRun, FIT_BY_HAND, PILOT_SECURE, CHOOSE_ONE, pilotCount(pilotN, most), PILOT_START, ...pilotStopped(inScrap.moved), fitAgain] : [fitByHand]),
          'Stop at the first "Offset" at which the piece starts, and write that figure down, or 0 if it started as first cut. It is the "Offset" the pockets in the board are fitted from.',
          `${plan ? `${UNDOCK} Then` : 'Switch the spindle off, and'} ${off}. Keep the scrap: its pockets show how the fit was found.`,
        ], plan ? { screens: [{ name: 'Fit run', type: 'Inside', offset: fitAt(1), depth: reads, bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: pilotScreen(testFile, 'One outline: the tight piece\'s', pilotN, most, 'file', setup) }] } : {}),
    ];
    out.splice(beforeScan, 0, ...tests);
  }

  if (plan) {
    /** What Pilot Mode is set to for a run of the pockets file over `paths`: its depth is the file's. */
    const set = (paths: string): NonNullable<OriginScreen['pilot']> => pilotScreen(pocketsFile, paths, pilotN, most, 'file', setup);
    out.push(pilotPockets(inBoard, plan.pockets.reach));
    // A fit run takes the bit further out than the pocket run did, by its offset. Inside measured limits the step says how far an offset can go,
    // when that is near enough to matter: within ten fit steps, or 1/16″. With nothing measured the way is tried by hand before each wider run,
    // which is all there is to go by.
    const { widen, tight } = plan.pockets.reach;
    const fitReach = widen === undefined || !tight
      ? [FIT_BY_HAND]
      : widen < Math.max(0.0625, 10 * setup.fitStep)
        ? [`Where the board lies, the limits measured on this BenchPilot leave room for an offset as far as −${widen} inch and no further: the least room is on ${SIDE_WORDS[tight.side]}. Set no offset beyond that.`]
        : [];
    out.push(stage('Inlay: fit the pieces',
      `${FIT} With BenchPilot a wall is cut wider one outline at a time.`,
      [
        `If you cut a test pocket and found the offset that fits, cut every wall to it before any piece is tried. That is the fit run set out below, made with "Offset" at that figure and with every outline in place of one: push the Origin over each outline in turn to set its cut type to "Inside", and tap "Select All" where the run below chooses one outline.`,
        tryPieces,
        fitRun,
        ...fitReach,
        PILOT_SECURE,
        CHOOSE_ONE,
        pilotCount(pilotN, most),
        PILOT_START,
        ...pilotStopped(boardMoved(setup)),
        `${fitAgain} After an offset found in a test pocket, go on from that figure by the same step, not from zero: after ${fitAt(3)} the next is ${fitAt(4)}, and then ${fitAt(5)}.`,
        ...squared,
        `When every piece starts in its pocket, ${undock}. Then ${setup.workstation ? 'take the board off the Workstation' : 'peel off the ShaperTape and unclamp the board'}.`,
      ], { ...lies, screens: [{ name: 'Fit run', type: 'Inside', offset: fitAt(1), depth: reads, bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: set('One outline: the tight piece\'s') }] }));
  } else {
    for (const bit of clearBits) {
      const mine = large.filter((s) => clears.get(s.key) === bit);
      // The wide bit is a bottom-cleaning one, with straight flutes; the clearing bit is wound as the setup says.
      const flute: Flute = bit === setup.clearBit ? setup.clearFlute : 'straight';
      const least = Math.round(Math.min(...mine.map((s) => reach(s, bit))) * 100);
      // A larger bit takes a deeper pass: each goes as deep as it is wide, or the shop's own figure where that is less.
      const deep = passes(inlay.depth, passFor(setup.pass, bit));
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
        ], { ...lies, screens: deep.map((d, i) => ({ name: `Pass ${i + 1} of ${deep.length}`, type: 'Pocket', offset: '0', depth: depthOf(d), bit: across(bit), kind: bitKind(bit, flute) })) }));
    }
    out.push(handPockets(inBoard, large.length, small.filter((s) => kinds.get(s.key) === 'large'), small.filter((s) => kinds.get(s.key) !== 'large')));
    out.push(stage('Inlay: fit the pieces',
      FIT,
      [
        tryPieces,
        `If you cut a test pocket and found the offset that fits, set that "Offset" now, with the cut type at "Inside" and the "Depth" at ${depthOf(inlay.depth)}, and cut round every wall once more. If a piece is still tight after that, go on from that figure by the same small step as below, not from zero.`,
        fitByHand,
        ...squared,
        `When every piece starts in its pocket, ${setup.workstation ? 'take the board off the Workstation' : 'peel off the ShaperTape and unclamp the board'}.`,
      ], lies));
  }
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
