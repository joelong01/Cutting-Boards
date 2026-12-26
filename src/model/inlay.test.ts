import { describe, expect, it } from 'vitest';
import { buildCutList } from './cutlist';
import { finishOf } from './finish';
import { hintsFor } from './hints';
import { inches } from './fractions';
import { bbox, boxSize, volume as pieceVolume } from './geometry';
import { anchorFrame, anchored, artBox, artFrom, grooveFrame, withAnchor, type Ground, inlayAsBuilt, inlayOf, inlayWoods, NO_INLAY, offBoard, outlinesBox, placedShapes, snappedMove, shapeKey, withArt, withArtReplaced, withArtSet, withoutArt, withoutShapes, withWood } from './inlay';
import { groundOf, originFilesOf, run, withAnchors } from './pipeline';
import { defaultDesign } from './presets';
import { clearingBit, filesForOrigin, filesForOriginNote, fitNote, grooveSvg, inlayPilot, inlayProblems, passes, piecesCsv, piecesSvg, pocketKind, pocketsSvg, shaperFiles, sheetFor, testDepth, testPockets, testPocketsSvg, turnAdvice } from './shaper';
import { leftOf, reachOf } from './bitfit';
import { BUILTIN_SPECIES } from './species';
import { validateDesign, zipName } from './storage';
import { boxOf, movedPath, pathRuns, readSvg, svgLength, svgTransform } from './svg';
import { BEST_SHAPER, DEFAULT_TOOLS, NO_PILOT, TOOL_LIST, originFor, showStep, toolFor, validShaper, validTools, withGrooveBy, withPilot, writeWith } from './tools';
import type { Anchor, Design, GroovePath, Inlay, Stage } from './types';

/** A drawing like the ones this was written for: a long shape and three 1/4″ dots, in millimetres, with no woods named. */
const KNIFE = `<?xml version="1.0"?>
<!-- a knife and some dots -->
<svg xmlns="http://www.w3.org/2000/svg" width="203.2mm" height="65.59mm" viewBox="0 0 203.2 65.59">
<path fill="#ffffff" stroke="#000000" d="M 203.2,16 C 178,4 158,0 126,0 L 0,0 L 0,20 L 80,20 L 80,34 C 135,34 169,33 203.2,16 Z" />
<circle cx="20.955" cy="62.415" r="3.175" fill="#ffffff" stroke="#000000" />
<circle cx="29.464" cy="47.175" r="3.175" fill="#ffffff" stroke="#000000" />
<circle cx="29.464" cy="62.415" r="3.175" fill="#ffffff" stroke="#000000" />
</svg>`;

/** A drawing made for an 18″ × 12″ board: the board's outline as a guide, and two dots that name their wood and what they are. */
const FOR_BOARD = `<svg xmlns="http://www.w3.org/2000/svg" width="457.2mm" height="304.8mm" viewBox="0 0 457.2 304.8" data-stock="maple">
<path d="M0 0 H457.2 V304.8 H0 Z" fill="none" stroke="#0000ff" id="board" data-role="guide" />
<circle cx="25.4" cy="25.4" r="6.35" id="dot-001" data-wood="padauk" data-role="border" />
<circle cx="50.8" cy="25.4" r="6.35" id="dot-002" data-wood="Black Walnut" data-role="border" />
</svg>`;

const BOARD = { length: 18, width: 12 };
/** An inlay of one drawing on an 18″ × 12″ board. */
const inlayOfSvg = (svg: string, wood = 'walnut'): Inlay => withArt(NO_INLAY, artFrom(readSvg(svg), 'drawing.svg', BOARD, BUILTIN_SPECIES, wood, 'art-1'));
/** A design with an inlay on it. */
const withInlay = (design: Design, inlay: Inlay): Design => ({ ...design, finish: { ...finishOf(design), inlay } });

describe('reading an SVG drawing', () => {
  it('reads lengths in the units a file gives, and a bare number as 96 to the inch', () => {
    expect(svgLength('25.4mm')).toBeCloseTo(1);
    expect(svgLength('2.54cm')).toBeCloseTo(1);
    expect(svgLength('2in')).toBe(2);
    expect(svgLength('72pt')).toBeCloseTo(1);
    expect(svgLength('96')).toBe(1);
    expect(svgLength('96px')).toBe(1);
    expect(svgLength('100%')).toBeNull();
    expect(svgLength(undefined)).toBeNull();
  });

  it('gives a drawing its true size, whatever its own units are', () => {
    const d = readSvg(KNIFE);
    expect(d.width).toBeCloseTo(8, 6);
    expect(d.height).toBeCloseTo(65.59 / 25.4, 6);
    expect(d.shapes).toHaveLength(4);
    expect(d.shapes[0].box.width).toBeCloseTo(8, 3);
    // A dot 6.35 mm across is a quarter of an inch.
    expect(d.shapes[1].box.width).toBeCloseTo(0.25, 3);
    expect(d.shapes[1].box.x).toBeCloseTo((20.955 - 3.175) / 25.4, 3);
  });

  it('reads a file with no size at 96 units to the inch', () => {
    const d = readSvg('<svg viewBox="0 0 192 96"><rect x="0" y="0" width="96" height="48"/></svg>');
    expect([d.width, d.height]).toEqual([2, 1]);
    expect(d.shapes[0].box).toEqual({ x: 0, y: 0, width: 1, height: 0.5 });
  });

  it('works out the transforms of a shape and of the groups it is in', () => {
    const d = readSvg('<svg width="4in" height="4in" viewBox="0 0 4 4"><g transform="translate(1 1) scale(2)"><rect width="1" height="0.5" transform="rotate(90)"/></g></svg>');
    // Turned a quarter turn about its corner, doubled, then moved: 1 wide and 2 tall, to the left of (1, 1).
    const b = d.shapes[0].box;
    expect(b.x).toBeCloseTo(0);
    expect(b.y).toBeCloseTo(1);
    expect(b.width).toBeCloseTo(1);
    expect(b.height).toBeCloseTo(2);
    expect(svgTransform('matrix(1 0 0 1 5 6)')).toEqual([1, 0, 0, 1, 5, 6]);
  });

  it('turns every kind of closed shape into an outline of lines and curves', () => {
    const d = readSvg('<svg width="10in" height="10in" viewBox="0 0 10 10">'
      + '<ellipse cx="2" cy="2" rx="2" ry="1"/><polygon points="5,5 7,5 6,7"/><rect x="1" y="6" width="3" height="2" rx="0.5"/>'
      + '<path d="m 8 1 h 1 v 1 h -1 z"/><path d="M5 1 Q 6 0 7 1 T 9 1 L 9 3 L 5 3 Z"/></svg>');
    expect(d.shapes).toHaveLength(5);
    for (const s of d.shapes) expect(s.d).toMatch(/^[MLCZ0-9 .-]+$/);
    expect(d.shapes[0].box.width).toBeCloseTo(4, 3);
    expect(d.shapes[0].box.height).toBeCloseTo(2, 3);
    expect(d.shapes[1].box).toEqual({ x: 5, y: 5, width: 2, height: 2 });
    expect(d.shapes[3].box).toEqual({ x: 8, y: 1, width: 1, height: 1 });
  });

  it('reads an arc as curves that stay on it', () => {
    // A circle of radius 1 about the origin, drawn as two half turns.
    const [run] = pathRuns('M1 0A1 1 0 1 1 -1 0A1 1 0 1 1 1 0Z');
    expect(run.closed).toBe(true);
    expect(run.parts).toHaveLength(4);
    for (const p of run.parts) expect(Math.hypot(p[4], p[5])).toBeCloseTo(1, 6);
    const b = boxOf('M1 0C1 0.5523 0.5523 1 0 1C-0.5523 1 -1 0.5523 -1 0C-1 -0.5523 -0.5523 -1 0 -1C0.5523 -1 1 -0.5523 1 0Z');
    expect(b.width).toBeCloseTo(2, 2);
    // Flags written with no space after them are still two flags.
    expect(pathRuns('M0 0a1 1 0 011 1z')[0].parts[0].slice(-2)).toEqual([1, 1]);
  });

  it('leaves out what cannot be a piece of wood, and says how much of it there was', () => {
    const d = readSvg('<svg width="2in" height="2in" viewBox="0 0 2 2"><defs><rect id="hidden" width="1" height="1"/></defs>'
      + '<text x="0" y="1">Chef</text><image href="x.png"/><line x1="0" y1="0" x2="1" y2="1"/><path d="M0 0L1 0L1 1"/>'
      + '<g display="none"><rect width="1" height="1"/></g><rect width="1" height="1"/></svg>');
    expect(d.shapes).toHaveLength(1);
    expect(d.left).toEqual({ open: 2, text: 1, images: 1, other: 0 });
  });

  it('keeps the ids, woods and roles a file gives, and its guide apart from the shapes', () => {
    const d = readSvg(FOR_BOARD);
    expect(d.guide).toEqual({ x: 0, y: 0, width: 18, height: 12 });
    expect(d.shapes.map((s) => [s.id, s.wood, s.role])).toEqual([['dot-001', 'padauk', 'border'], ['dot-002', 'Black Walnut', 'border']]);
  });

  it('says why a file has nothing to inlay', () => {
    expect(() => readSvg('hello')).toThrow('This is not an SVG drawing.');
    expect(() => readSvg('<svg width="1in" height="1in"><text>Hi</text></svg>')).toThrow(/text has to be turned into outlines/);
    expect(() => readSvg('<svg width="1in" height="1in"><path d="M0 0L1 1"/></svg>')).toThrow(/do not close/);
  });
});

