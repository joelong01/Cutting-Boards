import { BIT_ROOM, facedPans, grooveGapWords, isEnd, sideName, sideWords } from './finish';
import { grooveBroken, grooveGapped, grooveStrips } from './groove';
import { inches } from './fractions';
import { box, volume } from './geometry';
import { inlayWoods, offBoard, piecesOf, placedShapes, rounds, type Placed } from './inlay';
import { movedPath } from './svg';
import { leftOf, reachOf } from './bitfit';
import { boardAt, exact, fitOut, freeReach, grooveLies, grooveLines, groovePlan, limitsOf, pilotReach, pilotSupport, pocketPlan, RATING_WORDS, roundRect, SIDE_WORDS, type Lies, type PilotPlan, type PilotReach } from './pilot';
import { mountOf, passFor, FLUTES, pilots, STAND_MOST, type Flute, type OriginUse, type ShaperSetup } from './tools';
import type { BoardSide, GroovePath, Inlay, OriginScreen, SidePlan, Slice, Stage, StockLine } from './types';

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
/**
 * How far above the board an inlay's pieces should stand at the least, before they are made flush: 0.3 mm, the owner's judgement, given
 * on 2026-12-25 (wood 6.1 mm thick in a pocket about 5.8 mm deep). Wood is not all one thickness, a piece that sits low cannot be
 * brought up, and what stands above the board is sanded down in no time.
 */
const PROUD_LEAST = 0.3 / 25.4;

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
 * An outline the small bit cannot cut is not on it. An outline with a line of another wood round
 * it is two pieces, in two woods (`piecesOf`): each is on its own wood's sheet.
 */
export function sheetFor(wood: string, shapes: Placed[], setup: ShaperSetup): Sheet {
  const mine = piecesOf(shapes).filter((s) => s.wood === wood && cuts(s, setup.detailBit)).sort((a, b) => b.box.height - a.box.height);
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

/** The wood there is most of in a board, by volume: what a piece of scrap "of the board's own wood" is drawn in. */
function mostWood(board: Stage): string {
  const by = new Map<string, number>();
  for (const p of board.slices.flatMap((s) => s.pieces)) by.set(p.species, (by.get(p.species) ?? 0) + volume(p));
  return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/** The wood left round the pockets of a trial cut, between them and the edge of the scrap: room for the bit and for a clamp. */
const TEST_EDGE = 1;

/**
 * How deep the pockets of a trial cut are: half as deep as the board's, as the owner asked. The
 * trial is there to find the offset at which the pieces fit, which is the wall's doing and not
 * the floor's, and a piece is only started in a dry pocket, never pushed home. Half the depth
 * shows the fit as well as the whole of it, takes half the cutting, and lets the piece be lifted
 * out again. The depth itself is not tried in scrap.
 */
export const testDepth = (inlay: Pick<Inlay, 'depth'>): number => inlay.depth / 2;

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
    shapes: shapes.map((s) => ({
      ...s, d: movedPath(s.d, [1, 0, 0, 1, dx, dy]), box: { ...s.box, x: s.box.x + dx, y: s.box.y + dy },
      // The two pieces of an outlined one go with their pocket.
      ...(s.outline ? { outline: { ...s.outline, rim: movedPath(s.outline.rim, [1, 0, 0, 1, dx, dy]), core: movedPath(s.outline.core, [1, 0, 0, 1, dx, dy]), inner: s.outline.inner.map((p) => ({ ...p, d: movedPath(p.d, [1, 0, 0, 1, dx, dy]) })) } } : {}),
    })),
  };
}

/**
 * The file of a trial cut, for the Origin: the same pockets as the pockets file, fitted to the
 * same bit but half as deep (`testDepth`), on a piece of scrap just big enough for them and not
 * on the whole board. Its outline is a guide in blue, as the board's is. Routed into scrap first,
 * it shows whether the pieces fit before the board is cut. Empty when there is no pocket to cut.
 * For BenchPilot (`pilot`) the pockets are marked as the pockets file marks them.
 */
