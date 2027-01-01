import { describe, expect, it } from 'vitest';
import { outlined, ringsOf } from './bitfit';
import { finishOf } from './finish';
import { artFrom, inlayOf, inlayWoods, NO_INLAY, OUTLINE_LEAST, OUTLINE_MOST, outlinesBox, piecesOf, placedShapes, withArt, withArtReplaced, withArtSet, withOutline, withOutlineHeld, type Frame } from './inlay';
import { run } from './pipeline';
import { defaultDesign } from './presets';
import { INLAY_MILL_TITLE, inlayProblems, piecesCsv, pocketsSvg, shaperFiles, sheetFor, testPockets } from './shaper';
import { BUILTIN_SPECIES } from './species';
import { readSvg } from './svg';
import { BEST_SHAPER } from './tools';
import type { Design, Inlay } from './types';

/** The area inside each closed run of a path, in square inches: more than 0 for one wound one way, less for the other. */
const areas = (d: string) => ringsOf(d).map((r) => r.reduce((a, p, i) => a + (r[(i + r.length - 1) % r.length][0] * p[1] - p[0] * r[(i + r.length - 1) % r.length][1]) / 2, 0));
/** The wood a path covers, in square inches: its outer runs less the openings in them. */
const wood = (d: string) => Math.abs(areas(d).reduce((a, b) => a + b, 0));

/** A block 4″ by 2″. */
const BLOCK = 'M0 0L4 0L4 2L0 2Z';
/** A tile 4″ square with an opening 1″ square in its middle, wound the other way. */
const TILE = 'M0 0L4 0L4 4L0 4ZM1.5 1.5L1.5 2.5L2.5 2.5L2.5 1.5Z';
/** A drawing of that block, in inches, as a file. */
const svg = (d: string, w = 4, h = 2) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}in" height="${h}in" viewBox="0 0 ${w} ${h}"><path id="block" d="${d}"/></svg>`;
const BOARD = { length: 18, width: 12 };
const size: [number, number] = [18, 12];
/** An inlay of one drawing in maple on an 18″ by 12″ board. */
const inlayFrom = (text: string): Inlay => withArt(NO_INLAY, artFrom(readSvg(text), 'block.svg', BOARD, BUILTIN_SPECIES, 'maple', 'art-1'));
const KEY = 'art-1/block';
const names = (id: string) => BUILTIN_SPECIES.find((s) => s.id === id)?.name ?? id;