describe('placing a drawing on a board', () => {
  it('puts a drawing in the middle at its true size, each outline in the wood given', () => {
    const art = inlayOfSvg(KNIFE).art[0];
    expect(art.width).toBeCloseTo(8, 3);
    expect([art.x, art.y, art.scale]).toEqual([0, 0, 1]);
    expect(art.shapes.every((s) => s.wood === 'walnut')).toBe(true);
    const b = artBox(art, [18, 12]);
    expect(b.x).toBeCloseTo(5, 3);
    expect(b.x + b.width).toBeCloseTo(13, 3);
  });

  it('puts a drawing made for the board where its guide says, in the woods it names', () => {
    const inlay = inlayOfSvg(FOR_BOARD);
    const [a, b] = placedShapes(inlay, [18, 12]);
    expect(a.box.x).toBeCloseTo(0.75, 3);
    expect(a.box.y).toBeCloseTo(0.75, 3);
    expect(b.box.x).toBeCloseTo(1.75, 3);
    // A wood is found by its id or by its name.
    expect([a.wood, b.wood]).toEqual(['padauk', 'walnut']);
    expect(a.role).toBe('border');
  });

  it('makes a drawing too big for the board small enough to fit with a margin', () => {
    const art = artFrom(readSvg('<svg width="40in" height="10in" viewBox="0 0 40 10"><rect width="40" height="10"/></svg>'), 'big.svg', BOARD, BUILTIN_SPECIES, 'walnut', 'a');
    expect(art.scale).toBe(0.4);
    expect(artBox(art, [18, 12]).width).toBeCloseTo(16);
  });

  it('moves, sizes and turns a drawing as one thing', () => {
    let inlay = inlayOfSvg(KNIFE);
    const before = placedShapes(inlay, [18, 12]);
    inlay = withArtSet(inlay, 'art-1', { x: 2, y: -1 });
    const moved = placedShapes(inlay, [18, 12]);
    moved.forEach((s, i) => {
      expect(s.box.x).toBeCloseTo(before[i].box.x + 2, 3);
      expect(s.box.y).toBeCloseTo(before[i].box.y - 1, 3);
    });
    inlay = withArtSet(inlay, 'art-1', { x: 0, y: 0, scale: 0.5 });
    expect(placedShapes(inlay, [18, 12])[0].box.width).toBeCloseTo(4, 3);
    expect(artBox(inlay.art[0], [18, 12]).x).toBeCloseTo(7, 3);
    // A quarter turn: what was wide is tall, and the drawing stays about its middle.
    inlay = withArtSet(inlay, 'art-1', { scale: 1, turn: 1 });
    const turned = artBox(inlay.art[0], [18, 12]);
    expect(turned.height).toBeCloseTo(8, 3);
    expect(turned.x + turned.width / 2).toBeCloseTo(9, 3);
    expect(placedShapes(inlay, [18, 12])[0].box.height).toBeCloseTo(8, 3);
    // Four quarter turns is none, and a scale that cannot be cut is refused.
    expect(withArtSet(inlay, 'art-1', { turn: 4 }).art[0].turn).toBeUndefined();
    expect(withArtSet(inlay, 'art-1', { scale: 0 }).art[0].scale).toBe(1);
  });

  it('sets the wood of the outlines picked and leaves the rest', () => {
    const inlay = inlayOfSvg(KNIFE);
    const keys = placedShapes(inlay, [18, 12]).map((s) => s.key);
    const next = withWood(inlay, [keys[1], keys[2]], 'purpleheart');
    expect(next.art[0].shapes.map((s) => s.wood)).toEqual(['walnut', 'purpleheart', 'purpleheart', 'walnut']);
    expect(inlayWoods(next)).toEqual([{ wood: 'walnut', count: 2 }, { wood: 'purpleheart', count: 2 }]);
    // Nothing to change is no change at all, so it leaves no step to undo.
    expect(withWood(next, [keys[1]], 'purpleheart')).toBe(next);
    expect(keys[0]).toBe(shapeKey('art-1', inlay.art[0].shapes[0].id));
  });

  it('deletes the outlines picked and leaves the rest where they were, and a drawing goes with its last outline', () => {
    const inlay = inlayOfSvg(KNIFE);
    const before = placedShapes(inlay, [18, 12]);
    const next = withoutShapes(inlay, [before[1].key, before[2].key]);
    const after = placedShapes(next, [18, 12]);
    expect(after.map((s) => s.key)).toEqual([before[0].key, before[3].key]);
    // The knife and the dot that are left have not moved, and the drawing's box is the one it came with.
    expect(after.map((s) => s.d)).toEqual([before[0].d, before[3].d]);
    expect(artBox(next.art[0], [18, 12])).toEqual(artBox(inlay.art[0], [18, 12]));
    // A key that is no outline of it is no change at all, so it leaves no step to undo.
    expect(withoutShapes(next, [before[1].key, 'art-9/shape-1'])).toBe(next);
    // The last outlines out take the drawing with them, and the inlay is still on.
    const none = withoutShapes(next, after.map((s) => s.key));
    expect(none.art).toEqual([]);
    expect(none.on).toBe(true);
  });

  it('measures a drawing from its outlines as they are placed: exactly round a curve, and only the outlines left in it', () => {
    // A circle of radius 1 drawn as four curves, whose control points stand well outside it, and a square beside it.
    const k = 0.5522847498;
    const circle = `M 2,1 C 2,${1 + k} ${1 + k},2 1,2 C ${1 - k},2 0,${1 + k} 0,1 C 0,${1 - k} ${1 - k},0 1,0 C ${1 + k},0 2,${1 - k} 2,1 Z`;
    const inlay = inlayOfSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="5in" height="2in" viewBox="0 0 5 2"><path d="${circle}"/><rect x="4" y="0.5" width="1" height="1"/></svg>`);
    const shapes = placedShapes(inlay, [18, 12]);
    // The drawing is 5 by 2 in the middle of an 18 by 12 board: 6 1/2 from each end and 5 from each edge.
    const box = outlinesBox(shapes, 'art-1')!;
    expect([box.x, box.y, box.width, box.height].map((v) => Number(v.toFixed(9)))).toEqual([6.5, 5, 5, 2]);
    // The circle alone is 2 across to the last decimal place, though no point it is written with lies on its top or its side.
    expect(boxOf(circle).width).toBeCloseTo(2, 3);
    // A curve that is highest a third of the way along, between any even steps along it: 16/9 high, exactly.
    expect(boxOf('M 0,0 C 0,4 0,0 3,0 Z').height).toBeCloseTo(16 / 9, 12);
    // With the square deleted the drawing is measured to the circle: it has not moved, and the far end is 3 further off.
    const alone = outlinesBox(placedShapes(withoutShapes(inlay, [shapes[1].key]), [18, 12]), 'art-1')!;
    expect([alone.x, alone.width].map((v) => Number(v.toFixed(3)))).toEqual([6.5, 2]);
    expect(outlinesBox(shapes, 'art-9')).toBeNull();
  });

  it('a drag lands on the rounding step, measured from whichever edge the drawing is nearer each way', () => {
    // A box 5.067 by 4.975, as a drawing from elsewhere often is, on a board 18 by 12.
    const box = { x: 6.4665, y: 3.5125, width: 5.067, height: 4.975 };
    // Dragged toward end B and edge B: it is nearer those, so those distances are whole eighths.
    const by = snappedMove(box, { x: 5.36, y: 2.44 }, [18, 12], 0.125);
    expect(18 - (box.x + by.x) - box.width).toBeCloseTo(1.125, 12);
    expect(12 - (box.y + by.y) - box.height).toBeCloseTo(1.125, 12);
    // Dragged toward end A and edge A, it is those that are whole eighths.
    const back = snappedMove(box, { x: -5.4, y: -2.6 }, [18, 12], 0.125);
    expect(box.x + back.x).toBeCloseTo(1.125, 12);
    expect(box.y + back.y).toBeCloseTo(0.875, 12);
    // It never moves more than half a step from where the pointer took it, and with no step it is not moved at all.
    expect(Math.abs(by.x - 5.36)).toBeLessThanOrEqual(0.0625);
    expect(snappedMove(box, { x: 5.36, y: 2.44 }, [18, 12], 0)).toEqual({ x: 5.36, y: 2.44 });
    // Measured from the inside of a juice groove: a 3/4″ groove whose middle is 0.9″ in from every edge has its inside edge 1.275″ in.
    const frame = grooveFrame({ x0: 0.9, x1: 17.1, z0: 0.9, z1: 11.1, rc: 0, width: 0.75, depth: 0.25 })!;
    expect(frame).toEqual({ x0: 1.275, y0: 1.275, x1: 16.725, y1: 10.725 });
    expect(grooveFrame({ x0: 0.9, x1: 17.1, z0: 0.9, z1: 11.1, rc: 0, width: 0.75, depth: 0.25, bottom: true })).toBeNull();
    expect(grooveFrame(undefined)).toBeNull();
    const far = snappedMove(box, { x: 9.3, y: 4.9 }, [18, 12], 0.125, frame);
    // It lands a whole number of eighths from the groove at end B and edge B, which it is nearer, not from the board's edges.
    const fromB = frame.x1 - (box.x + far.x) - box.width, fromEdgeB = frame.y1 - (box.y + far.y) - box.height;
    expect(fromB * 8).toBeCloseTo(Math.round(fromB * 8), 6);
    expect(fromEdgeB * 8).toBeCloseTo(Math.round(fromEdgeB * 8), 6);
    expect(Math.abs(far.x - 9.3)).toBeLessThanOrEqual(0.0626);
    expect(((18 - (box.x + far.x) - box.width) * 8) % 1).not.toBeCloseTo(0, 3);
  });

  it('replaces a drawing with a newer file: it stays where it was, and the outlines it had keep their woods', () => {
    const old = withArtSet(withWood(inlayOfSvg(KNIFE), ['art-1/shape-2'], 'padauk'), 'art-1', { x: 2, y: -1, scale: 0.5, turn: 1 });
    const fresh = artFrom(readSvg('<svg xmlns="http://www.w3.org/2000/svg" width="3in" height="1in" viewBox="0 0 3 1"><rect width="1" height="1"/><rect x="2" width="1" height="1"/><rect x="1.2" width="0.6" height="1"/></svg>'), 'newer.svg', BOARD, BUILTIN_SPECIES, 'maple', 'art-7');
    const next = withArtReplaced(old, 'art-1', fresh);
    const a = next.art[0];
    expect([a.id, a.name, a.x, a.y, a.scale, a.turn, a.width, a.height]).toEqual(['art-1', 'newer.svg', 2, -1, 0.5, 1, 3, 1]);
    // The second outline was padauk and still is; the first keeps the wood it had; the third is new and takes the new file's.
    expect(a.shapes.map((s) => s.wood)).toEqual([old.art[0].shapes[0].wood, 'padauk', old.art[0].shapes[2].wood]);
    expect(a.shapes.map((s) => s.d)).toEqual(fresh.shapes.map((s) => s.d));
    expect(withArtReplaced(old, 'art-9', fresh)).toBe(old);
  });

  it('finds the outlines that are off the board, and takes a drawing away', () => {
    const inlay = withArtSet(inlayOfSvg(KNIFE), 'art-1', { x: 6 });
    expect(offBoard(placedShapes(inlay, [18, 12]), [18, 12])).toHaveLength(1);
    expect(withoutArt(inlay, 'art-1').art).toEqual([]);
  });

  it('mends a saved inlay that is damaged, and reads a design from before there were inlays as having none', () => {
    expect(inlayOf(undefined)).toEqual(NO_INLAY);
    const mended = inlayOf({ on: true, depth: -1, stock: 'thick', art: [{ id: 'a', width: 2, height: 1, shapes: [{ id: 's', d: 'M0 0L1 0L1 1Z', wood: 'walnut' }, { id: 'bad' }] }, { id: 'empty', width: 1, height: 1, shapes: [] }, 7] });
    expect(mended.depth).toBe(NO_INLAY.depth);
    expect(mended.stock).toBe(NO_INLAY.stock);
    expect(mended.art).toHaveLength(1);
    expect(mended.art[0]).toMatchObject({ id: 'a', name: 'Drawing', x: 0, y: 0, scale: 1 });
    expect(mended.art[0].shapes).toHaveLength(1);
    expect(finishOf(defaultDesign()).inlay).toEqual(NO_INLAY);
  });

  it('is saved in the design and comes back the same', () => {
    const design = withInlay(defaultDesign(), withWood(inlayOfSvg(KNIFE), ['art-1/shape-2'], 'padauk'));
    const back = validateDesign(JSON.parse(JSON.stringify(design)));
    expect(finishOf(back).inlay).toEqual(finishOf(design).inlay);
  });
});

describe('an inlay at the bench', () => {
  const inlay = withWood(inlayOfSvg(KNIFE), ['art-1/shape-2', 'art-1/shape-3'], 'padauk');
  const design = withInlay(defaultDesign(), withArtSet(inlay, 'art-1', { scale: 1 }));
  const names = (id: string) => BUILTIN_SPECIES.find((s) => s.id === id)?.name ?? id;
  const stages = run(design, names);
  const mine = stages.filter((s) => s.finish === 'inlay');

  it('is done first of the finishing steps, in the order the work is done', () => {
    expect(mine.map((s) => s.title)).toEqual([
      'Inlay: mill the wood for the pieces',
      'Inlay: rout the Black walnut pieces',
      'Inlay: rout the Padauk pieces',
      'Tape and scan the board',
      'Inlay: clear the large pockets',
      'Inlay: rout the small pockets and every wall',
      'Inlay: insert the inlay',
      'Inlay: make the pieces flush',
    ]);
    // The board is attached in a step of its own, once for the face: clamped, taped, scanned and its grid set, said in full and in that order.
    // Its picture is the board as it lies with nothing cut in it, and nothing of any cut is in it.
    const attach = [/^Lay the board on the bench/, /^Lay ShaperTape/, /^On the Origin tap "Scan"/, /^Switch the spindle off and unplug it\. Fit the engraving bit upside down/, /^Point 3: touch end A/]
      .map((re) => mine[3].actions!.findIndex((a) => re.test(a)));
    expect(attach.every((n) => n >= 0)).toBe(true);
    expect(attach).toEqual([...attach].sort((a, b) => a - b));
    expect(mine[3].summary).toMatch(/^Fix the board down and show it to the Origin: it is clamped, taped and scanned, and two of its edges are touched so that the Origin knows where it lies\. From here until every piece fits, the board and its tape must not move\./);
    expect(mine[3].inlay).toBeUndefined();
    expect(mine[3].lies).toBe('drawn');
    expect(mine[3].screens).toBeUndefined();
    expect(mine[3].actions!.join(' ')).not.toMatch(/Tap "Import"|fit the 1\/4″|"Pocket"/);
    // Placing the file cuts nothing and is no step of its own: it leads the first step that cuts the pockets, whose picture is the board with
    // the pockets it cuts. No other step attaches the board or places the file.
    const order = [/^Tap "Import", then "My Files", and choose ".* - pockets\.svg"\./, /^Press the green button to place it\./, /fit the 1\/4″ up-spiral bit/, /^Pass 1 of 1: set "Depth"/].map((re) => mine[4].actions!.findIndex((a) => re.test(a)));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBe(0);
    expect(mine[4].summary).toMatch(/^Put ".* - pockets\.svg" on the grid\. It is the whole top of the board, so with its corner on the grid's zero every pocket is where the design has it\. Empty the middle of the large pocket with the 1\/4″ up-spiral bit/);
    expect(mine[4].inlay).toMatchObject({ filled: false });
    for (const s of mine.slice(4)) expect((s.actions ?? []).join(' '), s.title).not.toMatch(/Lay the board on the bench|tap "Scan"|touches edge B gently/);
    for (const s of mine.slice(5)) expect((s.actions ?? []).join(' '), s.title).not.toMatch(/Tap "Import"/);
    expect(mine.filter((s) => (s.actions ?? []).some((a) => a.startsWith('Lay the board on the bench')))).toEqual([mine[3]]);
    const firstFinish = stages.findIndex((s) => s.finish && s.finish !== 'built');
    expect(stages[firstFinish]).toBe(mine[0]);
    expect(stages[stages.length - 1].finish).toBe('sand');
  });

  it('is cut for the inlay wood as it was measured: the pieces through that thickness, and the pockets deeper by the difference', () => {
    const designed = finishOf(design).inlay;
    expect([designed.stock, designed.depth]).toEqual([0.25, 0.1875]);
    // Nothing measured, or the design's own thickness, is the design's inlay.
    expect(inlayAsBuilt(designed, undefined)).toBe(designed);
    expect(inlayAsBuilt(designed, 0.25)).toBe(designed);
    // Wood 0.014″ thicker: the pocket is that much deeper, so the pieces stand the same 1/16″ above the board.
    const real = inlayAsBuilt(designed, 0.264);
    expect(real.stock).toBe(0.264);
    expect(real.depth).toBeCloseTo(0.2015, 9);
    expect(real.stock - real.depth).toBeCloseTo(designed.stock - designed.depth, 9);
    // Wood far thinner still gets a pocket.
    expect(inlayAsBuilt(designed, 0.07).depth).toBe(1 / 16);

    const built = run({ ...design, built: { inlay: 0.264 } }, names);
    const cut = built.filter((s) => s.finish === 'inlay');
    expect(cut.map((s) => s.title)).toEqual(mine.map((s) => s.title));
    // The pieces are cut a hundredth through the wood as measured, and the pockets to the deeper depth.
    expect(cut[1].screens!.slice(-1)[0].depth).toBe('0.274 inch');
    const walls = cut.find((s) => s.screens?.some((x) => x.type === 'Inside'))!.screens!;
    expect(walls[walls.length - 1].depth).toBe('0.2015 inch');
    expect(mine.find((s) => s.screens?.some((x) => x.type === 'Inside'))!.screens!.slice(-1)[0].depth).toBe('3/16″');
    // The wood is milled before it is measured, so that step is the design's: it says the 1/4″ the design asks for, and the cut list has it so.
    expect(cut[0].title).toBe('Inlay: mill the wood for the pieces');
    expect(cut[0].summary).toContain('Mill a piece of each inlay wood 1/4″ thick');
    expect(cut[0].summary).not.toContain('0.264');
    expect(cut[0].stock!.map((l) => l.thickness)).toEqual([0.25, 0.25]);
    expect(cut[0].exact).toBeUndefined();
    expect(cut[0]).toEqual(mine[0]);
    // Measured sizes are written as they are on the inlay's steps after that and on the step that measures, and on those alone: the rest of the finishing keeps the design's rounding. As designed none is.
    expect(cut.slice(1).every((s) => s.exact)).toBe(true);
    expect(built.find((s) => s.finish === 'built')!.exact).toBe(true);
    expect(built.filter((s) => s.finish && s.finish !== 'inlay' && s.finish !== 'built').some((s) => s.exact)).toBe(false);
    // An inlay that is ticked but has nothing to cut is not asked about: there is no wood to measure.
    const empty = run(withInlay(defaultDesign(), { ...NO_INLAY, on: true }), names);
    expect(empty.some((s) => s.finish === 'inlay')).toBe(false);
    expect(empty.find((s) => s.finish === 'built')!.actions!.join(' ')).not.toMatch(/inlay's pieces/);
    expect(empty.find((s) => s.finish === 'built')!.entered!.said).not.toMatch(/inlay/);
    expect(stages.some((s) => s.exact)).toBe(false);
    // The wood is milled, and then the board and the wood are measured in one step, before anything else of the inlay is done.
    expect(stages.filter((s) => s.finish).slice(0, 3).map((s) => s.title)).toEqual(['Inlay: mill the wood for the pieces', 'Design meets reality', mine[1].title]);
    expect(built.filter((s) => s.finish).slice(0, 3).map((s) => s.title)).toEqual(['Inlay: mill the wood for the pieces', 'Design meets reality', mine[1].title]);
    // The measuring step asks for the thickness, to within half of what the freeing cut goes past it, and apart from that says what was typed and what is cut for it.
    const asked = stages.find((s) => s.finish === 'built')!;
    expect(asked.summary).toBe('Measure the board as it has come out and the wood milled for the inlay\'s pieces, and come back to the app if the board is off by more than 1/32″ or the wood by more than 0.005 inch.');
    expect(asked.actions![2]).toBe('Measure the thickness of the wood milled for the inlay\'s pieces, with calipers. It should be 1/4″, to within 0.005 inch: the cut that frees the pieces goes only 0.01 inch past that thickness.');
    expect(asked.entered!.said).toMatch(/ You entered nothing for the inlay's wood, so it is taken to be as designed: 1\/4″ thick\.$/);
    expect(asked.entered!.means).toMatch(/ The inlay's pieces are cut through 1\/4″, and the pockets 3\/16″ deep, so the pieces stand 1\/16″ above the board until they are made flush\.$/);
    const told = built.find((s) => s.finish === 'built')!;
    // The wood is measured in that step, so it lies beside the board in its picture, a piece of each wood as where it was milled, and whole:
    // nothing is cut in it yet. It is the wood as it is: typed in at 0.264″, it is drawn that thick, where the step that mills it keeps the design's 1/4″.
    /** How thick each piece of wood lying beside a step is. */
    const beside = (s: Stage) => (s.beside ?? []).map((b) => Math.round(Math.max(...b.pieces[0].faces.flat().map((p) => p[1])) * 1000) / 1000);
    expect(beside(asked)).toEqual([0.25, 0.25]);
    expect(asked.beside).toEqual(mine[0].beside);
    expect(asked.besideCuts).toBeUndefined();
    expect(beside(told)).toEqual([0.264, 0.264]);
    expect(beside(cut[0])).toEqual([0.25, 0.25]);
    // A board with no inlay has nothing beside it when it is measured.
    expect(run(defaultDesign(), names).find((s) => s.finish === 'built')!.beside).toBeUndefined();
    expect(told.actions![2]).toContain('It should be 0.264″, to within 0.005 inch');
    expect(told.entered!.said).toMatch(/^You entered nothing for the board, .* You entered inlay wood 0\.264″ thick\.$/);
    expect(told.entered!.means).toContain('The inlay\'s pieces are cut through 0.264″, not the 1/4″ of the design, and the pockets 0.2015 inch deep, so the pieces stand 1/16″ above the board');
    // 0.264″ is written as it was typed, not brought onto the board's sixteenths as 1/4″.
    expect(showStep(told.actions![2], told.job, () => ({ imperial: true, metric: false, decimal: false, step: 1 / 16 }), told.exact)).toContain('It should be 0.264″');
    // The tolerance is a caliper's figure in either system: 0.13 mm where the shop works in millimetres.
    expect(showStep(told.actions![2], told.job, () => ({ imperial: false, metric: true, decimal: false, step: 1 / 25.4 }), told.exact)).toContain('to within 0.13 mm: the cut that frees the pieces goes only 0.25 mm past');
    // A board with no inlay is asked for no such thing.
    expect(run(defaultDesign(), names).find((s) => s.finish === 'built')!.actions!.join(' ')).not.toMatch(/inlay's pieces/);
    // The files follow: the pieces' cut is through the measured wood.
    const size: [number, number] = [cut[0].size[0], cut[0].size[2]];
    expect(shaperFiles(real, size, BEST_SHAPER, names, 'b').map((f) => f.text).join('')).toContain(`shaper:cutDepth="${Math.round(0.274 * 25.4 * 1000) / 1000}mm"`);
    // It is kept in the design's file, when it is a thickness such wood can be.
    expect(validateDesign(JSON.parse(JSON.stringify({ ...design, built: { inlay: 0.264 } }))).built).toEqual({ inlay: 0.264 });
    expect(validateDesign(JSON.parse(JSON.stringify({ ...design, built: { inlay: 9 } }))).built).toBeUndefined();
  });

  it('writes each step as single actions, with every setting the Origin needs', () => {
    const pieces = mine[1].actions!.join('\n');
    expect(pieces).toContain('"Scan", then "New Scan", then "Start Scan"');
    // Held down by painter's tape and CA glue, which lets a thin part go without breaking it, and lifted from the widest part.
    expect(pieces).toMatch(/Cover the whole bottom face of the .* piece with painter's tape/);
    expect(pieces).toContain('Spread CA glue thinly over the tape on the scrap');
    expect(pieces).toContain('Do not use carpet tape');
    expect(pieces).toContain('starting under its widest part');
    expect(pieces).toContain('Peel the tape off the bottom face of each piece');
    expect(pieces).toContain('fit the 1/8″ up-spiral bit');
    expect(pieces).toContain('"Z Touch"');
    expect(pieces).toContain('speed dial on the spindle to 4');
    expect(pieces).toContain('"Outside"');
    expect(pieces).toContain('set "Offset" to +0.02 inch and "Depth" to 1/8″');
    // The rough cuts stop 1/64″ short of the bottom of the wood, and only the clean cut goes through: a skin holds the thin parts until then.
    expect(pieces).toContain('"Depth" to 0.234 inch, which stops just short of the bottom of the wood');
    // It is typed out, so the design's rounding cannot bring it back up to the wood's thickness: at 1/16″ it still reads short of 1/4″, in inches and in millimetres.
    const last = mine[1].actions!.find((a) => /^Rough cut, pass 2 of 2/.test(a))!;
    expect(showStep(last, 'inlay', () => ({ imperial: true, metric: false, step: 1 / 16 } as never))).toContain('"Depth" to 0.234 inch,');
    expect(showStep(last, 'inlay', () => ({ imperial: false, metric: true, step: 0.1 / 25.4 } as never))).toContain('"Depth" to 5.94 mm,');
    // A bit set in millimetres is given back as it was set.
    const metricBit = run(design, names, { ...BEST_SHAPER, detailBit: 3 / 25.4 }).filter((s) => s.finish === 'inlay')[1];
    expect(showStep(metricBit.actions!.find((a) => /bit diameter/.test(a))!, 'inlay', () => ({ imperial: false, metric: true, step: 0.1 / 25.4 } as never))).toContain('set it to 3 mm, exactly');
    expect(pieces).toContain('Clean cut: set "Offset" to 0 and "Depth" to 0.26 inch, which is 0.01 inch more than the wood is thick. This is the cut that frees the pieces.');
    // The bit's diameter is given exactly, never as a rounded size.
    expect(pieces).toContain('Tap the bit diameter and set it to ⌀0.125 inch, exactly.');
    expect(showStep(mine[1].actions!.find((a) => /bit diameter/.test(a))!, 'inlay', () => ({ imperial: false, metric: true, step: 0.1 / 25.4 } as never))).toContain('set it to 3.175 mm, exactly');
    expect(showStep(mine[1].actions!.find((a) => /bit diameter/.test(a))!, 'inlay', () => ({ imperial: true, metric: false, step: 1 / 16 } as never))).toContain('set it to 0.125 inch, exactly');
    // What the Origin's screen reads for each cut, for the picture beside the step: two rough passes off the line, then one on it.
    expect(mine[1].screens).toEqual([
      { name: 'Rough cut, pass 1 of 2', type: 'Outside', offset: '+0.02 inch', depth: '1/8″', bit: '⌀0.125 inch', kind: '1/8″ up-spiral' },
      { name: 'Rough cut, pass 2 of 2', type: 'Outside', offset: '+0.02 inch', depth: '0.234 inch', bit: '⌀0.125 inch', kind: '1/8″ up-spiral' },
      { name: 'Clean cut', type: 'Outside', offset: '0', depth: '0.26 inch', bit: '⌀0.125 inch', kind: '1/8″ up-spiral' },
    ]);
    // Every screen names the bit fitted for it as the step that fits it does: its size and what sort it is, a straight one said to be so.
    for (const s of mine) for (const screen of s.screens ?? []) expect(s.actions!.join(' '), `${s.title}: ${screen.name}`).toContain(`fit the ${screen.kind} bit`);
    const straight = run(design, names, { ...BEST_SHAPER, detailFlute: 'straight' }).filter((s) => s.finish === 'inlay');
    expect(straight[1].screens![0].kind).toBe('1/8″ straight');
    expect(straight[1].actions!.join(' ')).toContain('fit the 1/8″ bit');
    // Every cut a step tells the person to set has a screen, and no other step has any.
    for (const s of mine) {
      const cuts = (s.actions ?? []).filter((a) => /^(Rough cut|Clean cut|Clearing|Wall|Pass \d|Final pass)/.test(a)).length;
      expect([s.title, s.screens?.length ?? 0]).toEqual([s.title, cuts]);
    }
    const grid = mine[3].actions!.join('\n');
    expect(grid).toContain('touches edge B gently, near end A');
    expect(grid).toContain('the corner where end A meets edge B');
    // "Front" and "back" mean nothing at a bench: the edges are named.
    for (const s of mine) expect(`${s.summary} ${s.actions!.join(' ')}`).not.toMatch(/\b(front|rear)\b|\bthe back\b/);
    const clear = mine[4].actions!.join('\n');
    expect(clear).toContain('fit the 1/4″ up-spiral bit');
    expect(clear).toContain('"Pocket"');
    // No pass is deeper than its bit is wide, and that is all that limits one: the 1/4″ bit takes a pocket 3/16″ deep in one pass, where
    // the 1/8″ bit takes two after its shallow first cut.
    expect(clear).toContain('Pass 1 of 1: set "Depth" to 3/16″');
    expect(clear).not.toContain('Pass 2 of');
    expect(mine[5].actions!.join('\n')).toContain('Wall, pass 3 of 3: set "Depth" to 3/16″');
    // A shop that has typed a deepest pass of its own is kept to it with every bit wider than that: 1/8″ a pass, with the 1/4″ bit too.
    const typed = run(design, names, { ...BEST_SHAPER, pass: 0.125 }).filter((s) => s.finish === 'inlay');
    expect(typed[4].actions!.join('\n')).toContain('Pass 2 of 2: set "Depth" to 3/16″');
    // And a figure typed for a wide bit is never cut with a narrower one: 1/4″ a pass is still 1/8″ with the 1/8″ bit.
    const wide = run(design, names, { ...BEST_SHAPER, pass: 0.25 }).filter((s) => s.finish === 'inlay');
    expect(wide[4].actions!.join('\n')).toContain('Pass 1 of 1: set "Depth" to 3/16″');
    expect(wide[5].actions!.join('\n')).toContain('Wall, pass 3 of 3: set "Depth" to 3/16″');
    expect(wide[1].screens!.map((s) => s.name)).toEqual(mine[1].screens!.map((s) => s.name));
    expect(mine[5].actions!.join('\n')).toContain('"Inside"');
    expect(mine[6].actions!.join('\n')).toContain('set "Offset" to −0.001 inch');
  });

  it('fits by fine steps and gentle pressure, gives the grid\'s probe its exact size, and says when the pieces would stand too far above the board', () => {
    // A thousandth of an inch at a time, starting from the offset a test pocket found if there was one.
    expect(BEST_SHAPER.fitStep).toBe(0.001);
    const fit = mine[6].actions!.join('\n');
    expect(fit).toContain('If you cut a test pocket and found the offset that fits, set that "Offset" now');
    expect(fit).toContain('set "Offset" to −0.001 inch');
    expect(fit).toContain('go to −0.002 inch, then −0.003 inch, and so on by the same small step');
    // In millimetres the three read as three different figures, with no step named that rounding would contradict.
    expect(showStep(mine[6].actions!.find((a) => /will not start/.test(a))!, 'inlay', () => ({ imperial: false, metric: true, step: 0.1 / 25.4 } as never))).toContain('set "Offset" to −0.03 mm, and cut round the wall again. Try the piece. If it is still tight, go to −0.05 mm, then −0.08 mm');
    // A piece is never forced: it starts under a finger, and is pressed home, not hammered.
    expect(mine[6].summary).toContain('under light pressure from a finger, binding nowhere');
    expect(mine[6].summary).not.toMatch(/firm push/);
    // The same step glues the pieces in once they start: tried, a tight pocket cut wider, the board taken up, and then the glue, in that order.
    const glue = mine[6].actions!.join('\n');
    expect(glue).toContain('press it home with your fingers, working from its widest part out to the thin ones');
    expect(glue).not.toMatch(/tap it home/);
    expect(mine[6].title).toBe('Inlay: insert the inlay');
    expect(mine[6].summary).toMatch(/^Try every piece in its pocket, dry, and cut wider any pocket that is too tight\. .* When every piece starts, glue each into its pocket and leave it to set\.$/);
    const order = [/^Clean the dust out of the pockets\. Try each piece/, /^For a piece that will not start/, /^When every piece starts in its pocket, peel off the ShaperTape and unclamp the board\.$/, /^Brush a thin coat of wood glue/, /^Set its piece in/, /^Lay waxed paper and a flat board over the pieces/]
      .map((re) => mine[6].actions!.findIndex((a) => re.test(a)));
    expect(order.every((n) => n >= 0), JSON.stringify(order)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[order.length - 1]).toBe(mine[6].actions!.length - 1);
    // No step after it tries a piece or glues one, and none is called by the two steps this one took the place of.
    expect(mine[7].title).toBe('Inlay: make the pieces flush');
    expect(mine[7].actions!.join(' ')).not.toMatch(/wood glue|will not start/);
    expect(mine.map((s) => s.title).join('|')).not.toMatch(/fit the pieces|glue the pieces in/);
    expect(mine[3].actions!.join('\n')).toContain('Check the bit diameter on the screen reads ⌀0.25 inch.');
    // 1/16″ above the board, as the design starts, is said nothing of; wood 0.27″ thick in a 3/16″ pocket is. No depth is named: one would be rounded, or be wrong for wood that was measured.
    const real = finishOf(design).inlay;
    expect(real.stock - real.depth).toBeCloseTo(1 / 16, 9);
    expect(inlayProblems(real, [18, 1.5, 12], BEST_SHAPER) ?? '').not.toMatch(/would stand/);
    const tall = inlayProblems({ ...real, stock: 0.27 }, [18, 1.5, 12], BEST_SHAPER)!;
    expect(tall).toBe('The pieces would stand more than 1/16″ above the board, which is a lot to take down, with their thin parts unsupported while it is done: a deeper pocket or thinner wood would leave less.');
  });

  it('is cut with the board turned end for end when the inlay says so: the same steps, from the other corner, with the pockets file turned to match', () => {
    const real = finishOf(design).inlay;
    const turned = run(withInlay(design, { ...real, turned: true }), names).filter((s) => s.finish === 'inlay');
    expect(turned.map((s) => s.title)).toEqual(mine.map((s) => s.title));
    // As drawn: top face up, edge B toward the person, end A on the left. Turned: still the top, edge A and end B.
    expect(mine[3].actions![0]).toContain('top face up, with edge B toward you and end A on your left');
    expect(turned[3].actions![0]).toContain('top face up, with edge A toward you and end B on your left');
    expect(turned[3].actions!.join(' ')).toContain('set against edge B, the edge away from you');
    expect(turned[3].summary).toContain('The board is turned end for end for this');
    expect(mine[4].summary).not.toContain('turned end for end');
    // The grid is set from the corner now nearest: every edge and end in its steps is the other one.
    const grid = turned[3].actions!.join('\n');
    expect(grid).toContain('touches edge A gently, near end B');
    expect(grid).toContain('Point 2: touch edge A again, near end A');
    expect(grid).toContain('Point 3: touch end B, near edge A');
    expect(grid).toContain('the corner where end B meets edge A, with X running along edge A toward end A and Y running toward edge B');
    expect(mine[3].actions!.join('\n')).toContain('the corner where end A meets edge B, with X running along edge B toward end B and Y running toward edge A');
    // The pockets file is the same drawing turned half a turn about the middle of the board: each pocket is as big, and as far from end B and edge A as it was from the left and the top.
    const size: [number, number] = [mine[0].size[0], mine[0].size[2]];
    const boxes = (svg: string) => new Map([...svg.matchAll(/<path d="([^"]+)"[^>]*id="([^"]+)" data-wood/g)].map((m) => [m[2], boxOf(m[1])] as const));
    const drawn = boxes(pocketsSvg(real, size, BEST_SHAPER.detailBit)), other = boxes(pocketsSvg({ ...real, turned: true }, size, BEST_SHAPER.detailBit));
    expect(other.size).toBe(drawn.size);
    expect(drawn.size).toBeGreaterThan(1);
    for (const [key, b] of drawn) {
      const t = other.get(key)!;
      expect(t.width).toBeCloseTo(b.width, 3);
      expect(t.x).toBeCloseTo(size[0] * 25.4 - b.x - b.width, 2);
      expect(t.y).toBeCloseTo(size[1] * 25.4 - b.y - b.height, 2);
    }
    // The distances to check before placing are from the grid's new corner, and are what the turned file shows from its bottom left.
    const place = turned[4].actions!.join(' ');
    const [, along, across] = /should start ≈(\S+) inch from end B and ≈(\S+) inch from edge A/.exec(place)!;
    const on = placedShapes(real, size, BEST_SHAPER.detailBit);
    const nearest = [...on].sort((a, b) => (size[0] - a.box.x - a.box.width + a.box.y) - (size[0] - b.box.x - b.box.width + b.box.y))[0];
    // They are the sizes themselves, marked for a rule: rounded only when written, to 1/32″ or to half a millimetre of the size and not of its 1/32″.
    expect(+along).toBeCloseTo(size[0] - nearest.box.x - nearest.box.width, 4);
    expect(+across).toBeCloseTo(nearest.box.y, 4);
    const inchRule = writeWith(DEFAULT_TOOLS, { imperial: true, metric: false, decimal: false });
    const mmRule = writeWith({ ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have: true, measure: 'metric' } } }, { imperial: true, metric: false, decimal: false });
    expect(showStep(place, 'inlay', inchRule)).toContain(`should start ${inches(Math.round(+along * 32) / 32)} from end B and ${inches(Math.round(+across * 32) / 32)} from edge A`);
    expect(showStep(place, 'inlay', mmRule)).toContain(`should start ${Math.round(+along * 50.8) / 2} mm from end B and ${Math.round(+across * 50.8) / 2} mm from edge A`);
    expect(showStep('starts ≈1.742 inch from end A', 'inlay', mmRule)).toBe('starts 44 mm from end A');
    expect(showStep('starts ≈1.742 inch from end A', 'inlay', inchRule)).toBe('starts 1 3/4″ from end A');
    expect(mine[4].actions!.join(' ')).toMatch(/from end A and .* from edge B/);
    expect(turned[4].summary).toContain('drawn turned end for end as the board lies');
    // From the step that attaches the board until the pieces are in, each step says how the board lies, for its picture; the steps before and after, which are not at the Origin with the board, say nothing.
    const atOrigin = (s: Stage) => /^Tape and scan the board$|^Inlay: (clear the large|rout the small pockets|rout the pockets|insert the inlay)/.test(s.title);
    expect(turned.filter(atOrigin).length).toBe(4);
    for (const s of turned) expect(s.lies).toBe(atOrigin(s) ? 'turned' : undefined);
    for (const s of mine) expect(s.lies).toBe(atOrigin(s) ? 'drawn' : undefined);
    // A piece goes in half a turn from the way it was cut. Its own file, and the test pockets, are as they were.
    expect(turned[6].actions![0]).toContain('half a turn from the way it lay when it was cut');
    expect(piecesSvg(sheetFor('padauk', on, BEST_SHAPER), { ...real, turned: true })).toBe(piecesSvg(sheetFor('padauk', on, BEST_SHAPER), real));
    expect(testPocketsSvg({ ...real, turned: true }, size, BEST_SHAPER.detailBit)).toBe(testPocketsSvg(real, size, BEST_SHAPER.detailBit));
    // It is kept in the design's file, and through a measured thickness; a design without it is as it was.
    expect(finishOf(validateDesign(JSON.parse(JSON.stringify(withInlay(design, { ...real, turned: true }))))).inlay.turned).toBe(true);
    expect(finishOf(validateDesign(JSON.parse(JSON.stringify(design)))).inlay.turned).toBeUndefined();
    expect(inlayAsBuilt({ ...real, turned: true }, 0.3).turned).toBe(true);
    // The card says when the other way up would bring the inlay nearer: a drawing in the far right corner as drawn, or the near left one when turned.
    const square = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="2in" height="2in" viewBox="0 0 2 2"><rect width="2" height="2"/></svg>');
    const at = (x: number, y: number, turnedNow = false) => turnAdvice({ ...withArtSet(square, 'art-1', { x, y, scale: 1 }), ...(turnedNow ? { turned: true } : {}) }, [18, 12]);
    // A drawing is placed by how far it is from the middle of the board: 5″ toward end B and 4″ toward edge A is the far right corner.
    expect([at(5, -4), at(-5, 4), at(0, 0), at(5, 4)]).toEqual(['turn', undefined, undefined, undefined]);
    expect([at(-5, 4, true), at(5, -4, true)]).toEqual(['back', undefined]);
  });

  it('names the files the export writes', () => {
    const board = 'Hard-maple-and-purpleheart-brick';
    const files = shaperFiles(finishOf(design).inlay, [18, 12], BEST_SHAPER, names, 'Board');
    expect(files.map((f) => f.name)).toEqual(['Board - pockets.svg', 'Board - test pockets.svg', 'Board - Black walnut pieces.svg', 'Board - Padauk pieces.svg', 'Board - inlay pieces.csv']);
    expect(mine[4].summary).toMatch(/^Put ".* - pockets\.svg" on the grid/);
    expect(mine[1].actions!.join(' ')).toMatch(/choose ".* - Black walnut pieces\.svg"/);
    expect(board).not.toMatch(/\s/);
  });

  it('writes a file of the pockets alone, on a piece of scrap just big enough, to try the fit before the board is cut', () => {
    const real = finishOf(design).inlay;
    const size: [number, number] = [mine[0].size[0], mine[0].size[2]];
    const on = placedShapes(real, size, BEST_SHAPER.detailBit);
    const test = testPockets(real, size, BEST_SHAPER.detailBit)!;
    // Every pocket is there, an inch in from the top left corner of the scrap, and the scrap is an inch bigger all round to the quarter above.
    expect(test.shapes.map((s) => s.key)).toEqual(on.map((s) => s.key));
    const x0 = Math.min(...on.map((s) => s.box.x)), y0 = Math.min(...on.map((s) => s.box.y));
    const x1 = Math.max(...on.map((s) => s.box.x + s.box.width)), y1 = Math.max(...on.map((s) => s.box.y + s.box.height));
    expect(Math.min(...test.shapes.map((s) => s.box.x))).toBeCloseTo(1, 9);
    expect(Math.min(...test.shapes.map((s) => s.box.y))).toBeCloseTo(1, 9);
    expect(test.length).toBe(Math.ceil((x1 - x0 + 2) * 4 - 4e-3) / 4);
    expect(test.width).toBe(Math.ceil((y1 - y0 + 2) * 4 - 4e-3) / 4);
    expect(test.length).toBeLessThan(size[0]);
    // Each keeps its shape and its place beside the others: the same outline as on the board, moved.
    test.shapes.forEach((s, i) => {
      expect(s.box.x - test.shapes[0].box.x).toBeCloseTo(on[i].box.x - on[0].box.x, 9);
      expect(boxOf(s.d).width).toBeCloseTo(boxOf(on[i].d).width, 6);
      expect(boxOf(s.d).x).toBeCloseTo(s.box.x, 2);
    });
    // The file is that scrap at true size, its outline a guide, and each pocket an inside cut as in the pockets file, but half as deep: the trial is for the fit, not the depth.
    const text = testPocketsSvg(real, size, BEST_SHAPER.detailBit);
    const mmOf = (v: number) => Math.round(v * 25.4 * 1000) / 1000;
    expect(text).toContain(`width="${mmOf(test.length)}mm" height="${mmOf(test.width)}mm"`);
    expect(text).toContain('id="scrap" data-role="guide"');
    const cutsOf = (svg: string) => [...svg.matchAll(/fill="#ffffff"[^>]*shaper:cutDepth="([^"]+)" id="([^"]+)"/g)].map((m) => ({ deep: m[1], id: m[2] }));
    const inBoard = cutsOf(pocketsSvg(real, size, BEST_SHAPER.detailBit));
    expect(cutsOf(text).map((c) => c.id)).toEqual(inBoard.map((c) => c.id));
    expect(cutsOf(text)).toHaveLength(on.length);
    expect(testDepth(real)).toBe(real.depth / 2);
    expect(inBoard.every((c) => c.deep === `${mmOf(real.depth)}mm`)).toBe(true);
    expect(cutsOf(text).every((c) => c.deep === `${mmOf(real.depth / 2)}mm`)).toBe(true);
    expect(shaperFiles(real, size, BEST_SHAPER, names, 'Board')[1].text).toBe(text);
    // It follows the wood as measured, as the pockets do: half of the depth that wood gives.
    expect(testPocketsSvg(inlayAsBuilt(real, 0.264), size, BEST_SHAPER.detailBit)).toContain(`shaper:cutDepth="${Math.round((0.2015 / 2) * 25.4 * 1000) / 1000}mm"`);
    // The step that first cuts the board, which is the one that fixes it down, says the fit can be tried first, with which file and on how big a piece.
    const said = mine.find((s) => s.actions!.some((a) => a.startsWith('Lay the board on the bench')))!.summary;
    expect(said).toMatch(/The fit can be tried in scrap before this: "[^"]+ - test pockets\.svg" is the same pockets alone/);
    expect(said).toContain(`on a piece of scrap at least ${inches(test.length)} long and ${inches(test.width)} wide.`);
    // What to check on the scrap is the scrap's own: not the board's edges, nor the board's distances.
    expect(said).toContain('Its blue outline is that piece, not the board, and the pockets are 1″ in from its corner.');
    // No pocket the bit can cut, no file.
    expect(testPockets(NO_INLAY, size, BEST_SHAPER.detailBit)).toBeUndefined();
    expect(testPocketsSvg(NO_INLAY, size, BEST_SHAPER.detailBit)).toBe('');
  });

  it('says what the picture of a step draws on the wood beside the board: a wood\'s pieces on the wood they are routed from, as their file lays them out, and a trial\'s scrap with its pockets and then with the pieces tried in them', () => {
    const real = finishOf(design).inlay;
    const size: [number, number] = [mine[0].size[0], mine[0].size[2]];
    const shapes = placedShapes(real, size, BEST_SHAPER.detailBit);
    for (const wood of ['walnut', 'padauk']) {
      const sheet = sheetFor(wood, shapes, BEST_SHAPER);
      const rout = mine.find((s) => s.title === `Inlay: rout the ${names(wood)} pieces`)!;
      // The one piece of that wood lies beside the board, at the size it was milled to.
      expect(rout.beside).toHaveLength(1);
      expect(rout.beside![0].pieces[0].species).toBe(wood);
      expect(boxSize(bbox(rout.beside![0].pieces))).toEqual([sheet.length, real.stock, sheet.width]);
      // On it is every outline of that wood's file, where the file has it, with the cut the small bit makes round each.
      expect(rout.besideCuts).toEqual([{ outlines: sheet.pieces.map((p) => p.d), kerf: BEST_SHAPER.detailBit }]);
      expect(rout.besideCuts![0].outlines.length).toBeGreaterThan(0);
      for (const d of rout.besideCuts![0].outlines) {
        expect(piecesSvg(sheet, real)).toContain(`d="${movedPath(d, [25.4, 0, 0, 25.4, 0, 0])}"`);
        const at = boxOf(d);
        expect(at.x).toBeGreaterThan(BEST_SHAPER.detailBit);
        expect(at.y).toBeGreaterThan(BEST_SHAPER.detailBit);
        expect(at.x + at.width).toBeLessThan(sheet.length - BEST_SHAPER.detailBit);
        expect(at.y + at.height).toBeLessThan(sheet.width - BEST_SHAPER.detailBit);
      }
    }
    // Milled, the wood is still whole: both pieces lie beside the board with nothing drawn on them. No step of the board itself has wood beside it.
    expect(mine[0].beside).toHaveLength(2);
    expect(mine.filter((s) => s.besideCuts).map((s) => s.title)).toEqual(['Inlay: rout the Black walnut pieces', 'Inlay: rout the Padauk pieces']);
    expect(mine.filter((s) => s.beside).map((s) => s.title)).toEqual(['Inlay: mill the wood for the pieces', 'Inlay: rout the Black walnut pieces', 'Inlay: rout the Padauk pieces']);
    // A trial is made in scrap, so both steps of it show the scrap: the size its first step asks for, in the wood there is most of in the board.
    const test = testPockets(real, size, BEST_SHAPER.detailBit)!;
    const tried = run(withInlay(design, { ...real, test: true }), names).filter((s) => s.finish === 'inlay');
    const trial = tried.filter((s) => s.title.startsWith('Test Inlay: '));
    expect(trial).toHaveLength(2);
    for (const s of trial) {
      expect(s.beside, s.title).toHaveLength(1);
      // The pocket is half as deep as the board's 3/16″, so the scrap need be no thicker than 3/8″.
      expect(boxSize(bbox(s.beside![0].pieces)), s.title).toEqual([test.length, 0.375, test.width]);
      expect(s.beside![0].pieces[0].species, s.title).toBe('maple');
      // The board itself is as it was: nothing is cut in it yet.
      expect(s.inlay, s.title).toBeUndefined();
    }
    // The step that builds the test pocket has one picture, of the scrap as it leaves it: with its pockets, where the file of test pockets has them.
    // In the second step the pieces are tried: each stands in its pocket in its own wood, half way into a pocket half as deep as the board's, which is above the scrap by more than it will be above the board.
    const pockets = [{ outlines: test.shapes.map((s) => s.d) }];
    const tried4 = [{ ...pockets[0], woods: test.shapes.map((s) => s.wood), stands: real.stock - real.depth / 4 }];
    expect(trial.map((s) => s.besideCuts)).toEqual([pockets, tried4]);
    // The knife and one dot are walnut, and the two dots given another wood are padauk.
    expect(tried4[0].woods).toEqual(['walnut', 'padauk', 'padauk', 'walnut']);
    expect(tried4[0].stands).toBeGreaterThan(real.stock - real.depth);
    expect(tried4[0].stands).toBeLessThan(real.stock);
    for (const d of pockets[0].outlines) expect(testPocketsSvg(real, size, BEST_SHAPER.detailBit)).toContain(`d="${movedPath(d, [25.4, 0, 0, 25.4, 0, 0])}"`);
    // The scrap is gone once the board is fixed down.
    expect(tried.filter((s) => !s.title.startsWith('Test Inlay: ') && s.beside).map((s) => s.title)).toEqual(['Inlay: mill the wood for the pieces', 'Inlay: rout the Black walnut pieces', 'Inlay: rout the Padauk pieces']);
  });

  it('with "Cut Test Pocket" ticked, cuts the pockets in scrap first: two steps called "Test Inlay" before the board is scanned, one that builds the test pocket and one that tries the pieces in it, and nothing else changed', () => {
    const real = finishOf(design).inlay;
    const size: [number, number] = [mine[0].size[0], mine[0].size[2]];
    const test = testPockets(real, size, BEST_SHAPER.detailBit)!;
    const tried = run(withInlay(design, { ...real, test: true }), names).filter((s) => s.finish === 'inlay');
    const trial = tried.filter((s) => s.title.startsWith('Test Inlay: '));
    // The trial comes straight before the step that fixes the board down.
    const at = tried.findIndex((s) => (s.actions ?? []).some((a) => a.startsWith('Lay the board on the bench')));
    expect(tried.slice(at - 2, at)).toEqual(trial);
    expect(trial.map((s) => s.title)).toEqual(['Test Inlay: build the test pockets', 'Test Inlay: verify the inlay fits']);
    // Every other step is as it was, but that the step that fixes the board down no longer offers the trial: it has been made.
    const rest = tried.filter((s) => !s.title.startsWith('Test Inlay: '));
    expect(rest.map((s) => s.title)).toEqual(mine.map((s) => s.title));
    const ins = mine.findIndex((s) => s.title === 'Inlay: insert the inlay');
    rest.forEach((s, i) => expect(s, s.title).toEqual(i === 3 ? { ...mine[3], summary: mine[3].summary.replace(/ The fit can be tried in scrap before this: .*? in from its corner\./, '') } : i === ins ? { ...mine[ins], actions: s.actions } : mine[i]));
    // After a trial the offset it found is cut before any piece is tried, and the step that inserts the inlay says so first: without one, the
    // pieces are tried first and the offer of a found offset comes after.
    const [after, plain] = [rest[ins].actions!, mine[ins].actions!];
    expect(after[0]).toMatch(/^Set the "Offset" the test pocket found, with the cut type at "Inside" and the "Depth" at [^,]+, and cut round every wall once more, before any piece is tried\. If that "Offset" was 0, the walls are there already and this cut is not made\./);
    expect(plain[0]).toMatch(/^Clean the dust out of the pockets\. Try each piece in its own pocket/);
    expect(plain[1]).toMatch(/^If you cut a test pocket and found the offset that fits, set that "Offset" now/);
    expect(after.slice(1)).toEqual([plain[0], ...plain.slice(2)]);
    expect(mine[3].summary).toContain('The fit can be tried in scrap before this');
    expect(rest[3].summary).not.toContain('The fit can be tried in scrap');
    // Without the tick there is no such step.
    expect(mine.some((s) => s.title.startsWith('Test Inlay'))).toBe(false);
    // The scrap is the one the file of test pockets is drawn for, and the file is the one the export writes.
    const file = /"([^"]+ - test pockets\.svg)"/.exec(mine[3].summary)![1];
    // The trial is not a tolerance to pass: it is how the offset that fits is found, from a pocket cut tight on purpose.
    expect(trial[0].summary).toMatch(/^Before the board is touched, the pockets are cut in a piece of scrap\. The trial is there to find the "Offset" at which the pieces really fit: the pockets are cut at 0, the size of the pieces themselves, and then wider a little at a time until a piece just starts\./);
    expect(trial.flatMap((s) => [s.summary, ...(s.actions ?? [])]).join(' ')).not.toMatch(/to within/);
    expect(trial[0].summary).toContain(`Take a flat piece of scrap at least ${inches(test.length)} long, ${inches(test.width)} wide and 3/8″ thick, of the board's own wood if there is some`);
    expect(trial[0].summary).not.toContain('BenchPilot');
    expect(trial[0].actions![0]).toBe('Lay the scrap on the bench, its length running left to right, and clamp it so that it cannot move. Keep the clamps clear of where the Origin will run.');
    expect(trial[0].actions!.join(' ')).toContain('On the Origin tap "Scan", then "New Scan", then "Start Scan".');
    // Building the pocket is one step: the scrap is fixed and scanned, the file placed, and the pockets cut, in that order.
    expect(trial[0].summary).toContain(` Fix it down and show it to the Origin. Put "${file}" on the scrap. It is the same pockets alone, half as deep as the board's: the trial is for the fit round the wall and not for the depth, and a piece started in a shallow pocket lifts out again. Its blue outline is the piece of scrap, not the board, and the pockets are 1″ in from its corner. Cut the 4 pockets in the scrap with the 1/8″ up-spiral bit, 3/32″ deep.`);
    const order = [/^Lay the scrap on the bench/, /^On the Origin tap "Scan"/, /^Tap "Import", then "My Files"/, /^Switch the spindle off and unplug it, fit the 1\/8″ up-spiral bit/, /^Wall, pass 1 of/].map((re) => trial[0].actions!.findIndex((a) => re.test(a)));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Its hints are those of all three: the scrap's wood, how the Origin sits on it, the placing tried with the bit up, and the floor of the pocket.
    expect(hintsFor(trial[0], tried).map((h) => h.split(' ').slice(0, 4).join(' '))).toEqual(['The offset that fits', 'The pockets are only', 'The last moment a', 'A small ridge left']);
    expect(trial[0].actions).toContain(`Tap "Import", then "My Files", and choose "${file}". Move the Origin until the blue outline on the screen lies on the scrap, with every pocket on wood, then press the green button to place it.`);
    // The pockets are cut as the board's are, with the small bit alone, but to half the board's depth: 3/32″ where the board's are 3/16″.
    const walls = (s: Stage) => s.screens!.filter((x) => x.name.startsWith('Wall, pass'));
    expect(trial[0].summary).toMatch(/ Cut the 4 pockets in the scrap with the 1\/8″ up-spiral bit, 3\/32″ deep\. In scrap every pocket is cut with this bit alone, where the board's large pocket is cleared with a larger bit first/);
    expect(walls(trial[0]).pop()).toEqual({ ...walls(mine[5]).pop()!, name: `Wall, pass ${walls(trial[0]).length} of ${walls(trial[0]).length}`, depth: '3/32″' });
    expect(walls(mine[5]).pop()!.depth).toBe('3/16″');
    expect(walls(trial[0]).length).toBeGreaterThan(0);
    expect(walls(trial[0]).length).toBeLessThanOrEqual(walls(mine[5]).length);
    expect(trial[0].screens!.every((x) => x.kind === '1/8″ up-spiral')).toBe(true);
    for (const s of trial) for (const screen of s.screens ?? []) expect(s.actions!.filter((a) => a.startsWith(`${screen.name}:`)), `${s.title}: ${screen.name}`).toHaveLength(1);
    expect(trial[0].actions![trial[0].actions!.length - 1]).toBe('Switch the spindle off. Leave the scrap, its clamps and its tape exactly as they are.');
    expect(trial[0].actions!.join(' ')).not.toMatch(/the board/);
    // The trial ends with the pieces tried, in one step: it says what the trial is for, and sets out the cut that widens a tight pocket, with the Origin's screen for it.
    const verify = trial[1];
    expect(verify.summary).toBe('Try every piece in the pocket cut for it in the scrap. The pockets are cut at "Offset" 0, the size of the pieces themselves, so a piece may well not go in yet: that is as it should be. '
      + 'A pocket that is too tight is cut wider by 0.001 inch at a time until its piece just starts, and the "Offset" it starts at is the one the board\'s pockets are cut to. Go by the small steps: a pocket cut too wide cannot be made tighter. The cut that widens it is an "Inside" cut at a small negative "Offset", set out below with the Origin\'s screen as it should read. The pockets are half as deep as the board\'s, which is enough to show the fit: the depth is not tried here.');
    expect(verify.actions).toEqual([
      'Vacuum the dust out of the pockets.',
      'Try each piece in its own pocket, dry, pushing it in only far enough to see that it starts. A piece that fits starts all the way round under light pressure from a finger, binding nowhere. Do not push it home: a piece pressed into a dry pocket may not come out whole.',
      'If every piece starts in the pockets as first cut, the "Offset" that fits is 0, and no wall is cut wider.',
      // What to set, which the owner had to ask at the bench: an "Inside" cut, at the trial's own depth, a small step outward at a time.
      'Fit cut: for a piece that will not start, tap its outline, leave the cut type at "Inside" and the "Depth" at 3/32″, set "Offset" to −0.001 inch, and cut round the wall again. Try the piece. If it is still tight, go to −0.002 inch, then −0.003 inch, and so on by the same small step. A negative offset moves an "Inside" cut outward from the outline, and so makes the pocket bigger.',
      'The cut type for a fit is "Inside", and neither "On-line" nor "Outside". "On-line" puts the middle of the bit on the outline, which cuts half the bit\'s width past it and spoils the pocket. "Outside" is the cut round a piece. Before the cut is made, the cut line on the screen should lie just outside the outline: if it lies inside it, the offset has the wrong sign.',
      expect.stringMatching(/^Each fit cut is made as the wall was: switch the spindle on, put the Origin over the outline, press the green button to plunge, .* Then switch the spindle off before the piece is tried\.$/),
      'Write down the "Offset" at which every piece starts, or 0 if they started as first cut. It is the "Offset" the pockets in the board are fitted from.',
      'Switch the spindle off, and peel off the ShaperTape and unclamp the scrap. Keep the scrap: its pockets show how the fit was found.',
    ]);
    // The step shows the Origin's screen set for that cut: "Inside", the first fit step outward, the trial's depth, the small bit.
    expect(verify.screens).toEqual([{ name: 'Fit cut', type: 'Inside', offset: '−0.001 inch', depth: '3/32″', bit: trial[0].screens![0].bit, kind: '1/8″ up-spiral' }]);
    // It has a picture as well: the scrap with the pieces standing in its pockets.
    expect(verify.besideCuts![0].stands).toBeGreaterThan(0);
    // The depth is the one the step that cut the pockets set, in its words: by hand that is the last pass round the wall, so the trial never gives a pocket two depths.
    const set = (write: Parameters<typeof showStep>[2]) => /set "Depth" to ([^.,]+)\./.exec(showStep(trial[0].actions!.filter((a) => /^Wall, pass/.test(a)).pop()!, 'inlay', write))![1];
    expect(set(() => ({ imperial: true, metric: false, step: 1 / 32 } as never))).toBe('3/32″');
    // A shop that works in millimetres is given them.
    /** A shop whose sizes are written to the millimetre. */
    const inMm = () => ({ imperial: false, metric: true, decimal: false, step: 1 / 25.4 });
    expect(showStep(trial[0].summary, 'inlay', inMm)).toContain(`with the 1/8″ up-spiral bit, ${set(inMm)} deep.`);
    expect(set(inMm)).toMatch(/^[\d.]+ mm$/);
    // The depth is not tried in scrap: no step of the trial measures it.
    expect(trial.flatMap((s) => s.actions ?? []).join(' ')).not.toMatch(/depth rod|Check how deep/);
    // The cut for a piece that does not fit is in the step. Its hints say the rest: that the pocket is shallow on purpose, what to do about anything else, and what experience adds.
    const hints = hintsFor(verify, tried);
    expect(hints).toHaveLength(4);
    expect(hints.join(' ')).not.toContain('its pocket is too small');
    expect(hints.slice(0, 2)).toEqual([
      'The test pocket is half as deep as the board\'s, on purpose. A piece that starts in it fits, and lifts out again more easily than from a pocket of the whole depth. The trial says nothing of the depth: that is the board\'s own cut.',
      'If anything else is wrong with the fit, adjust what needs it and cut again, in a fresh piece of scrap if this one is used up. The trial is done when the pieces fit in scrap.',
    ]);
    expect(hints[2]).toMatch(/^Too tight at one offset and a little loose at the next is common/);
    expect(hints.join(' ')).not.toMatch(/\b(front|rear)\b|\bthe back\b/);
    // On an Origin read in millimetres the step is the one entered there, 0.03 mm, in the summary and in the fit cut; the board's own fit steps are
    // even after it, 0.06 and 0.09: a thousandth of an inch rounded cut by cut would give 0.03, 0.05 and 0.08.
    const metric = run(withInlay(design, { ...real, test: true }), names, { ...BEST_SHAPER, metric: true });
    const inMetric = metric.find((s) => s.title === 'Test Inlay: verify the inlay fits')!;
    expect(showStep(inMetric.summary, 'inlay', inMm)).toContain('is cut wider by 0.03 mm at a time');
    expect(showStep(inMetric.actions!.find((a) => a.startsWith('Fit cut:'))!, 'inlay', inMm)).toContain('set "Offset" to −0.03 mm, and cut round the wall again. Try the piece. If it is still tight, go to −0.06 mm, then −0.09 mm, and so on by the same small step.');
    expect(showStep(inMetric.screens![0].offset, 'inlay', inMm)).toBe('−0.03 mm');
    expect(showStep(metric.find((s) => s.title === 'Inlay: insert the inlay')!.actions!.join(' '), 'inlay', inMm)).toContain('set "Offset" to −0.03 mm, and cut round the wall again. Try the piece. If it is still tight, go to −0.06 mm, then −0.09 mm, and so on by the same small step.');
    // In inches the step is the thousandth it always was.
    expect(mine[6].actions![2]).toContain('set "Offset" to −0.001 inch, and cut round the wall again. Try the piece. If it is still tight, go to −0.002 inch, then −0.003 inch');
    // A shop whose fit step is coarser is told what that costs beside the trial, as beside the board, and the fit cut counts by its step.
    const coarse = run(withInlay(design, { ...real, test: true }), names, { ...BEST_SHAPER, fitStep: 0.003 });
    const coarseFit = coarse.find((s) => s.title === 'Test Inlay: verify the inlay fits')!;
    const coarseHints = hintsFor(coarseFit, coarse);
    expect(coarseFit.actions!.find((a) => a.startsWith('Fit cut:'))).toContain('set "Offset" to −0.003 inch, and cut round the wall again');
    expect(coarseHints[2]).toMatch(/^A pocket cut wider 0\.003 inch at a time is easy to take past the fit/);
    // The board is not drawn with pockets while they are only in scrap, and no step says "front" or "rear".
    for (const s of trial) {
      expect(s.inlay, s.title).toBeUndefined();
      expect(s.lies, s.title).toBeUndefined();
      expect(`${s.summary} ${(s.actions ?? []).join(' ')}`, s.title).not.toMatch(/\b(front|rear)\b|\bthe back\b/);
    }
    // On a Workstation the scrap goes on the Shelf, and comes off it.
    const onShelf = run(withInlay(design, { ...real, test: true }), names, { ...BEST_SHAPER, workstation: true }).filter((s) => s.title.startsWith('Test Inlay: '));
    expect(onShelf[0].actions![0]).toBe('Fix the scrap to the Shelf of the Workstation, its length running left to right: thin double-sided tape under it, or clamps kept clear of where the Origin will run.');
    expect(onShelf[0].actions![1]).toMatch(/^Bring the top of the scrap level with the Workstation's tape/);
    expect(onShelf[0].actions![onShelf[0].actions!.length - 1]).toBe('Switch the spindle off. Leave the scrap and the Shelf exactly as they are.');
    expect(onShelf[1].actions!.at(-1)).toBe('Switch the spindle off, and take the scrap off the Workstation. Keep the scrap: its pockets show how the fit was found.');
    // The trial follows the wood as measured, as the pockets do: thicker wood, deeper pockets, and a trial half as deep as those, 0.2015 inch here.
    const asBuilt = run({ ...withInlay(design, { ...real, test: true }), built: { inlay: 0.264 } }, names).filter((s) => s.title.startsWith('Test Inlay: '));
    expect(asBuilt[0].summary).toMatch(/with the 1\/8″ up-spiral bit, 0\.100[78] inch deep\./);
    expect(asBuilt[1].besideCuts![0].stands).toBeCloseTo(0.264 - 0.2015 / 4, 9);
    // One pocket is one pocket.
    const single = run(withInlay(design, { ...withoutShapes(real, test.shapes.slice(1).map((s) => s.key)), test: true }), names).filter((s) => s.title.startsWith('Test Inlay: '));
    expect(single.map((s) => s.title)).toEqual(['Test Inlay: build the test pocket', 'Test Inlay: verify the inlay fits']);
    expect(single[0].actions!.join(' ')).toContain('with the pocket on wood');
    expect(single[0].summary).not.toContain('every pocket');
    expect(single[0].summary).toMatch(/^Before the board is touched, the pocket is cut in a piece of scrap\. The trial is there to find the "Offset" at which the pieces really fit: the pocket is cut at 0/);
    expect(single[1].summary).toMatch(/^Try the piece in the pocket cut for it in the scrap\. The pocket is cut at "Offset" 0/);
    expect(single[1].actions![0]).toBe('Vacuum the dust out of the pocket.');
    expect(single[1].summary).toContain('The pocket is half as deep as the board\'s, which is enough to show the fit: the depth is not tried here.');
    expect(single[1].actions!.at(-2)).toBe('Write down the "Offset" at which the piece starts, or 0 if it started as first cut. It is the "Offset" the pockets in the board are fitted from.');
    // The tick is kept in a saved design, and anything but a plain yes is no.
    expect(inlayOf(JSON.parse(JSON.stringify({ ...real, test: true }))).test).toBe(true);
    expect(inlayOf(JSON.parse(JSON.stringify(real))).test).toBeUndefined();
    expect(inlayOf({ ...real, test: 'yes' }).test).toBeUndefined();
    expect(validateDesign(JSON.parse(JSON.stringify(withInlay(design, { ...real, test: true }))))!.finish!.inlay!.test).toBe(true);
    // The files are the same with it or without: the trial is cut from the file that was always written.
    expect(shaperFiles({ ...real, test: true }, size, BEST_SHAPER, names, 'Board')).toEqual(shaperFiles(real, size, BEST_SHAPER, names, 'Board'));
  });

  it('follows the setup under Tools', () => {
    const other = run(design, names, { ...BEST_SHAPER, detailBit: 0.0625, speed: 5, pass: 0.0625, rough: 0.03, fitStep: 0.002 }).filter((s) => s.finish === 'inlay');
    const text = other.flatMap((s) => s.actions ?? []).join('\n');
    expect(text).toContain('fit the 1/16″ up-spiral bit');
    expect(text).toContain('speed dial on the spindle to 5');
    expect(text).toContain('+0.03 inch');
    expect(text).toContain('−0.002 inch');
    expect(text).toContain('pass 4 of 4');
  });

  it('shows the pockets from the step that cuts them, and the pieces in them from the step that inserts them on', () => {
    expect(mine[2].inlay).toBeUndefined();
    expect(mine[4].inlay).toMatchObject({ filled: false });
    expect(mine[4].inlay!.shapes).toHaveLength(1);
    expect(mine[5].inlay!.shapes).toHaveLength(4);
    // The step that inserts the inlay has one picture, of the board as that step leaves it: every piece in its pocket.
    expect(mine[6].inlay!.filled).toBe(true);
    expect(mine[7].inlay).toEqual(mine[6].inlay);
    expect(mine).toHaveLength(8);
    // The step that attaches the board shows it with nothing cut.
    expect(mine[3].inlay).toBeUndefined();
    // Every later cut and the finished board still carry it.
    for (const s of stages.slice(stages.indexOf(mine[7]) + 1)) expect(s.inlay).toEqual(mine[7].inlay);
    expect(mine[6].inlay!.shapes.map((s) => s.wood)).toEqual(['walnut', 'padauk', 'padauk', 'walnut']);
  });

  it('asks for the wood of the pieces, which the cut list then carries', () => {
    expect(mine[0].stock).toEqual([
      { species: 'walnut', count: 1, thickness: 0.25, width: 4, length: 10, use: 'Inlay' },
      { species: 'padauk', count: 1, thickness: 0.25, width: 2.25, length: 3, use: 'Inlay' },
    ]);
    expect(buildCutList(stages, design).lines.filter((l) => l.use === 'Inlay')).toHaveLength(2);
  });

  it('takes its place among the finishing steps when it is moved, and the cuts after it still show it', () => {
    const f = finishOf(design);
    const moved = run({ ...design, finish: { ...f, order: ['corners', 'chamfer', 'inlay', 'roundover', 'groove'] } }, names).filter((s) => s.finish);
    // Its wood is still milled first of all, before the board is measured: the wood is measured in that same step. It is milled beside the board as the recipe left it.
    expect(moved.slice(0, 3).map((s) => s.title)).toEqual(['Inlay: mill the wood for the pieces', 'Design meets reality', 'Corner detail']);
    expect(moved[0].slices).toBe(moved[1].slices);
    expect(moved[0].groovePath).toBeUndefined();
    const later = moved.slice(2);
    const order = later.map((s) => s.finish).filter((p, i, all) => p !== all[i - 1]);
    expect(order).toEqual(['corners', 'chamfer', 'inlay', 'roundover', 'groove', 'sand']);
    // The cuts before it have no inlay on them, and those after it do.
    expect(later.find((s) => s.finish === 'chamfer')!.inlay).toBeUndefined();
    expect(later.find((s) => s.finish === 'roundover')!.inlay?.filled).toBe(true);
    // The pockets are cut in the board as the corners left it.
    expect(later.find((s) => s.finish === 'inlay')!.slices).toBe(later.find((s) => s.finish === 'chamfer')!.slices);
  });

  it('is a step only when it is on and has something in it', () => {
    expect(run(withInlay(defaultDesign(), { ...inlay, on: false })).some((s) => s.finish === 'inlay')).toBe(false);
    expect(run(withInlay(defaultDesign(), { ...NO_INLAY, on: true })).some((s) => s.finish === 'inlay')).toBe(false);
    // With every other finishing step off, an inlaid board is still sanded and oiled.
    const bare = run({ ...design, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, on: false }, chamfer: { on: false, size: 0.25 }, corners: { on: false, radius: 0.5 }, roundover: { on: false, radius: 0.125 } } });
    expect(bare[bare.length - 1].finish).toBe('sand');
    expect(bare[bare.length - 1].inlay?.filled).toBe(true);
  });

  it('says what cannot be cut', () => {
    const size: [number, number, number] = [18, 1.25, 12];
    expect(inlayProblems(inlay, size, BEST_SHAPER)).toBeUndefined();
    expect(inlayProblems(withArtSet(inlay, 'art-1', { x: 6 }), size, BEST_SHAPER)).toMatch(/1 outline is not wholly on the board/);
    expect(inlayProblems(withArtSet(inlay, 'art-1', { scale: 0.25 }), size, BEST_SHAPER)).toMatch(/3 outlines are narrower than the 1\/8″ bit/);
    expect(inlayProblems({ ...inlay, depth: 0.25 }, size, BEST_SHAPER)).toMatch(/would sit below the top of a pocket/);
    // The pieces must stand above the board, where wood varies in thickness: 0.3 mm at the least, which is wood 6.1 mm thick in a pocket 5.8 mm deep.
    const mm = (v: number) => v / 25.4;
    expect(inlayProblems({ ...inlay, stock: mm(6.1), depth: mm(5.8) }, size, BEST_SHAPER)).toBeUndefined();
    expect(inlayProblems({ ...inlay, stock: mm(6.1), depth: mm(6) }, size, BEST_SHAPER))
      .toBe('The pieces would stand only 0.004″ above the board. Inlay wood is not all one thickness, and a piece that sits low cannot be brought up: leave at least 0.012″, which is sanded down in no time. Make the pocket a little shallower, or the wood thicker.');
    expect(inlayProblems({ ...inlay, depth: 1.1, stock: 1.2 }, size, BEST_SHAPER)).toMatch(/leaves less than 1\/4″/);
    const off = run(withInlay(defaultDesign(), withArtSet(inlay, 'art-1', { x: 60 })));
    expect(off.find((s) => s.finish === 'inlay')!.warning).toMatch(/not wholly on the board/);
  });

  it('cuts in passes no deeper than the setup allows, the last at the full depth', () => {
    expect(passes(0.1875, 0.125)).toEqual([0.09375, 0.1875]);
    expect(passes(0.125, 0.125)).toEqual([0.125]);
    expect(passes(0.25, 0.0625)).toEqual([0.0625, 0.125, 0.1875, 0.25]);
    // A pass depth no sixty-fourth fits under: the steps are even, none over it and none repeated.
    const fine = passes(0.1875, 0.01);
    expect(fine).toHaveLength(19);
    expect(Math.max(...fine.map((d, i) => d - (i ? fine[i - 1] : 0)))).toBeLessThanOrEqual(0.0101);
    expect(new Set(fine).size).toBe(19);
    // A 1 mm pass in a 3/16″ pocket: five passes, each under a millimetre.
    const metric = passes(0.1875, 1 / 25.4);
    expect(Math.max(...metric.map((d, i) => d - (i ? metric[i - 1] : 0)))).toBeLessThanOrEqual(1 / 25.4 + 1e-9);
  });

  it('sorts pockets by how they are cut: cleared first, emptied by their wall, or too narrow', () => {
    const [knife, dot] = placedShapes(inlay, [18, 12]);
    expect(pocketKind(knife, BEST_SHAPER)).toBe('large');
    // A dot two bits across is emptied by the cut round its wall.
    expect(pocketKind(dot, BEST_SHAPER)).toBe('tiny');
    expect(pocketKind(dot, { ...BEST_SHAPER, detailBit: 0.0625 })).toBe('small');
    expect(pocketKind(dot, { ...BEST_SHAPER, detailBit: 0.25 })).toBe('never');
  });

  /** A drawing of one outline, placed at its true size on an 18″ × 12″ board. */
  const outline = (d: string, width: number, height: number) => placedShapes(withArtSet(inlayOfSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}in" height="${height}in" viewBox="0 0 ${width} ${height}"><path d="${d}" /></svg>`), 'art-1', { scale: 1, x: 1, y: 1 }), [18, 12]);
  /** A comb: a back 4″ long and 1/2″ deep with five teeth 0.4″ wide and 3″ long. Its box is 4″ × 3 1/2″, and a 5/8″ bit cannot get into any of it. */
  const COMB = `M0 0H4V0.5H${[3.6, 2.7, 1.8, 0.9, 0].map((x) => `${x + 0.4}V3.5H${x}V0.5`).join('H')}Z`;
  const wide = { ...BEST_SHAPER, wideBit: 16 / 25.4 };

  it('chooses the bit that clears a pocket by what the bit can reach inside the outline, not by the box round it', () => {
    const [comb] = outline(COMB, 4, 3.5), [slab] = outline('M0 0H4V3.5H0Z', 4, 3.5);
    // The box of each is the same, and wide enough for the widest bit four times over.
    expect(comb.box.width).toBeCloseTo(slab.box.width, 6);
    expect(reachOf(slab.d, 16 / 25.4).reached / reachOf(slab.d, 16 / 25.4).area).toBeGreaterThan(0.98);
    expect(reachOf(comb.d, 16 / 25.4).reached).toBe(0);
    expect(reachOf(comb.d, 0.25).reached / reachOf(comb.d, 0.25).area).toBeGreaterThan(0.95);
    expect(clearingBit(slab, wide)).toBeCloseTo(16 / 25.4, 9);
    expect(clearingBit(comb, wide)).toBe(0.25);
    // With no wider bit set the clearing bit does both, and with teeth too thin for it the detail bit does.
    expect(clearingBit(slab, BEST_SHAPER)).toBe(0.25);
    expect(clearingBit(comb, { ...BEST_SHAPER, clearBit: 0.5 })).toBe(0.125);
    expect(pocketKind(comb, { ...BEST_SHAPER, clearBit: 0.5 })).toBe('small');
    // A pocket a bit can reach all of but has no room to move in is not worth the change of bit: a 3/8″ square for the 1/4″ bit.
    const [nib] = outline('M0 0H0.375V0.375H0Z', 0.375, 0.375);
    expect(clearingBit(nib, BEST_SHAPER)).toBe(0.125);
  });

  it('gives each larger bit its own step, says how much of the pockets it reaches, and leaves the rest to the small bit', () => {
    const both = inlayOfSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="9in" height="3.5in" viewBox="0 0 9 3.5"><path d="${COMB}" /><path d="M5 0H8V1.5H9V1.9H8V3.5H5Z" /></svg>`);
    const steps = run(withInlay(defaultDesign(), withArtSet(both, 'art-1', { scale: 1, x: 1, y: 1 })), names, wide).filter((s) => s.finish === 'inlay');
    const titles = steps.map((s) => s.title);
    const at = titles.indexOf('Inlay: clear the large pockets with the 0.63″ bit');
    expect(titles.slice(at, at + 3)).toEqual(['Inlay: clear the large pockets with the 0.63″ bit', 'Inlay: clear the large pockets with the 1/4″ bit', 'Inlay: rout the small pockets and every wall']);
    // The wide bit is a straight one, named by its size; each step's picture is that bit's pockets alone, which its words point to.
    // The board is attached in the step before them. The first of them is the first cut of the pockets, so it is the one that starts with placing their file: the next goes on with the board as it lies.
    expect(steps[at - 1].title).toBe('Tape and scan the board');
    expect(steps[at].actions![0]).toMatch(/^Tap "Import", then "My Files"/);
    expect(steps[at].actions!.join('\n')).toContain('fit the 0.63″ bit');
    expect(steps[at + 1].actions!.join('\n')).not.toMatch(/Lay the board on the bench|tap "Scan"|Tap "Import"/);
    expect(steps[at].inlay!.shapes).toHaveLength(1);
    expect(steps[at + 1].actions![0]).toContain('fit the 1/4″ up-spiral bit');
    expect(steps[at + 1].inlay!.shapes).toHaveLength(1);
    expect(steps[at + 1].actions!.join('\n')).toContain("Tap the large outline shown in this step's picture, and set its cut type to \"Pocket\"");
    // A 2″ square with a tail 0.2″ wide and 2″ long: the 1/4″ bit cannot get into the tail, which is a tenth of the pocket.
    const tailed = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="4in" height="2in" viewBox="0 0 4 2"><path d="M0 0H2V0.9H4V1.1H2V2H0Z" /></svg>');
    const clear = run(withInlay(defaultDesign(), withArtSet(tailed, 'art-1', { scale: 1, x: 1, y: 1 })), names).find((s) => s.title === 'Inlay: clear the large pockets')!;
    // The Origin also keeps the bit a quarter of its width back from the wall all the way round, so less is cleared than the bit could reach.
    expect(clear.summary).toMatch(/This clears about (\d+)% of it: the Origin keeps the bit back from the wall all the way round, and out of any part narrower than the bit\. What is left is for the 1\/8″ bit, in the next step\./);
    const cleared = Number(/about (\d+)% of it/.exec(clear.summary)![1]);
    expect(cleared).toBeLessThan(91);
    expect(cleared).toBeGreaterThan(70);
    // A neck 0.3″ wide: wider than the two widths of the 1/8″ bit that a cut round the wall takes, and too narrow for the 1/4″ bit kept 1/16″ back from each wall.
    // With no margin the two between them empty it; with the Origin's margin a strip is left down its middle, so the small bit clears it first.
    const necked = placedShapes(withArtSet(inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="4in" height="2in" viewBox="0 0 4 2"><path d="M0 0H2V0.85H4V1.15H2V2H0Z" /></svg>'), 'art-1', { scale: 1, x: 0, y: 0 }), [18, 12])[0].d;
    expect(leftOf(necked, 0.25, 0.125)).toBeLessThan(1e-3);
    expect(leftOf(necked, 0.25, 0.125, 0.0625)).toBeGreaterThan(0.05);
    const neckWall = run(withInlay(defaultDesign(), withArtSet(inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="4in" height="2in" viewBox="0 0 4 2"><path d="M0 0H2V0.85H4V1.15H2V2H0Z" /></svg>'), 'art-1', { scale: 1, x: 0, y: 0 })), names).find((s) => /every wall$/.test(s.title))!;
    expect(neckWall.actions!.join('\n')).toContain('set its cut type to "Pocket"');
    expect(neckWall.actions!.some((a) => /^Clearing, pass 1 of/.test(a))).toBe(true);
    // The slab has a tail 0.4″ wide that the wide bit cannot enter and the cut round the wall will not empty: the
    // small bit clears it first. The comb's teeth are all reached by the 1/4″ bit but for their corners, which the wall's cut takes.
    expect(leftOf(placedShapes(withArtSet(both, 'art-1', { scale: 1, x: 1, y: 1 }), [18, 12])[0].d, 0.25, 0.125)).toBeLessThan(1e-3);
    // The outline is named by what was done to it, so it can be found: the one a larger bit has been in.
    expect(steps[at + 2].actions!.join('\n')).toContain('Tap the one large outline cleared with a larger bit that still has wood standing in its narrow parts, and set its cut type to "Pocket"');
    // Both clearings say to plunge again beyond a neck the bit is not carried through, and the grid's step to see tape where it probes.
    for (const s of [steps[at], steps[at + 2]]) expect(s.actions!.join('\n')).toContain('At every depth, lift the bit and plunge again in each such part.');
    expect(steps[at - 1].actions!.join('\n')).toContain('the Origin must see tape at each as it must where it cuts');
    // A step's summary gives the depth its passes end at, not that depth rounded: 0.2277 inch is 5.78 mm in both.
    const fine = run(withInlay(defaultDesign(), { ...withArtSet(both, 'art-1', { scale: 1, x: 1, y: 1 }), depth: 0.2277, stock: 0.268 }), names).filter((s) => /^Inlay: (clear|rout the small)/.test(s.title));
    expect(fine.length).toBeGreaterThan(0);
    for (const s of fine) expect(s.summary).toContain('0.2277 inch deep');
    // With the 1/4″ and 1/8″ bits alone nothing is left for the small bit to clear: the walls are all it cuts.
    expect(run(withInlay(defaultDesign(), withArtSet(both, 'art-1', { scale: 1, x: 1, y: 1 })), names).find((s) => /every wall$/.test(s.title))!.actions!.join('\n')).not.toContain('"Pocket"');
  });

  it('writes the steps for the flutes of the bits: a shallow first cut round the wall with a bit that lifts, none with one that presses down', () => {
    const wallOf = (flutes: Partial<typeof BEST_SHAPER>) => run(design, names, { ...BEST_SHAPER, ...flutes }).find((s) => /every wall$/.test(s.title))!;
    const walls = (s: Stage) => s.actions!.filter((a) => /^Wall, pass/.test(a));
    const up = wallOf({}), down = wallOf({ detailFlute: 'down' }), comp = wallOf({ detailFlute: 'compression' }), straight = wallOf({ detailFlute: 'straight' });
    expect(walls(up)).toHaveLength(3);
    expect(walls(up)[0]).toContain('Wall, pass 1 of 3: set "Depth" to 1/32″, a shallow cut that leaves the top edge clean.');
    expect(up.summary).toContain('An up-spiral bit lifts the wood\'s fibres at the top edge of a cut');
    expect(walls(comp)).toHaveLength(3);
    expect(comp.summary).toContain('The tip of a compression bit is up-spiral');
    expect(comp.actions!.join('\n')).toContain('fit the 1/8″ compression bit');
    expect(walls(down)).toHaveLength(2);
    expect(walls(down)[0]).toContain('Wall, pass 1 of 2: set "Depth" to 3/32″.');
    expect(down.summary).toContain('A down-spiral bit presses its dust down into the pocket');
    expect(down.summary).not.toContain('lifts');
    expect(down.actions!.join('\n')).toContain('fit the 1/8″ down-spiral bit');
    expect(walls(straight)).toHaveLength(2);
    expect(straight.actions!.join('\n')).toContain('fit the 1/8″ bit');
    // The clearing bit is named with its own flutes, and the pieces say what a down-spiral bit does with its dust.
    const all = run(design, names, { ...BEST_SHAPER, clearFlute: 'down', detailFlute: 'down' }).filter((s) => s.finish === 'inlay');
    expect(all.find((s) => s.title === 'Inlay: clear the large pockets')!.actions!.join('\n')).toContain('fit the 1/4″ down-spiral bit');
    expect(all[1].summary).toContain('vacuum the cut out between passes');
    expect(mine[1].summary).toContain('An up-spiral bit pulls upward on a piece as it comes free');
  });
});

describe('the files for the Origin', () => {
  const inlay = withWood(inlayOfSvg(KNIFE), ['art-1/shape-2', 'art-1/shape-3'], 'padauk');
  const shapes = placedShapes(inlay, [18, 12]);

  it('writes the pockets as inside cuts on the whole board, with the board as a guide', () => {
    const svg = pocketsSvg(inlay, [18, 12]);
    expect(svg).toContain('width="457.2mm" height="304.8mm" viewBox="0 0 457.2 304.8"');
    expect(svg).toContain('<path d="M0 0H457.2V304.8H0Z" fill="none" stroke="#0000ff"');
    expect(svg.match(/fill="#ffffff" stroke="#000000"/g)).toHaveLength(4);
    // The depth of the pocket, 3/16″, is in the file.
    expect(svg.match(/shaper:cutDepth="4\.76\d?mm"/g)).toHaveLength(4);
    expect(svg).toContain('data-wood="padauk"');
    // What it writes it reads back: the same outlines in the same places.
    const back = readSvg(svg);
    expect(back.guide).toEqual({ x: 0, y: 0, width: 18, height: 12 });
    back.shapes.forEach((s, i) => {
      expect(s.box.x).toBeCloseTo(shapes[i].box.x, 3);
      expect(s.box.y).toBeCloseTo(shapes[i].box.y, 3);
      expect(s.box.width).toBeCloseTo(shapes[i].box.width, 3);
    });
  });

  it('lays one wood\'s pieces on a piece of it, clear of each other and of its edge', () => {
    const sheet = sheetFor('padauk', shapes, BEST_SHAPER);
    expect([sheet.width, sheet.length]).toEqual([2.25, 3]);
    expect(sheet.pieces).toHaveLength(2);
    const [a, b] = sheet.pieces;
    expect(a.x).toBe(1);
    expect(a.y).toBe(1);
    expect(b.x - (a.x + a.shape.box.width)).toBeCloseTo(0.375);
    for (const p of sheet.pieces) {
      const box = boxOf(p.d);
      expect(box.x).toBeCloseTo(p.x, 3);
      expect(box.x + box.width).toBeLessThanOrEqual(sheet.length - 1 + 1e-3);
      expect(box.y + box.height).toBeLessThanOrEqual(sheet.width - 1 + 1e-3);
    }
    const svg = piecesSvg(sheet, inlay);
    expect(svg).toContain('width="76.2mm" height="57.15mm"');
    expect(svg).toContain('data-stock="padauk"');
    expect(svg.match(/fill="#000000" stroke="#000000"/g)).toHaveLength(2);
    // Cut a hundredth deeper than the wood is thick, to free the piece.
    expect(svg).toContain('shaper:cutDepth="6.604mm"');
  });

  it('lists every piece with its wood, its size and where it goes', () => {
    const rows = piecesCsv(inlay, [18, 12], BEST_SHAPER).trim().split('\n');
    expect(rows[0]).toBe('id,wood,role,width_mm,height_mm,board_x_mm,board_y_mm,sheet_x_mm,sheet_y_mm');
    expect(rows).toHaveLength(5);
    expect(rows[2]).toMatch(/^art-1\/shape-2,padauk,,6\.35,6\.35,/);
  });

  it('has no files for an inlay with nothing in it', () => {
    expect(shaperFiles(NO_INLAY, [18, 12], BEST_SHAPER, (id) => id, 'Board')).toEqual([]);
  });
});

describe('the Shaper setup under Tools', () => {
  it('lists the Origin as a tool, and writes an inlay\'s sizes the way the Origin is read', () => {
    expect(TOOL_LIST.find((t) => t.id === 'shaperOrigin')).toEqual({ id: 'shaperOrigin', name: 'Shaper Origin', jobs: ['inlay', 'groove'] });
    expect(DEFAULT_TOOLS.tools.shaperOrigin.have).toBe(false);
    const design = withInlay(defaultDesign(), inlayOfSvg(KNIFE));
    const wall = run(design).find((s) => /every wall$/.test(s.title))!;
    expect(wall.job).toBe('inlay');
    const metric = writeWith({ ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have: true, measure: 'metric' } } }, { imperial: true, metric: false, decimal: false });
    const pass = wall.actions!.find((a) => /^Wall, pass 3 of 3/.test(a))!;
    expect(pass).toContain('set "Depth" to 3/16″');
    expect(showStep(pass, wall.job, metric)).toContain('set "Depth" to 4.8 mm');
    // The numbers too fine for a rule go into millimetres with the rest, and stay decimal inches for an Origin read in inches.
    const stages = run(design).filter((s) => s.finish === 'inlay');
    const rough = stages.find((s) => /^Inlay: rout the .* pieces$/.test(s.title))!;
    const all = (s: Stage, write = metric) => [s.summary, ...(s.actions ?? [])].map((a) => showStep(a, s.job, write)).join(' ');
    expect(all(rough)).toContain('set "Offset" to +0.51 mm and "Depth" to 3.2 mm');
    expect(all(rough)).toContain('"Depth" to 6.6 mm, which is 0.25 mm more than the wood is thick');
    // A bit keeps its name, which is its size in inches; no other inch is left.
    expect(all(rough)).toContain('with the Origin and the 1/8″ up-spiral bit');
    expect(all(rough)).toContain('fit the 1/8″ up-spiral bit');
    expect(all(rough)).toContain('set it to 3.175 mm, exactly');
    expect(all(rough).replace(/\d+\/\d+″(?= (?:up-spiral )?bit\b)/g, '')).not.toMatch(/\d inch\b|″/);
    // A bit sized in millimetres has no such name: it is written as the length it is.
    expect(showStep('fit the 0.236″ up-spiral bit, 1/4″ deep', 'inlay', metric)).toBe('fit the 6 mm up-spiral bit, 6.3 mm deep');
    expect(all(rough, writeWith(DEFAULT_TOOLS, { imperial: true, metric: false, decimal: false }))).toContain('set "Offset" to +0.02 inch');
    // Milling the wood for the pieces is the saw's and the planer's: its sizes are theirs, in inches here, and the Origin's step names no size of the wood.
    const mill = stages.find((s) => s.title === 'Inlay: mill the wood for the pieces')!;
    expect(mill.job).toBe('mill');
    expect(all(mill)).toMatch(/1\/4″ thick/);
    expect(all(mill)).toMatch(/\d″ wide and [\d /]+″ long/);
    expect(all(mill)).not.toMatch(/ mm/);
    expect(rough.summary).not.toMatch(/×/);
  });

  it('on a Workstation lays no tape on the work: the work is fixed to its Shelf, brought level with its tape and scanned there', () => {
    const design = withInlay(defaultDesign(), inlayOfSvg(KNIFE));
    const said = (stages: Stage[]) => stages.filter((s) => s.finish === 'inlay').flatMap((s) => [s.title, s.summary, ...(s.actions ?? [])]).join('\n');
    const bench = said(run(design)), table = said(run(design, undefined, { ...BEST_SHAPER, workstation: true }));
    expect(bench).toMatch(/Lay the board on the bench top face up/);
    expect(bench).toMatch(/Lay ShaperTape/);
    // The Origin's camera looks forward: the tape goes beyond the cuts, never between them and the person.
    expect(bench).toMatch(/past the cuts on the side away from you/);
    expect(bench).not.toMatch(/nearest you|toward you\b(?! and end A)/);
    expect(bench).not.toMatch(/Workstation/);
    expect(table).toMatch(/Fix the board to the Shelf of the Workstation top face up/);
    expect(table).not.toMatch(/Lay ShaperTape|peel off|its tape exactly|clamp the scrap to the bench/);
    expect(table).toMatch(/Shelf Top of the Workstation/);
    expect(table).toMatch(/slide the Shelf up until the top of the board touches the Support Bar/);
    expect(table).toMatch(/over the Workstation's tape and over the board/);
    expect(table).toMatch(/"Add to Scan"/);
    expect(table).toMatch(/take the board off the Workstation/);
    // The same steps either way: only how the work is held and shown to the Origin differs.
    expect(run(design, undefined, { ...BEST_SHAPER, workstation: true }).length).toBe(run(design).length);
  });

  it('cuts the juice groove with the Origin when Tools says so: no template, a rectangle drawn on the tool, an inside offset, passes and a last pass a hair deeper', () => {
    // The Origin is not the groove's tool until it is in the shop and chosen for it.
    const shop = (have: boolean, groove: 'routerTable' | 'shaperOrigin') => ({ ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have, measure: 'metric' as const } }, jobs: { ...DEFAULT_TOOLS.jobs, groove } });
    expect(originFor(DEFAULT_TOOLS).groove).toBe(false);
    expect(originFor(shop(false, 'shaperOrigin')).groove).toBe(false);
    expect(originFor(shop(true, 'routerTable')).groove).toBe(false);
    expect(toolFor(shop(true, 'shaperOrigin'), 'groove')).toBe('shaperOrigin');
    const origin = originFor(shop(true, 'shaperOrigin'));
    expect(origin.groove).toBe(true);

    // The owner's groove: a 19 mm bit, 12.7 mm in from the edge, 6 mm deep, not moved to suit the pattern.
    const base = defaultDesign();
    const groove = { ...finishOf(base).groove, on: true, align: false, inset: 0.5, width: 19 / 25.4, depth: 6 / 25.4, cornerRadius: 0 };
    const design: Design = { ...base, finish: { ...finishOf(base), groove, template: { on: true, stripWidth: 2, thickness: 0.5 } } };
    const routed = run(design), cut = run(design, undefined, origin);
    expect(routed.filter((s) => s.finish === 'template').length).toBe(1);
    expect(routed.filter((s) => s.finish === 'groove').map((s) => s.title)).toEqual(['Juice groove']);
    expect(cut.some((s) => s.finish === 'template')).toBe(false);
    const mine = cut.filter((s) => s.finish === 'groove');
    // Two steps: the board is attached, which is taped, scanned and its grid set, and the groove is cut, which starts with the rectangle drawn on the tool.
    expect(mine.map((s) => s.title)).toEqual(['Tape and scan the board', 'Juice groove: rout the groove']);
    expect(mine.every((s) => s.job === 'groove' && s.actions!.length > 0)).toBe(true);
    const attach = [/^Lay the board on the bench top face up, with edge B toward you and end A on your left/, /^Lay ShaperTape/, /^On the Origin tap "Scan", then "New Scan"/, /^Tap "Design", then "Grid"/, /^Point 3: touch end A, near edge B/]
      .map((re) => mine[0].actions!.findIndex((a) => re.test(a)));
    expect(attach.every((n) => n >= 0), JSON.stringify(attach)).toBe(true);
    expect(attach).toEqual([...attach].sort((a, b) => a - b));
    expect(mine[0].summary).toBe('Fix the board down and show it to the Origin: it is clamped, taped and scanned, and two of its edges are touched so that the Origin knows where it lies. The board must not move until the groove is cut.');
    expect(mine[0].actions!.join(' ')).not.toMatch(/Rectangle|juice groove \(round-bottomed\) bit/);
    // The board has no groove in it until the step that cuts it.
    const count = (s: Stage) => s.slices.flatMap((sl) => sl.pieces).length;
    expect(count(mine[1])).toBeGreaterThan(count(mine[0]));
    expect(mine[0].groovePath).toBeUndefined();
    const [X, , Z] = mine[1].size;
    // As the Origin reads, in millimetres here.
    const metric = writeWith(shop(true, 'shaperOrigin'), { imperial: true, metric: false, decimal: false });
    const said = (s: Stage) => s.actions!.map((a) => showStep(a, s.job, metric));
    /** A size as the instructions write it for the Origin. */
    const mm = (v: number) => showStep(inches(v), 'groove', metric);
    // The rectangle is the board, on the grid's zero.
    const draw = said(mine[1]).join(' ');
    // It is drawn and placed before the bit is fitted and anything is cut, and the board comes off at the end.
    const cutOrder = [/^Tap "Design", then "Create", then "Rectangle"\.$/, /^Tap "Place"\.$/, /^Switch the spindle off and unplug it, fit the /, /^Tap the rectangle and set its cut type to "Inside"/, /^Pass 1 of 3/, /^Final pass/, /^Switch the spindle off\. Peel off the ShaperTape and unclamp the board\.$/]
      .map((re) => said(mine[1]).findIndex((a) => re.test(a)));
    expect(cutOrder.every((n) => n >= 0), JSON.stringify(cutOrder)).toBe(true);
    expect(cutOrder).toEqual([...cutOrder].sort((a, b) => a - b));
    expect(mine[1].summary).toMatch(/^Draw a rectangle the size of the board on the Origin and put its corner on the grid's zero\. The groove is cut inside it, .* in from its line\. Rout the juice groove in the top with the Origin/);
    expect(draw).toContain('Tap "Design", then "Create", then "Rectangle".');
    expect(draw).toContain(`Tap "Width", type ${mm(X)} and tap "Done". Tap "Height", type ${mm(Z)} and tap "Done". Leave "Radius" at 0.`);
    expect(draw).toContain('Tap "X" and type 0, then tap "Y" and type 0.');
    // The cut: inside, 12.7 mm in, 2 mm at a time to 6 mm, then 6.1 mm.
    const rout = said(mine[1]);
    expect(rout.join(' ')).toContain('fit the 19 mm juice groove (round-bottomed) bit');
    expect(rout.join(' ')).toContain('set its cut type to "Inside". Set "Offset" to 12.7 mm.');
    expect(rout.filter((a) => /^Pass \d of 3: set "Depth" to/.test(a)).map((a) => a.match(/"Depth" to ([\d.]+ mm)/)![1])).toEqual(['2 mm', '4 mm', '6 mm']);
    expect(rout.find((a) => /^Final pass/.test(a))).toContain('set "Depth" to 6.1 mm');
    expect(rout.join(' ')).not.toMatch(/AutoPass/);
    expect(mine[1].summary).not.toMatch(/template|jig|rails/);

    // With AutoPass the depth of a pass is set once and the Origin steps down by itself; the last pass is still its own.
    const auto = said(run(design, undefined, { ...origin, autoPass: true }).filter((s) => s.finish === 'groove')[1]);
    expect(auto.some((a) => /^Pass \d of/.test(a))).toBe(false);
    expect(auto.join(' ')).toContain('Set "Depth" to 6 mm. Tap the AutoPass button');
    expect(auto.join(' ')).toContain('set "Pass Depth" to 2 mm: 3 passes');
    expect(auto.find((a) => /^Final pass/.test(a))).toContain('set "Depth" to 6.1 mm');

    // A groove not the same distance from every edge, or one that turns its corners: the rectangle is the groove's outer edge, placed by numbers, and the offset is 0.
    const turned = run({ ...design, finish: { ...design.finish!, groove: { ...groove, cornerRadius: 0.5 } } }, undefined, origin).filter((s) => s.finish === 'groove');
    const outer = said(turned[1]).join(' ');
    expect(outer).toContain(`Tap "Width", type ${mm(X - 1)} and tap "Done". Tap "Height", type ${mm(Z - 1)} and tap "Done". Tap "Radius", type ${mm(0.5 + 9.5 / 25.4)} and tap "Done".`);
    expect(outer).toContain('Tap "X" and type 12.7 mm, then tap "Y" and type 12.7 mm.');
    expect(said(turned[1]).join(' ')).toContain('Set "Offset" to 0.');

    // On a Workstation no tape is laid for the groove either.
    const table = run(design, undefined, { ...origin, workstation: true }).filter((s) => s.finish === 'groove');
    expect(table[0].title).toBe('Attach the board to the Workstation');
    expect(table.flatMap((s) => s.actions!).join(' ')).not.toMatch(/Lay ShaperTape|Peel off/);
    // The steps after the groove carry on from the board with the groove in it.
    expect(count(cut[cut.length - 1])).toBeGreaterThanOrEqual(count(mine[1]));
  });

  it('cuts a groove lined up with the pattern from a file of its own: the middle of the groove as a line the Origin follows, placed on the grid', () => {
    const origin = { ...BEST_SHAPER, groove: true };
    const base = defaultDesign(), f = finishOf(base);
    const at = (groove: Partial<typeof f.groove>): Design => ({ ...base, name: 'My board', finish: { ...f, groove: { ...f.groove, on: true, inset: 0.5, width: 0.75, depth: 0.25, cornerRadius: 0, ...groove } } });
    const steps = (d: Design, setup = origin) => run(d, undefined, setup).filter((s) => s.finish === 'groove');
    // Not lined up, it is the rectangle drawn on the tool, as before, and no file is named.
    const plain = steps(at({ align: false }));
    expect(plain.map((s) => s.title)).toEqual(['Tape and scan the board', 'Juice groove: rout the groove']);
    expect(plain[1].actions![0]).toBe('Tap "Design", then "Create", then "Rectangle".');
    expect(plain.flatMap((s) => s.actions!).join(' ')).not.toContain('.svg');
    // Lined up, each side is where the pattern puts it, and the steps load the file instead.
    const lined = steps(at({ align: true }));
    expect(lined.map((s) => s.title)).toEqual(['Tape and scan the board', 'Juice groove: rout the groove']);
    // The file is placed at the start of the step that cuts from it, before the bit is fitted.
    expect(lined[1].actions!.findIndex((a) => a === 'Press the green button to place it.')).toBeLessThan(lined[1].actions!.findIndex((a) => a.includes('juice groove (round-bottomed) bit')));
    expect(lined[1].actions![0]).toBe('Tap "Import", then "My Files", and choose "My-board - juice groove.svg".');
    expect(lined[1].summary).toMatch(/^Put "My-board - juice groove\.svg" on the grid\. It is the whole top of the board with the middle of the groove drawn on it, so with its corner on the grid's zero the groove is where the design has it\. Rout the juice groove in the top with the Origin/);
    const path = lined[1].groovePath!, [X, , Z] = lined[1].size;
    // The pattern has moved the groove: it is not what the plain one is.
    expect(path).not.toEqual(plain[1].groovePath);
    const place = lined[1].actions!.join(' ');
    expect(place).toContain('choose "My-board - juice groove.svg"');
    expect(place).toContain('Tap "X" and type 0, then tap "Y" and type 0.');
    expect(showStep(place, 'groove', writeWith(DEFAULT_TOOLS, { imperial: true, metric: false, decimal: false }))).toContain(`the groove's line should be ${inches(Math.round(path.x0 * 32) / 32)} in from end A and ${inches(Math.round((Z - path.z1) * 32) / 32)} in from edge B`);
    const rout = lined[1].actions!.join(' ');
    // A cut on the line takes no offset on the Origin: none is set, and the screen is drawn with none.
    expect(rout).toContain('check its cut type reads "On-line": the file marks it so. An "On-line" cut takes no offset.');
    expect(rout).not.toContain('Set "Offset"');
    expect(rout).not.toMatch(/"Inside"|rectangle/);
    expect(rout).toMatch(/Pass 1 of \d: set "Depth" to/);
    expect(rout).toContain('Final pass');
    expect(lined[1].summary).toContain('along the line in the file all the way round');
    expect(steps(at({ align: true }), { ...origin, autoPass: true })[1].actions!.join(' ')).toContain('Tap the AutoPass button');
    // The screen for each cut: on the line with no offset, a pass at a time and then the last one deeper.
    const screens = lined[1].screens!;
    expect(screens.every((s) => s.type === 'On-line' && s.offset === 'none' && !s.auto)).toBe(true);
    expect(screens.map((s) => s.name)).toEqual([...screens.slice(0, -1).map((_s, i) => `Pass ${i + 1} of ${screens.length - 1}`), 'Final pass']);
    expect(new Set(screens.map((s) => s.depth)).size).toBe(screens.length);
    // With AutoPass the passes are one screen, with the depth of a pass on it, and the last pass has it off.
    expect(steps(at({ align: true }), { ...origin, autoPass: true })[1].screens!.map((s) => [s.name, !!s.auto])).toEqual([['Every pass but the last', true], ['Final pass', false]]);
    // Inside a rectangle the cut type is "Inside".
    expect(plain[plain.length - 1].screens!.every((s) => s.type === 'Inside')).toBe(true);

    // The file: the board in blue as a guide, and the bit's line in grey with no fill, in millimetres, edge B at the bottom.
    const mm = (v: number) => String(Math.round(v * 25.4 * 1000) / 1000);
    const svg = grooveSvg(path, [X, Z]);
    expect(svg).toContain(`width="${mm(X)}mm" height="${mm(Z)}mm"`);
    expect(svg).toContain(`<path d="M0 0H${mm(X)}V${mm(Z)}H0Z" fill="none" stroke="#0000ff"`);
    expect(svg).toContain(`<path d="M${mm(path.x0)} ${mm(path.z0)}L${mm(path.x1)} ${mm(path.z0)}L${mm(path.x1)} ${mm(path.z1)}L${mm(path.x0)} ${mm(path.z1)}Z" fill="none" stroke="#808080"`);
    expect(svg).toContain(`shaper:cutDepth="${mm(0.25)}mm"`);
    // In the bottom face the board is turned over on its length: what was nearest edge A is at the bottom of the file.
    const under = grooveSvg({ ...path, z0: 1, z1: Z - 2, bottom: true }, [X, Z]);
    expect(under).toContain(`M${mm(path.x0)} ${mm(Z - 1)}L`);
    expect(under).toContain(`L${mm(path.x0)} ${mm(2)}Z`);
    // A corner turned at a radius is a curve, and the line still closes.
    const turned = grooveSvg({ ...path, rc: 0.5 }, [X, Z]);
    expect(turned.match(/C/g)).toHaveLength(4);
    expect(turned).toContain(`M${mm(path.x0 + 0.5)} ${mm(path.z0)}L${mm(path.x1 - 0.5)} ${mm(path.z0)}C`);

    // The tick on the groove's card is the Tools choice: it gives the groove to the Origin, which is then in the shop, or takes it back.
    const given = withGrooveBy(DEFAULT_TOOLS, true);
    expect(given.tools.shaperOrigin.have).toBe(true);
    expect(originFor(given).groove).toBe(true);
    expect(originFor(withGrooveBy(given, false)).groove).toBe(false);
    expect(withGrooveBy(given, false).tools.shaperOrigin.have).toBe(true);
    // In a shop with no router table the groove would fall back to the Origin, so taking it back puts the router table in the shop.
    const noTable = { ...given, tools: { ...given.tools, routerTable: { ...given.tools.routerTable, have: false } } };
    expect(originFor(noTable).groove).toBe(true);
    expect(originFor(withGrooveBy(noTable, false)).groove).toBe(false);
    expect(withGrooveBy(noTable, false).tools.routerTable.have).toBe(true);
  });

  it('cuts the juice groove in the bottom face when asked: the same groove turned over, clear of the bottom edge detail, and never through an inlay in the top', () => {
    const base = defaultDesign();
    const f = finishOf(base);
    const at = (side: 'top' | 'bottom', more: Partial<Design['finish']> = {}, groove: Partial<typeof f.groove> = {}): Design => ({ ...base, finish: { ...f, ...more, groove: { ...f.groove, ...groove, on: true, side } } });
    const cut = (d: Design, shaper = BEST_SHAPER as Parameters<typeof run>[2]) => run(d, undefined, shaper).filter((s) => s.finish === 'groove').pop()!;
    const top = cut(at('top')), under = cut(at('bottom'));
    const T = top.size[1];
    // The same line, and the same wood taken out; what is cut lies at the other face.
    expect(under.groovePath).toEqual({ ...top.groovePath!, bottom: true });
    const volume = (s: Stage) => s.slices[0].pieces.reduce((sum, p) => sum + pieceVolume(p), 0);
    expect(volume(under)).toBeCloseTo(volume(top), 4);
    // With no other touch on the board, the bottom of the groove is the only place a corner lies at its depth: below the top, or above the underside.
    const plain = { chamfer: { ...f.chamfer, on: false }, roundover: { ...f.roundover, on: false }, corners: { ...f.corners, on: false } };
    const d = top.groovePath!.depth;
    /** Whether any corner of the board's pieces lies at a height. */
    const cornerAt = (st: Stage, y: number) => st.slices[0].pieces.some((p) => p.faces.some((face) => face.some((v) => Math.abs(v[1] - y) < 1e-6)));
    const plainTop = cut(at('top', plain)), plainUnder = cut(at('bottom', plain));
    expect([cornerAt(plainTop, T - d), cornerAt(plainTop, d)]).toEqual([true, false]);
    expect([cornerAt(plainUnder, T - d), cornerAt(plainUnder, d)]).toEqual([false, true]);
    expect(top.summary).toMatch(/^Rout a juice groove in the top/);
    expect(under.summary).toMatch(/^With the board bottom face up, rout a juice groove in the bottom face/);
    // It stays clear of the edge detail of its own face.
    const wide = { chamfer: { ...f.chamfer, on: true, size: 0.5 }, roundover: { ...f.roundover, on: false } };
    const close = { inset: 0.375, align: false };
    expect(cut(at('bottom', wide, close)).warning).toMatch(/would cut into the 1\/2″/);
    expect(cut(at('top', wide, close)).warning).toBeUndefined();

    // With the Origin the board is turned over on its length: edge A is toward the person, and the grid is set from it.
    const origin = { ...BEST_SHAPER, groove: true };
    const steps = run(at('bottom'), undefined, origin).filter((s) => s.finish === 'groove');
    expect(steps[0].actions![0]).toContain('bottom face up, with edge A toward you and end A on your left');
    expect(steps[0].actions!.join(' ')).toContain('Point 3: touch end A, near edge A');
    expect(steps[0].actions!.join(' ')).not.toMatch(/touches edge B/);
    expect(steps[1].summary).toContain('in the bottom face');
    expect(run(at('top'), undefined, origin).filter((s) => s.finish === 'groove')[0].actions!.join(' ')).toContain('Point 3: touch end A, near edge B');

    // A groove through an inlay in the same face is said on the groove's step; in the other face it is not.
    const knife = inlayOfSvg(KNIFE);
    // A drawing's place is from the middle of the board: 5″ toward edge B puts this one across the groove.
    const edge = { ...knife, art: knife.art.map((a) => ({ ...a, y: 5 })) };
    const inlaid = (side: 'top' | 'bottom', inlay: Inlay) => cut(at(side, { inlay }));
    expect(inlaid('top', edge).warning).toMatch(/runs through the inlay/);
    expect(inlaid('bottom', edge).warning).toBeUndefined();
    expect(inlaid('top', knife).warning).toBeUndefined();
    expect(inlaid('top', edge).inlay).toBeDefined();
    // The groove's line stays on the later steps, for the view to leave the inlay off where it is cut away.
    const all = run(at('top', { inlay: edge }));
    expect(all[all.length - 1].groovePath).toEqual(top.groovePath);
  });

  it('starts as best practice, and a damaged one is mended to it', () => {
    expect(DEFAULT_TOOLS.shaper).toEqual(BEST_SHAPER);
    expect(validTools({ tools: {} }).shaper).toEqual(BEST_SHAPER);
    expect(validShaper({ clearBit: 0.5, detailBit: 'small', speed: 9, pass: 0.0625, rough: -1, fitStep: 0.002 }))
      .toEqual({ clearBit: 0.5, detailBit: 0.125, speed: 4, pass: 0.0625, rough: 0.02, fitStep: 0.002, groovePass: 2 / 25.4, autoPass: false, workstation: false, wideBit: 0, clearFlute: 'up', detailFlute: 'up', pilot: NO_PILOT });
    // A wider bit and the flutes are kept when they are ones there can be, and are none and up-spiral when not.
    expect(validShaper({ wideBit: 16 / 25.4, clearFlute: 'down', detailFlute: 'compression' })).toMatchObject({ wideBit: 16 / 25.4, clearFlute: 'down', detailFlute: 'compression' });
    expect(validShaper({ wideBit: 3, clearFlute: 'sideways', detailFlute: 7 })).toMatchObject({ wideBit: 0, clearFlute: 'up', detailFlute: 'up' });
    expect(validShaper({ workstation: true }).workstation).toBe(true);
    expect(validShaper({ workstation: 'yes' }).workstation).toBe(false);
  });
});

describe('an inlay fitted to the bit', () => {
  // A sharp-cornered triangle and a round dot, on an 18 by 12 board.
  const drawn = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="4in" height="2in" viewBox="0 0 4 2"><path d="M0 0L3 0.4L0 0.8Z"/><circle cx="3.5" cy="1.5" r="0.25"/></svg>');
  const size: [number, number] = [18, 12];
  const asDrawn: Inlay = { ...drawn, round: false };

  it('is fitted unless the design says not, and a design that says not is kept so', () => {
    expect(inlayOf(JSON.parse(JSON.stringify(drawn))).round).toBeUndefined();
    expect(inlayOf(JSON.parse(JSON.stringify(asDrawn))).round).toBe(false);
    expect(inlayOf({ ...drawn, round: 'no' }).round).toBeUndefined();
  });

  it('places each outline as the bit will cut it: sharp corners rounded, a round dot left as drawn', () => {
    const [sharp, dot] = placedShapes(drawn, size);
    const [cut, cutDot] = placedShapes(drawn, size, BEST_SHAPER.detailBit);
    // The point of the triangle is cut back; the dot is the very outline it was.
    expect(cut.box.width).toBeLessThan(sharp.box.width - 0.05);
    expect(cut.moved).toBeGreaterThan(0.05);
    expect(cutDot.d).toBe(dot.d);
    expect(cutDot.moved).toBeUndefined();
    // Told not to, or given no bit, the outlines are as drawn.
    expect(placedShapes(asDrawn, size, BEST_SHAPER.detailBit)[0].d).toBe(sharp.d);
  });

  it('writes the fitted outlines into the pockets file and the pieces file alike', () => {
    const names = (id: string) => id;
    const [pockets, , pieces] = shaperFiles(drawn, size, BEST_SHAPER, names, 'b');
    const [rawPockets, , rawPieces] = shaperFiles(asDrawn, size, BEST_SHAPER, names, 'b');
    expect(pockets.text).not.toBe(rawPockets.text);
    expect(pieces.text).not.toBe(rawPieces.text);
    // The same outline, moved: the pocket's and the piece's are as wide and as tall as each other.
    const boxes = (svg: string) => [...svg.matchAll(/<path d="([^"]+)"[^>]*id="art-1\/shape-1"/g)].map((m) => boxOf(m[1]));
    const [a] = boxes(pockets.text), [b] = boxes(pieces.text);
    expect(a.width).toBeCloseTo(b.width, 2);
    expect(a.height).toBeCloseTo(b.height, 2);
    expect(a.width).toBeLessThan(boxes(rawPockets.text)[0].width - 1);
  });

  it('says on the card what it changed, and where the pieces will bind when the outlines are cut as drawn', () => {
    expect(fitNote(drawn, size, BEST_SHAPER)).toMatch(/^1 outline is changed to suit the 1\/8″ bit: every corner is rounded to 1\/16″/);
    // Each of the triangle's three corners is a place the outline changes, and they are marked on the plan.
    expect(fitNote(drawn, size, BEST_SHAPER)).toMatch(/The 3 places where an outline changes are marked on the plan\.$/);
    // Cut as drawn nothing is changed, but the bit still cannot follow those corners: the card says the pieces will bind there.
    expect(fitNote(asDrawn, size, BEST_SHAPER)).toMatch(/^Cut as drawn, the pieces will bind in 3 places, marked on the plan: the 1\/8″ bit cannot follow the outline there/);
    const dots = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="1in" height="1in" viewBox="0 0 1 1"><circle cx="0.5" cy="0.5" r="0.25"/></svg>');
    expect(fitNote(dots, size, BEST_SHAPER)).toBe('Every outline can be cut with the 1/8″ bit as drawn.');
    // An outline the bit can follow all the way round has nothing to say when it is cut as drawn.
    expect(fitNote({ ...dots, round: false }, size, BEST_SHAPER)).toBeUndefined();
  });

  it('marks a tab too thin for the bit, which the area a bit covers cannot see: taken away when the outline is fitted, and where the piece binds when it is not', () => {
    // An 8″ square with a tab 1/16″ wide standing 1/8″ out of one side: a 1/8″ bit cannot enter the tab's pocket.
    const tab = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="9in" height="9in" viewBox="0 0 9 9"><path d="M0.5 0.5L4 0.5L4 0.375L4.0625 0.375L4.0625 0.5L8.5 0.5L8.5 8.5L0.5 8.5Z"/></svg>');
    const cutAsDrawn: Inlay = { ...tab, round: false };
    // How much of the pocket the bit covers says nothing of it: all but two parts in ten thousand, as for a plain square.
    const [raw] = placedShapes(cutAsDrawn, size, 0.125);
    const covered = reachOf(raw.d, 0.125);
    expect(covered.reached / covered.area).toBeGreaterThan(0.9995);
    for (const inlay of [tab, cutAsDrawn]) {
      const [shape] = placedShapes(inlay, size, 0.125);
      // The tab and the four corners of the square: the tab first, as the widest difference.
      expect(shape.marks).toHaveLength(5);
      const [worst, ...corners] = shape.marks!;
      expect(worst.kind).toBe('off');
      expect(worst.by).toBeGreaterThan(0.1);
      // It is at the end of the tab, which is the top of the outline as drawn, 3 1/2″ along it.
      expect(worst.y).toBeCloseTo(raw.box.y, 2);
      expect(worst.x).toBeGreaterThan(raw.box.x + 3.49);
      expect(worst.x).toBeLessThan(raw.box.x + 3.57);
      for (const c of corners) expect(c.by).toBeLessThan(0.03);
    }
    // Fitted, the tab is gone from the outline that is cut; as drawn, it is still there, and the card says the piece will bind.
    const [fitted] = placedShapes(tab, size, 0.125);
    expect(fitted.moved).toBeGreaterThan(0.1);
    // All but a hundredth of an inch of the tab's 1/8″ is gone.
    expect(fitted.box.height).toBeLessThan(8.01);
    expect(raw.moved).toBeUndefined();
    expect(raw.box.height).toBeCloseTo(8.125, 3);
    expect(fitNote(tab, size, BEST_SHAPER)).toMatch(/The 5 places where an outline changes are marked on the plan\.$/);
    expect(fitNote(cutAsDrawn, size, BEST_SHAPER)).toMatch(/^Cut as drawn, the pieces will bind in 5 places, marked on the plan: .* by about 1\/8″ at the most/);
    // With no bit given there is nothing to mark.
    expect(placedShapes(tab, size)[0].marks).toBeUndefined();
  });

  it('puts each mark where its place is on the board, when the drawing is sized, turned and moved', () => {
    // The square with its tab at half size, a quarter turn round and off the middle of the board: the tab is 1/32″ wide now, and still too thin for the bit.
    const tab = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="9in" height="9in" viewBox="0 0 9 9"><path d="M0.5 0.5L4 0.5L4 0.375L4.0625 0.375L4.0625 0.5L8.5 0.5L8.5 8.5L0.5 8.5Z"/></svg>');
    const placed = withArtSet(tab, 'art-1', { scale: 0.5, turn: 1, x: 3, y: -2 });
    for (const inlay of [placed, { ...placed, round: false }]) {
      const [shape] = placedShapes(inlay, size, 0.125);
      expect(shape.marks).toHaveLength(5);
      const [worst, ...corners] = shape.marks!;
      // As drawn the outline is on the board with its tab, which the quarter turn has put on the side toward end B: 4″ of square and 1/16″ of tab.
      const drawnBox = placedShapes({ ...placed, round: false }, size, 0.125)[0].box;
      expect(drawnBox.width).toBeCloseTo(4.0625, 3);
      expect(drawnBox.height).toBeCloseTo(4, 3);
      // The tab's mark is at the tab's far end, a quarter of an inch from the middle of that side, where the tab is.
      expect(worst.x).toBeCloseTo(drawnBox.x + drawnBox.width, 2);
      expect(worst.y).toBeGreaterThan(drawnBox.y + 2 - 0.26);
      expect(worst.y).toBeLessThan(drawnBox.y + 2 - 0.2);
      // The other four are the corners of the square, each within the bit's radius of its corner.
      const square = [[drawnBox.x, drawnBox.y], [drawnBox.x + 4, drawnBox.y], [drawnBox.x, drawnBox.y + 4], [drawnBox.x + 4, drawnBox.y + 4]];
      for (const c of corners) expect(Math.min(...square.map(([x, y]) => Math.hypot(c.x - x, c.y - y)))).toBeLessThan(0.0625);
      expect(new Set(corners.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`)).size).toBe(4);
    }
  });

  it('leaves squaring corners by hand out of the steps, and puts it back when the outlines are cut as drawn, in the trial in scrap as in the board', () => {
    const fit = (inlay: Inlay) => run(withInlay(defaultDesign(), inlay)).find((s) => s.title === 'Inlay: insert the inlay')!.actions!.join(' ');
    expect(fit(drawn)).not.toMatch(/chisel/);
    expect(fit(asDrawn)).toMatch(/pare the pocket square with a chisel/);
    // The trial in scrap eases the same corners, and before any wall is cut wider: a corner the bit left round holds a square piece out at
    // every offset, and an offset found by cutting wider for it would be cut into the board as a gap all round.
    const trialFit = (inlay: Inlay) => run(withInlay(defaultDesign(), { ...inlay, test: true })).find((s) => s.title === 'Test Inlay: verify the inlay fits')!.actions!;
    expect(trialFit(drawn).join(' ')).not.toMatch(/chisel|sharp corner/);
    const eased = trialFit(asDrawn);
    expect(eased[2]).toMatch(/^Where an outline has a sharp corner, the bit has left the pocket's corner rounded to its own 1\/16″ radius, .* pare the pocket square with a chisel\. Do that before any wall is cut wider: a corner that holds a piece out is not a tight fit\.$/);
    expect(eased.findIndex((a) => /sharp corner/.test(a))).toBeLessThan(eased.findIndex((a) => /^Write down the "Offset"/.test(a)));
    // With BenchPilot the trial says it as well, before the offset is written down.
    const shop = originFor(withPilot({ ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have: true, measure: 'board' } } }, true));
    const piloted = run(withInlay(defaultDesign(), { ...asDrawn, test: true }), undefined, shop).find((s) => s.title === 'Test Inlay: verify the inlay fits')!.actions!;
    expect(piloted.findIndex((a) => /sharp corner/.test(a))).toBe(2);
    expect(piloted.findIndex((a) => /sharp corner/.test(a))).toBeLessThan(piloted.findIndex((a) => /^Write down the "Offset"/.test(a)));
    // One outline wide enough to be emptied as a pocket is spoken of as one, and several as several.
    const cutOf = (inlay: Inlay) => run(withInlay(defaultDesign(), { ...inlay, test: true })).find((s) => /^Test Inlay: build the test pockets?$/.test(s.title))!.actions!.join(' ');
    const wide = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="4in" height="2in" viewBox="0 0 4 2"><rect width="3" height="1.5" rx="0.3"/></svg>');
    expect(cutOf(wide)).toContain('the outline too wide for the bit to empty by going round the wall, the one more than 1/4″ across');
    expect(cutOf(wide)).not.toContain('those more than');
    // The board is drawn with the outline as cut.
    const shown = (inlay: Inlay) => run(withInlay(defaultDesign(), inlay)).at(-1)!.inlay!.shapes[0].d;
    expect(shown(drawn)).not.toBe(shown(asDrawn));
  });

  it('warns of an outline that comes apart at a neck thinner than the bit, and of one the bit leaves nothing of', () => {
    const neck = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="3in" height="1in" viewBox="0 0 3 1"><path d="M0 0L1 0L1 0.5L2 0.5L2 0L3 0L3 1L2 1L2 0.55L1 0.55L1 1L0 1Z"/></svg>');
    expect(inlayProblems(neck, [18, 1.25, 12], BEST_SHAPER)).toMatch(/1 outline comes apart into separate pieces where a neck is thinner than the 1\/8″ bit/);
    // A thin diagonal line: its box is wide enough, but no part of it is as wide as the bit.
    const line = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="2in" height="2in" viewBox="0 0 2 2"><path d="M0 0L0.05 0L2 1.95L2 2L1.95 2L0 0.05Z"/></svg>');
    const [thin] = placedShapes(line, size, BEST_SHAPER.detailBit);
    expect(thin.lost).toBe(true);
    expect(pocketKind(thin, BEST_SHAPER)).toBe('never');
    expect(inlayProblems(line, [18, 1.25, 12], BEST_SHAPER)).toMatch(/1 outline is narrower than the 1\/8″ bit and cannot be cut/);
    // Cut as drawn it is no more cuttable: a pocket has to have the bit in it. It is said, and it is left out of the files, as it is when the outlines are fitted.
    const asIs: Inlay = { ...line, round: false };
    const [still] = placedShapes(asIs, size, BEST_SHAPER.detailBit);
    expect(still.lost).toBe(true);
    expect(still.moved).toBeUndefined();
    expect(pocketKind(still, BEST_SHAPER)).toBe('never');
    expect(inlayProblems(asIs, [18, 1.25, 12], BEST_SHAPER)).toMatch(/1 outline is narrower than the 1\/8″ bit and cannot be cut/);
    expect(pocketsSvg(asIs, size, BEST_SHAPER.detailBit)).not.toContain('data-wood');
    expect(pocketsSvg(inlayOfSvg(KNIFE), size, BEST_SHAPER.detailBit)).toContain('data-wood');
  });

  it('fixes the board down for a juice groove of its own when the inlay has no outline the bit can cut: the groove is not left to an attaching the inlay never makes', () => {
    const line = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="2in" height="2in" viewBox="0 0 2 2"><path d="M0 0L0.05 0L2 1.95L2 2L1.95 2L0 0.05Z"/></svg>');
    const names = (id: string) => id;
    const bench = withGrooveBy({ ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have: true, measure: 'board' } } }, true);
    const base = defaultDesign();
    const grooved = (inlay: Inlay): Design => ({ ...base, finish: { ...finishOf(base), inlay, groove: { ...finishOf(base).groove, on: true } } });
    for (const tools of [bench, { ...bench, shaper: { ...bench.shaper, workstation: true } }]) {
      const attach = tools.shaper.workstation ? 'Attach the board to the Workstation' : 'Tape and scan the board';
      const made = run(grooved(line), names, originFor(tools));
      expect(made.filter((s) => s.finish === 'inlay').map((s) => s.title)).toEqual(['Inlay: no outline the bit can cut']);
      // The groove has the step that fixes the board down, scans it and sets its grid, and then its cut.
      const groove = made.filter((s) => s.finish === 'groove');
      expect(groove.map((s) => s.title)).toEqual([attach, 'Juice groove: rout the groove']);
      // When it is cut the board comes off: there are no pockets to leave it there for.
      const last = groove[1].actions![groove[1].actions!.length - 1];
      expect(last).toBe(`Switch the spindle off. ${tools.shaper.workstation ? 'Take the board off the Workstation' : 'Peel off the ShaperTape and unclamp the board'}.`);
      expect(groove.flatMap((s) => [s.summary, ...(s.actions ?? [])]).join(' ')).not.toMatch(/pockets/);
      // With an outline the bit can cut, the one attaching is the inlay's, and the groove leaves the board where it is for the pockets.
      const both = run(grooved(inlayOfSvg(KNIFE)), names, originFor(tools));
      expect(both.filter((s) => s.title === attach).map((s) => s.finish)).toEqual(['inlay']);
      const cut = both.filter((s) => s.finish === 'groove');
      expect(cut.map((s) => s.title)).toEqual(['Juice groove: rout the groove']);
      expect(cut[0].actions![cut[0].actions!.length - 1]).toMatch(/^Switch the spindle off\. Leave the board.* exactly as they are: the pockets of the inlay are cut next, in the board as it lies\.$/);
    }
  });

  it('says to keep the grid\'s touches clear of rounded corners in the one step that attaches the board, whichever cut it is attached for', () => {
    const ROUNDED = 'The corners of the board are already rounded: make every touch on the straight part of an edge, clear of the curve.';
    const names = (id: string) => id;
    const tools = withGrooveBy({ ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have: true, measure: 'board' } } }, true);
    const base = defaultDesign();
    /** The actions of every step that sets a grid, for a board whose corners are rounded before or after the Origin's cuts, with or without a groove. */
    const grids = (order: string[], groove: boolean) => {
      const finish = { ...finishOf(base), inlay: inlayOfSvg(KNIFE), groove: { ...finishOf(base).groove, on: groove }, corners: { ...finishOf(base).corners, on: true }, order: order as never };
      return run({ ...base, finish }, names, originFor(tools)).filter((s) => s.actions?.some((a) => a.startsWith('Point 3: touch end '))).map((s) => s.actions!);
    };
    const rest = finishOf(base).order.filter((p) => p !== 'corners' && p !== 'inlay' && p !== 'groove');
    // Corners first: the inlay's attaching, which serves the groove too, says it; so does an inlay's with no groove.
    for (const groove of [true, false]) {
      const first = grids(['corners', 'inlay', 'groove', ...rest], groove);
      expect(first).toHaveLength(1);
      expect(first[0][first[0].length - 1]).toBe(ROUNDED);
    }
    // Corners after the Origin's cuts: they are square when the grid is set, and nothing is said.
    const later = grids(['inlay', 'groove', ...rest, 'corners'], true);
    expect(later).toHaveLength(1);
    expect(later[0]).not.toContain(ROUNDED);
  });

  it('gives no files and one step that says why when there is no outline the bit can cut, by hand or with BenchPilot, so no card offers files no step names', () => {
    const line = inlayOfSvg('<svg xmlns="http://www.w3.org/2000/svg" width="2in" height="2in" viewBox="0 0 2 2"><path d="M0 0L0.05 0L2 1.95L2 2L1.95 2L0 0.05Z"/></svg>');
    const shop = withPilot({ ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have: true, measure: 'board' } } }, true);
    const origin = originFor(shop);
    expect(origin.byPilot).toEqual({ inlay: true, groove: false });
    const names = (id: string) => id;
    // Nothing to cut: no file at all, where there was a pockets file with only its guide in it and a list of pieces that cannot be made.
    for (const setup of [origin, originFor(withPilot(shop, false))]) {
      expect(shaperFiles(line, size, setup, names, 'thin')).toEqual([]);
      expect(inlayPilot(line, size, setup)).toBeUndefined();
      // One step, which says what is wrong and how to mend it, and cuts nothing: no "Cut the 0 pockets".
      const steps = run(withInlay(defaultDesign(), line), names, setup).filter((s) => s.finish === 'inlay');
      expect(steps.map((s) => s.title)).toEqual(['Inlay: no outline the bit can cut']);
      // A trial asked for has nothing to try: there are no steps for it either.
      expect(run(withInlay(defaultDesign(), { ...line, test: true }), names, setup).filter((s) => s.finish === 'inlay').map((s) => s.title)).toEqual(['Inlay: no outline the bit can cut']);
      expect(steps[0].summary).toBe('No outline of the inlay can be cut with the 1/8″ bit, so the inlay has no steps and no files yet. Make the drawing bigger, or set a smaller bit under Tools.');
      expect(steps[0].actions).toEqual([]);
      expect(steps[0].warning).toMatch(/1 outline is narrower than the 1\/8″ bit and cannot be cut/);
      expect(`${steps[0].title} ${steps[0].summary}`).not.toMatch(/BenchPilot|pockets file| 0 pockets/);
    }
    // The export has nothing of the inlay's to offer, and says nothing.
    expect(filesForOrigin([], undefined)).toEqual([]);
    expect(filesForOriginNote([], undefined)).toBe('');
    // With an outline it can cut, the files are BenchPilot's and so are the steps, and every file a step names is one of them.
    const knife = inlayOfSvg(KNIFE);
    const files = shaperFiles(knife, size, origin, names, 'knife').map((f) => f.name);
    expect(files.filter((n) => n.endsWith('.svg')).every((n) => n.endsWith(' for BenchPilot.svg'))).toBe(true);
    const words = run({ ...withInlay(defaultDesign(), knife), name: 'knife' }, names, origin).filter((s) => s.finish === 'inlay').map((s) => `${s.summary} ${(s.actions ?? []).join(' ')}`).join(' ');
    const asked = [...words.matchAll(/"(knife - [^"]+\.svg)"/g)].map((m) => m[1]);
    expect(asked.length).toBeGreaterThan(1);
    for (const name of asked) expect(files, name).toContain(name);
  });
});

describe('what a review of the inlay found', () => {
  const size: [number, number] = [18, 12];
  const svg = (inner: string, top = 'width="4in" height="2in" viewBox="0 0 4 2"') => `<svg xmlns="http://www.w3.org/2000/svg" ${top}>${inner}</svg>`;

  it('keeps the proportions of a drawing whose size and view box are not the same shape', () => {
    // Only a width: the height follows the view box.
    const wide = readSvg(svg('<rect width="100" height="50"/>', 'width="10in" viewBox="0 0 100 50"'));
    expect([wide.width, wide.height]).toEqual([10, 5]);
    expect(wide.shapes[0].box).toMatchObject({ width: 10, height: 5 });
    // A square page round a wide view box: the circle stays a circle, in the middle.
    const round = readSvg(svg('<circle cx="50" cy="25" r="20"/>', 'width="10in" height="10in" viewBox="0 0 100 50"')).shapes[0].box;
    expect(round.width).toBeCloseTo(4, 6);
    expect(round.height).toBeCloseTo(4, 6);
    expect(round.y + round.height / 2).toBeCloseTo(5, 6);
    // Unless the file asks to be stretched.
    const pulled = readSvg(svg('<circle cx="50" cy="25" r="20"/>', 'width="10in" height="10in" viewBox="0 0 100 50" preserveAspectRatio="none"')).shapes[0].box;
    expect(pulled.height).toBeCloseTo(8, 6);
  });

  it('reads the size of a basic shape given with a unit or as a percentage', () => {
    // An inch is 96 of the drawing's own units, here a quarter of an inch each: 24 inches on the page.
    const inch = readSvg(svg('<rect width="1in" height="48"/>', 'width="96in" height="96in" viewBox="0 0 384 384"')).shapes[0].box;
    expect(inch.width).toBeCloseTo(24, 6);
    expect(inch.height).toBeCloseTo(12, 6);
    const all = readSvg(svg('<rect width="100%" height="50%"/>', 'width="4in" height="2in" viewBox="0 0 400 200"')).shapes[0].box;
    expect(all.width).toBeCloseTo(4, 6);
    expect(all.height).toBeCloseTo(1, 6);
  });

  it('reads a damaged file, or one made to be slow, as quickly as a sound one', () => {
    const slow = [
      '<svg>' + '<a'.repeat(80000),
      '<svg>' + '<!--'.repeat(100000),
      '<svg>' + '<!DOCTYPE['.repeat(30000),
      svg(`<path transform="${'scale('.repeat(100000)}" d="M0 0L1 0L1 1Z"/>`),
      svg(`<path d="M0 0a1 1 0${' '.repeat(200000)}"/><path d="M0 0L1 0L1 1Z"/>`),
    ];
    const start = performance.now();
    for (const text of slow) {
      try {
        readSvg(text);
      } catch {
        // Having nothing to inlay is the right answer for most of these: only the time matters here.
      }
    }
    expect(performance.now() - start).toBeLessThan(2000);
    // Comments, a DOCTYPE with tags inside it, and a bracket inside a quoted value are still passed over rightly.
    const sound = readSvg('<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "b">]><!-- <rect width="9" height="9"/> -->' + svg('<g data-role="a>b"><rect width="1" height="1"/></g>'));
    expect(sound.shapes).toHaveLength(1);
    expect(sound.shapes[0].role).toBe('a>b');
    expect(() => readSvg('x'.repeat(20_000_001))).toThrow(/too big/);
  });

  it('names the pieces files so that no wood\'s name can break one or write over another', () => {
    const two = withWood(inlayOfSvg(svg('<rect width="1" height="1"/><rect x="2" width="1" height="1"/>')), ['art-1/shape-2'], 'padauk');
    const names = (id: string) => (id === 'padauk' ? 'Walnut 4/4' : 'Walnut 4:4');
    const files = shaperFiles(two, size, BEST_SHAPER, names, 'Board').map((f) => f.name);
    expect(files).toEqual(['Board - pockets.svg', 'Board - test pockets.svg', 'Board - Walnut 4-4 pieces.svg', 'Board - Walnut 4-4 2 pieces.svg', 'Board - inlay pieces.csv']);
    // The steps name the same files.
    const said = run({ ...withInlay(defaultDesign(), two), name: 'Board' }, names).filter((s) => /rout the .* pieces/.test(s.title)).map((s) => s.actions!.join(' '));
    expect(said[0]).toContain('"Board - Walnut 4-4 pieces.svg"');
    expect(said[1]).toContain('"Board - Walnut 4-4 2 pieces.svg"');
    expect(shaperFiles(two, size, BEST_SHAPER, () => '../..', 'Board')[2].name).toBe('Board - wood pieces.svg');
  });

  it('leaves an outline the bit cannot cut out of the files, the list and the sheet of its wood', () => {
    // A square and a sliver a twentieth of an inch wide, in another wood.
    const thin = withWood(inlayOfSvg(svg('<rect width="1" height="1"/><rect x="2" width="0.05" height="1"/>')), ['art-1/shape-2'], 'padauk');
    const files = shaperFiles(thin, size, BEST_SHAPER, (id) => id, 'b');
    expect(files.map((f) => f.name)).toEqual(['b - pockets.svg', 'b - test pockets.svg', 'b - walnut pieces.svg', 'b - inlay pieces.csv']);
    expect(files[0].text).not.toContain('art-1/shape-2');
    expect(files[1].text).not.toContain('art-1/shape-2');
    expect(files[3].text.trim().split('\n')).toHaveLength(2);
    expect(inlayProblems(thin, [18, 1.25, 12], BEST_SHAPER)).toMatch(/1 outline is narrower than the 1\/8″ bit and cannot be cut, and is left out of the files and the steps/);
    // No step mills or routs the wood that has nothing to cut.
    expect(run(withInlay(defaultDesign(), thin)).some((s) => /padauk/i.test(s.title))).toBe(false);
  });

  it('writes a part\'s name that a spreadsheet would run as a formula as plain text', () => {
    const named = inlayOfSvg(svg('<rect width="1" height="1" data-role="=HYPERLINK(1)"/>'));
    expect(piecesCsv(named, size, BEST_SHAPER).split('\n')[1]).toContain(",'=HYPERLINK(1),");
  });

  it('does not say a path drawn as two shapes has come apart', () => {
    const pair = inlayOfSvg(svg('<path d="M0 0L1 0L1 1L0 1ZM2 0L3 0L3 1L2 1Z"/>'));
    expect(inlayProblems(pair, [18, 1.25, 12], BEST_SHAPER)).toBeUndefined();
  });

  it('fits a drawing once however it is moved or turned', () => {
    const drawn = inlayOfSvg(svg('<path d="M0 0L3 0.4L0 0.8Z"/>'));
    const [here] = placedShapes(drawn, size, 0.125);
    const [there] = placedShapes(withArtSet(drawn, 'art-1', { x: 2, y: -1 }), size, 0.125);
    expect(there.moved).toBe(here.moved);
    expect(there.box.width).toBeCloseTo(here.box.width, 9);
    expect(there.box.x - here.box.x).toBeCloseTo(2, 9);
    const [turned] = placedShapes(withArtSet(drawn, 'art-1', { turn: 1 }), size, 0.125);
    expect(turned.box.height).toBeCloseTo(here.box.width, 9);
  });

  it('calls the zip of the files after the board', () => {
    expect(zipName('My-board')).toBe('My-board - Shaper Origin files.zip');
  });
});

describe('a drawing anchored to the juice groove or to the board\'s edges', () => {
  /** A groove 1/2″ wide whose outer edge is `margin` in from every edge of an 18″ × 12″ board, or `width` wide. */
  const grooveAt = (margin: number, width = 0.5, bottom = false): GroovePath => ({ x0: margin + width / 2, x1: 18 - margin - width / 2, z0: margin + width / 2, z1: 12 - margin - width / 2, rc: 0, width, depth: 0.25, ...(bottom ? { bottom } : {}) });
  /** How far a drawing's outlines, as a 1/8″ bit cuts them, are from the four sides of what it is measured from: end A, end B, edge A, edge B. */
  const far = (inlay: Inlay, ground: Ground, anchor: Anchor) => {
    const box = outlinesBox(placedShapes(inlay, ground.size, 0.125), 'art-1')!, f = anchorFrame(ground, anchor)!;
    return [box.x - f.x0, f.x1 - box.x - box.width, box.y - f.y0, f.y1 - box.y - box.height];
  };
  /** An inlay after an edit that left its drawings alone and changed the board under them to `ground`. */
  const onto = (inlay: Inlay, ground: Ground) => anchored(inlay, inlay, ground, 0.125);
  /** The knife put so that its outlines are `fromB` inside what `anchor` names at end B and `fromEdgeB` inside it at edge B, anchored to it, as the edit that did so leaves it. */
  const placed = (ground: Ground, anchor: Anchor, fromB: number, fromEdgeB: number): Inlay => {
    const at = far(KNIFE_INLAY, ground, anchor), a = KNIFE_INLAY.art[0];
    return anchored(withAnchor(withArtSet(KNIFE_INLAY, 'art-1', { x: a.x + at[1] - fromB, y: a.y + at[3] - fromEdgeB }), 'art-1', anchor), KNIFE_INLAY, ground, 0.125);
  };
  /** A drawing put in the middle of what it is measured from as the window's Centre button puts it, and anchored. */
  const centred = (inlay: Inlay, ground: Ground, anchor: Anchor): Inlay => {
    const box = outlinesBox(placedShapes(inlay, ground.size, 0.125), 'art-1')!, f = anchorFrame(ground, anchor)!, a = inlay.art[0];
    return anchored(withAnchor(withArtSet(inlay, 'art-1', { x: a.x + (f.x0 + f.x1) / 2 - (box.x + box.width / 2), y: a.y + (f.y0 + f.y1) / 2 - (box.y + box.height / 2) }), 'art-1', anchor), inlay, ground, 0.125);
  };
  const KNIFE_INLAY = withArtSet(inlayOfSvg(KNIFE), 'art-1', { scale: 1 });
  const narrow: Ground = { size: [18, 12], groove: grooveAt(0.5) };
  // The owner's board: a 3/4″ bit moved the groove from 1/2″ to 1 1/8″ in, and its inside edge from 1″ to 1 7/8″.
  const wide: Ground = { size: [18, 12], groove: grooveAt(1.125, 0.75) };

  it('keeps its distance from the groove at the nearer end and the nearer edge when a wider bit moves the groove in', () => {
    const inlay = placed(narrow, 'groove', 0.5, 0.5);
    expect(far(inlay, narrow, 'groove')[1]).toBeCloseTo(0.5, 9);
    expect(far(inlay, narrow, 'groove')[3]).toBeCloseTo(0.5, 9);
    // Anchoring it wrote how it is held: 1/2″ from the far side, end B and edge B, both ways.
    expect(inlay.art[0].held!.along.from).toBe('high');
    expect(inlay.art[0].held!.along.by).toBeCloseTo(0.5, 9);
    expect(inlay.art[0].held!.across.from).toBe('high');
    const moved = onto(inlay, wide);
    expect(far(moved, wide, 'groove')[1]).toBeCloseTo(0.5, 9);
    expect(far(moved, wide, 'groove')[3]).toBeCloseTo(0.5, 9);
    // It went with the groove, 7/8″ toward end A and edge A, and nothing else about it changed.
    expect(moved.art[0].x - inlay.art[0].x).toBeCloseTo(-0.875, 9);
    expect(moved.art[0].y - inlay.art[0].y).toBeCloseTo(-0.875, 9);
    expect({ ...moved.art[0], x: 0, y: 0 }).toEqual({ ...inlay.art[0], x: 0, y: 0 });
    // Nearer end A and edge A, it is those distances that are kept.
    const other = anchored(withArtSet(inlay, 'art-1', { x: -inlay.art[0].x, y: -inlay.art[0].y }), inlay, narrow, 0.125);
    expect(other.art[0].held!.along.from).toBe('low');
    const [a, , edgeA] = far(other, narrow, 'groove');
    const back = far(onto(other, wide), wide, 'groove');
    expect(back[0]).toBeCloseTo(a, 9);
    expect(back[2]).toBeCloseTo(edgeA, 9);
  });

  it('stays in the middle when it was put in the middle, at any size, though its outlines are written to four places', () => {
    // A groove nearer one end than the other: its middle is not the board's.
    const lopsided: Ground = { size: [18, 12], groove: { ...grooveAt(0.5), x0: 2.75 } };
    let offGrid = 0;
    for (const scale of [1, 0.5, 0.37, 0.71, 1.3]) {
      for (const turn of [0, 1]) {
        const inlay = centred(withArtSet(KNIFE_INLAY, 'art-1', { scale, turn }), narrow, 'groove');
        const at = far(inlay, narrow, 'groove');
        // Centred, the two sides read the same to within the rounding of the outlines, and not always closer than that.
        expect(Math.abs(at[0] - at[1])).toBeLessThan(0.0005);
        if (Math.abs(at[0] - at[1]) > 1e-6 || Math.abs(at[2] - at[3]) > 1e-6) offGrid++;
        expect(inlay.art[0].held, `scale ${scale}, turn ${turn}`).toEqual({ along: { from: 'middle', by: 0 }, across: { from: 'middle', by: 0 } });
        const d = far(onto(inlay, lopsided), lopsided, 'groove');
        expect(Math.abs(d[0] - d[1]), `scale ${scale}, turn ${turn}`).toBeLessThan(0.0005);
        expect(Math.abs(d[2] - d[3]), `scale ${scale}, turn ${turn}`).toBeLessThan(0.0005);
        expect(d[0]).not.toBeCloseTo(at[0], 1);
      }
    }
    // Some of those are off by the rounding: without them this would not be the test of it.
    expect(offGrid).toBeGreaterThan(0);
  });

  it('stays where it is when it has no anchor, or when what it is anchored to has not moved', () => {
    // With no anchor a drawing is not moved, and holds nothing: the same inlay comes back.
    const loose = withAnchor(placed(narrow, 'groove', 0.5, 0.5), 'art-1', undefined);
    expect(loose.art[0]).not.toHaveProperty('anchor');
    expect(loose.art[0]).not.toHaveProperty('held');
    expect(onto(loose, wide)).toBe(loose);
    // A groove that has not moved moves nothing, and nor does one a hair off where it was.
    const inlay = placed(narrow, 'groove', 0.5, 0.5);
    expect(onto(inlay, { size: [18, 12], groove: grooveAt(0.5) })).toBe(inlay);
    expect(onto(inlay, { size: [18, 12], groove: grooveAt(0.5001) })).toBe(inlay);
    // Anchored to something else, it is held by that from where it is: the old hold does not go with the new anchor.
    const edged = withAnchor(inlay, 'art-1', 'edges');
    expect(edged.art[0]).not.toHaveProperty('held');
    expect(anchored(edged, inlay, narrow, 0.125).art[0].held!.along.by).toBeCloseTo(1.5, 9);
    expect(anchored(edged, inlay, narrow, 0.125).art[0].x).toBe(inlay.art[0].x);
  });

  it('goes back to its distance when the groove comes back, unless it was moved while there was none', () => {
    const inlay = placed(narrow, 'groove', 0.5, 0.5);
    // A groove taken away, or cut in the bottom face, is nothing to keep a distance from: the drawing stays, and still knows how it was held.
    const none: Ground = { size: [18, 12] };
    expect(onto(inlay, none)).toBe(inlay);
    expect(onto(inlay, { size: [18, 12], groove: grooveAt(1.125, 0.75, true) })).toBe(inlay);
    // The groove back, and wider: the drawing is 1/2″ inside it again, as it is when the groove was widened in one edit.
    expect(onto(onto(inlay, none), wide)).toEqual(onto(inlay, wide));
    expect(far(onto(onto(inlay, none), wide), wide, 'groove')[1]).toBeCloseTo(0.5, 9);
    // Moved while there was no groove, it is no longer held where it was: it stays where it was put when the groove comes back, and is held from there.
    const dragged = anchored(withArtSet(inlay, 'art-1', { x: inlay.art[0].x - 2 }), inlay, none, 0.125);
    expect(dragged.art[0].anchor).toBe('groove');
    expect(dragged.art[0]).not.toHaveProperty('held');
    const back = onto(dragged, wide);
    expect(back.art[0].x).toBe(dragged.art[0].x);
    expect(back.art[0].held!.along.by).toBeCloseTo(far(dragged, wide, 'groove')[1], 9);
  });

  it('ends where one edit would have put it when the groove\'s size is typed in two halves', () => {
    const inlay = placed(narrow, 'groove', 0.5, 0.5);
    const whole = onto(inlay, wide);
    // A width typed with a pause part way: for a moment a groove so wide that inside it end A is the nearer end, and then the groove meant.
    const half: Ground = { size: [18, 12], groove: grooveAt(0.5, 4.2) };
    const between = onto(inlay, half);
    expect(far(between, half, 'groove')[0]).toBeLessThan(far(between, half, 'groove')[1]);
    expect(far(between, half, 'groove')[1]).toBeCloseTo(0.5, 9);
    expect(onto(between, wide).art[0].x).toBeCloseTo(whole.art[0].x, 9);
    expect(onto(between, wide).art[0].y).toBeCloseTo(whole.art[0].y, 9);
    expect(onto(between, wide).art[0].held).toEqual(inlay.art[0].held);
    // A drawing too long for the groove half typed runs through it at the end it is not held from, and still ends where it should.
    const long = placed(narrow, 'groove', 0.5, 0.5);
    const tight: Ground = { size: [18, 12], groove: grooveAt(0.5, 5.4) };
    expect(far(onto(long, tight), tight, 'groove')[0]).toBeLessThan(0);
    expect(onto(onto(long, tight), wide).art[0].x).toBeCloseTo(whole.art[0].x, 9);
  });

  it('is held where it is put when it is itself moved, turned or made another size', () => {
    const inlay = placed(narrow, 'groove', 0.5, 0.5);
    // Dragged 1″ toward end A, it is not put back: it is held 1 1/2″ from end B now, and goes with the groove from there.
    const dragged = anchored(withArtSet(inlay, 'art-1', { x: inlay.art[0].x - 1 }), inlay, narrow, 0.125);
    expect(dragged.art[0].x).toBe(inlay.art[0].x - 1);
    expect(dragged.art[0].held!.along.by).toBeCloseTo(1.5, 9);
    expect(far(onto(dragged, wide), wide, 'groove')[1]).toBeCloseTo(1.5, 9);
    // Made smaller in the same edit as the groove is moved, it stays where the edit put it.
    const smaller = anchored(withArtSet(inlay, 'art-1', { scale: 0.5 }), inlay, wide, 0.125);
    expect(smaller.art[0].x).toBe(inlay.art[0].x);
    expect(smaller.art[0].held!.along.by).toBeCloseTo(far(smaller, wide, 'groove')[1], 9);
    // A drawing new to the inlay and already anchored is held where it is.
    expect(anchored(withAnchor(KNIFE_INLAY, 'art-1', 'groove'), NO_INLAY, narrow, 0.125).art[0].held).toBeDefined();
  });

  it('anchored to the board\'s edges, keeps its distance from them when the board is measured longer and wider than its recipe', () => {
    const board: Ground = { size: [18, 12] };
    const inlay = placed(board, 'edges', 1.5, 1.25);
    const built: Ground = { size: [18.819, 12.362] };
    const moved = onto(inlay, built);
    expect(far(moved, built, 'edges')[1]).toBeCloseTo(1.5, 9);
    expect(far(moved, built, 'edges')[3]).toBeCloseTo(1.25, 9);
    // Not anchored, it keeps its place from the middle of the board, and is farther from every edge.
    const loose = withAnchor(inlay, 'art-1', undefined);
    expect(far(loose, built, 'edges')[1]).toBeCloseTo(1.5 + 0.819 / 2, 9);
    // Anchored to the edges, a groove that moves does not move it.
    const grooved = anchored(inlay, inlay, { ...board, groove: grooveAt(0.5) }, 0.125);
    expect(anchored(grooved, grooved, { ...board, groove: grooveAt(1.125, 0.75) }, 0.125)).toBe(grooved);
  });

  it('is kept in a saved design with how it is held, and anything else written there is not', () => {
    const inlay = placed(narrow, 'groove', 0.5, 0.5);
    const read = (i: unknown) => inlayOf(JSON.parse(JSON.stringify(i))).art[0];
    expect(read(inlay).anchor).toBe('groove');
    expect(read(inlay).held).toEqual(inlay.art[0].held);
    expect(read(withAnchor(inlay, 'art-1', 'edges')).anchor).toBe('edges');
    expect(inlayOf({ ...inlay, art: [{ ...inlay.art[0], anchor: 'the moon' as Anchor }] }).art[0]).not.toHaveProperty('anchor');
    // A hold is kept whole or not at all: half of one, a side that is none, or a distance that is no number.
    const a = inlay.art[0];
    expect(read({ ...inlay, art: [{ ...a, held: { along: a.held!.along } }] })).not.toHaveProperty('held');
    expect(read({ ...inlay, art: [{ ...a, held: { along: { from: 'left', by: 1 }, across: a.held!.across } }] })).not.toHaveProperty('held');
    expect(read({ ...inlay, art: [{ ...a, held: { along: { from: 'low', by: 'far' }, across: a.held!.across } }] })).not.toHaveProperty('held');
    // And none without an anchor to hold it.
    const { anchor: _anchor, ...bare } = a;
    expect(read({ ...inlay, art: [bare] })).not.toHaveProperty('held');
    // A design saved before there were anchors has none: its drawings open where they were.
    expect(read(KNIFE_INLAY)).not.toHaveProperty('anchor');
  });

  it('goes with the groove when the design\'s groove is given a wider bit, and with the edges when the board is measured, in the one edit', () => {
    /** The starting board with a juice groove `width` wide, 1/2″ in from its edges, and an inlay. */
    const grooved = (inlay: Inlay, width = 0.5): Design => {
      const d = defaultDesign(), f = finishOf(d);
      return { ...d, finish: { ...f, groove: { ...f.groove, on: true, inset: 0.5, width, depth: 0.25, cornerRadius: 0, align: false, side: 'top' }, inlay: { ...inlay, on: true } } };
    };
    /** An edit to the finishing made as the app makes it: the whole of it read again from the design, with the change laid over. */
    const edit = (d: Design, groove: Partial<Design['finish'] & object>['groove'] | object): Design => ({ ...d, finish: { ...finishOf(d), groove: { ...finishOf(d).groove, ...groove } } });
    const first = groundOf(grooved(KNIFE_INLAY))!;
    expect(first.groove).toBeDefined();
    // What the window that places an inlay draws: the board the inlay's step is cut in, and the groove cut in it.
    const cut = run(grooved(KNIFE_INLAY)).find((s) => s.finish === 'inlay')!;
    expect(first.size).toEqual([cut.size[0], cut.size[2]]);
    // The drawing is put 1/2″ inside the groove and anchored: the edit that does so writes how it is held.
    const loose = grooved(withArtSet(KNIFE_INLAY, 'art-1', { x: KNIFE_INLAY.art[0].x + far(KNIFE_INLAY, first, 'groove')[1] - 0.5, y: KNIFE_INLAY.art[0].y + far(KNIFE_INLAY, first, 'groove')[3] - 0.5 }));
    const prev = withAnchors(loose, { ...loose, finish: { ...finishOf(loose), inlay: withAnchor(finishOf(loose).inlay, 'art-1', 'groove') } }, 0.125);
    expect(finishOf(prev).inlay.art[0].held!.along).toEqual({ from: 'high', by: expect.closeTo(0.5, 9) });
    const next = edit(prev, { width: 0.75 });
    const kept = withAnchors(prev, next, 0.125);
    const now = groundOf(next)!;
    expect(anchorFrame(now, 'groove')!.x1).toBeCloseTo(anchorFrame(first, 'groove')!.x1 - 0.25, 9);
    expect(far(finishOf(kept).inlay, now, 'groove')[1]).toBeCloseTo(0.5, 9);
    expect(far(finishOf(kept).inlay, now, 'groove')[3]).toBeCloseTo(0.5, 9);
    // Left where it was, the wider groove would be 1/4″ from it and not 1/2″.
    expect(far(finishOf(next).inlay, now, 'groove')[1]).toBeCloseTo(0.25, 9);
    // The rest of the edit is as it was made.
    expect(kept.finish!.groove).toBe(next.finish!.groove);
    // "19mm" typed with a pause at "19": no board has a groove 19″ wide, so for a moment there is none, and then there is the one meant.
    const nineteen = edit(prev, { width: 19 });
    expect(groundOf(nineteen)!.groove).toBeUndefined();
    const paused = withAnchors(prev, nineteen, 0.125);
    expect(finishOf(paused).inlay.art[0].x).toBe(finishOf(prev).inlay.art[0].x);
    const typed = withAnchors(paused, edit(paused, { width: 19 / 25.4 }), 0.125);
    const whole = withAnchors(prev, edit(prev, { width: 19 / 25.4 }), 0.125);
    // To the rounding of the outlines, which are written to four places.
    expect(far(finishOf(typed).inlay, groundOf(typed)!, 'groove')[1]).toBeCloseTo(0.5, 3);
    expect(far(finishOf(typed).inlay, groundOf(typed)!, 'groove')[3]).toBeCloseTo(0.5, 3);
    expect(finishOf(typed).inlay).toEqual(finishOf(whole).inlay);
    // An edit that moves neither the groove nor the board moves no drawing: a name typed gives the design back as it was edited.
    const named = { ...prev, name: 'Another name' };
    expect(withAnchors(prev, named, 0.125)).toBe(named);
    // The inlay's own drawing dragged is left where it was dragged to, held from there.
    const dragged = withAnchors(prev, { ...prev, finish: { ...finishOf(prev), inlay: withArtSet(finishOf(prev).inlay, 'art-1', { x: 0, y: 0 }) } }, 0.125);
    expect(finishOf(dragged).inlay.art[0]).toMatchObject({ x: 0, y: 0 });
    expect(finishOf(dragged).inlay.art[0].held).not.toEqual(finishOf(prev).inlay.art[0].held);
    // With no anchored drawing nothing is moved, whatever the edit.
    const wider = edit(loose, { width: 0.75 });
    expect(withAnchors(loose, wider, 0.125)).toBe(wider);
    // Anchored to the edges, a board measured longer and wider than its recipe takes the drawing with its end B and its edge B.
    const free = grooved(withArtSet(KNIFE_INLAY, 'art-1', { x: KNIFE_INLAY.art[0].x + far(KNIFE_INLAY, first, 'edges')[1] - 2, y: KNIFE_INLAY.art[0].y + far(KNIFE_INLAY, first, 'edges')[3] - 2 }));
    const edged = withAnchors(free, { ...free, finish: { ...finishOf(free), inlay: withAnchor(finishOf(free).inlay, 'art-1', 'edges') } }, 0.125);
    const measured = { ...edged, built: { length: first.size[0] + 0.5, width: first.size[1] + 0.25 } };
    const after = groundOf(measured)!;
    expect(after.size[0]).toBeCloseTo(first.size[0] + 0.5, 9);
    expect(far(finishOf(withAnchors(edged, measured, 0.125)).inlay, after, 'edges')[1]).toBeCloseTo(2, 9);
    expect(far(finishOf(withAnchors(edged, measured, 0.125)).inlay, after, 'edges')[3]).toBeCloseTo(2, 9);
    expect(far(finishOf(measured).inlay, after, 'edges')[1]).toBeCloseTo(2.25, 9);
  });
});

describe('the files saved with a board', () => {
  const names = (id: string) => BUILTIN_SPECIES.find((s) => s.id === id)?.name ?? id;
  const origin = originFor(withGrooveBy(DEFAULT_TOOLS, true));
  /** The starting board called `name`, with a juice groove whose margin is taken from the pattern or typed, and the knife inlaid when `inlaid`. */
  const board = (name: string, inlaid: boolean, align = true): Design => {
    const d = defaultDesign(), f = finishOf(d);
    return { ...d, name, finish: { ...f, groove: { ...f.groove, on: true, inset: 0.5, width: 0.5, depth: 0.25, cornerRadius: 0, align, side: 'top' }, inlay: { ...withArtSet(inlayOfSvg(KNIFE), 'art-1', { scale: 1 }), on: inlaid } } };
  };
  /** Every file a design's steps give the Origin. */
  const files = (d: Design) => originFilesOf(d, run(d, names, origin), origin, names);

  it('are every file the steps name, called after the board: the inlay\'s and the juice groove\'s', () => {
    const d = board('First go', true), got = files(d);
    // The inlay's four and the groove's one, in that order, each the board's name as a file name can hold it and then what it is.
    expect(got.all.map((f) => f.name)).toEqual(['First-go - pockets.svg', 'First-go - test pockets.svg', 'First-go - Black walnut pieces.svg', 'First-go - inlay pieces.csv', 'First-go - juice groove.svg']);
    // What the inlay's card and the groove's card offer one at a time are those same files.
    expect(got.inlay.map((f) => f.name)).toEqual(got.all.slice(0, 4).map((f) => f.name));
    expect(got.groove).toBe(got.all[4]);
    // They are the files the steps name: every one of them is named in an instruction.
    const said = run(d, names, origin).flatMap((s) => (s.actions ?? []).map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))).join('\n') + run(d, names, origin).map((s) => s.summary ?? '').join('\n');
    for (const f of got.all.filter((x) => x.name.endsWith('.svg'))) expect(said, f.name).toContain(f.name);
    // Saved under another name, a board's files take that name: what is beside a board is called after it.
    expect(files({ ...d, name: 'Second go' }).all.map((f) => f.name.split(' - ')[0])).toEqual(Array(5).fill('Second-go'));
    // The pockets are cut for the board as it was measured: a board measured longer has its pockets' file drawn on a longer board.
    const wide = (text: string) => Number(/<svg [^>]*width="([\d.]+)mm"/.exec(text)![1]);
    const built = files({ ...d, built: { length: 18.5 } }).inlay[0].text;
    expect(wide(built)).toBeCloseTo(18.5 * 25.4, 1);
    expect(wide(got.inlay[0].text)).toBeLessThan(wide(built));
  });

  it('are only what the board has: the groove\'s file alone with no inlay, none for a groove cut inside a rectangle drawn on the Origin, and none for a board with neither', () => {
    expect(files(board('Plain', false)).all.map((f) => f.name)).toEqual(['Plain - juice groove.svg']);
    expect(files(board('Plain', false)).inlay).toEqual([]);
    // A margin that is the value typed is cut inside a rectangle drawn on the tool: there is no file to save.
    expect(files(board('Plain', false, false)).all).toEqual([]);
    expect(files(board('Plain', true, false)).all.map((f) => f.name)).toEqual(['Plain - pockets.svg', 'Plain - test pockets.svg', 'Plain - Black walnut pieces.svg', 'Plain - inlay pieces.csv']);
    // A shop whose Origin does not cut the groove has no file of it, and a board with nothing for the Origin has none at all.
    const byHand = originFor(DEFAULT_TOOLS), d = board('Plain', false);
    expect(originFilesOf(d, run(d, names, byHand), byHand, names).all).toEqual([]);
    const bare: Design = { ...d, finish: { ...d.finish!, groove: { ...d.finish!.groove, on: false } } };
    expect(originFilesOf(bare, run(bare, names, origin), origin, names).all).toEqual([]);
  });
});