export function testPocketsSvg(inlay: Inlay, size: [number, number], bit = 0, pilot = false): string {
  const test = testPockets(inlay, size, bit);
  if (!test) return '';
  return [
    svgOpen(test.length, test.width),
    `<path d="M0 0H${mm(test.length)}V${mm(test.width)}H0Z" fill="none" stroke="#0000ff" stroke-width="0.05" id="scrap" data-role="guide" />`,
    ...test.shapes.map((s) => cutPath(s.d, s, pilot ? 'pocket' : 'inside', testDepth(inlay))),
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
  const rows = piecesOf(shapes).map((s) => {
    const at = where.get(s.key)!;
    return [cell(s.key), cell(s.wood), cell(s.role ?? ''), mm(s.box.width), mm(s.box.height), mm(s.box.x + s.box.width / 2), mm(s.box.y + s.box.height / 2), mm(at.x), mm(at.y)].join(',');
  });
  return ['id,wood,role,width_mm,height_mm,board_x_mm,board_y_mm,sheet_x_mm,sheet_y_mm', ...rows, ''].join('\n');
}

/** A file to hand to the Origin or keep with it. */
export interface ShaperFile { name: string; text: string; type: string }

/** A board's name as the start of a file name: what is not a letter, a digit, a dot or a dash becomes a dash, the rule a design's own file is named by. */
export const fileBase = (name: string) => name.trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'board';

/** What the pockets file is called, after the board: the instructions name the same files that are saved with the board. */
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
  else if (inlay.stock - inlay.depth < PROUD_LEAST - 1e-4) out.push(`The pieces would stand only ${inches(inlay.stock - inlay.depth)} above the board. Inlay wood is not all one thickness, and a piece that sits low cannot be brought up: leave at least ${inches(PROUD_LEAST)}, which is sanded down in no time. Make the pocket a little shallower, or the wood thicker.`);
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
 *
 * The Workstation's tape is its own and stays as it is, and the Origin keeps every scan as a
 * workspace it can go back to. So a board scanned there once is not scanned again: with `again`,
 * the cut the board was scanned for earlier (`scannedFor`), the Origin goes back to that
 * workspace, and a new scan is only what to do if it does not know the tape.
 */
const levelAndScan = (what: string, spare: string, kit = false, again = ''): string[] => [
  ...(kit ? [
    `Bring the top of the ${what} level with the Workstation's tape. With the Adjustable Support Leg hanging clear of the floor, fit the Support Bar in its levelling position above the Shelf and clamp it at both ends. Release the Lock Handle, push the whole Shelf up until the top of the ${what} bears firmly and evenly on the Support Bar, and fasten the Lock Handle.`,
    'Press the Coarse Adjustment Button on the Adjustable Support Leg and lower the leg until its Base stands on the floor.',
    `Take the Support Bar off and lay it across the Workstation's tape and the ${what}. Press down on the end of it that lies on the tape, and look from the side for a gap under the bar: turn the Fine Adjustment Dial on the leg until there is none, with a foot on the Base if the leg moves. Take the Support Bar away.`,
  ] : [
    `Bring the top of the ${what} level with the Workstation's tape: set the Support Bar as an end stop above the Shelf, move the Lock Handle to "Adjustable", slide the Shelf up until the top of the ${what} touches the Support Bar, move the Lock Handle to "Locked", and take the Support Bar away.`,
  ]),
  ...(again ? [
    `Do not scan again: the Workstation's tape is as it was when it was scanned for ${again}, and the Origin has kept that scan. On the Origin tap "Scan", then "Workspaces", and tap the workspace ${again} was cut in. A workspace scanned from tape the Origin can see is shown bright, and this one is the last used unless the Origin has done other work since.`,
    `Only if that workspace is greyed out, which is the Origin not knowing the tape it sees: tap "Scan", then "New Scan", then "Start Scan", move the Origin slowly over the Workstation's tape and over the ${what} until every domino on the screen has turned blue, and press the green button on the right handle to finish.`,
  ] : [
    `On the Origin tap "Scan", then "New Scan", then "Start Scan". Move the Origin slowly over the Workstation's tape and over the ${what} until every domino on the screen has turned blue, then press the green button on the right handle to finish.`,
  ]),
  `Look at the tape indicator, the domino at the top right of the screen, with the Origin over each place a cut will be made: it should count 15 or more. With fewer than 8, lay strips of ShaperTape ${spare}, tap "Scan" and then "Add to Scan", and scan them in.`,
];

/** What a bit is called in a step: its width and how its flutes are wound, or the words of its own (`kind`, led by a space) that name one that is not a plain bit. */
const bitCalled = (bit: number, kind: Flute | string): string => (FLUTES.some((f) => f.flute === kind) ? bitName(bit, kind as Flute) : `${inches(bit)}${kind}`);

/** The actions that put a bit in and tell the Origin about it. `kind` says what sort of bit when it is not a plain straight one: how its flutes are wound, or words of its own led by a space. */
const fitBit = (bit: number, speed: number, kind: Flute | string = 'straight'): string[] => [
  `Switch the spindle off and unplug it, fit the ${bitCalled(bit, kind)} bit, and put the spindle back and plug it in.`,
  `Tap "Cut". Tap the bit diameter and set it to ${across(bit)}, exactly. If you have measured what this bit really cuts, set that.`,
  'With the Origin sitting flat on the work, the bit over wood that has not been cut, and your hands off the handles, tap "Z Touch" and wait for the green tick. Over a groove or a pocket that is already cut the bit finds its floor, and the next cut is that much too deep. This is done every time a bit is changed.',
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

/**
 * What a run in Pilot Mode is set to beyond the cut's own settings (`OriginScreen.pilot`): `from` says whether its depth is the file's
 * or the screen's, and `feed` is the cut the step works its starting feed out for (`pilotFeed`), or `trial` for a run made at the feed
 * a trial found, which is given no figure of its own. The feed is here so that the drawing of a run's settings has it with the rest.
 */
const pilotScreen = (file: string, paths: string, passes: number, most: number, from: 'file' | 'screen', setup: ShaperSetup & { metric?: boolean }, feed: FeedCut | 'trial'): NonNullable<OriginScreen['pilot']> => {
  const rate = feed === 'trial' ? undefined : feedRate(setup, feedStart(feed));
  return {
    file, paths, passes, pass: setting(most), depthFrom: from, adaptive: setup.pilot.adaptive,
    feed: rate ? { said: `start at about ${rate.said}`, shown: `start ≈ ${rate.shown}` } : { said: 'the feed the fit run in the test pocket was made at', shown: 'as the trial' },
  };
};

/** The actions that clip the Origin into BenchPilot and bring up Pilot Mode. */
const dock = (setup: ShaperSetup): string[] => [
  `Dock the Origin in BenchPilot${setup.workstation ? ', resting its base on the Workstation\'s tape surface as it goes in,' : ''} and push it home until both latches close. Shake the Origin gently to check that it is held, and strap the Origin's power cord to the dust hose so that neither can catch as the Origin moves.`,
  'Wait for the "Cut" button at the bottom right of the screen to change to "Pilot", which takes 5 to 20 seconds, and tap "Pilot".',
];

/**
 * The woods of the app's own list that are harder than hard maple, by the hardness commonly published for them. A cut in one of them is
 * started at a slower feed (`feedStart`). A wood the shop has added itself is not known here, and is taken as an ordinary hardwood.
 */
const HARDER = new Set([
  'purpleheart', 'padauk', 'yellowheart', 'hickory', 'bloodwood', 'wenge', 'bubinga', 'cocobolo', 'ebony', 'goncalo-alves', 'jatoba',
  'mesquite', 'olive', 'osage-orange', 'pecan', 'rosewood', 'zebrawood',
]);
/**
 * Shaper's own point of departure for an Origin moved by hand in hardwood, in inches a minute: its page "Materials Recommendations" gives
 * "Auto Speed" 10 for a 1/4" up-spiral bit at a "Max Depth per Pass" of .25, which is a bit cutting as deep as it is wide.
 */
export const FEED_BASE = 10;
/** The slowest and the fastest BenchPilot feeds, in inches a minute, as Shaper's page of questions on BenchPilot gives them. */
export const FEED_RANGE: [number, number] = [1, 45];
/**
 * One cut BenchPilot feeds, as far as the feed to start it at goes: how wide its `bit` is, how `deep` one pass of it goes, whether the
 * bit cuts its `full` width (a groove, the line round a piece, a pocket) or only skims a `wall` already cut (a fit run), and the
 * `woods` it cuts, by their ids.
 */
export interface FeedCut { bit: number; deep: number; kind: 'full' | 'wall'; woods: string[] }
/**
 * The feed to start a cut with BenchPilot at, in inches a minute. It is the app's opinion, asked for by the owner as somewhere to start,
 * test and adjust from, and it is not Shaper's: Shaper gives no feed for BenchPilot. It starts from the one figure Shaper does give
 * (`FEED_BASE`) and is changed by three rules of the app's own. A pass shallower than the bit is wide is fed faster in proportion, and a
 * deeper one slower, by no more than half either way. A cut that only skims a wall is fed twice as fast: it takes hundredths of a
 * millimetre, and a bit that crawls along a wall rubs it. A cut in a wood harder than hard maple (`HARDER`) is fed a quarter slower.
 * The owner's own Origin, with Adaptive Speed on, fed a 1/8" bit about 3 mm deep in a pocket at 340 millimetres a minute, 13.4 inches:
 * these rules give 11 for that cut. Whatever the cut, they give from 3.75 to 30, which BenchPilot can feed (`FEED_RANGE`).
 */
export function feedStart(cut: FeedCut): number {
  const depth = Math.min(1.5, Math.max(0.5, cut.bit / cut.deep));
  return FEED_BASE * depth * (cut.kind === 'wall' ? 2 : 1) * (cut.woods.some((w) => HARDER.has(w)) ? 0.75 : 1);
}
/**
 * A feed as the Origin's screen gives it, to ten millimetres a minute or to a whole inch: `said` in words, and `shown` short, as a
 * drawing of the run's settings has room for. An Origin read in millimetres marks its feed "MMPM", which the owner's own shows.
 */
const feedRate = (setup: { metric?: boolean }, ipm: number): { said: string; shown: string } => (setup.metric
  ? { said: `${Math.round(ipm * 2.54) * 10} millimetres a minute`, shown: `${Math.round(ipm * 2.54) * 10} MMPM` }
  : { said: `${Math.round(ipm)} inches a minute`, shown: `${Math.round(ipm)} in/min` });
/** The woods a board is made of, by their ids, each once: what a cut in the board cuts through. */
const woodsOf = (board: Stage): string[] => [...new Set(board.slices.flatMap((s) => s.pieces).map((p) => p.species))];
/**
 * The action that says how fast BenchPilot feeds, at every run it makes: the owner asked what speed to set, and for a figure to start from.
 * Shaper's page of questions on BenchPilot gives where the feed is set and its range, 1 to 45 inches a minute, its product page that it
 * can be turned while a cut runs, and its page on Adaptive Speed that with it on the Origin adjusts the feed itself. The figure to start
 * from is the app's (`feedStart`), and the action says so, and says what it was worked out from, so that it is taken for no more than it
 * is. Where the feed shows, that it reads "AUTO" with Adaptive Speed on and that it is in millimetres a minute, "MMPM", on an Origin read
 * in millimetres, are from the owner's own Origin during a cut. That a burning cut is wrong, that chips should be chips and not dust, and
 * that a lower spindle speed chars less are Shaper's ("Speed and Feed Control", "Materials Recommendations"); that scorching wants a
 * faster feed and a rough wall a slower one is ordinary practice with a router.
 *
 * A trial in scrap is cut at the feed the board will be (`inScrap`): its woods are then the board's, and the action says that it is the
 * board's wood, not the scrap's, that the figure allows for.
 */
export const pilotFeed = (setup: ShaperSetup & { metric?: boolean }, cut: FeedCut, inScrap = false): string => {
  /** A feed as the Origin's screen gives it, in words. */
  const rate = (ipm: number) => feedRate(setup, ipm).said;
  const hard = cut.woods.filter((w) => HARDER.has(w)).length;
  const ratio = cut.bit / cut.deep;
  const why = [
    ratio > 1 + 1e-6 ? 'faster because this pass is shallower than the bit is wide' : ratio < 1 - 1e-6 ? 'slower because this pass is deeper than the bit is wide' : '',
    cut.kind === 'wall' ? 'twice as fast because this cut only skims a wall that is already there' : '',
    hard ? `a quarter slower because ${inScrap ? 'the board, which is cut at the feed this trial is, has wood in it that is' : hard === cut.woods.length ? 'this wood is' : 'some of the wood in this cut is'} harder than hard maple` : '',
  ].filter(Boolean);
  const taken = why.length > 1 ? `${why.slice(0, -1).join(', ')} and ${why[why.length - 1]}` : why[0];
  // The ends of the range are Shaper's own figures, in inches, and are not rounded as a feed to start at is.
  const range = setup.metric ? `from ${Math.round(FEED_RANGE[0] * 25.4)} to about ${Math.round(FEED_RANGE[1] * 2.54) * 10} millimetres a minute` : `from ${FEED_RANGE[0]} to ${FEED_RANGE[1]} inches a minute`;
  const shown = `The feed rate, which is how fast BenchPilot moves the bit through the wood, shows at the bottom right of the screen while a cut runs${setup.metric ? ', marked "MMPM"' : ''}.`;
  const set = `It is set on the Origin's display, or with the feedrate knob on the side of BenchPilot, ${range}, and can be turned while a cut runs.`;
  const auto = setup.pilot.adaptive ? ' With "Adaptive Speed" on, the screen reads "AUTO" beside it and the Origin adjusts the feed itself as it cuts: the figure here is then for a feed you set yourself, and something to hold the Origin\'s own against.' : '';
  const start = `Start this cut at about ${rate(feedStart(cut))}. That figure is this app's opinion and not Shaper's, which gives no feed for BenchPilot: start there, test it in scrap of the same wood, and adjust. It is the ${rate(FEED_BASE)} Shaper gives for an Origin moved by hand in hardwood, its bit cutting as deep as it is wide${taken ? `, taken ${taken}` : ''}.`;
  const judged = 'The feed is right when the cut sounds even, the wall comes out clean and the bit throws chips, not dust. Wood that scorches is being rubbed: feed faster, or turn the speed dial on the spindle down a number. A rough or stepped wall, or an Origin that labours, means the feed is too fast. Write down the feed a good cut was made at, and use it for the next cut like this one.';
  return `${shown} ${set}${auto} ${start} ${judged}`;
};
/** Said of a trial's fit run after its feed: the board's is made at the feed the trial's was, whatever that was. */
const PILOT_FEED_SAME = 'Whatever feed the fit run is made at here, make it at the same feed in the board: the "Offset" that fits at one feed may not be the one that fits at another.';
/** Said of the board's fit run after a trial, in place of a figure: its feed is the one the trial's fit run was made at, and where a feed is set is said again. */
const PILOT_FEED_AS_TRIAL = 'Make this run at the feed the fit run in the test pocket was made at: the "Offset" that fits at one feed may not be the one that fits at another. The feed rate shows at the bottom right of the screen while a cut runs, and is set on the Origin\'s display or with the feedrate knob on the side of BenchPilot.';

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
const PILOT_TRAVEL = 'With the spindle off, push the Origin by hand, docked as it is, right round the cut while you watch the screen: the bit must get to every part of every path this run cuts, and the power cord and the dust hose must follow without catching on a clamp or anything else on the bench. BenchPilot can be pushed by hand whenever it is not moving the Origin itself.';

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
 * What else is drawn in the workspace when a run is made in Pilot Mode, which that run must leave alone: the line of a groove cut in the
 * same attaching, or what was drawn for the cut made in the board's other face, which is still in the workspace the Origin goes back to.
 * `out` is what the action is told to take out, `there` why it is there and whether it is known to be selected, `round` what the bit
 * would be run round, `rest` what the preview must not show at the start, `head` the sentence at the head of the step, and `alone`
 * what it is called where the step says which paths are the run's.
 */
interface LeftIn { out: string; there: string; round: string; rest: string; head: string; alone: string }

/**
 * The action that takes out of a run in Pilot Mode what the run must not cut (`left`), between the preview and the start: Pilot Mode
 * cuts every path that is selected. `keep` is what is selected again, and `shows` what the preview should then show. The owner, at the
 * bench, found the juice groove still selected when the pockets were run, and was saved only by a first pass shallower than the groove.
 */
const leaveOut = (left: LeftIn, keep: string, shows: string): string =>
  `Take ${left.out} out of this run before it starts. ${left.there}: Pilot Mode cuts every path that is selected, so left as it is BenchPilot runs this bit ${left.round} as well, and spoils the board. In the preview, tap "Edit Selection", then "Deselect All". Select ${keep}, with the Origin over it and the green button on the right handle, and tap "Confirm Selection". Start only when the preview shows ${shows} and ${left.rest}.`;

/**
 * What is left in the workspace from the cut made in the board's other face (`again`, as `scannedFor` names it): the Origin goes back
 * to that workspace, and what was drawn there now lies over this face. It was run in Pilot Mode or cut by hand, so it is not said to be
 * selected, only that it may be.
 */
const leftFromOtherFace = (again: string): LeftIn => ({
  out: `what was drawn for ${again}`,
  there: 'It is still in this workspace, where the board lay with its other face up, and Pilot Mode may have it selected',
  round: 'round it, in this face,',
  rest: 'no other path',
  head: ` What was drawn for ${again} is still in the workspace: it is taken out of this run before the cut starts, which the step says how to do.`,
  alone: `what was drawn for ${again}`,
});

/**
 * What is left in the workspace from the sides of the board cut before this one, on a Workstation: the board is stood against the
 * same stops for every side, so the one workspace is kept and what was placed for an earlier side is still in it. `outlines` names
 * what was placed, and `many` is set when that is more than one thing.
 */
const leftFromEarlierSides = (outlines: string, many: boolean): LeftIn => ({
  out: outlines,
  there: `${many ? 'They are' : 'It is'} still in this workspace, which is kept from one side of the board to the next, and Pilot Mode may have ${many ? 'them' : 'it'} selected`,
  round: `round ${many ? 'them' : 'it'}, in this side,`,
  rest: 'no other path',
  head: ` ${outlines[0].toUpperCase()}${outlines.slice(1)} ${many ? 'are' : 'is'} still in the workspace: ${many ? 'they are' : 'it is'} taken out of this run before the cut starts, which the step says how to do.`,
  alone: outlines,
});

/**
 * The actions that check a run in Pilot Mode and make it, the same words every time so that each
 * stands on its own: BenchPilot checked, the passes counted, the preview read, and the cut
 * started, watched and switched off. `more` is added to the preview's action: what to look for
 * in this cut. `before` is what else has to be done between the preview and the start, each an
 * action of its own: a path that is on the screen and is no part of this run taken out of it.
 */
const pilotRun = (passes: number, most: number, more = '', before: string[] = []): string[] => [
  PILOT_SECURE,
  pilotCount(passes, most),
  `Press the green button on the right handle for "Preview Cuts" and look at every path. A path drawn in red cannot be cut as it is set: do not start until none is red.${more}`,
  ...before,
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
const UNDOCKED = 'The Origin is not docked in BenchPilot yet: the scan and the grid are done by hand.';
/** The same of a board that is not scanned again (`scannedFor`). */
const UNDOCKED_AGAIN = 'The Origin is not docked in BenchPilot yet: the grid is set by hand.';
/** The same of a file, at the step that places it and then cuts from it. */
const UNDOCKED_FILE = 'The file is placed with the Origin in the hand, before it is docked in BenchPilot.';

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
  // A cut that runs out through the end on the left takes the middle of the bit past that end: it is said so, where a distance from the end would be less than nothing.
  const along = span.x0 < -1e-9 ? `from ${ruled(-span.x0)} outside end ${plan.left} to ${ruled(span.x1)} inside it` : `from ${ruled(span.x0)} to ${ruled(span.x1)} from end ${plan.left}`;
  return `Before the board is fixed down, put it so that the cut lies under the middle of BenchPilot's travel. The middle of the bit goes ${along}, and from ${ruled(span.y0)} to ${ruled(span.y1)} from edge ${far}, the edge away from you.`;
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
 * How the board is attached for cutting with the Origin, on a Workstation or on the bench with
 * tape laid on it: a title, a sentence and the actions. It is fixed down, shown to the Origin by
 * a scan, and its place told to the Origin by a grid set from two of its edges (`grid`, the
 * actions of `gridFrom`). A face of the board is attached once, for every cut made in it.
 * `near` is the edge toward the person and `left` the end on their left. Top face up that is
 * edge B and end A, or edge A and end B with the board turned end for end (`Inlay.turned`).
 * Bottom face up, the board is turned over on its length: edge A is toward the person and end A
 * stays on the left. That is the face `near` and `left` give unless `up` says which: a space for
 * a sheet pan is cut in the bottom face with either edge toward the person (`panLies`).
 *
 * A board is scanned once. On a Workstation, with `again` naming the cut it was scanned for
 * earlier in the build (`scannedFor`), which was in its other face, it is fixed down and brought
 * level as before and the Origin goes back to that scan. The board has been off the Shelf since,
 * so the grid is still set afresh. On the bench the tape is laid on the board and comes off with
 * it, so there every attaching has its own scan and `again` changes nothing.
 */
const attachBoard = (setup: ShaperSetup, size: [number, number], near: 'A' | 'B', left: 'A' | 'B', grid: string[], again = '', up: 'top' | 'bottom' = near === 'B' || left === 'B' ? 'top' : 'bottom'): { title: string; summary: string; actions: string[] } => (setup.workstation ? {
  title: ATTACH_TITLE,
  summary: again
    ? `Attach the board to the Workstation again, the other face up. It is not scanned again: the Workstation's tape was scanned for ${again} and has not changed, so the Origin goes back to that workspace. The grid is set afresh from the edges of the board, which has been off the Shelf since. What was drawn for ${again} is still in the workspace, where the board lay then: leave it, and cut nothing of it.`
    : 'Attach the board to the Workstation and show it to the Origin: it is fixed to the Shelf, brought level with the Workstation\'s tape and scanned, and two of its edges are touched so that the Origin knows where it lies. The Workstation has its own tape, so none is laid on the board.',
  actions: [
    `Fix the board to the Shelf of the Workstation ${up} face up, with edge ${near === 'B' ? 'A' : 'B'} toward the Workstation's tape, edge ${near} toward you and end ${left} on your left: thin double-sided tape under it, or clamps kept clear of where the Origin will run. Where the board, ${inches(size[0])} × ${inches(size[1])}, is bigger than the Shelf, prop up whatever hangs past the Shelf so that the board cannot tip or move.`,
    ...levelAndScan('board', 'across the face of the board, clear of the cuts', kitShelf(setup), again),
    ...grid,
  ],
} : {
  title: TAPE_TITLE,
  summary: 'Fix the board down and show it to the Origin: it is clamped, taped and scanned, and two of its edges are touched so that the Origin knows where it lies.',
  actions: [
    `Lay the board on the bench ${up} face up, with edge ${near} toward you and end ${left} on your left, and clamp or wedge it so that it cannot move. Keep the clamps clear of where the Origin will run.`,
    ...tapeAndScan(`across the face of the board, over where the cuts go as well, and on scraps of the same thickness set against edge ${near === 'B' ? 'A' : 'B'}, the edge away from you, for the tape to reach past the board`),
    ...grid,
  ],
});
/** What the step that attaches a board for the Origin is called: on a Workstation, and on the bench. It is the same step whichever cut it is for. */
export const ATTACH_TITLE = 'Attach the board to the Workstation', TAPE_TITLE = 'Tape and scan the board';

/**
 * The cut a board was scanned for on the Workstation before it comes to another cut with the
 * Origin, as the steps call it, or nothing if this is the first: the board is scanned once
 * (`attachBoard`). `before` is the board as it comes: it has an inlay in it once the inlay's stages
 * are done, and a groove's line once the groove is cut, which `byOrigin` says was with the Origin.
 * A side detail's cuts made with the board stood up are no scan of the board as it lies: they
 * are made in a workspace of their own. A space for a sheet pan cut through the bottom face is
 * one, and counts for a cut in the top: `bottomUp` is the board coming to a cut in its bottom
 * face, which is that space's own face.
 */
const scannedFor = (before: Stage, setup: ShaperSetup, byOrigin: boolean, bottomUp = false): string => {
  if (!setup.workstation) return '';
  if (before.inlay) return 'the inlay';
  if (before.groovePath && byOrigin) return 'the juice groove';
  // Where a cut of the side detail was left off, which may have been that space, the board is scanned again: that is never wrong.
  const sides = before.finishing?.applied.sides;
  return sides?.on && facedPans(before.size, sides).length && !before.finishing?.skipped?.sides && !bottomUp ? 'the space for the sheet pan' : '';
};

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
 * their left (`left`, see `attachBoard`), so that a drawing of the whole face can be placed by
 * numbers: the grid's zero is the corner where that end meets that edge. `shaped` is the size of
 * the edge details already cut (`shapedEdges`). A probe that meets a roundover or a chamfer
 * finds the edge short of where it is, so the probe is then lowered to the flat part of the edge
 * between them. That is ordinary practice: Shaper's pages say only to lower the probe until it
 * can touch the edge. On a board whose corners are `rounded` already, the last action says to
 * keep every touch clear of the curve.
 */
const gridFrom = (near: 'A' | 'B', left: 'A' | 'B' = 'A', shaped: [number, number] = [0, 0], rounded = false): string[] => [...GRID_B
  .map((a) => (near === 'B' ? a : a.replace(/edge B/g, 'edge @').replace(/edge A/g, 'edge B').replace(/edge @/g, 'edge A')))
  .map((a) => (left === 'A' ? a : a.replace(/end B/g, 'end @').replace(/end A/g, 'end B').replace(/end @/g, 'end A')))
  .map((a) => {
    const [up, down] = shaped;
    if (!(up > 0 || down > 0) || !a.includes(BESIDE)) return a;
    const where = [up > 0 ? `more than ${inches(up)} below the face that is up` : '', down > 0 ? `no nearer than ${inches(down)} to the face that is down` : ''].filter(Boolean).join(' and ');
    return `${a.replace(BESIDE, `until it is beside the flat part of the edge, ${where}, then`)} ${SHAPED}`;
  }), ...(rounded ? [GRID_ROUNDED] : [])];
/** What is said of setting the grid on a board whose corners are rounded already (`rounded` in `gridFrom`): a touch on the curve finds the edge short of where it is. */
const GRID_ROUNDED = 'The corners of the board are already rounded: make every touch on the straight part of an edge, clear of the curve.';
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
const placeFile = (file: string, check: string, past: [number, number] = [0, 0], scrap = false): string[] => [
  `Tap "Import", then "My Files", and choose "${file}".`,
  'Tap "Anchor" and choose the bottom left corner.',
  // Stood between two pieces of scrap, the board's face is behind the scrap the grid was set from (`sideGrid`): the file goes that scrap's thickness further away, which only calipers give.
  scrap
    ? `Measure the thickness of the scrap that stands between you and the board with calipers. Tap "Position". Tap "X" and type 0, then tap "Y" and type that thickness${past[1] > 1e-9 ? `, less ${typed(past[1]).replace('+', '')}` : ''}: the grid's zero is on the face of that scrap, and the board starts its thickness beyond it${past[1] > 1e-9 ? ', while the file is drawn past the board toward you, where the bit runs out of the wood' : ''}.`
    :
  // A file that draws a cut past the board (`past`: how far to the left, and how far toward the person) has its corner that far beyond the board's.
  past[0] > 1e-9 || past[1] > 1e-9
    ? `Tap "Position". Tap "X" and type ${past[0] > 1e-9 ? typed(-past[0]) : '0'}, then tap "Y" and type ${past[1] > 1e-9 ? typed(-past[1]) : '0'}. The file is drawn that far past the board, where the bit runs out of the wood, so its corner goes that far beyond the grid's zero.`
    : 'Tap "Position". Tap "X" and type 0, then tap "Y" and type 0.',
  `Check it before placing it: the blue outline on the screen should lie on the edges of the board${check}.`,
  'Press the green button to place it.',
];

/**
 * Whether a juice groove cut in the top runs through an inlay: whether any outline reaches into
 * the band the bit cuts, taken as the ring between the groove's outer and inner edges. A groove
 * in the bottom never does. Of a groove with a gap in it (`GroovePath.gaps`) the band
 * is only the strips it does run along (`grooveStrips`): an outline over the stretch that is not
 * cut is not cut into.
 */
export function grooveCrossesInlay(path: GroovePath, inlay: Inlay, size: [number, number]): boolean {
  if (path.bottom) return false;
  const a = path.width / 2;
  if (grooveBroken(path)) {
    const strips = grooveStrips(path);
    return placedShapes(inlay, size).some(({ box: b }) => strips.some(([x0, z0, x1, z1]) => b.x < x1 && b.x + b.width > x0 && b.y < z1 && b.y + b.height > z0));
  }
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
 * or not. A corner turned at a radius is a quarter circle drawn as one curve. With `turned` the
 * top face is drawn turned end for end, end B on the left and edge A at the bottom: the file of a
 * groove cut in a board that lies so, attached for an inlay cut that way round (`Inlay.turned`).
 *
 * The file is the board as it lies when the groove is cut, not as it is drawn in the design, and
 * the line is not worked out here: it is the groove's one line (`grooveLine`) with every point
 * moved to where the board lies (`grooveLies`), the line BenchPilot's plan and its picture have.
 * A groove that is not the same at both ends, or at all four corners, is therefore the right way
 * round in the file whichever way the board is fixed down. A design's own groove is the same
 * distance in on all four sides (`finishPanel`), so today that is a line given here from elsewhere.
 *
 * A groove with a gap over a space for a sheet pan (`GroovePath.gaps`)
 * is one line with two ends, or more such lines: each is a path of its own in the file, not
 * closed, and the bit follows it from one end to the other. Such a groove is one way round and
 * not the other, so it is these lines, moved as the board lies, that put it on the right side.
 */
export function grooveSvg(path: GroovePath, size: [number, number], turned = false): string {
  const [X, Z] = size;
  // The groove's lines, every point of them moved to where the board lies for the cut, in millimetres as the inlay's files are.
  const lines = grooveLines(path, size, grooveLies(path, turned), 25.4);
  return [
    svgOpen(X, Z),
    `<path d="M0 0H${mm(X)}V${mm(Z)}H0Z" fill="none" stroke="#0000ff" stroke-width="0.05" id="board" data-role="guide" />`,
    ...lines.map((d, i) => `<path d="${d}" fill="none" stroke="#808080" stroke-width="0.05" shaper:cutDepth="${mm(path.depth)}mm" id="juice-groove${lines.length > 1 ? `-${i + 1}` : ''}" data-role="groove" data-bit="${mm(path.width)}mm" />`),
    '</svg>', '',
  ].join('\n');
}

/** The juice groove's file, named after the board: what the steps of a groove cut from a file name. */
export const grooveFile = (path: GroovePath, size: [number, number], board: string, turned = false): ShaperFile => ({ name: grooveName(board), text: grooveSvg(path, size, turned), type: 'image/svg+xml' });

/**
 * The juice groove's file for a design whose steps are `stages`, or nothing when its steps name
 * none. The Origin cuts a groove from a file when the groove is lined up with the pattern
 * (`aligned`), when BenchPilot cuts it, or when it does not go all the way round, having a gap
 * over a space for a sheet pan; otherwise it cuts inside a rectangle drawn on the tool, and a
 * groove that is not the Origin's job is cut against a template. The file is made from the step
 * that cuts the groove, so it is the board as it was measured, and as it lies for that cut
 * (`Stage.lies`): turned end for end when the groove is cut in a board attached that way round.
 */
export function grooveFileFor(stages: Stage[], aligned: boolean, setup: OriginUse, board: string): ShaperFile | undefined {
  if (!setup.groove) return undefined;
  const cut = stages.find((s) => s.finish === 'groove' && s.groovePath);
  if (!(aligned || pilots(setup, 'groove') || (cut?.groovePath && grooveBroken(cut.groovePath)))) return undefined;
  return cut?.groovePath ? grooveFile(cut.groovePath, [cut.size[0], cut.size[2]], board, cut.lies === 'turned') : undefined;
}

/**
 * Every file a design gives the Origin, as they are saved together with the board: the inlay's files
 * (`shaperFiles`), then the juice groove's, when the groove is cut from one, and then a side
 * detail's (`sidesFilesFor`). They are every file the steps name, so nothing the instructions ask
 * for has to be fetched from somewhere else.
 */
export const filesForOrigin = (inlay: ShaperFile[], groove: ShaperFile | undefined, sides: ShaperFile[] = []): ShaperFile[] => [...inlay, ...(groove ? [groove] : []), ...sides];

/**
 * What that set of files is, in a sentence or two for a browser's Export menu: how many, what each is
 * for, and that the inlay's are BenchPilot's own when they are (`pilotName`). Nothing when there
 * is no file. A side detail's files (`sides`) are counted and named with the rest.
 */
export function filesForOriginNote(inlay: ShaperFile[], groove: ShaperFile | undefined, sides: ShaperFile[] = []): string {
  const n = inlay.length + (groove ? 1 : 0) + sides.length;
  /** Several things as a list in a sentence. */
  const listed = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')}, and ${all.at(-1)}`);
  const parts = 'the pockets, the same pockets alone for a trial cut in scrap, the pieces of each wood, and a list of the pieces';
  const line = 'the juice groove, as the line the middle of the bit follows';
  const sided = sides.map((f) => (f.name.includes(' - end handle') ? 'the handle for the ends, which is placed on each in turn'
    : f.name.includes(' - edge handle') ? 'the handle for the edges, which is placed on each in turn'
    : f.name.includes(' - end sheet pan space') ? 'the space for a sheet pan under an end, which is placed on each end that has one'
    : f.name.includes(' - edge sheet pan space') ? 'the space for a sheet pan under an edge, which is placed on each edge that has one'
    : f.name.includes(', bottom face, edge A') ? 'the space for the sheet pan under edge A, drawn on the bottom face' : 'the space for the sheet pan, drawn on the bottom face'));
  const side = listed(sided);
  if (!n) return '';
  if (!inlay.length) return `${n} file${n === 1 ? '' : 's'}: ${listed([...(groove ? [line] : []), ...sided])}.`;
  const pilot = inlay.some((f) => f.name.endsWith(pilotName('.svg'))) ? ` The inlay's are made for BenchPilot, and named so.` : '';
  return (groove || side ? `${n} files. The inlay's ${inlay.length}: ${parts}.${groove ? ` And ${line}.` : ''}${side ? ` And ${side}.` : ''}` : `The inlay's ${n} files: ${parts}.`) + pilot;
}

/**
 * A juice groove cut with the Origin, in the order it is done: the board attached (fixed down,
 * scanned and its grid set from its edges, `attachBoard`), and then the groove cut, in one stage
 * that draws a rectangle on the Origin itself, puts it on the grid, and routs the groove inside
 * it with a round-bottomed bit, a pass at a time and then once more a hair deeper. No template is
 * needed, and here no file. When the groove is the same distance from
 * every edge the rectangle is the board, on the grid's zero, and that distance is the offset;
 * otherwise, or when the groove turns its corners at a radius, the rectangle is the groove's
 * outer edge. `before` is the board as it comes to the groove and `cut` the stage that has the
 * groove in it, which says where it goes (`groovePath`).
 *
 * With `file`, the name of the groove's own file (`grooveFile`), nothing is drawn on the tool:
 * the file is put on the grid and the bit follows its line, which is the middle of the groove.
 * That is how a groove whose margin is taken from the pattern is cut: where it goes is the
 * pattern's doing and not a figure typed, so the file carries it.
 *
 * With BenchPilot cutting the groove (`pilots`), which is always from the file, the Origin
 * follows that line by itself in Pilot Mode. The depth is the file's and nothing is cut deeper
 * than the groove is drawn, so there is no last pass a hair deeper: the passes are equal ones.
 *
 * A face of the board is attached once. With `on`, the board is attached already, for an inlay
 * whose pockets are cut in the same face after the groove (`together` in `pipeline.ts`): the
 * edge toward the person and the end on their left are that attaching's, there is no stage that
 * attaches, the cut is written and its file drawn for the board as it lies (turned end for end
 * when `on.left` is B), and the board is left where it is when the groove is cut.
 *
 * In a face of its own on a Workstation, after an inlay cut in the other face, the groove is cut in the workspace the inlay was
 * (`scannedFor`). What was drawn for the inlay is still there, so BenchPilot's run takes it out of its selection before it starts (`leaveOut`).
 *
 * A groove with a gap over a space for a sheet pan (`GroovePath.gaps`) does not go
 * all the way round: it is a line with two ends, or more such lines. No rectangle drawn on the
 * tool is that, so it is always cut from its file, and `run` always gives one. The steps then
 * speak of a line followed from one end to the other, and by hand every pass is set by hand:
 * the steps for AutoPass are written for a line that comes back to where it began.
 */
export function grooveStages(before: Stage, cut: Stage, setup: OriginUse, file?: string, on?: Lies): Stage[] {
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
  // Cut in a board that is attached already (`on`), the groove is cut as that board lies, which is turned end for end when the inlay is cut so.
  const { near, left } = on ?? grooveLies(path);
  const turned = left === 'B';
  // Every touch is on a straight and flat part of an edge: clear of a rounded corner, and of an edge detail already cut.
  const grid = gridFrom(near, left, shapedEdges(before, !!path.bottom), !!before.finishing?.applied.corners.on);
  // Scanned for the inlay already, in its other face, the board is not scanned again on a Workstation.
  const again = scannedFor(before, setup, false, !!path.bottom);
  const at = attachBoard(setup, [X, Z], near, left, grid, again);
  /** One distance if both are the same, otherwise both. */
  const pair = (v: number[]) => (Math.abs(v[0] - v[1]) < 1e-6 ? inches(v[0]) : `${inches(v[0])} and ${inches(v[1])}`);
  // From each edge of the board to the groove's outer edge: end A and end B, then edge A and edge B.
  const ends = [path.x0 - a, X - path.x1 - a], sides = [path.z0 - a, Z - path.z1 - a];
  /** Whether the groove is the same distance in on all four sides. */
  const allRound = [ends[1], sides[0], sides[1]].every((v) => Math.abs(v - ends[0]) < 1e-6);
  const even = path.rc <= 1e-9 && allRound;
  // A groove with a gap over a space for a sheet pan: how many lines it is, each with two ends.
  const open = grooveBroken(path), lineCount = open ? grooveLines(path, [X, Z], { near, left }).length : 1;
  // Where the groove is, said as a design's own is cut, the same all round, side by side for a line that is not, and side by side with where it stops for one that does.
  const margins = open
    ? grooveGapWords(path)
    : allRound
    ? `Its outer edge is ${inches(ends[0])} in from the edge of the board all round.`
    : `Its outer edge is ${pair(ends)} in from the two ends and ${pair(sides)} in from the two long sides.`;
  /** How the line in the file is followed: right round, or from end to end of each line of a groove that stops. */
  const along = !open ? 'along the line in the file all the way round'
    : lineCount === 1 ? 'along the line in the file from one end of it to the other' : `along each of the ${lineCount} lines in the file from one end to the other`;
  // The rectangle drawn on the Origin: the board itself, or the groove's outer edge. It is put on the grid from the end on the left and the edge toward the person.
  const box = even
    ? { w: X, h: Z, x: 0, y: 0, r: 0, offset: ends[0] }
    : { w: X - ends[0] - ends[1], h: Z - sides[0] - sides[1], x: turned ? ends[1] : ends[0], y: near === 'A' ? sides[0] : sides[1], r: path.rc > 1e-9 ? path.rc + a : 0, offset: 0 };
  const corners = path.rc > 1e-9
    ? `The centre of the bit turns each corner at a ${inches(path.rc)} radius.`
    : `The ${file ? 'line' : 'rectangle'}'s corners are square, so the bit leaves the groove's outside corners rounded to its own ${inches(a)} radius and the inside corners sharp.`;
  // By hand or with AutoPass the groove goes down by the shop's groove pass, and never by more than its bit is wide.
  const grooveMost = Math.min(setup.groovePass, path.width);
  const deep = passes(path.depth, grooveMost);
  const last = inches(path.depth + GROOVE_CLEAN);
  const round = 'Go all the way round, back to where the cut began.';
  // A line with two ends is cut from one to the other, and every line at a depth before the depth is changed.
  const ended = `Switch the spindle on, put the Origin over one end of ${lineCount === 1 ? 'the line' : 'a line'}, press the green button to plunge, wait for the bar on the screen to go, and follow the dashed line to its other end, keeping the small dot inside the circle. Press the orange button on the left handle to lift the bit.`
    + (lineCount === 1 ? '' : ` Cut ${lineCount === 2 ? 'the other line' : 'each other line'} the same way before the depth is changed.`);
  /** The passes and the last one a hair deeper, by hand or with AutoPass: the same whatever line is followed. Along a line with two ends every pass is set by hand. */
  const down = open ? [
    ...deep.map((d, i) => `Pass ${i + 1} of ${deep.length}: set "Depth" to ${depthOf(d)}. ${ended}`),
    `Final pass: set "Depth" to ${last}, a tenth of a millimetre deeper. ${ended}`,
  ] : setup.autoPass ? [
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
    return setup.autoPass && !open
      ? [{ ...set, name: 'Every pass but the last', depth: inches(path.depth), auto: inches(grooveMost) }, { ...set, name: 'Final pass', depth: last }]
      : [...deep.map((d, i) => ({ ...set, name: `Pass ${i + 1} of ${deep.length}`, depth: depthOf(d) })), { ...set, name: 'Final pass', depth: last }];
  };
  // The board comes off when the groove is cut, unless it was attached for more than the groove: the pockets of an inlay are then cut next, in the board as it lies.
  const taken = on
    ? `Leave the board${setup.workstation ? ' and the Shelf' : ', its clamps and its tape'} exactly as they are: the pockets of the inlay are cut next, in the board as it lies.`
    : `${setup.workstation ? 'Take the board off the Workstation' : 'Peel off the ShaperTape and unclamp the board'}.`;
  const off = `Switch the spindle off. ${taken}`;
  // The line in the file is the middle of the groove: from the end on the left, and from the edge toward the person.
  const lineX = turned ? X - path.x1 : path.x0, lineY = near === 'A' ? path.z0 : Z - path.z1;
  // A cut made in a board attached for more than the groove is drawn as that board lies, its edges named, as the inlay's own steps are.
  const lies: Partial<Stage> = on ? { lies: turned ? 'turned' : 'drawn' } : {};
  /** The step that attaches the board, when the groove has one of its own: `more` is what it says after how the board is attached, and `first` an action before all the others. */
  const attach = (more: string, first: string[] = [], also: Partial<Stage> = {}): Stage[] => (on ? [] : [{ ...stage('', `${at.summary} ${more}`, [...first, ...at.actions], also), title: at.title }]);
  /** What placing the groove's file is: a sentence for the cut's summary, and the actions. */
  const placed = file ? {
    summary: `Put "${file}" on the grid. It is the whole ${path.bottom ? 'bottom face' : 'top'} of the board with the middle of the groove drawn on it${turned ? ', turned end for end as the board lies' : ''}, so with its corner on the grid's zero the groove is where the design has it.`,
    actions: placeFile(file, `, and the groove's line should be ${ruled(lineX)} in from end ${left} and ${ruled(lineY)} in from edge ${near}: measure it on the board`
      + (open ? `. The line stops either side of the space for a sheet pan under ${grooveGapped(path).map(sideName).join(' and under ')}, and nothing is drawn over it` : '')),
  } : undefined;
  if (file && placed && pilots(setup, 'groove')) {
    const plan = groovePlan(path, [X, Z], setup, turned);
    const said = verdict(plan.reach);
    // "Pass Depth" for the groove is Pilot Mode's own, as an inlay's is (`pilotPass`): the width of the groove's bit, or the shop's figure for BenchPilot where
    // that is less. The groove pass set for cutting by hand is not used: it is shallow so that a hand can feed the wide bit steadily, and BenchPilot feeds it.
    const most = pilotPass(setup, path.width), over = (setup.pilot.pass ?? 0) > most + 1e-9 ? setup.pilot.pass! : 0;
    const n = filePasses(path.depth, most, setup);
    // The depth as the Origin's screen shows it, which is the file's: the summary gives the same figure, so the step never says two depths.
    const reads = fileDepth(path.depth);
    const warning = [cut.warning, said.warning].filter(Boolean).join(' ');
    return [
      ...attach(`${again ? UNDOCKED_AGAIN : UNDOCKED} The board must not move until the groove is cut.`, [pilotPlace(plan, setup)], said.warning ? { warning: said.warning } : {}),
      {
        ...cut, title: 'Juice groove: cut the groove with BenchPilot', job: 'groove', ...lies,
        summary: `${placed.summary} ${UNDOCKED_FILE} Cut the juice groove in the ${path.bottom ? 'bottom face' : 'top'} with BenchPilot and a ${inches(path.width)} juice groove bit, ${reads} deep, ${along}, in ${count(n, 'pass', 'passes')}. The depth is the file's, and nothing is cut deeper than the groove is drawn. `
          + `The line is the middle of the groove. ${margins} ${corners}${said.said}${again ? leftFromOtherFace(again).head : ''}`,
        actions: [
          ...placed.actions,
          ...fitBit(path.width, setup.speed, GROOVE_BIT),
          'Set stock of the board\'s own thickness against every edge of the board that the Origin\'s base will hang past, and fix it so that it cannot move: the groove runs close to the edge, and the Origin rides on the work in BenchPilot as it does by hand.',
          ...dock(setup),
          pilotSettings(most, setup, over),
          pilotFeed(setup, { bit: path.width, deep: path.depth / n, kind: 'full', woods: woodsOf(before) }),
          `Groove run: push the Origin by hand over ${lineCount === 1 ? 'the groove\'s line' : 'each of the groove\'s lines'} and check that the cut type on the left of the screen reads "On-line", as the file marks it. An "On-line" cut takes no offset. "Depth" should read ${reads}: that is the depth in the file, and Pilot Mode cuts to it in place of the Origin's own depth. Leave it as it reads.`,
          PILOT_TRAVEL,
          // In the board's other face after an inlay, the pockets' outlines are still in the workspace: they are taken out of the run.
          ...pilotRun(n, most, '', again ? [leaveOut(leftFromOtherFace(again), 'the groove\'s line', 'the groove\'s line')] : []),
          ...pilotStopped(boardMoved(setup)),
          UNDOCK,
          taken,
        ],
        screens: [{ name: 'Groove run', type: 'On-line', offset: 'none', depth: reads, bit: across(path.width), kind: bitKind(path.width, GROOVE_BIT), pilot: pilotScreen(file, again ? `The groove's line, and not ${leftFromOtherFace(again).alone}` : 'The groove\'s line', n, most, 'file', setup, { bit: path.width, deep: path.depth / n, kind: 'full', woods: woodsOf(before) }) }],
        ...(warning ? { warning } : {}),
      },
    ];
  }
  if (file && placed) {
    return [
      ...attach('The board must not move until the groove is cut.'),
      {
        ...cut, title: 'Juice groove: rout the groove', job: 'groove', ...lies,
        summary: `${placed.summary} Rout the juice groove in the ${path.bottom ? 'bottom face' : 'top'} with the Origin and a ${inches(path.width)} juice groove bit, ${inches(path.depth)} deep, ${along}${setup.autoPass && !open ? ', with AutoPass taking it down a pass at a time' : ''}, then once more a hair deeper to clean up the bottom. `
          + `The line is the middle of the groove. ${margins} ${corners}${open && setup.autoPass ? ' Each pass is set by hand, with AutoPass off: these steps use AutoPass only for a line that comes back to where it began.' : ''}`,
        actions: [
          ...placed.actions,
          ...fitBit(path.width, setup.speed, GROOVE_BIT),
          `Tap ${lineCount === 1 ? 'the groove\'s line and check its cut type' : 'each of the groove\'s lines and check its cut type'} reads "On-line": the file marks it so. An "On-line" cut takes no offset.`,
          ...(open && setup.autoPass ? ['Tap the AutoPass button at the top left of the screen if it shows blue, so that it is off.'] : []),
          ...down,
          off,
        ],
        screens: screens('On-line', 'none'),
      },
    ];
  }
  return [
    ...attach('The board must not move until the groove is cut.'),
    {
      ...cut, title: 'Juice groove: rout the groove', job: 'groove', ...lies,
      summary: (even
        ? `Draw a rectangle the size of the board on the Origin and put its corner on the grid's zero. The groove is cut inside it, ${inches(box.offset)} in from its line. `
        : `Draw a rectangle on the Origin that is the outer edge of the groove, ${inches(box.w)} × ${inches(box.h)}, and put it on the grid by numbers. The groove is cut just inside its line. `)
        + `Rout the juice groove in the ${path.bottom ? 'bottom face' : 'top'} with the Origin and a ${inches(path.width)} juice groove bit, ${inches(path.depth)} deep, inside the rectangle all the way round${setup.autoPass ? ', with AutoPass taking it down a pass at a time' : ''}, then once more a hair deeper to clean up the bottom. `
        + `${margins} ${corners}`,
      actions: [
        'Tap "Design", then "Create", then "Rectangle".',
        `Tap "Width", type ${inches(box.w)} and tap "Done". Tap "Height", type ${inches(box.h)} and tap "Done". ${box.r > 0 ? `Tap "Radius", type ${inches(box.r)} and tap "Done".` : 'Leave "Radius" at 0.'} Width is the size along edge ${near}, the edge toward you.`,
        'Tap "Anchor" and choose the bottom left corner.',
        `Tap "Position". Tap "X" and type ${box.x ? inches(box.x) : '0'}, then tap "Y" and type ${box.y ? inches(box.y) : '0'}.`,
        even
          ? 'Check it before placing it: the rectangle on the screen should lie on the edges of the board all round.'
          : `Check it before placing it: the rectangle on the screen should sit ${ruled(box.x)} in from end ${left} and ${ruled(box.y)} in from edge ${near}: measure it on the board.`,
        'Tap "Place".',
        ...fitBit(path.width, setup.speed, GROOVE_BIT),
        `Tap the rectangle and set its cut type to "Inside". Set "Offset" to ${box.offset ? inches(box.offset) : '0'}.${box.offset ? ` The cut line on the screen should move inside the rectangle by that much, which puts the outer edge of the groove ${inches(box.offset)} from the edge of the board: if it moves outside instead, use the other sign.` : ''}`,
        ...down,
        off,
      ],
      screens: screens('Inside', box.offset ? inches(box.offset) : '0'),
    },
  ];
}

// ---- side detail: in each side of the board a handle, a space for a sheet pan, or nothing
//
// What is said of holding a board on end is from Shaper's pages where they speak: that the
// Workstation's Clamping Face holds work vertically and that BenchPilot cuts "on end" there, the
// Vertical Alignment Pins on either side of the Clamping Face, the Hold Down Clamps, and the
// Support Bar, which holds up the side of the Origin nearest the person and is set to leave room
// for the cutter. Those pages give no method for bringing an end level or for setting a grid on
// it: both are written here as the board's own steps are, a Support Bar used as a stop and three
// touches of the probe.
//
// That the pins and the Support Bar are stops a board comes back to is the owner's, from the
// bench: every side is stood against the same pins and brought up to the Support Bar, so one scan
// and one grid serve them all, and a second handle is cut from the outline placed for the first.
// The pins used are those on the left, where the grid's zero is: a longer side then starts at the
// same zero. What Shaper's pages add is how a scan is added to ("Add to Scan", which keeps the
// workspace) and how what the screen shows as cut is erased ("Erase Cuts", for the whole
// workspace), and that a run in Pilot Mode goes on from that history.

/** Whether BenchPilot cuts a side of the board stood up: where it cuts the side detail at all (`pilots`), and only at a Workstation. A BenchPilot fixed to a bench reaches a board lying on it, not the top of one stood on end. */
const pilotsStood = (setup: OriginUse): boolean => pilots(setup, 'sides') && !!setup.workstation;

/** What a handle's file is called, after the board: one for the two ends and one for the two edges, which are not the same length. Each is placed on its sides in turn. */
export const handleName = (board: string, ends: boolean) => `${board} - ${ends ? 'end' : 'edge'} handle.svg`;
/** What the file of a sheet pan's space is called, after the board: one for the ends and one for the edges, which are not the same length, as a handle's are. It is placed on each side that has such a space in turn. */
export const panName = (board: string, ends: boolean) => `${board} - ${ends ? 'end' : 'edge'} sheet pan space.svg`;
/** What the file of the spaces for a sheet pan cut through the bottom face is called, after the board. `turned` is the second such file, for the space under edge A where the board is turned round for it (`panLies`). */
export const panFaceName = (board: string, turned = false) => `${board} - sheet pan space, bottom face${turned ? ', edge A' : ''}.svg`;

/**
 * The bit a cut of a side detail is made with: the Origin's clearing bit, or its small one for a
 * handle narrower than that, with how its flutes are wound. Nothing when the handle is narrower
 * than either: a slot is cut with a bit a little narrower than it is (`BIT_ROOM`), and such a
 * handle is not planned at all (`sidePlans`, told the small bit).
 */
function sideBit(plan: SidePlan, setup: ShaperSetup): { bit: number; flute: Flute } | undefined {
  /** Whether a bit that wide cuts it. */
  const fits = (bit: number) => plan.cut === 'pan' || bit + BIT_ROOM <= plan.wide + 1e-9;
  return fits(setup.clearBit) ? { bit: setup.clearBit, flute: setup.clearFlute } : fits(setup.detailBit) ? { bit: setup.detailBit, flute: setup.detailFlute } : undefined;
}

/**
 * The bit a sheet pan's space is emptied with, as its plan has it (`SidePlan.pan`): its width, and what sort it is, the way
 * the clearing bit's flutes are wound or, for the juice groove's bit, the words that name that bit (`GROOVE_BIT`).
 */
const panTool = (plan: SidePlan, setup: ShaperSetup): { bit: number; kind: Flute | string } =>
  ({ bit: plan.pan?.bit ?? setup.clearBit, kind: plan.pan?.round ? GROOVE_BIT : setup.clearFlute });


/** The outline of a handle, as path data in inches in its file, with the box round it: the side of the board seen square on, x along the side from the corner on the left, y across the thickness, a slot with ends rounded to half its width. */
function handleOutline(plan: SidePlan): { d: string; x0: number; y0: number; x1: number; y1: number } {
  const x0 = plan.from, x1 = plan.from + plan.long, y0 = (plan.thick - plan.wide) / 2, y1 = y0 + plan.wide;
  return { d: roundRect(x0, y0, x1, y1, plan.wide / 2), x0, y0, x1, y1 };
}

/**
 * The outline of a space for a sheet pan, as path data in inches in its file, with the box round
 * it: the side of the board seen square on as it stands to be cut, its bottom face toward the
 * person, x along the side from the corner on the left and y across the thickness from the top
 * face, which is away from them. The space is against the bottom face and open there; its two
 * corners away from that face are turned at the radius of the bit (`r`), which is what the bit
 * leaves. It is drawn past the bottom face by the width of the bit (`panPast`), so that the bit
 * runs right out of the wood there: the ends of the space then meet that face square, where an
 * outline closed at the face leaves the bit's own round in each corner and a skin of wood
 * between, which the owner's first space had (2026-12-25).
 */
function panOutline(plan: SidePlan, r: number): { d: string; x0: number; y0: number; x1: number; y1: number } {
  /** A number of the path, to a ten-millionth of an inch. */
  const n = (v: number) => String(Math.round(v * 1e7) / 1e7);
  /** A point of the path. */
  const p = (x: number, y: number) => `${n(x)} ${n(y)}`;
  const x0 = plan.from, x1 = plan.from + plan.long, y0 = plan.thick - plan.deep, y1 = plan.thick + panPast(r);
  const q = Math.min(r, plan.long / 2, plan.deep), k = q * 0.5522847498;
  return { d: `M${p(x0, y1)}L${p(x0, y0 + q)}C${p(x0, y0 + q - k)} ${p(x0 + q - k, y0)} ${p(x0 + q, y0)}L${p(x1 - q, y0)}C${p(x1 - q + k, y0)} ${p(x1, y0 + q - k)} ${p(x1, y0 + q)}L${p(x1, y1)}Z`, x0, y0, x1, y1 };
}
/**
 * How far past the edge of the board a space for a sheet pan is drawn, where it runs out: the width of its bit, of radius `r`. The middle
 * of the bit then goes half its width beyond the edge, so the whole bit leaves the wood and the walls of the space are straight to the edge.
 */
const panPast = (r: number) => 2 * r;

/**
 * The lines of a side detail's file, at true size in millimetres: the outline of what it is drawn on in blue, which the Origin reads as
 * a guide and does not cut, and each cut as a pocket to be emptied, with its depth. `w` and `h` are what it is drawn on, a side of the
 * board or its bottom face. `past` is how far a pocket is drawn beyond that, to the left, to the right and below: the file is that much
 * bigger, and what is drawn in it is moved right by the first, so that nothing is left of the file's own corner.
 */
const sideSvg = (w: number, h: number, guide: string, pockets: { d: string; id: string; role: string }[], deep: number | undefined, past: [number, number, number] = [0, 0, 0]): string => [
  svgOpen(w + past[0] + past[1], h + past[2]),
  `<path d="M${mm(past[0])} 0H${mm(past[0] + w)}V${mm(h)}H${mm(past[0])}Z" fill="none" stroke="#0000ff" stroke-width="0.05" id="${guide}" data-role="guide" />`,
  ...pockets.map(({ d, id, role }) => `<path d="${movedPath(d, [25.4, 0, 0, 25.4, past[0] * 25.4, 0])}" fill="#808080" stroke="none"${deep === undefined ? '' : ` shaper:cutDepth="${mm(deep)}mm"`} id="${id}" data-role="${role}" />`),
  '</svg>', '',
].join('\n');

/**
 * The file of a handle, for the Origin: one side of the board seen square on, with the handle a
 * pocket in the middle of it. It is placed on each side that has such a handle in turn: the
 * handle is in the middle both ways, so it is the same whichever way round the board stands.
 * The pocket carries its depth, which the owner asked of every file for the Origin: Pilot Mode
 * cuts it in place of the Origin's own, and by hand it is what the last pass comes to, each pass
 * being set on the screen. For BenchPilot (`pilots`) the file is named for it (`pilotName`).
 */
export function handleFile(plan: SidePlan, setup: OriginUse, board: string): ShaperFile {
  const pilot = pilotsStood(setup), name = handleName(board, isEnd(plan.at));
  const text = sideSvg(plan.side, plan.thick, 'side', [{ d: handleOutline(plan).d, id: 'handle', role: 'handle' }], plan.deep);
  return { name: pilot ? pilotName(name) : name, text, type: 'image/svg+xml' };
}

/**
 * The file of a sheet pan's space, for the Origin: one side of the board seen square on as it
 * stands to be cut, its bottom face toward the person, with the space a pocket against that face
 * (`panOutline`). It is placed on each side that has such a space in turn: the space is in the
 * middle of its side, so it is the same whichever end of the side is on the left. The pocket
 * carries its depth, which is how far the space goes into the side, and for BenchPilot the file
 * is named for it, as a handle's is. The pocket is drawn past the bottom face (`panPast`), so
 * the file is that much taller than the side, and is placed that far toward the person.
 */
export function panFile(plan: SidePlan, setup: OriginUse, board: string): ShaperFile {
  const pilot = pilotsStood(setup), name = panName(board, isEnd(plan.at));
  const r = panTool(plan, setup).bit / 2;
  const text = sideSvg(plan.side, plan.thick, 'side', [{ d: panOutline(plan, r).d, id: 'sheet-pan-space', role: 'pan' }], plan.wide, [0, 0, panPast(r)]);
  return { name: pilot ? pilotName(name) : name, text, type: 'image/svg+xml' };
}

/**
 * The spaces for a sheet pan that are cut through the bottom face with the board lying one way,
 * bottom face up, and the way it lies. `turned` is the second time the board is laid down for them.
 */
export interface PanLie { lies: Lies; plans: SidePlan[]; turned: boolean }

/**
 * How the board lies to have the spaces for a sheet pan that are cut through its bottom face
 * cut (`SidePlan.pan.face`), and which are cut each time. A space runs out through the edge of
 * the board, so it is never cut at the side that is against the Workstation, where the bit has
 * nowhere to go: the spaces under the ends and under one edge are cut with that edge toward the
 * person, in one attaching of the bottom face. With a space under both edges the board is turned
 * round for the one under edge A, and attached again. Bottom face up, the end on the person's
 * left is the B end with edge B toward them, and the A end with edge A toward them.
 */
export function panLies(plans: SidePlan[]): PanLie[] {
  const pans = plans.filter((p) => p.cut === 'pan' && p.pan?.face);
  if (!pans.length) return [];
  const a = pans.filter((p) => p.at === 'edgeA'), rest = pans.filter((p) => p.at !== 'edgeA');
  // With no space under edge B, edge A is the one toward the person, and every space is cut as the board lies so.
  if (a.length && !rest.some((p) => p.at === 'edgeB')) return [{ lies: { near: 'A', left: 'A' }, plans: pans, turned: false }];
  return [{ lies: { near: 'B', left: 'B' }, plans: rest, turned: false }, ...(a.length ? [{ lies: { near: 'A' as const, left: 'A' as const }, plans: a, turned: true }] : [])];
}

/** Where a side of the board is as it lies bottom face up to have a space cut under it (`lies`), in the words of a step: an end is on the left or the right, and an edge with a space under it is the one toward the person. */
const lain = (at: BoardSide, lies: Lies): string => (isEnd(at) ? `${sideName(at)}, on your ${at === `end${lies.left}` ? 'left' : 'right'}` : `${sideName(at)}, the edge toward you`);

/**
 * The outline of a space for a sheet pan cut through the bottom face, as path data in inches in
 * its file, with the box round it: the bottom face as the board lies to be cut (`lies`), from
 * the far left corner, x running to the right and y toward the person. The space is against the
 * end on the left or on the right, or against the edge toward the person, and open there; its
 * two inside corners are turned at the radius of the bit (`r`), which is what the bit leaves.
 * It is drawn past the edge of the board by the width of the bit (`panPast`), as a space cut on
 * edge is past its face (`panOutline`), so that the bit runs right out of the wood and the space
 * meets the edge square. `size` is the board's length and width.
 */
function panFaceOutline(plan: SidePlan, size: [number, number], lies: Lies, r: number): { d: string; x0: number; y0: number; x1: number; y1: number } {
  const [X, Z] = size;
  /** A number of the path, to a ten-millionth of an inch. */
  const n = (v: number) => String(Math.round(v * 1e7) / 1e7);
  /** A point of the path. */
  const p = (x: number, y: number) => `${n(x)} ${n(y)}`;
  /** Where a place along the board, and one across it, is in the file as the board lies. */
  const fx = (x: number) => (lies.left === 'A' ? x : X - x), fy = (z: number) => (lies.near === 'B' ? z : Z - z);
  const q = Math.min(r, plan.wide / 2, plan.long / 2), k = q * 0.5522847498;
  if (isEnd(plan.at)) {
    const xs = (plan.at === 'endA' ? [0, plan.wide] : [X - plan.wide, X]).map(fx), ys = [plan.from, plan.from + plan.long].map(fy);
    const onLeft = Math.min(...xs) < 1e-9;
    const x0 = Math.min(...xs) - (onLeft ? panPast(r) : 0), x1 = Math.max(...xs) + (onLeft ? 0 : panPast(r)), y0 = Math.min(...ys), y1 = Math.max(...ys);
    // Under the end on the left it is open to the left, and under the end on the right to the right.
    const d = onLeft
      ? `M${p(x0, y0)}L${p(x1 - q, y0)}C${p(x1 - q + k, y0)} ${p(x1, y0 + q - k)} ${p(x1, y0 + q)}L${p(x1, y1 - q)}C${p(x1, y1 - q + k)} ${p(x1 - q + k, y1)} ${p(x1 - q, y1)}L${p(x0, y1)}Z`
      : `M${p(x1, y0)}L${p(x0 + q, y0)}C${p(x0 + q - k, y0)} ${p(x0, y0 + q - k)} ${p(x0, y0 + q)}L${p(x0, y1 - q)}C${p(x0, y1 - q + k)} ${p(x0 + q - k, y1)} ${p(x0 + q, y1)}L${p(x1, y1)}Z`;
    return { d, x0, y0, x1, y1 };
  }
  // Under the edge toward the person: open at the bottom of the drawing.
  const xs = [plan.from, plan.from + plan.long].map(fx);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Z - plan.wide, y1 = Z + panPast(r);
  return { d: `M${p(x0, y1)}L${p(x0, y0 + q)}C${p(x0, y0 + q - k)} ${p(x0 + q - k, y0)} ${p(x0 + q, y0)}L${p(x1 - q, y0)}C${p(x1 - q + k, y0)} ${p(x1, y0 + q - k)} ${p(x1, y0 + q)}L${p(x1, y1)}Z`, x0, y0, x1, y1 };
}

/**
 * The file of the spaces for a sheet pan cut through the bottom face as the board lies one way
 * (`lie`), for the Origin: the whole bottom face as it lies, with each space a pocket against
 * its edge (`panFaceOutline`). The pockets carry their depth, which is how high the space is,
 * and for BenchPilot the file is named for it, as a handle's is. Each pocket is drawn past its
 * edge of the board, so the file is bigger than the face by that much on those sides (`panFacePast`). `size` is the board's length and width.
 */
export function panFaceFile(lie: PanLie, size: [number, number], setup: OriginUse, board: string): ShaperFile {
  const pilot = pilots(setup, 'sides'), name = panFaceName(board, lie.turned);
  const [w, h] = size;
  const pockets = lie.plans.map((plan) => ({ d: panFaceOutline(plan, size, lie.lies, panTool(plan, setup).bit / 2).d, id: `sheet-pan-space-${sideName(plan.at).toLowerCase().replace(' ', '-')}`, role: 'pan' }));
  return { name: pilot ? pilotName(name) : name, text: sideSvg(w, h, 'board', pockets, lie.plans[0].deep, panFacePast(lie, setup)), type: 'image/svg+xml' };
}

/**
 * How far the spaces cut through the bottom face as the board lies one way (`lie`) are drawn past it: to the left, to the right, and
 * toward the person. A space under an end runs out to the left or the right, and one under an edge toward the person.
 */
function panFacePast(lie: PanLie, setup: ShaperSetup): [number, number, number] {
  const past = panPast(panTool(lie.plans[0], setup).bit / 2);
  /** Whether a space is cut under that side. */
  const under = (at: BoardSide) => lie.plans.some((p) => p.at === at);
  const leftEnd: BoardSide = `end${lie.lies.left}`, rightEnd: BoardSide = lie.lies.left === 'A' ? 'endB' : 'endA';
  return [under(leftEnd) ? past : 0, under(rightEnd) ? past : 0, lie.plans.some((p) => !isEnd(p.at)) ? past : 0];
}

/** The spaces for a sheet pan cut through the bottom face as the board lies one way, planned for Pilot Mode: the middle of the bit stays half its width inside each outline all round, and each outline is drawn the bit's width past the edge of the board, so the middle of the bit goes half its width beyond the edge. What has to be within reach is the box round all of them. */
export function panPlan(lie: PanLie, size: [number, number], setup: ShaperSetup): PilotPlan {
  const r = panTool(lie.plans[0], setup).bit / 2;
  const outlines = lie.plans.map((plan) => panFaceOutline(plan, size, lie.lies, r));
  const spans = outlines.map((o) => ({ x0: o.x0 + r, x1: o.x1 - r, y0: o.y0 + r, y1: o.y1 - r }));
  const span = { x0: Math.min(...spans.map((s) => s.x0)), x1: Math.max(...spans.map((s) => s.x1)), y0: Math.min(...spans.map((s) => s.y0)), y1: Math.max(...spans.map((s) => s.y1)) };
  return {
    mount: mountOf(setup), face: 'bottom', ...lie.lies, board: size, cuts: outlines.map((o) => o.d), paths: spans.map((s) => roundRect(s.x0, s.y0, s.x1, s.y1, 0)), span,
    reach: pilotReach({ what: lie.plans.length > 1 ? 'the spaces for the sheet pan' : 'the space for the sheet pan', path: span }, setup), support: pilotSupport(size, setup),
  };
}

/** The handles of a side detail that the Origin has a bit for, the first in the ends and the first in the edges: one file each. */
const filedHandles = (plans: SidePlan[], setup: ShaperSetup): SidePlan[] =>
  [true, false].map((ends) => plans.find((p) => p.cut === 'handle' && isEnd(p.at) === ends && sideBit(p, setup))).filter((p): p is SidePlan => !!p);

/** The spaces for a sheet pan of a side detail that are cut through their side, the first under the ends and the first under the edges: one file each. */
const filedPans = (plans: SidePlan[]): SidePlan[] => [true, false].map((ends) => plans.find((p) => p.cut === 'pan' && !p.pan?.face && isEnd(p.at) === ends)).filter((p): p is SidePlan => !!p);

/**
 * The side detail's files for a design whose steps are `stages`, or none when no side detail is
 * cut: a handle's for the ends and one for the edges, and the same of the spaces for a sheet
 * pan. They are made from the step that cuts the detail, so they are for the board as it was
 * measured.
 */
export function sidesFilesFor(stages: Stage[], setup: OriginUse, board: string): ShaperFile[] {
  const cut = [...stages].reverse().find((s) => s.finish === 'sides' && s.sides?.length);
  if (!cut?.sides) return [];
  const size: [number, number] = [cut.size[0], cut.size[2]];
  return [
    ...filedHandles(cut.sides, setup).map((p) => handleFile(p, setup, board)), ...filedPans(cut.sides).map((p) => panFile(p, setup, board)),
    ...panLies(cut.sides).map((lie) => panFaceFile(lie, size, setup, board)),
  ];
}
/**
 * The actions that set the Origin's grid on the side of a board stood up (`up`, as the steps
 * name it): two touches on the face toward the person and one on the side on their left.
 * `shaped` adds what to do where the corners or the edges are cut already.
 */
const sideGrid = (up: string, shaped: boolean, scrap = false): string[] => (scrap ? [
  ...GRID_B.slice(0, 3),
  'Hold the Origin with the probe just off the face toward you of the scrap that stands between you and the board: the board\'s own face is behind it. Press the green button to lower the probe until it is beside that face, then tap "Set Depth".',
  'Point 1: slide the Origin until the probe touches that face of the scrap gently, near its left, and press the green button.',
  'Point 2: touch the same face again, near its right, as far from point 1 as you can, and press the green button.',
  'Point 3: touch the side of the board on your left, and press the green button.',
  `Look at the grid on the screen: its zero should be level with the face of the scrap toward you, in line with the side of the board on your left, with X running along the scrap and Y running away from you. The corner of ${up} is the thickness of that scrap further from you: the file is placed that far away. If the grid is anywhere else, tap "Grid" and probe again.`,
] : [
  ...GRID_B.slice(0, 3),
  'Hold the Origin with the probe just off the face of the board that is toward you. Press the green button to lower the probe until it is beside that face, then tap "Set Depth".',
  ...(shaped ? ['The corners or the edges of the board are already shaped, and a probe that meets a shaped part finds the board short of where it is: lower the probe until it is beside flat wood, below the shaped part, and make every touch there.'] : []),
  'Point 1: slide the Origin until the probe touches the face toward you gently, near its left, and press the green button.',
  'Point 2: touch the same face again, near its right, as far from point 1 as you can, and press the green button.',
  'Point 3: touch the side of the board on your left, and press the green button.',
  `Look at the grid on the screen: its zero should be at the corner of ${up} where the face toward you meets the side on your left, with X running along the face toward you and Y running away from you, across the thickness of the board. If it is not, tap "Grid" and probe again.`,
]);

/** The action that checks a bit can cut as deep as a side detail is: these are the deepest cuts the Origin makes in a board. */
const bitReaches = (deep: string) => `Check that this bit can cut ${deep} deep before anything is cut: its cutting edges must be at least that long. One that is shorter rubs its shank on the wall of the cut, and burns it.`;

/**
 * The action that finds out whether the Origin can go as deep as a side detail is with the bit that is in it, before wood is cut. The
 * Origin goes down only as far as its spindle travels from where the bit touched the wood, so a short bit leaves it little. Shaper's
 * page "Cut Depth" says that a depth too deep for the Origin gets a message and is replaced with the most the Origin can provide; the
 * message's words are the ones the owner's Origin showed for a space cut face down, 2026-12-25. In Pilot Mode the depth is the file's
 * and the message comes of itself; by hand the first passes are shallow, so the whole depth is tried first, the spindle off.
 */
const originReaches = (deep: string, pilot: boolean) => (pilot
  ? `If the Origin says "Cut depth is too large; defaulting to maximum cut depth", cut nothing: it cannot go ${deep} deep with this bit as it is fitted, and "Depth" then reads the deepest it can go, which is not deep enough.`
  : `Before anything is cut, see that the Origin can go ${deep} deep with this bit: with the spindle off, set "Depth" to ${deep}, the whole depth of this cut. If the Origin says "Cut depth is too large; defaulting to maximum cut depth", cut nothing: "Depth" then reads the deepest it can go with this bit as it is fitted, which is not deep enough.`);

/**
 * A side detail cut with the Origin, in the order it is done. `before` is the board as it comes
 * and `cut` the stage that has every cut of the detail in it and says what they are
 * (`Stage.sides`); one that has none is passed on as it is, with why. `shown` is the board with
 * the first so many of the cuts made, for the pictures between. `board` is what the files are
 * called after.
 *
 * The handles come first, two stages each: the board stood up with that side up, and the handle
 * cut from its file (`handleFile`). A board stood up is not the board lying on the Shelf, so
 * nothing cut later goes back to these scans (`scannedFor`). A handle narrower than the Origin's
 * small bit cannot be cut: its stages are left out, and the cuts that remain say so.
 *
 * On a Workstation the board is stood against its stops, which is the owner's way of it: the side
 * on the left against the Vertical Alignment Pins on that side of the Clamping Face, and the side
 * that is up against the Support Bar. Every side then lies where the first did, with its corner on
 * the grid's zero, so the scan and the grid are made once, for the first cut. A side cut from a
 * file that is placed already, the second handle of a pair, has nothing placed: the outline is
 * where it goes. A side cut from another file has that file placed on the same grid, and what was
 * placed before is left alone, or taken out of a run in Pilot Mode. A side longer than any
 * scanned so far has the scan added to, so that the screen shows the whole of it: the zero is
 * right without that. What the screen shows as cut is the side before's, and is erased before
 * each of these cuts. Away from a Workstation there are no stops, and each side is scanned
 * afresh: in the workspace of the one before, the handle placed there lies where this one goes.
 *
 * Last come the spaces that are cut through the bottom face (`SidePlan.pan.face`): the ones
 * picked to be, and on a Workstation the ones under a side too long to stand up there
 * (`STAND_MOST`), which the owner gave. They are two stages each time the board is laid down
 * for them (`panLies`): the board attached bottom face up, and every space it then has within
 * reach emptied from one file (`panFaceFile`), as deep as the space is high. That is one
 * attaching of the bottom face for all of them, but for a space under edge A where edge B has one
 * too: the board is turned round for that one, and scanned afresh so that the spaces already cut
 * are not in its workspace. Scanned already for a cut in its top face, the board is not scanned
 * again on a Workstation the first time, and a run in Pilot Mode leaves out what was drawn for
 * that cut (`leaveOut`).
 *
 * The spaces for a sheet pan follow, each cut the same way, through its side: the board stood
 * up with that side up, and the space emptied from its file (`panFile`) as deep as it goes into
 * the side. That is the owner's way of it: cut through the bottom face, the same space would be
 * as deep as the pan is tall. The top face goes against the Workstation and the bottom face
 * toward the person, since the space is at the bottom face and the bit runs out through it.
 *
 * Every cut is made by hand a pass at a time, the depth set on the screen, or with BenchPilot
 * (`pilots`), whose file carries the depth.
 */
export function sideStages(before: Stage, cut: Stage, setup: OriginUse, board: string, shown: (upTo: number) => Stage = () => cut): Stage[] {
  const plans = cut.sides;
  if (!plans?.length) return [cut];
  // BenchPilot cuts a board lying down wherever it is mounted. One stood up it cuts only at a Workstation, whose Clamping Face holds the board under it.
  const pilotFace = pilots(setup, 'sides'), pilotStood = pilotsStood(setup);
  /** The board with the first `n` cuts made. */
  const at = (n: number) => (n >= plans.length ? cut : shown(n));
  /** A stage of the detail that cuts nothing: the board `from` as it is drawn, with what is said and done. Its sizes are written as the Origin is read. */
  const stage = (from: Stage, title: string, summary: string, actions: string[], more: Partial<Stage> = {}): Stage => ({
    kind: 'panel', slices: from.slices, size: from.size, title, summary, actions, finish: 'sides', finishing: from.finishing, job: 'inlay', sides: plans, ...more,
  });
  /**
   * How a cut `deep` is made with a bit, from a file: by hand a pass at a time, each as deep as the bit is wide or the shop's own
   * figure where that is less, or in Pilot Mode by its own "Pass Depth". `it` is what is emptied, and `each` is set where there are several.
   * `flute` is how the bit's flutes are wound, or the words that name a juice groove's bit: by hand that bit goes down by the shop's
   * groove pass, as it does in a groove, since it is far wider than the others.
   *
   * By hand a "Pocket" cut does not reach its line: Shaper's "Pocketing Procedure" says the Origin holds it off by a quarter of the
   * bit's width, and that a last "Inside" cut at the pocket's depth makes the edge. So the passes that empty it are followed by that
   * cut. `narrow` is the least width of what is emptied: where it is under one and a half widths of the bit there is nothing a
   * "Pocket" cut can reach, and every pass is an "Inside" cut round the wall, which empties anything up to two widths across. In
   * Pilot Mode there is none of this: Shaper's "Pocket Cuts on BenchPilot" says the pocket is fully cleared with no change of cut type.
   */
  const cutting = (depth: number, bit: number, flute: Flute | string, file: string, it: string, each: boolean, narrow: number, pilot: boolean) => {
    const deep = passes(depth, flute === GROOVE_BIT ? Math.min(setup.groovePass, bit) : passFor(setup.pass, bit));
    const most = pilotPass(setup, bit), over = (setup.pilot.pass ?? 0) > most + 1e-9 ? setup.pilot.pass! : 0;
    const n = filePasses(depth, most, setup), reads = fileDepth(depth);
    const feed: FeedCut = { bit, deep: depth / n, kind: 'full', woods: woodsOf(before) };
    // Whether a "Pocket" cut has anything to empty: held a quarter of the bit's width off each wall, its middle needs one and a half widths to move in.
    const pocketed = narrow > 1.5 * bit + 1e-6;
    /** The actions that empty it by hand, and what the screen reads for each. */
    const byHand = (): { actions: string[]; screens: OriginScreen[] } => (pocketed ? {
      actions: [
        `Tap ${it} and set ${each ? 'the cut type of each' : 'its cut type'} to "Pocket". Set "Offset" to 0.`,
        ...deep.map((d, i) => `Pass ${i + 1} of ${deep.length}: set "Depth" to ${depthOf(d)}. Switch the spindle on, put the Origin over ${each ? 'each outline in turn' : it}, press the green button to plunge, and move the bit back and forth until the whole of it shows as cut. The Origin will not let the bit cross the line. Press the orange button on the left handle to lift the bit.`),
        `Wall: tap ${it} and set ${each ? 'the cut type of each' : 'its cut type'} to "Inside", with "Offset" at 0 and "Depth" at ${depthOf(depth)}, the whole depth. A "Pocket" cut stops short of the line by a quarter of the bit's width, ${inches(bit / 4)} with this bit, and this cut takes the wall to the line. ${CUT}${each ? ' Do each outline.' : ''}`,
      ],
      screens: [
        ...deep.map((d, i): OriginScreen => ({ name: `Pass ${i + 1} of ${deep.length}`, type: 'Pocket', offset: '0', depth: depthOf(d), bit: across(bit), kind: bitKind(bit, flute) })),
        { name: 'Wall', type: 'Inside', offset: '0', depth: depthOf(depth), bit: across(bit), kind: bitKind(bit, flute) },
      ],
    } : {
      actions: [
        `Tap ${it} and set ${each ? 'the cut type of each' : 'its cut type'} to "Inside". Set "Offset" to 0. A "Pocket" cut stops short of the line by a quarter of the bit's width, and ${each ? 'these are' : 'this is'} too narrow for this bit to empty that way: the cut round the wall empties ${each ? 'them' : 'it'}.`,
        ...deep.map((d, i) => `Pass ${i + 1} of ${deep.length}: set "Depth" to ${depthOf(d)}. ${CUT}${each ? ' Do each outline.' : ''}`),
      ],
      screens: deep.map((d, i): OriginScreen => ({ name: `Pass ${i + 1} of ${deep.length}`, type: 'Inside', offset: '0', depth: depthOf(d), bit: across(bit), kind: bitKind(bit, flute) })),
    });
    /** The actions that empty it in Pilot Mode, and what the screen reads: `moved` is what a workpiece that has moved costs, and `left` what else is in the workspace. */
    const byPilot = (moved: string, left?: LeftIn): { actions: string[]; screens: OriginScreen[] } => ({
      actions: [
        ...dock(setup),
        pilotSettings(most, setup, over),
        pilotFeed(setup, feed),
        `Pocket run: push the Origin by hand over ${each ? `each of ${it} in turn` : it} and check that the cut type on the left of the screen reads "Pocket", as the file marks it. Set it to "Pocket" if it reads otherwise. Set "Offset" to 0. "Depth" should read ${reads}: that is the depth in the file, and Pilot Mode cuts to it in place of the Origin's own depth. Leave it as it reads.`,
        PILOT_TRAVEL,
        ...pilotRun(n, most, '', left ? [leaveOut(left, it, it)] : []),
        ...pilotStopped(moved),
        UNDOCK,
      ],
      screens: [{ name: 'Pocket run', type: 'Pocket', offset: '0', depth: reads, bit: across(bit), kind: bitKind(bit, flute), pilot: pilotScreen(file, `${it[0].toUpperCase()}${it.slice(1)}${left ? `, and not ${left.alone}` : ''}`, n, most, 'file', setup, feed) }],
    });
    const how = pilot
      ? `with BenchPilot and the ${bitCalled(bit, flute)} bit, ${reads} deep, in ${count(n, 'pass', 'passes')}. The depth is the file's.`
      : pocketed
        ? `with the Origin and the ${bitCalled(bit, flute)} bit, ${depthOf(depth)} deep, in ${count(deep.length, 'pass', 'passes')}. A last cut round the wall takes it to the line, which a "Pocket" cut stops short of.`
        : `with the Origin and the ${bitCalled(bit, flute)} bit, ${depthOf(depth)} deep, in ${count(deep.length, 'pass', 'passes')} round the wall: it is too narrow for this bit to empty as a pocket.`;
    return { byHand, byPilot, how, reads };
  };
  const out: Stage[] = [];
  let made = 0;

  // ---- every cut with the board stood up, its side up: the handles, and then the spaces for a sheet pan
  const shaped = !!before.finishing?.applied.corners.on || shapedEdges(before).some((v) => v > 0);
  /** The side that was cut before this one, what was cut in it and with what bit. */
  let stood: { up: string; what: string; bit: number; flute: Flute | string } | undefined;
  /** On a Workstation, the side the scan and the grid were made for, and the longest side the scan has been shown. */
  let gridOn: string | undefined, scanned = 0;
  /** On a Workstation, the files placed so far in the one workspace: what each draws and the side it was placed for. */
  const placed = new Map<string, { what: string; up: string }>();
  for (const plan of plans.filter((p) => !p.pan?.face)) {
    const pilot = pilotStood;
    const space = plan.cut === 'pan';
    const tool: { bit: number; flute: Flute | string } | undefined = space ? { bit: panTool(plan, setup).bit, flute: panTool(plan, setup).kind } : sideBit(plan, setup);
    made += 1;
    if (!tool) continue;
    const { bit, flute } = tool;
    const up = sideName(plan.at), on = isEnd(plan.at) ? 'on end' : 'on edge';
    const what = space ? 'space' : 'handle', head = space ? 'Sheet pan space' : 'Handles';
    const file = (space ? panFile(plan, setup, board) : handleFile(plan, setup, board)).name;
    const outline = space ? panOutline(plan, bit / 2) : handleOutline(plan);
    const it = `the outline of the ${what}`;
    // A handle is cut as deep as it is. A space is cut as deep as it goes into the side: its height is across the side, in the file.
    const depth = space ? plan.wide : plan.deep;
    // What is emptied is the handle's slot, as wide as the handle, or the space as the side shows it, as high as the space.
    const past = space ? panPast(bit / 2) : 0;
    const way = cutting(depth, bit, flute, file, it, false, space ? Math.min(plan.deep + past, plan.long) : plan.wide, pilot);
    const said = pilot ? verdict(freeReach(space ? 'the space for the sheet pan' : 'the handle', [outline.d], -bit / 2, setup)) : undefined;
    // On a Workstation, after the first cut: the side the grid was set for, the outline this side is cut from if it is placed already,
    // what else is placed, and whether the scan has yet been shown a side this long.
    const kept = setup.workstation ? gridOn : undefined;
    const same = kept ? placed.get(file) : undefined;
    const others = kept ? [...placed].filter(([name]) => name !== file).map(([, o]) => o) : [];
    const longer = !!kept && plan.side > scanned + 1e-6;
    const earlier = others.length === 1 ? `the outline of the ${others[0].what} placed for ${others[0].up}`
      : `the outlines placed before this one, ${others.map((o) => `the ${o.what} placed for ${o.up}`).join(' and ')},`;
    const left = others.length ? leftFromEarlierSides(earlier.replace(/,$/, ''), others.length > 1) : undefined;
    const scan = `A new scan is a new workspace with nothing drawn in it${stood ? `: in the workspace ${stood.up} was cut in, the ${stood.what} placed there lies where this ${stood.what === what ? 'one' : what} goes, and both would be cut` : ''}.`;
    // Which face is toward the person: either for a handle; for a space the bottom face, where the space is and where the bit runs out, with the top face against the Workstation.
    const faces = !space ? 'Either face of the board may be toward you: the handle is in the middle of its thickness.'
      : setup.workstation ? 'Its top face goes against the Clamping Face and its bottom face toward you: the space is cut at the bottom face, and the bit runs out through that face, away from the Workstation.'
      : 'The bottom face of the board goes toward you: the space is cut at that face.';
    const standing = setup.workstation ? [
      `Stand the board ${on} against the Clamping Face of the Workstation, ${up} up, with the side of the board on your left against ${kept ? `the two Vertical Alignment Pins ${kept} was stood against, on the left of the Clamping Face` : 'the two Vertical Alignment Pins on the left of the Clamping Face, so that it stands square'}. ${faces} Lower the Shelf out of the way, or take it off, if the board does not clear it.`,
      `Bring ${up} level with the Workstation's tape: set the Support Bar as an end stop above the board, slide the board up until ${up} touches the Support Bar, and clamp the board to the Clamping Face with the Hold Down Clamps, kept below where the Origin will run. Check that the board cannot slip down or rock.`,
      'Move the Support Bar toward you, where it holds up the side of the Origin nearest you, and leave room for the bit between the board and the Support Bar.',
      ...(!kept ? [
        `On the Origin tap "Scan", then "New Scan", then "Start Scan". Move the Origin slowly over the Workstation's tape until every domino on the screen has turned blue, then press the green button on the right handle to finish. This scan, and the grid set from it, serve every side of the board that is stood against these pins and brought up to the Support Bar after this one.`,
        `Look at the tape indicator, the domino at the top right of the screen, with the Origin over ${up}: it should count 15 or more. With fewer than 8, tap "Scan" and then "Add to Scan", and scan more of the Workstation's tape in.`,
        ...sideGrid(up, shaped),
      ] : longer ? [
        `Do not make a new scan, and do not set the grid again: ${up} stands against the stops ${kept} stood against, so its corner is where the grid's zero already is. Add to the scan instead, so that the screen shows the whole of ${up}, which is longer than what was scanned: on the Origin tap "Scan", then "Add to Scan", and scan the Workstation's tape in along the whole length of ${up}. The workspace, its grid and what is placed in it stay as they are.`,
        `Look at the tape indicator, the domino at the top right of the screen, with the Origin over ${up}: it should count 15 or more along the whole of it. With fewer than 8, tap "Scan" and then "Add to Scan" again, and scan more of the Workstation's tape in.`,
      ] : [
        `Do not scan, and do not set the grid again: ${up} stands against the stops ${kept} stood against, so it lies where ${kept} lay, with its corner on the grid's zero.`,
      ]),
    ] : [
      `Stand the board ${on} with ${up} up, between two straight pieces of scrap at least 3″ wide whose top edges are level with ${up}, and clamp the whole of it so that nothing can move: the Origin rides on those edges, and the tape lies on them. ${faces}`,
      ...tapeAndScan(`on the top edges of the scrap, on both sides of ${up}`),
      scan,
      ...sideGrid(up, shaped, true),
    ];
    // What the stage that stands the board says of it: scanned and probed, or stood against the stops of the side the grid was set for.
    const stops = 'the two Vertical Alignment Pins on the left of the Clamping Face, and the Support Bar';
    const shownTo = !kept
      ? `Stand the board ${on} with ${up} up${space ? ' and its bottom face toward you' : ''}, level with ${setup.workstation ? 'the Workstation\'s tape' : 'the scrap that holds it'}, and show it to the Origin: it is scanned, and three touches of the probe tell the Origin where ${up} lies.${setup.workstation ? ` The board is stood against the Workstation's stops, ${stops}: every side cut after this one is stood against them too, so this scan and this grid are the only ones made.` : ''}${pilot ? ` ${UNDOCKED}` : ''}`
      : `Stand the board ${on} with ${up} up${space ? ' and its bottom face toward you' : ''}, against the stops ${kept} stood against: ${stops}. ${up[0].toUpperCase()}${up.slice(1)} then lies where the Origin already has the grid, with its corner on the zero, so nothing is scanned anew and no grid is set.`
        + (same ? ` The ${same.what} placed for ${same.up} is where this one goes.` : '')
        + (longer ? ` ${up[0].toUpperCase()}${up.slice(1)} is longer than what was scanned, so the scan is added to, to show the whole of it${pilot ? ', with the Origin in the hand: it is not docked in BenchPilot yet' : ''}.` : '');
    out.push(stage(at(made - 1), `${head}: stand the board ${on}, ${up} up`,
      `${shownTo} The board must not move until the ${what} is cut.`,
      standing, said?.warning ? { warning: said.warning } : {}));
    const moved = setup.workstation
      ? 'If the board has slipped or moved at all, the Origin no longer knows where it is: cut nothing more until the board has been stood against the pins and brought up to the Support Bar again, and the outline on the screen lies on the cut.'
      : 'If the board has slipped or moved at all, the Origin no longer knows where it is: cut nothing more until the grid has been set and the file placed again.';
    const run = pilot ? way.byPilot(moved, left) : way.byHand();
    const shows = at(made);
    const warning = [shows.warning, said?.warning].filter(Boolean).join(' ');
    // What the file is and where its cut comes on the side, what is to know of the cut, and what of it is measured on the board before it is placed.
    const drawn = space
      ? `it is ${up} seen square on, with the space drawn on it as a pocket against the face toward you, so with the corner of its blue outline on the grid's zero the space is in the middle of ${up}, at the bottom face.`
      : `it is ${up} seen square on, with the handle drawn on it as a pocket, so with its corner on the grid's zero the handle is in the middle of ${up}.`;
    const skin = !space ? '' : ` The space is drawn ${inches(past)} past the face toward you, the width of the bit: the bit runs right out of the wood there${setup.workstation ? '' : ', into the scrap against that face'}, so the space meets that face square and no skin of wood is left standing.`
      + (plan.pan?.round ? ' A round-bottomed bit leaves low ridges between its passes in the floor of the cut, which is the back of the space, under the board.' : '');
    const lies = `here that is ${up}, ${ruled(plan.side)} along the face toward you and ${ruled(plan.thick)} across. `
      + (space
        ? `The space should start ${ruled(plan.from)} in from the side on your left and reach ${ruled(plan.deep)} back from the face toward you: measure it on the board`
        : `The handle should start ${ruled(plan.from)} in from the side on your left and ${ruled((plan.thick - plan.wide) / 2)} in from the face toward you: measure it on the board`);
    const astray = '. If it lies anywhere else, the board is not against the pins or not up to the Support Bar: take it down and stand it again';
    // The bit of the cut before, where this cut is made with it and the board was only stood up again: it stays in, and finds the new side.
    const sameBit = kept && stood && stood.bit === bit && stood.flute === flute;
    out.push({
      ...shows, title: `${head}: ${pilot ? 'cut' : 'rout'} the ${space ? `space under ${up}` : `handle in ${up}`}${pilot ? ' with BenchPilot' : ''}`, job: 'inlay', sides: plans,
      summary: `${sideWords([plan])} `
        + (same
          ? `Nothing is placed: "${file}" is on the grid already, where it was placed for ${same.up}, and ${up} now stands there.${skin}${pilot ? ' What is on the screen is checked with the Origin in the hand, before it is docked in BenchPilot.' : ''}`
          : `Put "${file}" on the grid: ${drawn}${skin}${pilot ? ` ${UNDOCKED_FILE}` : ''}`)
        + (pilot && left ? left.head : '')
        + ` Empty it ${way.how}${said?.said ?? ''}`,
      actions: [
        ...(same
          ? [`Import nothing and place nothing: "${file}" was placed for ${same.up}, and ${up} stands where ${same.up} stood. Check it with the Origin over ${up}: the outline on the screen should lie on the edges of the board: ${lies}${astray}.`]
          : placeFile(file, `: ${lies}${kept ? astray : ''}`, [0, past], !setup.workstation)),
        ...(kept ? [
          `Erase what the screen shows as cut: it is the cut made in ${stood?.up ?? kept}, and nothing is cut in ${up} yet. Move the Origin over a blue cut line until "Erase Cuts" shows at the top right of the screen, tap it, and tap "ERASE" to confirm. ${pilot ? 'A run in Pilot Mode goes on from what the screen shows as cut, and this one must start from nothing.' : 'The blue is how the screen shows how much of an outline is emptied, and this one must start with none.'}`,
        ] : []),
        ...(left && !pilot ? [`${earlier[0].toUpperCase()}${earlier.slice(1)} ${others.length > 1 ? 'are' : 'is'} still on the screen: ${others.length > 1 ? 'they are' : 'it is'} cut, and nothing more is done to ${others.length > 1 ? 'them' : 'it'}. Only ${it} is tapped and emptied here.`] : []),
        ...(sameBit ? [
          `Leave the ${bitCalled(bit, flute)} bit in the Origin: ${stood!.up} was cut with it, and its diameter and the speed of the spindle stay as they were set.`,
          `Tap "Cut". With the Origin sitting flat on ${up}, the bit over wood that has not been cut, and your hands off the handles, tap "Z Touch" and wait for the green tick: the board has been clamped again, and the bit finds ${up} as it stands now.`,
        ] : fitBit(bit, setup.speed, flute)),
        bitReaches(pilot ? way.reads : depthOf(depth)),
        originReaches(pilot ? way.reads : depthOf(depth), pilot),
        ...run.actions,
        `${pilot ? '' : 'Switch the spindle off. '}Unclamp the board and take it down.`,
      ],
      screens: run.screens, ...(warning ? { warning } : {}),
    });
    if (setup.workstation) {
      gridOn ??= up;
      scanned = Math.max(scanned, plan.side);
      if (!placed.has(file)) placed.set(file, { what, up });
    }
    stood = { up, what, bit, flute };
  }
  // ---- the spaces for a sheet pan cut through the bottom face, the board lying bottom face up
  const size: [number, number] = [cut.size[0], cut.size[2]];
  for (const lie of panLies(plans)) {
    const pilot = pilotFace;
    const { near, left } = lie.lies;
    const many = lie.plans.length > 1, [first] = lie.plans;
    const { bit, kind: flute } = panTool(first, setup);
    const file = panFaceFile(lie, size, setup, board).name;
    const it = many ? 'the outlines of the spaces' : 'the outline of the space';
    const past = panFacePast(lie, setup), over = panPast(bit / 2);
    const way = cutting(first.deep, bit, flute, file, it, many, first.wide + over, pilot);
    const from = at(made);
    const grid = gridFrom(near, left, shapedEdges(from, true), !!before.finishing?.applied.corners.on);
    // Scanned already for a cut in the top face, the board is not scanned again on a Workstation: a groove in the bottom face is this face's own, and is not counted. Turned round for edge A, it is scanned afresh.
    const again = !setup.workstation || lie.turned ? '' : before.inlay ? 'the inlay' : before.groovePath && setup.groove && !before.groovePath.bottom ? 'the juice groove' : '';
    // The board lies bottom face up, whichever edge is toward the person.
    const attach = attachBoard(setup, size, near, left, grid, again, 'bottom');
    // Why the board lies down for it: its side is longer than a Workstation takes stood up, or the card has it so.
    const long = lie.plans.find((p) => setup.workstation && p.side > STAND_MOST + 1e-6);
    const why = long
      ? ` The board lies face down for ${many ? 'these' : 'this'}: ${sideName(long.at)} is ${inches(long.side)} long, and a Workstation takes a side no longer than ${inches(STAND_MOST)} stood up.`
      : ` The board lies face down for ${many ? 'these' : 'this'}, as the card has it: the space${many ? 's are' : ' is'} cut through the bottom face, as deep as ${many ? 'they are' : 'it is'} high.`;
    const turned = lie.turned ? ` The board is turned round for the space under edge A, which was against the ${setup.workstation ? 'Workstation' : 'far side'} when the others were cut.${setup.workstation ? ' It is scanned afresh, so that nothing drawn for the spaces already cut is in the workspace.' : ''}` : '';
    const where = lie.plans.map((p) => lain(p.at, lie.lies));
    const taken = `${setup.workstation ? 'Take the board off the Workstation' : 'Peel off the ShaperTape and unclamp the board'}.`;
    const other = isEnd(first.at) ? `edge ${near}, the edge toward you` : `end ${left}, on your left`;
    const placing = [
      ...placeFile(file, `, and the space under ${where[0]}, should reach ${ruled(first.wide)} in from it, and start ${ruled(first.from)} in from ${other}: measure it on the board`, [past[0], past[2]]),
      ...fitBit(bit, setup.speed, flute),
      bitReaches(pilot ? way.reads : depthOf(first.deep)),
      originReaches(pilot ? way.reads : depthOf(first.deep), pilot),
      `Set stock of the board's own thickness against ${where.join(', and against ')}, and fix it so that it cannot move: ${many ? 'each space runs out through its side' : 'the space runs out through that side'}, the Origin's base hangs past the board there, and the bit runs ${inches(over)} out past the edge and cuts into this stock. Use scrap for it.`,
    ];
    const placedOn = `Put "${file}" on the grid. It is the whole bottom face of the board as it lies, with ${many ? 'the spaces drawn on it as pockets' : 'the space drawn on it as a pocket'}, so with its blue outline on the edges of the board ${many ? 'the spaces are where the design has them' : 'the space is where the design has it'}. ${many ? 'Each' : 'The space'} is drawn ${inches(over)} past the edge of the board, the width of the bit: the bit runs right out of the wood there and into the stock set against the edge, so the space meets the edge square and no skin of wood is left standing.`
      + (first.pan?.round ? ' A round-bottomed bit leaves low ridges between its passes in the floor of the cut, which is the underside of the board over the pan and does not show.' : '');
    const what = `the space${many ? 's' : ''}${lie.turned ? ' under edge A' : ''}`;
    made += lie.plans.length;
    const shows = at(made);
    if (pilot) {
      const reach = panPlan(lie, size, setup), said = verdict(reach.reach);
      const others = again ? leftFromOtherFace(again) : undefined;
      const run = way.byPilot(boardMoved(setup), others);
      const warning = [shows.warning, said.warning].filter(Boolean).join(' ');
      out.push(
        stage(from, attach.title, `${attach.summary}${why}${turned} ${again ? UNDOCKED_AGAIN : UNDOCKED} The board must not move until ${what} ${many ? 'are' : 'is'} cut.`, [pilotPlace(reach, setup), ...attach.actions], said.warning ? { warning: said.warning } : {}),
        {
          ...shows, title: `Sheet pan space: cut ${what} with BenchPilot`, job: 'inlay', sides: plans,
          summary: `${sideWords(lie.plans)} ${placedOn} ${UNDOCKED_FILE} Empty ${many ? 'them' : 'it'} ${way.how}${said.said}${others ? others.head : ''}`,
          actions: [...placing, ...run.actions, taken], screens: run.screens, ...(warning ? { warning } : {}),
        },
      );
      continue;
    }
    const run = way.byHand();
    out.push(
      stage(from, attach.title, `${attach.summary}${why}${turned} The board must not move until ${what} ${many ? 'are' : 'is'} cut.`, attach.actions),
      {
        ...shows, title: `Sheet pan space: rout ${what}`, job: 'inlay', sides: plans,
        summary: `${sideWords(lie.plans)} ${placedOn} Empty ${many ? 'them' : 'it'} ${way.how}`,
        actions: [...placing, ...run.actions, `Switch the spindle off. ${taken}`], screens: run.screens,
      },
    );
  }
  // Every cut planned has a bit (`sidePlans` plans no handle the small bit is too wide for): with none cut, the stage is passed on as it came.
  return out.length ? out : [cut];
}

/**
 * The stages of an inlay, in the order they are done, following the stage `prev` (a flat glued
 * panel `prev.size` big). `board` is what the files are called after. Each stage has its actions
 * one by one. From the stage that cuts the pockets on, the stage carries the outlines for the
 * view to draw. An inlay with nothing in it gives no stages.
 *
 * A stage is something made, with one picture of it, and not one operation: the owner asked for
 * that. The wood is milled, each wood's pieces are cut, the board is attached, the pockets are
 * cut, the inlay is inserted and the pieces are made flush. Attaching the board is fixing it
 * down, scanning it and setting the grid from its edges (`attachBoard`), all of them said, and
 * is done once for the face. Placing the file cuts nothing: it is the first actions of the first
 * stage that cuts the pockets. Trying the pieces, cutting a tight pocket wider and gluing the
 * pieces in are the one stage that inserts the inlay.
 *
 * With `withGroove`, the line of a juice groove that the Origin cuts in the same face, the board
 * is attached for both: the groove is cut after the stage that attaches the board and before the
 * pockets (`together` in `pipeline.ts`, which puts the groove's own stage there). The stages are
 * the same ones, said for that: the board is put where BenchPilot reaches both cuts, and a run of
 * the pockets leaves the groove's line out.
 *
 * With BenchPilot cutting the inlay (`pilots`) the order is the same and the cutting is not. Each
 * wood's pieces are cut in two runs from a file that carries no depth, the first stopping short
 * of the bottom of the wood. The pockets are one cut with the small bit alone, from a file that
 * marks them as pockets: Pilot Mode clears a pocket to its line and finishes its wall, so no
 * larger bit clears first and no cut round the wall follows. A tight pocket is cut wider one
 * outline at a time. Every such step says whether BenchPilot can reach its cut (`inlayPilot`).
 *
 * An outline with a line of another wood round it (`InlayShape.outline`) has one pocket, cut as
 * any other and bigger than the piece by the line's width, and two pieces to go in it, a band and the piece inside it (`piecesOf`): each is on
 * its own wood's sheet and is cut in that wood's step, which says what a band is, has the person
 * look at the cut line at its opening before anything is cut, and says how to lift it whole. The
 * two are tried together and glued in together; when the inside piece is tight in the band it is
 * still the pocket that is cut wider, since the band gives way outward.
 *
 * With a trial asked for (`Inlay.test`) the stage that fixes the board down is led by a trial in
 * scrap, its titles led by "Test Inlay": the test pocket is built (the scrap fixed and scanned,
 * the file of test pockets placed on it, and the pockets cut as the board's are with the small
 * bit, but half as deep, `testDepth`: the trial is for the fit round the wall), and then the
 * pieces are tried in it. That second stage carries the cut that widens a tight pocket and the
 * Origin's screen for it: an "Inside" cut at a small negative offset, found a step at a time.
 * The offset it finds is then cut in the board before any piece is tried there, which the stage
 * that inserts the inlay says first. Nothing else changes.
 */
export function inlayStages(prev: Stage, inlay: Inlay, setup: OriginUse, names: Names, board: string, withGroove?: GroovePath): Stage[] {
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
  const drawn = (which: Placed[], filled: boolean) => ({ shapes: (filled ? piecesOf(which) : which).map((s) => ({ d: s.d, wood: s.wood })), filled });
  /** The outlines that have a line of another wood round them, and so two pieces to a pocket. */
  const lined = cuttable.filter((s) => s.outline);
  const bandWide = lined.length ? Math.min(...lined.map((s) => s.outline!.width)) : 0;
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
  /** A sheet's pieces as the view draws them on that wood: each outline where its file has it, and the width of the bit that cuts round it. */
  const cutting = (s: Sheet): NonNullable<Stage['besideCuts']> => [{ outlines: s.pieces.map((p) => p.d), kerf: setup.detailBit }];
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
  /** What a wood's step says when some of its pieces are bands, the lines round other pieces: what they are, and how to get them off whole. */
  const bandsSaid = (n: number, lining: number, fillings: number) => (n ? ` ${n === 1 ? 'One of them is a band' : `${n} of them are bands`}, the line round another piece${lining ? ' or inside an opening of it' : ''}: a strip ${inches(bandWide)} wide with an opening in it${lining ? '' : ' the shape of the piece it goes round'}. The file draws ${n === 1 ? 'the band with its opening' : 'each band with its opening'}, and an "Outside" cut of it goes round the outside of the band and round the inside of its opening, so the one cut makes both edges.` : '')
    + (fillings ? ` ${fillings === 1 ? 'One of them fills' : `${fillings} of them fill`} an opening of another piece whole: the opening has no room for a line with the board's wood left inside it, so it is all this wood.` : '');
  const BAND_CHECK = 'Before anything is cut, look at the cut line on the screen at the opening of each band: it should lie inside the opening, in the wood that comes out, and not on the band. If it lies on the band, stop: the band would be cut away.';
  const BAND_LIFT = 'Lift a band last and a little at a time, working the blade right round under it before any of it comes up: it is weakest where the grain runs across it. A band that breaks is not spoiled. Keep its parts: they go into the pocket end to end, and the break closes.';
  // "Pass Depth" in Pilot Mode: the width of the bit, or the shop's own figure for BenchPilot where it has typed one that is less. Not the one it cuts by hand at.
  const most = pilotPass(setup), over = (setup.pilot.pass ?? 0) > most + 1e-9 ? setup.pilot.pass! : 0;
  for (const s of sheets) {
    const n = s.pieces.filter((p) => kinds.get(p.shape.key) !== 'never').length;
    const pulls = setup.detailFlute === 'up' ? ' An up-spiral bit pulls upward on a piece as it comes free: press the wood hard onto its tape before you start.' : '';
    const bands = s.pieces.filter((p) => p.shape.part === 'band').length;
    // Of those, the ones that line an opening, and the pieces that fill an opening whole.
    const lining = s.pieces.filter((p) => p.shape.part === 'band' && /~outline-\d+$/.test(p.shape.key)).length;
    const fillings = s.pieces.filter((p) => p.shape.part === 'filling').length;
    const bandNote = bandsSaid(bands, lining, fillings);
    if (plan) {
      // Two runs, not Pilot Mode's own roughing: that goes to full depth before its finishing pass, and would cut through the skin.
      const file = pilotName(piecesName(board, called(s.wood)));
      const said = verdict(plan.pieces.find((p) => p.wood === s.wood)!.reach);
      const roughs = screenPasses(downs[downs.length - 1], most, setup), cleans = screenPasses(through, most, setup);
      out.push(stage(`Inlay: rout the ${names(s.wood)} pieces with BenchPilot`,
        `Cut ${n === 1 ? `the ${names(s.wood)} piece` : `the ${n} ${names(s.wood)} pieces`} out of the ${names(s.wood)} milled for ${n === 1 ? 'it' : 'them'}, with BenchPilot and the ${detail} bit, in two runs: a rough run just outside each line that stops short of the bottom of the wood, then a clean run on the line that goes through it.`
        + bandNote + pilotDust(setup.detailFlute, 'the cut', 2) + pulls + said.said,
        [
          ...held(names(s.wood)),
          `Tap "Import", then "My Files", and choose "${file}". Move the Origin until every outline on the screen lies on the wood, then press the green button to place it.`,
          ...fitBit(setup.detailBit, setup.speed, setup.detailFlute),
          ...dock(setup),
          pilotSettings(most, setup, over),
          pilotFeed(setup, { bit: setup.detailBit, deep: through / cleans, kind: 'full', woods: [s.wood] }),
          `Rough run: push the Origin by hand over each outline in turn and check that the cut type on the left of the screen reads "Outside", as the file marks it. Set "Offset" to ${typed(setup.rough)} and "Depth" to ${short}, which stops just short of the bottom of the wood: the skin left holds every piece, and its thin parts, until the clean run. This file carries no depth of its own, so the depth on the screen is the depth cut.`,
          ...(bands ? [BAND_CHECK] : []),
          PILOT_TRAVEL,
          ...pilotRun(roughs, most),
          `Clean run: set "Offset" to 0 and "Depth" to ${typed(through).replace('+', '')}, which is ${typed(INLAY_THROUGH).replace('+', '')} more than the wood is thick. This is the run that frees the pieces. Its first passes only shave what the rough run left.`,
          ...pilotRun(cleans, most),
          ...pilotStopped('If the wood has moved at all, the cuts already made no longer lie where the file has them: start again with fresh wood.'),
          UNDOCK,
          LIFT,
          ...(bands ? [BAND_LIFT] : []),
          KEEP,
        ], {
          beside: beside([s]),
          besideCuts: cutting(s),
          screens: [
            { name: 'Rough run', type: 'Outside', offset: typed(setup.rough), depth: short, bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: pilotScreen(file, 'Every outline', roughs, most, 'screen', setup, { bit: setup.detailBit, deep: through / cleans, kind: 'full', woods: [s.wood] }) },
            { name: 'Clean run', type: 'Outside', offset: '0', depth: typed(through).replace('+', ''), bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: pilotScreen(file, 'Every outline', cleans, most, 'screen', setup, { bit: setup.detailBit, deep: through / cleans, kind: 'full', woods: [s.wood] }) },
          ],
          ...(said.warning ? { warning: said.warning } : {}),
        }));
      continue;
    }
    out.push(stage(`Inlay: rout the ${names(s.wood)} pieces`,
      `Cut ${n === 1 ? `the ${names(s.wood)} piece` : `the ${n} ${names(s.wood)} pieces`} out of the ${names(s.wood)} milled for ${n === 1 ? 'it' : 'them'}, with the Origin and the ${detail} bit: a rough cut just outside each line, then a clean cut on it.`
      + bandNote + dust(setup.detailFlute, 'the cut') + pulls,
      [
        ...held(names(s.wood)),
        `Tap "Import", then "My Files", and choose "${piecesName(board, called(s.wood))}". Move the Origin until every outline on the screen lies on the wood, then press the green button to place it.`,
        ...fitBit(setup.detailBit, setup.speed, setup.detailFlute),
        'Tap each outline and check its cut type reads "Outside": the file marks them so.',
        ...(bands ? [BAND_CHECK] : []),
        ...downs.map((d, i) => `Rough cut, pass ${i + 1} of ${downs.length}: set "Offset" to ${typed(setup.rough)} and "Depth" to ${i === downs.length - 1 ? short : depthOf(d)}${i === downs.length - 1 ? ', which stops just short of the bottom of the wood: the skin left holds every piece, and its thin parts, until the clean cut' : ''}. ${CUT} Do every outline.`),
        `Clean cut: set "Offset" to 0 and "Depth" to ${typed(through).replace('+', '')}, which is ${typed(INLAY_THROUGH).replace('+', '')} more than the wood is thick. This is the cut that frees the pieces. ${CUT} Do every outline. Holding the green button down lets the Origin steer itself round a tight curve.`,
        `Switch the spindle off. ${LIFT}`,
        ...(bands ? [BAND_LIFT] : []),
        KEEP,
      ], {
        beside: beside([s]),
        besideCuts: cutting(s),
        screens: [
          ...downs.map((d, i) => ({ name: `Rough cut, pass ${i + 1} of ${downs.length}`, type: 'Outside' as const, offset: typed(setup.rough), depth: i === downs.length - 1 ? short : depthOf(d), bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute) })),
          { name: 'Clean cut', type: 'Outside', offset: '0', depth: typed(through).replace('+', ''), bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute) },
        ],
      }));
  }

  // ---- the board
  // Turned end for end, the board lies with edge A toward the person and end B on their left.
  const near = inlay.turned ? 'A' : 'B', left = inlay.turned ? 'B' : 'A';
  // From the scan until the pieces are in, the board stays where it lies at the Origin: each picture is drawn that way round, its edges named.
  const lies: Partial<Stage> = { lies: inlay.turned ? 'turned' : 'drawn' };
  // Scanned already for a juice groove cut with the Origin in its other face, the board is not scanned again on a Workstation.
  // A groove cut in this attaching (`withGroove`) is no earlier scan: the board is scanned here, for both.
  const again = withGroove ? '' : scannedFor(prev, setup, !!setup.groove);
  // Every touch is clear of a rounded corner, whatever the board is attached for: a groove cut in this attaching has no grid of its own to say so.
  const at = attachBoard(setup, size, near, left, gridFrom(near, left, shapedEdges(prev), !!prev.finishing?.applied.corners.on), again);
  // Where BenchPilot's bit goes in everything cut while the board is attached, for putting the board under it: the pockets, and a groove cut with BenchPilot too.
  const groovePilot = withGroove && pilots(setup, 'groove') ? groovePlan(withGroove, size, setup, !!inlay.turned) : undefined;
  const reached = plan && groovePilot
    ? { ...groovePilot, span: { x0: Math.min(plan.pockets.span.x0, groovePilot.span.x0), x1: Math.max(plan.pockets.span.x1, groovePilot.span.x1), y0: Math.min(plan.pockets.span.y0, groovePilot.span.y0), y1: Math.max(plan.pockets.span.y1, groovePilot.span.y1) } }
    : plan?.pockets ?? groovePilot;
  const test = testPockets(inlay, size, setup.detailBit);
  // The trial cut is offered, not ordered: it is the next steps done on scrap, with the file that has the pockets alone.
  // The files BenchPilot cuts from are its own: the ones cut by hand keep their names and their contents.
  const pocketsFile = plan ? pilotName(pocketsName(board)) : pocketsName(board);
  const trial = test && !inlay.test ? ` The fit can be tried in scrap before this: "${plan ? pilotName(testName(board)) : testName(board)}" is the same pockets alone, half as deep, on a piece of scrap at least ${inches(test.length)} long and ${inches(test.width)} wide. Its blue outline is that piece, not the board, and the pockets are 1″ in from its corner.`
    + (plan?.test?.rating === 'out' ? ' BenchPilot cannot reach the whole of it either.' : '') : '';
  // The steps of a trial in scrap go in here, before the board is fixed down: they are written further on, with the cuts they share with the board's.
  const beforeScan = out.length;
  /** How far an outline is from the grid's zero, along the board and across it: from end A and edge B, or from end B and edge A with the board turned. */
  const fromZero = (s: Placed): [number, number] => (inlay.turned ? [size[0] - s.box.x - s.box.width, s.box.y] : [s.box.x, size[1] - s.box.y - s.box.height]);
  const first = [...cuttable].sort((a, b) => (fromZero(a)[0] + fromZero(a)[1]) - (fromZero(b)[0] + fromZero(b)[1]))[0];
  // A cut BenchPilot cannot reach where the board lies is said where the board is put down, while it can still be put somewhere else.
  const unreached = [plan ? verdict(plan.pockets.reach).warning : undefined, groovePilot ? verdict(groovePilot.reach).warning : undefined].filter(Boolean).join(' ');
  // The board is attached in a step of its own, as the owner asked: fixed down, scanned and its grid set, once for the face, whatever is then cut
  // in it. Its picture is the board as it lies, with nothing cut. Placing the file cuts nothing and is no step of its own: it leads the first
  // step that cuts the pockets, whose one picture is the board as that cut leaves it.
  out.push({
    ...stage('', `${at.summary}${inlay.turned ? ' The board is turned end for end for this. The inlay ends up where the design has it all the same.' : ''}${reached ? ` ${again ? UNDOCKED_AGAIN : UNDOCKED}` : ''}`
      + ` From here until every piece fits, the board and ${setup.workstation ? 'the Shelf' : 'its tape'} must not move.`
      + (withGroove ? ' The board is attached once for everything cut in this face: the juice groove is cut first, then the pockets, and the board comes off only when the pieces fit.' : '')
      + trial,
    [...(reached ? [pilotPlace(reached, setup)] : []), ...at.actions], { ...lies, ...(unreached ? { warning: unreached } : {}) }),
    title: at.title,
  });
  const lead = {
    summary: `Put "${pocketsFile}" on the grid. It is the whole top of the board${inlay.turned ? ', drawn turned end for end as the board lies' : ''}, so with its corner on the grid's zero every pocket is where the design has it.${plan ? ` ${UNDOCKED_FILE}` : ''}`,
    actions: placeFile(pocketsFile, first ? `, and the pocket nearest the grid's zero should start ${ruled(fromZero(first)[0])} from end ${left} and ${ruled(fromZero(first)[1])} from edge ${near}: measure it on the board` : ''),
  };
  let led = false;
  /** A step that cuts the pockets, led by the placing of their file if it is the first that does: the others follow it with the board as it lies. */
  const fromFile = (cut: Stage): Stage => {
    if (led) return cut;
    led = true;
    return { ...cut, summary: `${lead.summary} ${cut.summary}`, actions: [...lead.actions, ...(cut.actions ?? [])] };
  };
  // What is in the workspace with the pockets when they are run in the board, and is no part of that run (`LeftIn`). Cut in the same
  // attaching as a juice groove BenchPilot cut, the groove's line is still selected from the run that cut it: the owner's own pocket run
  // began to cut it, with the small bit. A groove cut by hand in that attaching has its line, or the rectangle it was cut inside, on the
  // screen, and was in no run, so it is only said that it may be selected. In the board's other face, it is what was drawn for the cut
  // made there (`again`). Taking it out is an action of its own before the start, and the step says so at its head.
  const others: LeftIn | undefined = withGroove
    ? (pilots(setup, 'groove') ? {
      out: 'the juice groove',
      there: 'The groove\'s line is still on the Origin\'s screen from the cut before, and it is still selected',
      round: 'round the groove',
      rest: 'no path along the groove',
      head: ' The juice groove\'s line is still on the screen and still selected: it is taken out of this run before the cut starts, which the step says how to do.',
      alone: 'the juice groove\'s line',
    } : {
      out: 'the juice groove',
      there: 'What was drawn for the juice groove is still on the Origin\'s screen, and Pilot Mode may have it selected',
      round: 'round it',
      rest: 'no other path',
      head: ' What was drawn for the juice groove is still on the screen: it is taken out of this run before the cut starts, which the step says how to do.',
      alone: 'what was drawn for the juice groove',
    })
    : again ? leftFromOtherFace(again) : undefined;
  const notGroove = others ? [leaveOut(others, cuttable.length === 1 ? 'the pocket\'s outline' : 'each pocket\'s outline in turn', cuttable.length === 1 ? 'the pocket' : 'the pockets')] : [];
  /** What fitting the pieces is, by hand or with BenchPilot. */
  const FIT = 'Try every piece in its pocket, dry, and cut wider any pocket that is too tight. A piece should start all the way round under light pressure from a finger, binding nowhere, and is not pushed home until there is glue under it. A piece that has to be forced breaks at its thin parts.';
  /** How the two pieces of an outlined one are tried, and what is cut when they are tight: said after the pieces are tried. */
  /** How many of those have their openings lined or filled as well: more pieces to the pocket. */
  const linedInside = lined.filter((s) => s.outline!.inner.length).length;
  const BANDS_FIT = lined.length ? [`${lined.length === 1 ? 'One pocket takes' : `${lined.length} pockets take`} ${linedInside ? 'more than one piece: a band, the piece inside it, and what goes into the openings of the piece' : 'two pieces, a band and the piece inside it'}. Try them together: the band first, laid in against the wall of the pocket, and then its piece inside the band. Both should start under light pressure from a finger. If the band starts and its piece will not start inside it, it is still the pocket that is cut wider, and not the band: the band is thin, and gives way outward into the room the wider pocket makes.`,
    ...(linedInside ? ['Then try what goes into each opening of the piece: a band that lines an opening goes against the wall of the opening, round the wood of the board left standing in the pocket there, and a piece that fills an opening whole goes straight in.'] : [])] : [];
  const tryPieces = `Clean the dust out of the pockets. Try each piece in its own pocket, turned the way its grain runs along the board${inlay.turned ? ', which is half a turn from the way it lay when it was cut, as the board is turned' : ''}, pushing it in only far enough to see that it starts.`;
  // Outlines fitted to the bit have no corner the bit could not cut: only ones cut as drawn need a file or a chisel.
  const squared = rounds(inlay) ? [] : [`Where an outline has a sharp corner, the bit has left the pocket's corner rounded to its own ${inches(setup.detailBit / 2)} radius, or left that much on the piece: ease the corner of the piece with a file, or pare the pocket square with a chisel.`];
  /**
   * Where pockets are cut: in the board, or first in a piece of scrap for a trial (`Inlay.test`).
   * The cut is written once for both. `name` leads the step's title, `file` is the file the paths
   * come from, `depth` is how deep they are cut, which in scrap is half the board's (`testDepth`),
   * `left` is what is left as it lies when the cut is made, `moved` says what work that has moved
   * costs, and `more` is what else the step carries.
   */
  type Where = { scrap: boolean; name: string; file: string; depth: number; left: string; moved: string; more: Partial<Stage> };
  /** What a step's title calls the pockets it cuts: the board's steps say "the pockets" whatever their number, and a trial of one pocket says "the pocket". */
  const titled = (w: Where) => (w.scrap && cuttable.length === 1 ? 'pocket' : 'pockets');
  const inBoard: Where = { scrap: false, name: 'Inlay', file: pocketsFile, depth: inlay.depth, left: `the board${setup.workstation ? ' and the Shelf' : ', its clamps and its tape'}`, moved: boardMoved(setup), more: lies };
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
    // The depth is the file's, and the file of a trial is half as deep as the board's: the passes are counted from it.
    const runs = filePasses(w.depth, most, setup), shows = fileDepth(w.depth);
    return stage(`${w.name}: cut the ${titled(w)} with BenchPilot`,
      `Cut ${cuttable.length === 1 ? 'the pocket' : `the ${cuttable.length} pockets`}${w.scrap ? ' in the scrap' : ''} with BenchPilot and the ${detail} bit alone, ${shows} deep. In Pilot Mode a "Pocket" cut is cleared right to its line and finished round its wall, so no larger bit clears first and no cut round the wall follows.`
      + (binds ? ` The bit cannot follow the outlines as they are drawn in ${count(binds, 'place')}, marked on the inlay's plan: wood is left there, and it is eased by hand when the pieces are fitted.` : '')
      + (w.scrap ? '' : others?.head ?? '')
      + pilotDust(setup.detailFlute, 'the pocket', 1) + said.said,
      [
        ...fitBit(setup.detailBit, setup.speed, setup.detailFlute),
        ...dock(setup),
        pilotSettings(most, setup, over),
        pilotFeed(setup, { bit: setup.detailBit, deep: w.depth / runs, kind: 'full', woods: woodsOf(prev) }, w.scrap),
        `Pocket run: push the Origin by hand over each ${others && !w.scrap ? `pocket's outline in turn, leaving ${others.alone} alone,` : 'outline in turn'} and check that the cut type on the left of the screen reads "Pocket", as the file marks it. Set any that reads otherwise to "Pocket". Set "Offset" to 0. "Depth" should read ${shows}: that is the depth in the file, and Pilot Mode cuts to it in place of the Origin's own depth. Leave it as it reads.`,
        PILOT_TRAVEL,
        ...pilotRun(runs, most, ` Look hardest at the narrow parts, a tail or a leg: red there means the bit cannot clear that pocket as it is set.`, w.scrap ? [] : notGroove),
        ...pilotStopped(w.moved),
        'Vacuum out the pockets and look at the floor of each before anything else is cut, hardest at the narrow parts: it should be flat and clean right to the wall, with no wood left standing.',
        'Where wood is left standing after a run that went to its end, the bit cannot get into that place, and the same cut would leave the same wood: pare it out with a narrow chisel, or fit a smaller bit as this one was fitted and make the run again.',
        `Leave ${w.left} exactly as they are, and the Origin docked.`,
      ], { ...w.more, screens: [{ name: 'Pocket run', type: 'Pocket', offset: '0', depth: shows, bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: pilotScreen(w.file, others && !w.scrap ? `Every pocket's outline, and not ${others.alone}` : 'Every outline', runs, most, 'file', setup, { bit: setup.detailBit, deep: w.depth / runs, kind: 'full', woods: woodsOf(prev) }) }], ...(said.warning ? { warning: said.warning } : {}) });
  };
  /**
   * The passes of a cut made by hand with the small bit to a depth: each as deep as that bit is
   * wide, or the shop's own figure where that is less (`deep`), and the same for the cut round the
   * wall (`walls`), which a bit that lifts the fibres begins with a shallow one, unless the pocket
   * is no deeper than that.
   */
  const handPasses = (depth: number) => {
    const deep = passes(depth, passFor(setup.pass, setup.detailBit));
    return { deep, walls: lifts(setup.detailFlute) && deep[0] > SCORE + 1e-9 ? [SCORE, ...deep] : deep };
  };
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
    const { deep, walls } = handPasses(w.depth);
    return stage(bigger ? `${w.name}: rout the small pockets and every wall` : `${w.name}: rout the ${titled(w)}`,
      `Cut ${bigger ? (clearing ? 'the rest of the pockets, and the wall of every one,' : 'the wall of every pocket, and with it what a larger bit could not reach,') : cuttable.length === 1 ? 'the pocket' : `the ${cuttable.length} pockets`}${w.scrap ? ' in the scrap' : ''} with the ${detail} bit, ${depthOf(w.depth)} deep.`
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
        `Tap every outline and set its cut type to "Inside". Set "Offset" to 0.${withGroove && !w.scrap ? ' The juice groove\'s line is on the screen as well and is no pocket: leave it as it is.' : ''}`,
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
  /** A fit run with BenchPilot, said the same for the board and for a trial in scrap: `shows` is the depth the file of the one or the other sets. */
  const fitRunAt = (shows: string) => `Fit run, for a piece that will not start: push the Origin by hand over that piece's outline, set its cut type, on the left of the screen, to "Inside", set "Offset" to ${fitAt(1)}, and leave "Depth" at ${shows}, which the file sets. A negative offset moves an "Inside" cut outward from the outline, and so makes the pocket bigger.`;
  const fitRun = fitRunAt(reads);
  // Which cut type a fit is, said where the offset is first found: at the bench the owner had to ask.
  const NOT_ON_LINE = 'The cut type for a fit is "Inside", and neither "On-line" nor "Outside". "On-line" puts the middle of the bit on the outline, which cuts half the bit\'s width past it and spoils the pocket. "Outside" is the cut round a piece. Before the cut is made, the cut line on the screen should lie just outside the outline: if it lies inside it, the offset has the wrong sign.';
  const FIT_BY_HAND = 'With the spindle off, push the Origin by hand right round that outline while you watch the screen: a fit run takes the bit further out than any cut before it, by its offset, and the bit must still get to every part of the cut line. Do this before every fit run at an offset bigger than the last.';
  const CHOOSE_ONE = 'Choose that outline alone: press the green button on the right handle for "Preview Cuts", tap "Edit Selection", then "Deselect All". With the Origin still over the outline, press the green button on the right handle to select it, and tap "Confirm Selection". The preview should show the cut line just outside that outline, and no path in red.';
  const fitAgain = `Try the piece. If it is still tight, make the fit run again at ${fitAt(2)}, then ${fitAt(3)}, and so on by the same small step. Each figure is the whole offset from the outline as drawn and takes the place of the last one: an allowance already cut is not added again.`;
  /** The same by hand: the wall cut again to `depth`, a small step wider each time. `named`, it begins with the name of the Origin's screen its step shows for it, "Fit cut". */
  const fitHandAt = (depth: number, named = false) => `${named ? 'Fit cut: for a piece that will not start, tap' : 'For a piece that will not start: tap'} its outline, leave the cut type at "Inside" and the "Depth" at ${depthOf(depth)}, set "Offset" to ${fitAt(1)}, and cut round the wall again. Try the piece. If it is still tight, go to ${fitAt(2)}, then ${fitAt(3)}, and so on by the same small step. A negative offset moves an "Inside" cut outward from the outline, and so makes the pocket bigger.`;
  const fitByHand = fitHandAt(inlay.depth);

  // ---- the trial in scrap, when the design asks for one: the same pockets, cut the same way, before the board is fixed down
  if (inlay.test && test) {
    const testFile = plan ? pilotName(testName(board)) : testName(board);
    // The scrap lies beside the board in both steps of the trial, at the least size the first of them asks for and in the board's own wood:
    // with its pockets where the file has them, as the first step leaves it, and then with the pieces tried in them.
    // Half as deep as the board's pocket, the trial wants less wood under it: a quarter of an inch below its floor, to the eighth above.
    const half = testDepth(inlay);
    const thick = Math.ceil((half + 0.25) * 8 - 1e-6) / 8;
    const scrap: Partial<Stage> = { beside: [{ pieces: [box([0, 0, 0], [test.length, thick, test.width], mostWood(prev), [1, 0, 0], 0.5)] }] };
    const pocketed: Partial<Stage> = { ...scrap, besideCuts: [{ outlines: test.shapes.map((s) => s.d) }] };
    // Tried, each piece stands in its pocket, half way in: started, and not pushed home.
    const tried: Partial<Stage> = { ...scrap, besideCuts: [{ outlines: piecesOf(test.shapes).map((s) => s.d), woods: piecesOf(test.shapes).map((s) => s.wood), stands: inlay.stock - half / 2 }] };
    const inScrap: Where = {
      scrap: true, name: TEST_INLAY, file: testFile, depth: half, left: `the scrap${setup.workstation ? ' and the Shelf' : ', its clamps and its tape'}`,
      moved: 'If the scrap has moved at all, the cuts already made no longer lie where the file has them: start again on a fresh piece of scrap.', more: pocketed,
    };
    // What the pockets measure from the outside of one to the outside of another, along the scrap and across it.
    const spanX = Math.max(...test.shapes.map((s) => s.box.x + s.box.width)) - Math.min(...test.shapes.map((s) => s.box.x));
    const spanY = Math.max(...test.shapes.map((s) => s.box.y + s.box.height)) - Math.min(...test.shapes.map((s) => s.box.y));
    const one = test.shapes.length === 1;
    const pockets = one ? 'pocket' : 'pockets';
    const off = setup.workstation ? 'take the scrap off the Workstation' : 'peel off the ShaperTape and unclamp the scrap';
    // The trial is two steps and not one to an operation, as its owner asked: the test pocket is built, which is the scrap fixed and scanned,
    // the file placed and the cut made as the board's is, and then the pieces are tried in it. The first has one picture, of the scrap as it leaves it.
    const cut = plan
      ? pilotPockets(inScrap, plan.test ?? plan.pockets.reach)
      : handPockets(inScrap, 0, [], cuttable.filter((s) => kinds.get(s.key) === 'small' || kinds.get(s.key) === 'large'));
    // Trying the pieces is where the offset is found, so the cut that finds it is set out in that step and not left to a hint, with the Origin's
    // screen as it should read: the owner, at the bench with a piece that would not start, had no instruction for it and no picture. It is the
    // board's own fit, by hand or with BenchPilot, made to the trial's depth from the trial's file.
    const trialRuns = filePasses(half, most, setup), trialShows = fileDepth(half);
    const fit: { actions: string[]; screens: OriginScreen[] } = plan ? {
      actions: [fitRunAt(trialShows), NOT_ON_LINE, pilotFeed(setup, { bit: setup.detailBit, deep: half / trialRuns, kind: 'wall', woods: woodsOf(prev) }, true), PILOT_FEED_SAME, FIT_BY_HAND, PILOT_SECURE, CHOOSE_ONE, pilotCount(trialRuns, most), PILOT_START, ...pilotStopped(inScrap.moved), fitAgain],
      screens: [{ name: 'Fit run', type: 'Inside', offset: fitAt(1), depth: trialShows, bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: pilotScreen(testFile, 'One outline: the tight piece\'s', trialRuns, most, 'file', setup, { bit: setup.detailBit, deep: half / trialRuns, kind: 'wall', woods: woodsOf(prev) }) }],
    } : {
      actions: [fitHandAt(half, true), NOT_ON_LINE, `Each fit cut is made as the wall was: ${CUT[0].toLowerCase()}${CUT.slice(1)} Then switch the spindle off before the piece is tried.`],
      screens: [{ name: 'Fit cut', type: 'Inside', offset: fitAt(1), depth: depthOf(half), bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute) }],
    };
    const tests: Stage[] = [
      {
        ...cut,
        title: `${TEST_INLAY}: build the test ${pockets}`,
        summary: `Before the board is touched, the ${pockets} ${one ? 'is' : 'are'} cut in a piece of scrap. The trial is there to find the "Offset" at which the pieces really fit: the ${pockets} ${one ? 'is' : 'are'} cut at 0, the size of the pieces themselves, and then wider a little at a time until a piece just starts. That figure changes with the bit, the wood and the shape, and it is the one the board's pockets are cut to. A pocket that comes out wrong in scrap costs an offcut. The same pocket in the board has to be repaired. `
        + `Take a flat piece of scrap at least ${inches(test.length)} long, ${inches(test.width)} wide and ${inches(thick)} thick, of the board's own wood if there is some, since the fit changes with the wood. Fix it down and show it to the Origin.${plan ? ' The Origin is not docked in BenchPilot yet: the scan and the placing of the file are done by hand.' : ''} `
          + `Put "${testFile}" on the scrap. It is the same ${pockets} alone, half as deep as the board's: the trial is for the fit round the wall and not for the depth, and a piece started in a shallow pocket lifts out again. Its blue outline is the piece of scrap, not the board, and the ${one ? 'pocket is' : 'pockets are'} 1″ in from its corner. ${cut.summary}`,
        actions: [...(plan ? [`Before the scrap is fixed down, put it under the middle of BenchPilot's travel: the ${pockets} ${one ? 'takes' : 'take'} a patch of the scrap about ${inches(spanX + 2 * setup.detailBit)} by ${inches(spanY + 2 * setup.detailBit)}, 1″ in from its corner, and BenchPilot has to carry the bit over all of it. A scrap fixed out of reach is fixed, scanned and placed over again.`] : []), ...(setup.workstation ? [
          'Fix the scrap to the Shelf of the Workstation, its length running left to right: thin double-sided tape under it, or clamps kept clear of where the Origin will run.',
          ...levelAndScan('scrap', 'across the face of the scrap, clear of the cuts', kitShelf(setup)),
        ] : [
          'Lay the scrap on the bench, its length running left to right, and clamp it so that it cannot move. Keep the clamps clear of where the Origin will run.',
          ...tapeAndScan('across the face of the scrap, over where the cuts go as well, and on scraps of the same thickness set against the side away from you, for the tape to reach past it'),
        ]),
        `Tap "Import", then "My Files", and choose "${testFile}". Move the Origin until the blue outline on the screen lies on the scrap, with ${one ? 'the pocket' : 'every pocket'} on wood, then press the green button to place it.`,
        ...(cut.actions ?? [])],
      },
      // The trial ends when the pieces fit: they are tried, and a pocket that is too tight is cut wider in this step, which says what to set and shows
      // the Origin's screen set so. What experience adds to that is in the hints beside it (`hintsFor`).
      stage(`${TEST_INLAY}: verify the inlay fits`,
        `Try ${one ? 'the piece in the pocket' : 'every piece in the pocket'} cut for it in the scrap. The ${pockets} ${one ? 'is' : 'are'} cut at "Offset" 0, the size of the pieces themselves, so a piece may well not go in yet: that is as it should be. `
        + `A pocket that is too tight is cut wider by ${fitAt(1).slice(1)} at a time until its piece just starts, and the "Offset" it starts at is the one the board's pockets are cut to. Go by the small steps: a pocket cut too wide cannot be made tighter. The cut that widens it is an "Inside" cut at a small negative "Offset", set out below with the Origin's screen as it should read. The ${pockets} ${one ? 'is' : 'are'} half as deep as the board's, which is enough to show the fit: the depth is not tried here.`,
        [
          `Vacuum the dust out of the ${pockets}.`,
          'Try each piece in its own pocket, dry, pushing it in only far enough to see that it starts. A piece that fits starts all the way round under light pressure from a finger, binding nowhere. Do not push it home: a piece pressed into a dry pocket may not come out whole.',
          ...BANDS_FIT,
          // Before any wall is cut wider: a sharp corner that the bit left round holds a piece out at every offset, and cutting wider for it leaves a gap all round.
          ...squared.map((s) => `${s} Do that before any wall is cut wider: a corner that holds a piece out is not a tight fit.`),
          `If ${one ? 'the piece starts' : 'every piece starts'} in the ${pockets} as first cut, the "Offset" that fits is 0, and no wall is cut wider.`,
          ...fit.actions,
          `Write down the "Offset" at which ${one ? 'the piece starts' : 'every piece starts'}, or 0 if ${one ? 'it' : 'they'} started as first cut. It is the "Offset" the pockets in the board are fitted from.${plan ? ' Write down the feed the fit run was made at with it: the board\'s walls are cut to that "Offset" at the same feed.' : ''}`,
          `${plan ? `${UNDOCK} Then` : 'Switch the spindle off, and'} ${off}. Keep the scrap: its pockets show how the fit was found.`,
        ], { ...tried, screens: fit.screens }),
    ];
    out.splice(beforeScan, 0, ...tests);
  }

  // How the pieces are tried and a tight pocket cut wider, which is the first half of the step that puts them in: by hand, or with BenchPilot.
  let fitting: { summary: string; actions: string[]; more: Partial<Stage> };
  if (plan) {
    /** What Pilot Mode is set to for a run of the pockets file over `paths`: its depth is the file's. */
    const set = (paths: string): NonNullable<OriginScreen['pilot']> =>
      pilotScreen(pocketsFile, paths, pilotN, most, 'file', setup, inlay.test ? 'trial' : { bit: setup.detailBit, deep: inlay.depth / pilotN, kind: 'wall', woods: woodsOf(prev) });
    out.push(fromFile(pilotPockets(inBoard, plan.pockets.reach)));
    // A fit run takes the bit further out than the pocket run did, by its offset. Inside measured limits the step says how far an offset can go,
    // when that is near enough to matter: within ten fit steps, or 1/16″. With nothing measured the way is tried by hand before each wider run,
    // which is all there is to go by.
    const { widen, tight } = plan.pockets.reach;
    const fitReach = widen === undefined || !tight
      ? [FIT_BY_HAND]
      : widen < Math.max(0.0625, 10 * setup.fitStep)
        ? [`Where the board lies, the limits measured on this BenchPilot leave room for an offset as far as −${widen} inch and no further: the least room is on ${SIDE_WORDS[tight.side]}. Set no offset beyond that.`]
        : [];
    fitting = {
      summary: `${FIT} With BenchPilot a wall is cut wider one outline at a time.`,
      actions: [
        `${inlay.test ? 'Cut every wall to the "Offset" the test pocket found, before any piece is tried, at the feed the fit run in the test pocket was made at. If that "Offset" was 0, the walls are there already and this run is not made.' : 'If you cut a test pocket and found the offset that fits, cut every wall to it before any piece is tried.'} That is the fit run set out below, made with "Offset" at that figure and with every outline in place of one: push the Origin over each outline in turn to set its cut type to "Inside", and ${others ? `select every pocket's outline, and not ${others.alone},` : 'tap "Select All"'} where the run below chooses one outline.`,
        tryPieces,
        ...BANDS_FIT,
        fitRun,
        // After a trial the feed is the trial's and no figure is given afresh: a second figure would be one to choose between.
        inlay.test ? PILOT_FEED_AS_TRIAL : pilotFeed(setup, { bit: setup.detailBit, deep: inlay.depth / pilotN, kind: 'wall', woods: woodsOf(prev) }),
        ...fitReach,
        PILOT_SECURE,
        CHOOSE_ONE,
        pilotCount(pilotN, most),
        PILOT_START,
        ...pilotStopped(boardMoved(setup)),
        `${fitAgain} After an offset found in a test pocket, go on from that figure by the same step, not from zero: after ${fitAt(3)} the next is ${fitAt(4)}, and then ${fitAt(5)}.`,
        ...squared,
        `When every piece starts in its pocket, ${undock}. Then ${setup.workstation ? 'take the board off the Workstation' : 'peel off the ShaperTape and unclamp the board'}.`,
      ],
      more: { ...lies, screens: [{ name: 'Fit run', type: 'Inside', offset: fitAt(1), depth: reads, bit: across(setup.detailBit), kind: bitKind(setup.detailBit, setup.detailFlute), pilot: set('One outline: the tight piece\'s') }] },
    };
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
      out.push(fromFile(stage(clearBits.length > 1 ? `Inlay: clear the large pockets with the ${inches(bit)} bit` : 'Inlay: clear the large pockets',
        `Empty the middle of ${mine.length === 1 ? 'the large pocket' : `the ${mine.length} large pockets`}${clearBits.length > 1 ? ' this bit suits' : ''} with the ${bitName(bit, flute)} bit, ${depthOf(inlay.depth)} deep. `
        + (least < 99 ? `This clears ${mine.length === 1 ? `about ${least}% of it` : `${least}% or more of each`}: the Origin keeps the bit back from the wall all the way round, and out of any part narrower than the bit. ` : '')
        + `What is left is for the ${inches(setup.detailBit)} bit, in the next step.` + dust(flute, 'the pocket'),
        [
          ...fitBit(bit, setup.speed, flute),
          `Tap ${mine.length === 1 ? 'the large outline' : `each of the ${mine.length} large outlines`} shown in this step's picture, and set its cut type to "Pocket". Set "Offset" to 0.`,
          APART,
          ...deep.map((d, i) => `Pass ${i + 1} of ${deep.length}: set "Depth" to ${depthOf(d)}. Switch the spindle on, put the Origin over the pocket, press the green button to plunge, and move the bit back and forth until the whole pocket shows as cut. The Origin will not let the bit cross the line. Press the orange button on the left handle to lift the bit.`),
          'Switch the spindle off.',
        ], { ...lies, screens: deep.map((d, i) => ({ name: `Pass ${i + 1} of ${deep.length}`, type: 'Pocket', offset: '0', depth: depthOf(d), bit: across(bit), kind: bitKind(bit, flute) })) })));
    }
    out.push(fromFile(handPockets(inBoard, large.length, small.filter((s) => kinds.get(s.key) === 'large'), small.filter((s) => kinds.get(s.key) !== 'large'))));
    fitting = {
      summary: FIT,
      // After a trial the offset it found is cut before any piece is tried: the trial has shown that the pieces do not start without it.
      actions: [
        ...(inlay.test ? [`Set the "Offset" the test pocket found, with the cut type at "Inside" and the "Depth" at ${depthOf(inlay.depth)}, and cut round every wall once more, before any piece is tried. If that "Offset" was 0, the walls are there already and this cut is not made. If a piece is still tight after it, go on from that figure by the same small step as below, not from zero.`] : []),
        tryPieces,
        ...BANDS_FIT,
        ...(inlay.test ? [] : [`If you cut a test pocket and found the offset that fits, set that "Offset" now, with the cut type at "Inside" and the "Depth" at ${depthOf(inlay.depth)}, and cut round every wall once more. If a piece is still tight after that, go on from that figure by the same small step as below, not from zero.`]),
        fitByHand,
        ...squared,
        `When every piece starts in its pocket, ${setup.workstation ? 'take the board off the Workstation' : 'peel off the ShaperTape and unclamp the board'}.`,
      ],
      more: lies,
    };
  }
  // The pieces go in as one step and not one to an operation, as the owner asked: tried dry, a tight pocket cut wider, and then glued. Its one
  // picture is the board as the step leaves it, the pieces in their pockets, drawn as the board lay at the Origin while they were fitted.
  shown = drawn(cuttable, true);
  out.push(stage('Inlay: insert the inlay',
    `${fitting.summary} When every piece starts, glue each into its pocket and leave it to set.`,
    [
      ...fitting.actions,
      'Brush a thin coat of wood glue over the bottom and the wall of a pocket.',
      'Set its piece in, its grain running along the board, and press it home with your fingers, working from its widest part out to the thin ones, until it sits on the bottom of the pocket. Do not hammer it: a thin part that is tight breaks before it goes in.',
      ...(lined.length ? ['Where a pocket takes a band and a piece, set the band in first, against the wall all the way round, and its piece inside it straight after, while the glue is wet, with a little glue on the edge of the piece where it meets the band. Press the two home together.', ...(linedInside ? ['Then glue in what goes into the openings of the piece, each against the wall of its opening.'] : [])] : []),
      'Do the rest the same way, wiping off the glue that squeezes out as you go.',
      'Lay waxed paper and a flat board over the pieces, clamp it down, and leave it until the glue has set.',
    ], fitting.more));
  out.push(stage('Inlay: make the pieces flush',
    `Take the pieces down to the top of the board: they stand ${inches(proud)} above it.`,
    [
      'Scribble pencil lines across every piece and the board round it.',
      'Sand or plane the pieces down until they are level with the board all over: light passes through a drum sander, or a block plane and then a sanding block. Stop when the pencil lines are gone from the pieces and from the board round them.',
    ]));
  return out;
}