describe('a piece with a band of another wood round it', () => {
  it('the piece stays as drawn and the band is added outside it: a 4 by 2 block with a 1/4 line has a pocket 4 1/2 by 2 1/2 with corners of a 1/4 radius', () => {
    const { pocket, rim, core } = outlined(BLOCK, 0.25)!;
    expect(core).toBe(BLOCK);
    // The block, a quarter of an inch along each of its 12 inches of edge, and a quarter circle at each corner.
    const grown = 8 + 12 * 0.25 + Math.PI * 0.25 ** 2;
    expect(wood(pocket)).toBeCloseTo(grown, 2);
    expect(wood(rim)).toBeCloseTo(grown - 8, 2);
    // The band is one ring of wood: its outside, and the opening the piece goes into.
    expect(areas(rim)).toHaveLength(2);
    expect(Math.min(...areas(rim).map(Math.abs))).toBeCloseTo(8, 4);
    expect(outlined(BLOCK, 0)).toBeNull();
    expect(outlined('', 0.25)).toBeNull();
  });

  it('a piece with no room to spare keeps every bit of itself: a strip 0.3 wide with a 1/4 line is still 0.3 wide, in a pocket 0.8 wide', () => {
    const strip = 'M0 0L4 0L4 0.3L0 0.3Z';
    const { pocket, rim, core } = outlined(strip, 0.25, 0.125)!;
    expect(core).toBe(strip);
    expect(wood(pocket) - wood(rim)).toBeCloseTo(1.2, 3);
    const ys = ringsOf(pocket).flat().map((p) => p[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.8, 3);
  });

  it('an opening in the piece is not lined: it is as big as it was in the piece and in the pocket, and the band goes round the outside only', () => {
    const { pocket, rim, core } = outlined(TILE, 0.25)!;
    expect(core).toBe(TILE);
    expect(areas(rim)).toHaveLength(2);
    const grown = 16 + 16 * 0.25 + Math.PI * 0.25 ** 2;
    expect(wood(rim)).toBeCloseTo(grown - 16, 2);
    // The pocket has the one opening, an inch square, where the board is left standing.
    expect(areas(pocket)).toHaveLength(2);
    expect(wood(pocket)).toBeCloseTo(grown - 1, 2);
  });

  it('with the openings lined too, a band goes inside each opening and the board left standing in it is smaller by the line all round: an inch square opening with a 1/4 line leaves a 1/2 inch square', () => {
    const plain = outlined(TILE, 0.25)!, lined = outlined(TILE, 0.25, 0, true)!;
    expect(plain.inner).toEqual([]);
    expect(lined.core).toBe(TILE);
    expect(lined.rim).toBe(plain.rim);
    expect(lined.inner).toHaveLength(1);
    expect(lined.inner[0].fills).toBe(false);
    // The band is the inch square less the half inch square left standing, and the pocket is bigger by the same.
    expect(wood(lined.inner[0].d)).toBeCloseTo(1 - 0.25, 4);
    expect(areas(lined.inner[0].d)).toHaveLength(2);
    expect(wood(lined.pocket) - wood(plain.pocket)).toBeCloseTo(0.75, 4);
    expect(areas(lined.pocket)).toHaveLength(2);
  });

  it('an opening with no room for a line and the bit between is filled with the line\'s wood: a slot 0.4 wide keeps 0.15 of board with a 1/8 line and a 1/8 bit, and with a 0.15 line is all line', () => {
    // A tile with a slot 0.4 wide and 2 long through its middle.
    const slot = 'M0 0L4 0L4 4L0 4ZM1.8 1L1.8 3L2.2 3L2.2 1Z';
    const kept = outlined(slot, 0.125, 0.125, true)!;
    expect(kept.inner).toHaveLength(1);
    expect(kept.inner[0].fills).toBe(false);
    expect(areas(kept.pocket)).toHaveLength(2);
    const filled = outlined(slot, 0.15, 0.125, true)!;
    expect(filled.inner[0].fills).toBe(true);
    // The filling is the whole slot, and the pocket has no opening left in it.
    expect(wood(filled.inner[0].d)).toBeCloseTo(0.8, 4);
    expect(areas(filled.inner[0].d)).toHaveLength(1);
    expect(areas(filled.pocket)).toHaveLength(1);
    expect(filled.core).toBe(slot);
  });

  it('where growing leaves a gap the bit cannot get into, the gap is all band: a slot 0.3 wide between two parts, with a 1/8 line and a 1/8 bit, has 0.05 left and is filled', () => {
    // A block with a slot 0.3 wide and 1 deep cut into one long side.
    const slotted = 'M0 0L4 0L4 2L2.15 2L2.15 1L1.85 1L1.85 2L0 2Z';
    const asGrown = outlined(slotted, 0.125)!, fitted = outlined(slotted, 0.125, 0.125)!;
    expect(fitted.core).toBe(slotted);
    // What was left of the slot, 0.05 wide and most of an inch long, is band.
    expect(wood(fitted.rim) - wood(asGrown.rim)).toBeGreaterThan(0.03);
    expect(wood(fitted.rim) - wood(asGrown.rim)).toBeLessThan(0.08);
    // A wider slot the bit can get into is left open.
    const wide = 'M0 0L4 0L4 2L2.4 2L2.4 1L1.6 1L1.6 2L0 2Z';
    expect(wood(outlined(wide, 0.125, 0.125)!.rim) - wood(outlined(wide, 0.125)!.rim)).toBeLessThan(0.01);
  });

  it('the line is set on the picked outlines and taken off them, kept within the widths a line can be, and kept in a saved design and when the drawing is read again', () => {
    const plain = inlayFrom(svg(BLOCK));
    const lined = withOutline(plain, [KEY], { wood: 'bloodwood', width: 0.125 });
    expect(lined.art[0].shapes[0].outline).toEqual({ wood: 'bloodwood', width: 0.125 });
    expect(lined.art[0].shapes[0].wood).toBe('maple');
    // Nothing to change is no change, so there is no step for Undo to take back.
    expect(withOutline(lined, [KEY], { wood: 'bloodwood', width: 0.125 })).toBe(lined);
    expect(withOutline(plain, [KEY], null)).toBe(plain);
    expect(withOutline(plain, ['art-1/other'], { wood: 'bloodwood', width: 0.125 })).toBe(plain);
    expect(withOutline(lined, [KEY], null).art[0].shapes[0]).toEqual(plain.art[0].shapes[0]);
    expect(withOutline(plain, [KEY], { wood: 'bloodwood', width: 9 }).art[0].shapes[0].outline!.width).toBe(OUTLINE_MOST);
    expect(withOutline(plain, [KEY], { wood: 'bloodwood', width: 0 }).art[0].shapes[0].outline!.width).toBe(OUTLINE_LEAST);
    expect(inlayOf(JSON.parse(JSON.stringify(lined)))).toEqual(lined);
    // A line a file has wrong is left out, and the piece kept.
    const broken = JSON.parse(JSON.stringify(lined));
    broken.art[0].shapes[0].outline = { wood: 7, width: 'wide' };
    expect(inlayOf(broken).art[0].shapes[0]).toEqual(plain.art[0].shapes[0]);
    expect(withArtReplaced(lined, 'art-1', artFrom(readSvg(svg(BLOCK)), 'again.svg', BOARD, BUILTIN_SPECIES, 'walnut', 'x')).art[0].shapes[0].outline).toEqual({ wood: 'bloodwood', width: 0.125 });
    expect(inlayWoods(lined)).toEqual([{ wood: 'maple', count: 1 }, { wood: 'bloodwood', count: 1 }]);
  });

  it('the outline is still one outline, and its pocket is the bigger one; it carries its two pieces, and the line is as wide on the board as asked, whatever size the drawing is cut at', () => {
    const plain = inlayFrom(svg(BLOCK));
    const lined = withOutline(plain, [KEY], { wood: 'bloodwood', width: 0.25 });
    const [was] = placedShapes(plain, size, 0.125), [now] = placedShapes(lined, size, 0.125);
    expect(now.wood).toBe('maple');
    // The pocket is a quarter of an inch bigger all round, and is what is measured from the board's edges.
    expect(now.box.width).toBeCloseTo(4.5, 3);
    expect(now.box.height).toBeCloseTo(2.5, 3);
    expect(was.box.x - now.box.x).toBeCloseTo(0.25, 3);
    const [band, inside] = piecesOf([now]);
    expect([band.key, band.wood, band.part]).toEqual([`${KEY}~outline`, 'bloodwood', 'band']);
    expect([inside.key, inside.wood, inside.part]).toEqual([KEY, 'maple', 'inside']);
    // The piece is the one cut without a line.
    expect(inside.d).toBe(was.d);
    expect(band.box.width).toBeCloseTo(4.5, 3);
    expect(piecesOf([was])).toEqual([was]);
    // Cut twice the size, the piece is 8 wide and the line still 1/4.
    const big = { ...lined, art: [{ ...lined.art[0], scale: 2 }] };
    const [b2, i2] = piecesOf(placedShapes(big, size, 0.125));
    expect(b2.box.width).toBeCloseTo(8.5, 3);
    expect(i2.box.width).toBeCloseTo(8, 3);
    // Turned a quarter, the pieces turn with the outline.
    const turned = { ...lined, art: [{ ...lined.art[0], turn: 1 }] };
    const [bt, it2] = piecesOf(placedShapes(turned, size, 0.125));
    expect([bt.box.width, bt.box.height].map((v) => Math.round(v * 100) / 100)).toEqual([2.5, 4.5]);
    expect([it2.box.width, it2.box.height].map((v) => Math.round(v * 100) / 100)).toEqual([2, 4]);
    expect(inlayProblems(lined, [18, 1.5, 12], BEST_SHAPER)).toBe(inlayProblems(plain, [18, 1.5, 12], BEST_SHAPER));
  });

  it('a line added keeps the drawing as far as it was from what it is measured from: 1/2 inside a groove at its nearer end and edge it is still 1/2 inside with its bigger pocket, in the middle it stays there, and it goes back when the line is taken off', () => {
    // The inside of a juice groove an inch in from every edge of the board.
    const groove: Frame = { x0: 1, y0: 1, x1: 17, y1: 11 };
    const boxOfArt = (inlay: Inlay) => outlinesBox(placedShapes(inlay, size, 0.125), 'art-1')!;
    const from = (inlay: Inlay) => { const b = boxOfArt(inlay); return [b.x - groove.x0, b.y - groove.y0, groove.x1 - b.x - b.width, groove.y1 - b.y - b.height].map((v) => Math.round(v * 1000) / 1000); };
    /** The block put with its top left corner at a place on the board. */
    const at = (x: number, y: number) => { const plain = inlayFrom(svg(BLOCK)); const b = boxOfArt(plain); return withArtSet(plain, 'art-1', { x: plain.art[0].x + x - b.x, y: plain.art[0].y + y - b.y }); };
    const line = { wood: 'bloodwood', width: 0.25 };
    // Near end B and edge B: 1/2 from each, as the owner had the frog.
    const corner = at(12.5, 8.5);
    expect(from(corner)).toEqual([11.5, 7.5, 0.5, 0.5]);
    const lined = withOutlineHeld(corner, [KEY], line, size, 0.125, () => groove);
    expect(from(lined)).toEqual([11, 7, 0.5, 0.5]);
    // Without the move the pocket would be a quarter nearer the groove.
    expect(from(withOutline(corner, [KEY], line))).toEqual([11.25, 7.25, 0.25, 0.25]);
    // Near end A and edge A it is held from those.
    expect(from(withOutlineHeld(at(1.5, 1.5), [KEY], line, size, 0.125, () => groove))).toEqual([0.5, 0.5, 11, 7]);
    // In the middle it stays in the middle.
    const middle = at(7, 5);
    expect(withOutlineHeld(middle, [KEY], line, size, 0.125, () => groove).art[0]).toMatchObject({ x: middle.art[0].x, y: middle.art[0].y });
    // A wider line keeps the distance too, and taking the line off puts the drawing back.
    const wider = withOutlineHeld(lined, [KEY], { wood: 'bloodwood', width: 0.5 }, size, 0.125, () => groove);
    expect(from(wider)).toEqual([10.5, 6.5, 0.5, 0.5]);
    const back = withOutlineHeld(wider, [KEY], null, size, 0.125, () => groove);
    expect(from(back)).toEqual([11.5, 7.5, 0.5, 0.5]);
    expect(back.art[0].x).toBeCloseTo(corner.art[0].x, 4);
    // Nothing to change is no change.
    expect(withOutlineHeld(lined, [KEY], line, size, 0.125, () => groove)).toBe(lined);
  });

  it('lined openings are pieces of the line\'s wood with keys and steps of their own: a band is said to be one, a filling is said to fill its opening, and both are tried and glued after the piece', () => {
    const two = 'M0 0L4 0L4 4L0 4ZM0.5 0.5L0.5 1.5L1.5 1.5L1.5 0.5ZM1.8 2L1.8 3.6L2.1 3.6L2.1 2Z';
    const plain = inlayFrom(svg(two, 4, 4));
    const lined = withOutline(plain, [KEY], { wood: 'bloodwood', width: 0.125, inside: true });
    expect(lined.art[0].shapes[0].outline).toEqual({ wood: 'bloodwood', width: 0.125, inside: true });
    expect(withOutline(lined, [KEY], { wood: 'bloodwood', width: 0.125, inside: true })).toBe(lined);
    expect(withOutline(lined, [KEY], { wood: 'bloodwood', width: 0.125 }).art[0].shapes[0].outline).toEqual({ wood: 'bloodwood', width: 0.125 });
    expect(inlayOf(JSON.parse(JSON.stringify(lined)))).toEqual(lined);
    const pieces = piecesOf(placedShapes(lined, size, 0.125));
    expect(pieces.map((p) => [p.key, p.wood, p.part])).toEqual([
      [`${KEY}~outline`, 'bloodwood', 'band'], [KEY, 'maple', 'inside'],
      expect.arrayContaining(['bloodwood']), expect.arrayContaining(['bloodwood']),
    ]);
    // The inch square opening is lined; the slot 0.3 wide has 0.05 left, which the bit cannot cut round, and is filled.
    expect(pieces.slice(2).map((p) => p.part).sort()).toEqual(['band', 'filling']);
    expect(pieces.slice(2).map((p) => p.key).sort()).toEqual([`${KEY}~outline-1`, `${KEY}~outline-2`]);
    expect(sheetFor('bloodwood', placedShapes(lined, size, 0.125), BEST_SHAPER).pieces).toHaveLength(3);
    const base = defaultDesign();
    const stages = run({ ...base, finish: { ...finishOf(base), inlay: { ...lined, on: true } } }, names);
    const step = stages.find((s) => s.title === 'Inlay: rout the Bloodwood pieces')!;
    expect(step.summary).toContain('2 of them are bands, the line round another piece or inside an opening of it');
    expect(step.summary).toContain('One of them fills an opening of another piece whole');
    const insert = stages.find((s) => s.title === 'Inlay: insert the inlay')!;
    expect(insert.actions!.some((a) => a.startsWith('One pocket takes more than one piece'))).toBe(true);
    expect(insert.actions!.some((a) => a.startsWith('Then try what goes into each opening of the piece'))).toBe(true);
    expect(insert.actions!.some((a) => a.includes('Then glue in what goes into the openings of the piece'))).toBe(true);
    expect(insert.inlay!.shapes).toHaveLength(4);
  });

  it('the files for the Origin: the pockets file has the bigger pocket, and each of the two woods has a file with its piece, the band with its opening and the piece as it is without a line', () => {
    const plain = inlayFrom(svg(BLOCK));
    const lined = withOutline(plain, [KEY], { wood: 'bloodwood', width: 0.25 });
    expect(pocketsSvg(lined, size, 0.125)).not.toBe(pocketsSvg(plain, size, 0.125));
    expect(pocketsSvg(lined, size, 0.125).match(/<path /g)).toHaveLength(2);
    const files = shaperFiles(lined, size, BEST_SHAPER, names, 'Board');
    expect(files.map((f) => f.name)).toEqual(expect.arrayContaining(['Board - pockets.svg', 'Board - Hard maple pieces.svg', 'Board - Bloodwood pieces.svg']));
    const band = files.find((f) => f.name === 'Board - Bloodwood pieces.svg')!.text, inside = files.find((f) => f.name === 'Board - Hard maple pieces.svg')!.text;
    expect(band).toContain(`id="${KEY}~outline"`);
    expect(band).toContain('data-wood="bloodwood"');
    // One path with two closed runs: the outside of the band, and its opening.
    expect(band.match(/<path /g)).toHaveLength(1);
    expect(band.match(/Z/g)).toHaveLength(2);
    expect(inside).toBe(shaperFiles(plain, size, BEST_SHAPER, names, 'Board').find((f) => f.name === 'Board - Hard maple pieces.svg')!.text);
    // Each is on its own wood's sheet, and the list of pieces has both.
    const shapes = placedShapes(lined, size, 0.125);
    expect(sheetFor('bloodwood', shapes, BEST_SHAPER).pieces.map((p) => p.shape.key)).toEqual([`${KEY}~outline`]);
    expect(sheetFor('maple', shapes, BEST_SHAPER).pieces.map((p) => p.shape.key)).toEqual([KEY]);
    expect(piecesCsv(lined, size, BEST_SHAPER).split('\n').slice(1, 3).map((row) => row.split(',').slice(0, 2).join())).toEqual([`${KEY}~outline,bloodwood`, `${KEY},maple`]);
    // The pocket of a trial is the bigger one, and carries the two pieces with it, moved as it is.
    const trial = testPockets(lined, size, 0.125)!.shapes[0];
    expect(trial.box.width).toBeCloseTo(4.5, 3);
    expect(piecesOf([trial])[0].box.x).toBeCloseTo(trial.box.x, 4);
    expect(piecesOf([trial])[1].box.x).toBeCloseTo(trial.box.x + 0.25, 3);
  });

  it('the steps: both woods are milled, the band\'s step says what it is and how to lift it, the two are tried and glued together, and the board is drawn with both; without a line none of that is said', () => {
    const base = defaultDesign();
    const design = (inlay: Inlay): Design => ({ ...base, finish: { ...finishOf(base), inlay: { ...inlay, on: true } } });
    const plain = inlayFrom(svg(BLOCK));
    const lined = withOutline(plain, [KEY], { wood: 'bloodwood', width: 0.25 });
    const stages = run(design(lined), names), bare = run(design(plain), names);
    const said = (all: typeof stages) => all.filter((s) => s.finish === 'inlay').map((s) => [s.title, s.summary, ...(s.actions ?? [])].join('\n')).join('\n');
    const mill = stages.find((s) => s.title === INLAY_MILL_TITLE)!;
    expect(mill.stock!.map((l) => l.species).sort()).toEqual(['bloodwood', 'maple']);
    const bandStep = stages.find((s) => s.title === 'Inlay: rout the Bloodwood pieces')!;
    expect(bandStep.summary).toContain('One of them is a band, the line round another piece: a strip 1/4″ wide');
    expect(bandStep.actions!.some((a) => a.startsWith('Before anything is cut, look at the cut line on the screen at the opening of each band'))).toBe(true);
    expect(bandStep.actions!.some((a) => a.startsWith('Lift a band last'))).toBe(true);
    const insideStep = stages.find((s) => s.title === 'Inlay: rout the Hard maple pieces')!;
    expect(insideStep.summary).not.toContain('band');
    const insert = stages.find((s) => s.title === 'Inlay: insert the inlay')!;
    expect(insert.actions!.some((a) => a.startsWith('One pocket takes two pieces, a band and the piece inside it. Try them together'))).toBe(true);
    expect(insert.actions!.some((a) => a.startsWith('Where a pocket takes a band and a piece, set the band in first'))).toBe(true);
    // Filled, the board is drawn with the band and the piece inside it, each in its wood; empty, with the one pocket.
    expect(insert.inlay!.shapes.map((s) => s.wood)).toEqual(['bloodwood', 'maple']);
    expect(stages.find((s) => s.inlay && !s.inlay.filled)!.inlay!.shapes).toHaveLength(1);
    expect(said(bare)).not.toMatch(/\bband\b/);
    expect(bare.find((s) => s.title === INLAY_MILL_TITLE)!.stock!.map((l) => l.species)).toEqual(['maple']);
  });
});
