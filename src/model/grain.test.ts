import { describe, expect, it } from 'vitest';
import { NO_FINISH } from './finish';
import { fitThickness, fitToTarget, squareOf, withAutoFit, withCounts, withSquare } from './fit';
import { volume } from './geometry';
import { convertGrain, grainOf, withGrain, type Grain } from './grain';
import { PRESETS, catalog, offerOf } from './presets';
import { DEFAULT_DIMENSIONS, layupOf, withLayup } from './design';
import { run } from './test-helpers';
import { validateDesign } from './storage';
import type { Design, Step } from './types';
import { batchOf, batchProblem, canBatch, newStep, run as everyStage, spareStrips } from './pipeline';
import { PICK_TITLE } from './actions';

/** The other grain. */
const other = (g: Grain): Grain => (g === 'end' ? 'edge' : 'end');

/** Share of the finished top's pieces, by volume, whose fibres stand up: 1 for end grain, 0 for edge. */
function endShare(design: Design): number {
  const last = run({ ...design, finish: NO_FINISH }).at(-1)!;
  let up = 0, all = 0;
  for (const p of last.slices.flatMap((s) => s.pieces)) {
    const n = volume(p);
    all += n;
    if (Math.abs(p.grain[1]) > 0.9) up += n;
  }
  return up / all;
}

const SIZES = [
  { length: 12, width: 9, thickness: 0.75 },
  { length: 16, width: 12, thickness: 1.25 },
  { length: 18, width: 12, thickness: 1.5 },
  { length: 20, width: 16, thickness: 2 },
];

describe('the same pattern in the other grain', () => {
  it('knows which grain each starter design is', () => {
    const end = PRESETS.filter((p) => grainOf(p.make()) === 'end').map((p) => p.key);
    expect(end).toEqual(['single-end-grain', 'maple-purpleheart', 'brick-grid', 'checkerboard', 'brick', 'basket-weave', 'tumbling-blocks']);
  });

  it('turns round every starter design but basket weave (several panels) and chevron (angled cuts)', () => {
    const turned = PRESETS.filter((p) => convertGrain(p.make(), other(grainOf(p.make()))) !== null).map((p) => p.key);
    expect(turned.sort()).toEqual(PRESETS.map((p) => p.key).filter((k) => k !== 'basket-weave' && k !== 'chevron').sort());
  });

  const cases = PRESETS.filter((p) => convertGrain(p.make(), other(grainOf(p.make()))))
    .flatMap((p) => SIZES.map((size) => [p.key, other(grainOf(p.make())), `${size.length} x ${size.width} x ${size.thickness}`, size] as const));

  it.each(cases)('%s as %s grain at %s builds, has that grain on top, and is the size asked for', (key, grain, _label, target) => {
    const base = PRESETS.find((p) => p.key === key)!.make();
    const d = fitThickness(fitToTarget({ ...convertGrain(base, grain)!, target }));
    expect(grainOf(d)).toBe(grain);
    const stages = run(d);
    for (const s of stages) expect(s.error, `${s.title}: ${s.error}`).toBeUndefined();
    const size = stages.at(-1)!.size;
    expect(Math.max(size[0], size[2])).toBeGreaterThanOrEqual(target.length - 1e-6);
    expect(Math.min(size[0], size[2])).toBeGreaterThanOrEqual(target.width - 1e-6);
    expect(Math.max(size[0], size[2])).toBeLessThan(target.length + 3);
    expect(Math.min(size[0], size[2])).toBeLessThan(target.width + 3.5);
    expect(size[1]).toBeCloseTo(target.thickness, 6);
    expect(endShare(d)).toBeCloseTo(grain === 'end' ? 1 : 0, 6);
  });

  it('an edge-grain grid keeps square blocks: the cross cut is as wide as the strips were thick', () => {
    const grid = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const d = convertGrain(grid, 'edge')!;
    expect(d.steps.some((s) => s.type === 'turn')).toBe(false);
    const cut = d.steps.find((s) => s.type === 'crosscut')!;
    // The end-grain grid's 1 1/8 stock less its 1/16 + 1/16 first flattening was the block's width.
    expect(cut.type === 'crosscut' && cut.width).toBeCloseTo(1, 9);
  });

  it('turning a design round and back gives the same recipe', () => {
    const grid = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const back = convertGrain(convertGrain(grid, 'edge')!, 'end')!;
    expect(layupOf(back).thickness).toBeCloseTo(layupOf(grid).thickness, 9);
    expect(back.steps.map((s) => s.type)).toEqual(grid.steps.map((s) => s.type));
  });

  it('stripes turned to end grain and back are stripes again: no cross cut is left to saw the panel into squares', () => {
    const stripes = fitThickness(fitToTarget({ ...PRESETS.find((p) => p.key === 'edge-grain-stripes')!.make(), target: { length: 18, width: 12, thickness: 1.5 }, autoFit: true }));
    const end = withGrain(stripes, 'end')!;
    expect(end.steps.map((s) => s.type)).toContain('crosscut');
    const back = withGrain(end, 'edge')!;
    expect(back.steps.map((s) => s.type)).toEqual(stripes.steps.map((s) => s.type));
    const board = run(back).at(-1)!;
    expect(board.size[1]).toBeCloseTo(1.5, 6);
    expect(board.size[0]).toBeCloseTo(18, 6);
    // One piece for each strip, the whole length of the board: nothing sawn across.
    expect(board.slices[0].pieces).toHaveLength(run(stripes).at(-1)!.slices[0].pieces.length);
    // A board whose slices are worked on before they are glued (flipped, slid, lined) keeps its cut.
    expect(withGrain(PRESETS.find((p) => p.key === 'brick')!.make(), 'edge')!.steps.map((s) => s.type)).toContain('crosscut');
  });

  it('the grain switch turns an open board round and keeps it at its target size and thickness', () => {
    // The board on the phone: the purpleheart grid held at 18 × 12 × 1 1/2.
    const grid = fitThickness(fitToTarget({ ...PRESETS.find((p) => p.key === 'maple-purpleheart')!.make(), target: { length: 18, width: 12, thickness: 1.5 }, autoFit: true }));
    const edge = withGrain(grid, 'edge')!;
    expect(grainOf(edge)).toBe('edge');
    expect(edge.steps.some((s) => s.type === 'turn')).toBe(false);
    const size = run(edge).at(-1)!.size;
    expect(Math.max(size[0], size[2])).toBeGreaterThanOrEqual(18 - 1e-6);
    expect(Math.min(size[0], size[2])).toBeGreaterThanOrEqual(12 - 1e-6);
    expect(size[1]).toBeCloseTo(1.5, 6);
    expect(endShare(edge)).toBeCloseTo(0, 6);
    const back = withGrain(edge, 'end')!;
    expect(grainOf(back)).toBe('end');
    expect(run(back).at(-1)!.size[1]).toBeCloseTo(1.5, 6);
    expect(withGrain(grid, 'end')).toBe(grid);
    expect(withGrain(PRESETS.find((p) => p.key === 'chevron')!.make(), 'end')).toBeNull();
  });

  it('a chess board stays eight squares each way when it is turned to the other grain, whatever its thickness and its squares', () => {
    /** How many squares a finished board has along its length and across its width. */
    const squares = (d: Design) => {
      const last = run({ ...d, finish: NO_FINISH }, (id) => id).at(-1)!;
      expect(last.error).toBeUndefined();
      const tops = last.slices[0].pieces.map((p) => p.faces.flat());
      const count = (axis: 0 | 2) => new Set(tops.map((vs) => Math.round(Math.min(...vs.map((v) => v[axis])) * 64))).size;
      return [count(0), count(2), last.size];
    };
    // A board 2 thick with 1 1/2 squares was cut as eleven slices once turned to edge grain; one 1 thick with 2 1/4 squares as fewer than eight.
    for (const [side, thickness] of [[12, 2], [12, 1.5], [18, 1], [16, 1.25], [14, 0.75]]) {
      for (const from of ['end', 'face'] as const) {
        const made = catalog({ length: side, width: side, thickness }).find((o) => o.key === 'chess')!.make();
        const start = from === 'end' ? made : withGrain(made, 'edge')!;
        const turned = withGrain(start, from === 'end' ? 'edge' : 'end')!;
        for (const d of [start, turned, withGrain(turned, from === 'end' ? 'end' : 'edge')!]) {
          const [along, across, size] = squares(d) as [number, number, number[]];
          expect([along, across], `${side} square, ${thickness} thick, from ${from}, ${grainOf(d)} grain`).toEqual([8, 8]);
          expect(size[1]).toBeCloseTo(thickness, 1);
          expect(Math.abs(size[0] - size[2])).toBeLessThan(0.26);
        }
      }
    }
  });
  it('a chess board asked to hold its size stays eight squares each way and that size when a border is added, in either grain, mitred or not, rounded or not', () => {
    for (const [side, thickness] of [[12, 1.5], [12, 2], [13, 1.5], [16, 1.25]]) {
      for (const grain of ['end', 'edge'] as const) {
        for (const rounding of [0, 0.0625]) {
          for (const mitre of [false, true]) {
            const what = `${side} square, ${thickness} thick, ${grain} grain, rounding ${rounding}, mitre ${mitre}`;
            const made = catalog({ length: side, width: side, thickness }).find((o) => o.key === 'chess')!.make();
            const start = { ...(grain === 'end' ? made : withGrain(made, 'edge')!), dimensions: { ...DEFAULT_DIMENSIONS, rounding } };
            expect(start.counts, what).toEqual({ repeat: 4, slices: 8 });
            // The owner ticks "Keep the board at this size", then adds a border 1 1/2 wide with a 1/8 line inside it.
            const kept = withAutoFit(start, { ...start, autoFit: true });
            const border = { id: 'border', type: 'frame', species: 'cherry', width: 1.5, lineSpecies: 'padauk', line: 0.125, block: 3, mitre } as const;
            const framed = withAutoFit(kept, { ...kept, steps: [...kept.steps.slice(0, -1), border, kept.steps.at(-1)!] });
            for (const d of [kept, framed, withGrain(framed, grain === 'end' ? 'edge' : 'end')!]) {
              const last = run({ ...d, finish: NO_FINISH }, (id) => id).at(-1)!;
              expect(last.error, what).toBeUndefined();
              const squares = last.slices.flatMap((sl) => sl.pieces).filter((p) => p.species !== 'cherry' && p.species !== 'padauk');
              expect(squares.length, what).toBe(64);
              expect(layupOf(d).repeat, what).toBe(4);
              // The board is the size asked for: exactly with nothing rounded. With sizes rounded, a board with no border is within a
              // rounding step a square, and one with a border within one step in all, the border taking up the rest.
              const slack = !rounding ? 1e-6 : d === kept ? 8 * rounding + 1e-9 : rounding + 1e-9;
              expect(Math.abs(last.size[0] - side), what).toBeLessThan(slack);
              expect(Math.abs(last.size[2] - side), what).toBeLessThan(slack);
            }
            // 13 less the border is not a whole number of sixteenths a square: rounded, the squares are 1 1/4 and the border gives up 1/8 a side.
            if (side === 13 && rounding) expect(framed.steps.find((s) => s.type === 'frame'), what).toMatchObject({ width: 1.5, give: -0.125 });
            if (!rounding) expect(framed.steps.find((s) => s.type === 'frame'), what).not.toHaveProperty('give');
            // Saved and opened again it still holds its counts; one saved before they were kept is given them from its being a chess board.
            const opened = validateDesign(JSON.parse(JSON.stringify(framed)));
            expect(opened.counts, what).toEqual({ repeat: 4, slices: 8 });
            const { counts: _gone, ...old } = JSON.parse(JSON.stringify(framed));
            expect(validateDesign(old).counts, what).toEqual({ repeat: 4, slices: 8 });
            expect(validateDesign({ ...old, style: 'grid' }).counts, what).toBeUndefined();
            // With the border on, each square is what is left of the side, shared by eight.
            if (!rounding) {
              const top = run({ ...framed, finish: NO_FINISH }, (id) => id).at(-1)!.slices.flatMap((sl) => sl.pieces).find((p) => p.species !== 'cherry' && p.species !== 'padauk')!;
              const vs = top.faces.flat();
              for (const axis of [0, 2]) expect(Math.max(...vs.map((v) => v[axis])) - Math.min(...vs.map((v) => v[axis])), what).toBeCloseTo((side - 2 * 1.625) / 8, 6);
            }
          }
        }
      }
    }
  });
  it('a board that does not hold its size still takes a new thickness wanted when it is stood on end: the cross cut changes, the squares and the size do not', () => {
    for (const rounding of [0, 0.0625]) {
      const made = { ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: { ...DEFAULT_DIMENSIONS, rounding } };
      expect(made.autoFit).toBe(false);
      const before = run({ ...made, finish: NO_FINISH }).at(-1)!;
      for (const thickness of [2, 1, 1.75]) {
        const asked = withAutoFit(made, { ...made, target: { ...made.target, thickness } });
        const after = run({ ...asked, finish: NO_FINISH }).at(-1)!;
        expect(after.error).toBeUndefined();
        expect(after.size[1], `${thickness}, rounding ${rounding}`).toBeCloseTo(thickness, 6);
        expect([after.size[0], after.size[2]]).toEqual([before.size[0], before.size[2]]);
        expect(after.slices.flatMap((sl) => sl.pieces).length).toBe(64);
        expect(layupOf(asked).strips).toEqual(layupOf(made).strips);
      }
      // Lying flat, the wood sets the thickness: asking for another thickness changes the wood to start from, whether or not the size is held.
      const flat = withGrain(made, 'edge')!;
      for (const d of [flat, withAutoFit(flat, { ...flat, autoFit: true })]) {
        const thin = withAutoFit(d, { ...d, target: { ...d.target, thickness: 1.75 } });
        const after = run({ ...thin, finish: NO_FINISH }).at(-1)!;
        expect(after.size[1], `rounding ${rounding}`).toBeCloseTo(1.75, 6);
        expect(after.slices.flatMap((sl) => sl.pieces).length).toBe(64);
        expect(layupOf(thin).thickness).toBeCloseTo(1.875, 9);
        // The thickest board 8/4 lumber makes this way is 1 3/4: its wood, with 1/8 to plane, is within 2 inches.
        if (rounding) expect(layupOf(thin).thickness + 0.125).toBeLessThanOrEqual(2);
        // Wood on hand is the person's and is not changed by asking.
        const mine = { ...d, stock: { boards: [], deepestCut: 3, copies: 1 } } as Design;
        expect(layupOf(withAutoFit(mine, { ...mine, target: { ...mine.target, thickness: 1.75 } })).thickness).toBe(layupOf(d).thickness);
      }
    }
  });
  it('what the review found: a chess board keeps its squares when its cut rounds up, when its repeat is typed, and when its grain is turned with a border on and its size not held', () => {
    /** How many squares of the chess woods a board has, and its finished size. */
    const built = (d: Design) => {
      const last = run({ ...d, finish: NO_FINISH }, (id) => id).at(-1)!;
      expect(last.error).toBeUndefined();
      return { squares: last.slices.flatMap((sl) => sl.pieces).filter((p) => p.species !== 'cherry' && p.species !== 'padauk').length, size: last.size };
    };
    // 1.3 thick with sizes on sixteenths: the cross cut rounds up and the stock, worked out exactly, was a slice short in end grain.
    const odd = { ...catalog({ length: 12, width: 12, thickness: 1.3 }).find((o) => o.key === 'chess')!.make(), dimensions: DEFAULT_DIMENSIONS };
    expect(built(withCounts(odd)).squares).toBe(64);
    const edge = withGrain(odd, 'edge')!;
    expect(built(edge).squares).toBe(64);
    expect(built(withGrain(edge, 'end')!).squares).toBe(64);
    // A chess board is as many squares wide as it is long: a repeat typed is put back, held or not, and so is one saved that way.
    const made = { ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: DEFAULT_DIMENSIONS };
    const wider = withAutoFit(made, withLayup(made, { repeat: 6 }));
    expect(wider.counts).toEqual({ repeat: 4, slices: 8 });
    expect(layupOf(wider).repeat).toBe(4);
    expect(built(wider).squares).toBe(64);
    const saved: Design = { ...withLayup(made, { repeat: 6 }), counts: { repeat: 6, slices: 8 } };
    for (const opened of [withCounts(saved), fitToTarget({ ...saved, autoFit: true })]) {
      expect(opened.counts).toEqual({ repeat: 4, slices: 8 });
      expect(layupOf(opened).repeat).toBe(4);
      expect(built(opened).squares).toBe(64);
      expect(Math.abs(built(opened).size[0] - built(opened).size[2])).toBeLessThan(1e-6);
    }
    // A file from before counts were kept takes them from its strips.
    const { counts: _gone, ...old } = JSON.parse(JSON.stringify(wider));
    expect(validateDesign(old).counts).toEqual({ repeat: 4, slices: 8 });
    // Not held, with a border on, in edge grain: turned to end grain it is still the size it was, border and all, and its squares the size they were.
    const border = { id: 'border', type: 'frame', species: 'cherry', width: 1.5, lineSpecies: 'padauk', line: 0.125, block: 3 } as const;
    const flat = withGrain(made, 'edge')!;
    const framed = withAutoFit(flat, { ...flat, steps: [...flat.steps, border] });
    expect(framed.autoFit).toBe(false);
    const before = built(framed);
    expect(before.size[0]).toBeCloseTo(15.25, 6);
    const turned = withGrain(framed, 'end')!;
    const after = built(turned);
    expect(after.squares).toBe(64);
    expect([after.size[0], after.size[2]].map((v) => Math.round(v * 16) / 16)).toEqual([15.25, 15.25]);
    expect(layupOf(turned).scale).toBeUndefined();
    // A design saved as a "checkerboard" under a name of the person's own is still offered as the checkered squares.
    expect(offerOf({ style: 'checkerboard' })).toBe('checkerboard');
    expect(offerOf({ style: 'checkered squares' })).toBe('checkerboard');
    // A mitred border's lines are as long as the inside edge of their pieces: the piece's length less the border's width at each end.
    const mitred = withAutoFit(flat, { ...flat, steps: [...flat.steps, { ...border, mitre: true }] });
    const stock = run(mitred).flatMap((st) => st.stock ?? []).filter((l) => l.use.startsWith('Border: the line'));
    expect(stock.map((l) => l.length)).toEqual([12.25, 12.25]);
  });
  it('a chess board has square squares: a strip width, a square length, a square size or one side of the board typed moves the other with it', () => {
    for (const rounding of [0, 0.0625]) {
      for (const grain of ['end', 'edge'] as const) {
        const what = `${grain} grain, rounding ${rounding}`;
        const made = { ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: { ...DEFAULT_DIMENSIONS, rounding } };
        const start = grain === 'end' ? made : withGrain(made, 'edge')!;
        /** The squares of a board, checked to be 64 and square, and the board's size. */
        const seen = (d: Design) => {
          const last = run({ ...d, finish: NO_FINISH }, (id) => id).at(-1)!;
          expect(last.error, what).toBeUndefined();
          expect(last.slices.flatMap((sl) => sl.pieces).filter((p) => p.species !== 'cherry').length, what).toBe(64);
          const sq = squareOf(d)!;
          expect(sq.across, what).toBeCloseTo(sq.along, 6);
          expect([sq.columns, sq.rows], what).toEqual([8, 8]);
          return { square: sq.across, size: last.size };
        };
        expect(seen(start).square, what).toBeCloseTo(1.5, 6);
        // Not holding its size: one strip typed 2 wide makes every square 2 by 2 and the board 16 square.
        const strips = layupOf(start).strips;
        const wide = withAutoFit(start, withLayup(start, { strips: strips.map((s, i) => (i === 0 ? { ...s, width: 2 } : s)) }));
        expect(layupOf(wide).strips.map((s) => s.width), what).toEqual([2, 2]);
        expect(seen(wide), what).toMatchObject({ square: 2 });
        expect([seen(wide).size[0], seen(wide).size[2]], what).toEqual([16, 16]);
        // Not holding its size, its Length and Width say the size it finishes at, and one of them typed sets the squares.
        expect(wide.target, what).toMatchObject({ length: 16, width: 16, thickness: 1.5 });
        const shorter = withAutoFit(wide, { ...wide, target: { ...wide.target, width: 10 } });
        expect(shorter.target, what).toMatchObject({ length: 10, width: 10 });
        expect(seen(shorter).square, what).toBeCloseTo(1.25, 6);
        // The squares' length typed: the wood's thickness on end grain, the cross cut on edge grain. The strips follow.
        const longer = grain === 'end'
          ? withAutoFit(start, withLayup(start, { thickness: layupOf(start).thickness + 0.25 }))
          : withAutoFit(start, { ...start, steps: start.steps.map((s) => (s.type === 'crosscut' ? { ...s, width: s.width + 0.25 } : s)) });
        expect(layupOf(longer).strips.map((s) => s.width), what).toEqual([1.75, 1.75]);
        expect(seen(longer).square, what).toBeCloseTo(1.75, 6);
        // The square size asked for outright, with a border on: the board is eight squares and the border.
        const border = { id: 'border', type: 'frame', species: 'cherry', width: 1, lineSpecies: 'cherry', line: 0, block: 3 } as const;
        const framed = withAutoFit(start, { ...start, steps: [...start.steps.slice(0, -1), border, start.steps.at(-1)!] });
        const small = withSquare(framed, 1.25);
        expect(seen(small).square, what).toBeCloseTo(1.25, 6);
        expect(seen(small).size[0], what).toBeCloseTo(12, 6);
        expect(framed.target, what).toMatchObject({ length: 14, width: 14 });
        expect(small.target, what).toMatchObject({ length: 12, width: 12 });
        // Holding its size: the square asked for sets the board, and one side of the board typed sets the other.
        const kept = withAutoFit(framed, { ...framed, autoFit: true, target: { ...framed.target, length: 14, width: 14 } });
        expect(seen(kept).square, what).toBeCloseTo(1.5, 6);
        const asked = withSquare(kept, 2);
        expect(asked.target, what).toMatchObject({ length: 18, width: 18 });
        expect(seen(asked).square, what).toBeCloseTo(2, 6);
        const typed = withAutoFit(asked, { ...asked, target: { ...asked.target, width: 12 } });
        expect(typed.target, what).toMatchObject({ length: 12, width: 12 });
        expect(seen(typed).square, what).toBeCloseTo(1.25, 6);
        expect(layupOf(typed).strips.map((s) => s.width), what).toEqual([1.25, 1.25]);
        // A board saved at a size that is not square is fitted as the square board that fits inside it.
        const oblong = fitToTarget({ ...kept, target: { ...kept.target, length: 16, width: 12 } });
        expect(oblong.target, what).toMatchObject({ length: 12, width: 12 });
        seen(oblong);
      }
    }
    // Only a chess board has a square size.
    const brick = PRESETS.find((p) => p.key === 'brick-grid')!.make();
    expect(squareOf(brick)).toBeNull();
    expect(withSquare(brick, 2)).toBe(brick);
  });
  it('several boards from the first glue-up, with slices to spare: longer stock, a pick after the cross cut, the same board, and wood for every board', () => {
    const border = { id: 'border', type: 'frame', species: 'cherry', width: 1, lineSpecies: 'cherry', line: 0, block: 3 } as const;
    for (const grain of ['end', 'edge'] as const) {
      const made = { ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: DEFAULT_DIMENSIONS };
      const flat = grain === 'end' ? made : withGrain(made, 'edge')!;
      const one = withAutoFit(flat, { ...flat, steps: [...flat.steps.slice(0, -1), border, flat.steps.at(-1)!] });
      const two: Design = { ...one, batch: { boards: 2, spare: 1 } };
      expect(batchOf(one), grain).toBeNull();
      const b = batchOf(two)!;
      expect(b, grain).toMatchObject({ boards: 2, spare: 1, extra: 9 });
      const cut = one.steps.find((s) => s.type === 'crosscut') as Extract<Step, { type: 'crosscut' }>;
      // Nine more slices, each with a kerf: that much more stock, and nothing else.
      expect(b.length, grain).toBeCloseTo(layupOf(one).length + 9 * (cut.width + 0.125), 6);
      const a = everyStage({ ...one, finish: NO_FINISH }, (id) => id), stages = everyStage({ ...two, finish: NO_FINISH }, (id) => id);
      expect(stages.some((st) => st.error), grain).toBe(false);
      expect(stages[0].size[0], grain).toBeCloseTo(b.length, 6);
      // One stage more: the pick, straight after the cross cut, which leaves one board's slices.
      expect(stages.length, grain).toBe(a.length + 1);
      const at = stages.findIndex((st) => st.title === 'Pick the slices');
      expect(stages[at - 1].slices.length, grain).toBe(17);
      expect(stages[at].slices.length, grain).toBe(8);
      expect(stages[at].summary, grain).toBe('Look over the 17 slices and pick the best 16: 8 for each of the 2 boards. Keep the other one as a spare: a slice to swap in if one is damaged later, or wood to patch a corner with. From here on each step is shown for one board: do it 2 times, once for each board.');
      // The board is the board it was.
      for (const axis of [0, 1, 2]) expect(stages.at(-1)!.size[axis], grain).toBeCloseTo(a.at(-1)!.size[axis], 9);
      // The glue-up of the slices says the boards can share the clamps, once.
      expect(stages.filter((st) => /All 2 boards can go in the clamps at once/.test(st.summary)).length, grain).toBe(1);
      // The border is milled for each board: twice the pieces. The strips are counted once, and are longer.
      const wood = (list: typeof stages, use: RegExp) => list.flatMap((st) => st.stock ?? []).filter((l) => use.test(l.use)).reduce((n, l) => n + l.count, 0);
      expect(wood(stages, /^Border/), grain).toBe(2 * wood(a, /^Border/));
      expect(wood(a, /^Border/), grain).toBeGreaterThan(0);
      expect(stages[0].stock!.map((l) => l.count), grain).toEqual(a[0].stock!.map((l) => l.count));
      expect(stages[0].stock![0].length, grain).toBeCloseTo(b.length, 6);
      // A fit sees one board: holding the size, or asking for another square, gives the same strips and stock with or without.
      const strip = ({ batch: _b, ...d }: Design) => d;
      expect(strip(withAutoFit(two, { ...two, autoFit: true })), grain).toEqual(withAutoFit(one, { ...one, autoFit: true }));
      expect(strip(withSquare(two, 1.25)), grain).toEqual(withSquare(one, 1.25));
      // Spares alone: one board, two more slices to choose from.
      const spare = everyStage({ ...one, finish: NO_FINISH, batch: { boards: 1, spare: 2 } }, (id) => id);
      const picked = spare.find((st) => st.title === 'Pick the slices')!;
      expect(picked.summary, grain).toBe('Look over the 10 slices and pick the best 8 for the board. Keep the other 2 as spares: a slice to swap in if one is damaged later, or wood to patch a corner with.');
      expect(wood(spare, /^Border/), grain).toBe(wood(a, /^Border/));
      // Saved and opened it is kept, and numbers that are not whole or in range are mended.
      expect(validateDesign(JSON.parse(JSON.stringify(two))).batch, grain).toEqual({ boards: 2, spare: 1, strips: 0 });
      expect(validateDesign({ ...JSON.parse(JSON.stringify(two)), batch: { boards: 2.7, spare: -3 } }).batch, grain).toEqual({ boards: 2, spare: 0, strips: 0 });
    }
    // A recipe cut at an angle and a 3D board do not take it. (One with no cross cut makes its boards another way: split.test.ts.)
    for (const key of ['chevron', 'tumbling-blocks']) {
      const d = PRESETS.find((p) => p.key === key);
      if (!d) continue;
      const asked: Design = { ...d.make(), batch: { boards: 2, spare: 1 } };
      expect(canBatch(asked), key).toBe(false);
      expect(batchOf(asked), key).toBeNull();
      expect(everyStage(asked).map((st) => st.title)).toEqual(everyStage({ ...asked, batch: undefined }).map((st) => st.title));
    }
    expect(canBatch(PRESETS.find((p) => p.key === 'brick-grid')!.make())).toBe(true);
    // Spare strips for the first glue-up: three more on a two-wood board are two of the first wood and one of the second.
    const chess = { ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: DEFAULT_DIMENSIONS };
    const plain = everyStage(chess, (id) => id), spared = everyStage({ ...chess, batch: { boards: 1, spare: 0, strips: 3 } }, (id) => id);
    expect(spareStrips({ ...chess, batch: { boards: 1, spare: 0, strips: 3 } })).toBe(3);
    expect(plain[0].stock!.map((l) => [l.species, l.count])).toEqual([['walnut', 4], ['maple', 4]]);
    expect(spared[0].stock!.map((l) => [l.species, l.count])).toEqual([['walnut', 6], ['maple', 5]]);
    expect(spared[0].summary).toContain('4 maple strips 1 1/2″ wide. Rip 3 more than the panel needs, 2 walnut and 1 maple: pick the best 8 to use and keep the rest as spares.');
    expect(plain[0].summary).not.toContain('more than the panel needs');
    // Nothing else changes: the same stages, the same strips on the bench, the same board.
    expect(spared.map((st) => st.title)).toEqual(plain.map((st) => st.title));
    expect(spared[0].slices.length).toBe(8);
    expect(spared.at(-1)!.size).toEqual(plain.at(-1)!.size);
    expect(validateDesign(JSON.parse(JSON.stringify({ ...chess, batch: { boards: 1, spare: 0, strips: 3 } }))).batch).toEqual({ boards: 1, spare: 0, strips: 3 });
    // A 3D board's strips are its diamonds: no spares.
    const blocks = PRESETS.find((p) => p.key === 'tumbling-blocks')!.make();
    expect(spareStrips({ ...blocks, batch: { boards: 1, spare: 0, strips: 3 } })).toBe(0);
  });
  it('what the second review of the squares and the batch found', () => {
    const chess = (rounding = DEFAULT_DIMENSIONS.rounding): Design =>
      withCounts({ ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: { ...DEFAULT_DIMENSIONS, rounding } });
    const border: Step = { id: 'b', type: 'frame', species: 'cherry', width: 1, lineSpecies: 'maple', line: 0, block: 0 };
    /** How far a board's squares are from square. */
    const off = (d: Design) => Math.abs(squareOf(d)!.across - squareOf(d)!.along);

    // Held, stood on end, on steps the flattening is not a whole number of: the squares are square
    // to well within a step, where rounding each size its own way left them a whole step apart.
    for (const rounding of [0.001, 0.005, 0.01, 0.1 / 25.4, 0.5 / 25.4, 1 / 25.4]) {
      for (const side of [12, 14.3, 17.1]) {
        for (const framed of [false, true]) {
          const base = chess(rounding);
          const held = fitToTarget({ ...base, steps: framed ? [...base.steps, border] : base.steps, autoFit: true, target: { ...base.target, length: side, width: side } });
          const what = `rounding ${rounding}, side ${side}, ${framed ? 'with' : 'without'} a border`;
          expect(squareOf(held)!.rows, what).toBe(8);
          expect(off(held), what).toBeLessThan(rounding / 2 + 1e-6);
        }
      }
    }

    // Fitting a held board again changes nothing: the thickness asked for does not flip between two values.
    for (const [side, framed] of [[15, true], [14.3, false]] as const) {
      const base = chess();
      const once = fitToTarget({ ...base, steps: framed ? [...base.steps, border] : base.steps, autoFit: true, target: { ...base.target, length: side, width: side } });
      const twice = fitToTarget(once), thrice = fitToTarget(twice);
      expect(layupOf(twice).thickness, `side ${side}`).toBeCloseTo(layupOf(once).thickness, 9);
      expect(layupOf(thrice).thickness, `side ${side}`).toBeCloseTo(layupOf(once).thickness, 9);
      expect(layupOf(thrice).along ?? 0, `side ${side}`).toBeCloseTo(layupOf(once).along ?? 0, 9);
      expect(layupOf(thrice).strips[0].width, `side ${side}`).toBeCloseTo(layupOf(once).strips[0].width, 9);
    }

    // An accent strip among the strips is not a square: the squares keep their size, and opening the design again changes nothing.
    {
      const base = chess();
      const strips = layupOf(base).strips;
      const lined = withAutoFit(base, withLayup(base, { strips: [...strips, { id: 'accent', species: 'cherry', width: 0.125 }] }));
      expect(layupOf(lined).strips.filter((s) => s.width > 1).map((s) => s.width)).toEqual(strips.map((s) => s.width));
      expect(off(lined)).toBeLessThan(1e-6);
      const again = withCounts(lined);
      expect(layupOf(again).strips.map((s) => s.width)).toEqual(layupOf(lined).strips.map((s) => s.width));
      expect(layupOf(again).thickness).toBeCloseTo(layupOf(lined).thickness, 9);
    }

    // A square strip typed thinner than a square can be stays a square, at the smallest size, and the others follow it.
    {
      const base = chess();
      const strips = layupOf(base).strips;
      const thin = withAutoFit(base, withLayup(base, { strips: strips.map((s, i) => (i === 0 ? { ...s, width: 0.25 } : s)) }));
      expect(layupOf(thin).strips.map((s) => s.width)).toEqual(strips.map(() => 0.375));
      expect(squareOf(thin)!.columns).toBe(8);
      expect(off(thin)).toBeLessThan(1e-6);
    }

    // A flattening made deeper is not a square size typed: the strips keep their width and the wood is made thicker.
    {
      const base = chess();
      const at = base.steps.findIndex((s) => s.type === 'flatten');
      const flat = base.steps[at] as Extract<Step, { type: 'flatten' }>;
      const deeper = withAutoFit(base, { ...base, steps: base.steps.map((s, i) => (i === at ? { ...flat, top: flat.top + 0.0625 } : s)) });
      expect(layupOf(deeper).strips.map((s) => s.width)).toEqual(layupOf(base).strips.map((s) => s.width));
      expect(layupOf(deeper).thickness).toBeCloseTo(layupOf(base).thickness + 0.0625, 9);
      expect(off(deeper)).toBeLessThan(1e-6);
    }

    // A board that stops holding its size says the size it finishes at, there and then.
    {
      const base = { ...chess(0.125), autoFit: true } as Design;
      const held = withAutoFit(base, { ...base, target: { ...base.target, length: 14.3 } });
      const freed = withAutoFit(held, { ...held, autoFit: false });
      const size = everyStage({ ...freed, finish: NO_FINISH }, (id) => id).at(-1)!.size;
      expect(freed.target.length).toBeCloseTo(Math.max(size[0], size[2]), 9);
      expect(freed.target.width).toBeCloseTo(Math.min(size[0], size[2]), 9);
      expect(off(freed)).toBeLessThan(1e-6);
    }

    // A batch that cannot be cut is said so, on the first step, and the recipe is one board's; one that can has no such warning.
    {
      const base = chess();
      expect(batchProblem(base)).toBeNull();
      expect(batchProblem({ ...base, batch: { boards: 2, spare: 2 } })).toBeNull();
      const many: Design = { ...base, batch: { boards: 12, spare: 24 } };
      expect(batchOf(many)).toBeNull();
      expect(batchProblem(many)).toMatch(/12 boards and 24 spare slices cannot be cut from one glue-up/);
      const stages = everyStage({ ...many, finish: NO_FINISH }, (id) => id);
      expect(stages[0].warning).toMatch(/cannot be cut from one glue-up/);
      expect(stages.some((st) => st.title === PICK_TITLE)).toBe(false);
      expect(stages.some((st) => st.error)).toBe(false);
      const fine = everyStage({ ...base, batch: { boards: 2, spare: 2 }, finish: NO_FINISH }, (id) => id);
      expect(fine.some((st) => /cannot be cut/.test(st.warning ?? ''))).toBe(false);
    }
  });

  it('what the third review of the squares and the batch found', () => {
    const chess = (rounding = DEFAULT_DIMENSIONS.rounding): Design =>
      withCounts({ ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: { ...DEFAULT_DIMENSIONS, rounding } });
    /** How far a board's squares are from square. */
    const off = (d: Design) => Math.abs(squareOf(d)!.across - squareOf(d)!.along);
    /** The design with both ends trimmed by this much after its last glue-up. */
    const trimmed = (d: Design, by: number): Design => {
      const at = d.steps.map((s) => s.type).lastIndexOf('glue');
      const trim = { ...newStep('trim'), x0: by, x1: by, z0: 0, z1: 0 } as Step;
      return withAutoFit(d, { ...d, steps: [...d.steps.slice(0, at + 1), trim, ...d.steps.slice(at + 1)] });
    };
    const size = (d: Design) => everyStage({ ...d, finish: NO_FINISH }, (id) => id).at(-1)!.size;

    // Squares half a rounding step off square, which a trim of half a step a square leaves, are as
    // square as can be: opening the design again and again does not move its wood back and forth.
    for (const [rounding, by] of [[0.125, 0.25], [0.0625, 0.125]] as const) {
      const once = withCounts(trimmed(chess(rounding), by));
      const twice = withCounts(once), thrice = withCounts(twice);
      expect(size(once).every((v) => v > 0), `rounding ${rounding}`).toBe(true);
      expect(layupOf(twice).thickness, `rounding ${rounding}`).toBe(layupOf(once).thickness);
      expect(layupOf(thrice).thickness, `rounding ${rounding}`).toBe(layupOf(once).thickness);
      expect(size(thrice), `rounding ${rounding}`).toEqual(size(once));
    }

    // A Length typed on a trimmed board rounded to the millimetre: the squares stay square to within
    // half a step, strips and length together, where the strips used to change and the length not.
    for (const side of [10, 15, 18.3]) {
      const base = trimmed(chess(1 / 25.4), 0.25);
      const sized = withAutoFit(base, { ...base, target: { ...base.target, length: side } });
      expect(squareOf(sized)!.rows, `side ${side}`).toBe(8);
      expect(off(sized), `side ${side}`).toBeLessThan(0.5 / 25.4 + 1e-6);
    }

    // Held, with an accent strip among its strips: one side typed still sets the other.
    {
      const base = chess();
      const lined = withAutoFit(base, withLayup(base, { strips: [...layupOf(base).strips, { id: 'accent', species: 'cherry', width: 0.125 }] }));
      const held = withAutoFit(lined, { ...lined, autoFit: true });
      const longer = withAutoFit(held, { ...held, target: { ...held.target, length: 16 } });
      const wider = withAutoFit(held, { ...held, target: { ...held.target, width: 16 } });
      expect(longer.target.length).toBeGreaterThan(held.target.length + 1);
      expect(longer.target.width).toBeGreaterThan(held.target.width + 1);
      expect(wider.target.length).toBeCloseTo(longer.target.length, 6);
      expect(wider.target.width).toBeCloseTo(longer.target.width, 6);
      expect(off(longer)).toBeLessThan(DEFAULT_DIMENSIONS.rounding / 2 + 1e-6);
    }

    // An accent strip typed as wide as a square could be stays an accent: the board keeps eight columns of squares.
    {
      const base = chess();
      const lined = withAutoFit(base, withLayup(base, { strips: [...layupOf(base).strips, { id: 'accent', species: 'cherry', width: 0.125 }] }));
      const fat = withAutoFit(lined, withLayup(lined, { strips: layupOf(lined).strips.map((s) => (s.id === 'accent' ? { ...s, width: 0.5 } : s)) }));
      const accent = layupOf(fat).strips.find((s) => s.id === 'accent')!;
      expect([accent.width, accent.locked]).toEqual([0.5, true]);
      expect(squareOf(fat)!.columns).toBe(8);
      expect(squareOf(fat)!.across).toBeCloseTo(squareOf(lined)!.across, 9);
    }

    // What a batch that cannot be cut says: one spare is a slice, and a board that cannot be cut at all is the cross cut's to report.
    {
      const base = chess();
      const long = withLayup(base, { strips: layupOf(base).strips.map((s) => ({ ...s })) });
      expect(batchProblem({ ...long, batch: { boards: 12, spare: 1 } })).toMatch(/^12 boards and 1 spare slice cannot be cut/);
      expect(batchProblem({ ...withLayup(base, { length: 1 }), batch: { boards: 12, spare: 24 } })).toBeNull();
    }
  });

  it('what the fourth review of the squares found', () => {
    const chess = (): Design => withCounts({ ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: DEFAULT_DIMENSIONS });
    const accent = { id: 'accent', species: 'cherry', width: 0.125 };
    /** The widths and locks of a design's strips, in order. */
    const strips = (d: Design) => layupOf(d).strips.map((s) => [s.id, s.width, s.locked]);

    // A strip moved up the list is not a strip typed: no square becomes an accent, held or not, and no width changes.
    for (const held of [true, false]) {
      const base = chess();
      const lined = withAutoFit(base, withLayup(base, { strips: [...layupOf(base).strips, accent] }));
      const start = held ? withAutoFit(lined, { ...lined, autoFit: true }) : lined;
      const [a, b, c] = layupOf(start).strips;
      const moved = withAutoFit(start, withLayup(start, { strips: [a, c, b] }));
      expect(layupOf(moved).strips.map((s) => s.id), `held ${held}`).toEqual([a.id, c.id, b.id]);
      expect(layupOf(moved).strips.every((s) => s.locked === undefined), `held ${held}`).toBe(true);
      expect(squareOf(moved)!.columns, `held ${held}`).toBe(8);
      if (!held) expect([...strips(moved)].sort(), 'not held').toEqual([...strips(start)].sort());
    }

    // Held: a square typed too narrow does not turn into an accent, the board keeps its size and its squares, and typing it back changes nothing.
    {
      const base = { ...chess(), autoFit: true } as Design;
      const type = (d: Design, width: number) => withAutoFit(d, withLayup(d, { strips: layupOf(d).strips.map((s, i) => (i === 0 ? { ...s, width } : s)) }));
      const slip = type(base, 0.2);
      expect(layupOf(slip).strips.every((s) => s.locked === undefined && s.width >= 0.375)).toBe(true);
      expect(squareOf(slip)!.columns).toBe(8);
      expect(Math.abs(squareOf(slip)!.across - squareOf(slip)!.along)).toBeLessThan(DEFAULT_DIMENSIONS.rounding / 2 + 1e-6);
      expect([slip.target.length, slip.target.width]).toEqual([base.target.length, base.target.width]);
      expect(everyStage({ ...slip, finish: NO_FINISH }, (id) => id).at(-1)!.size[0]).toBeCloseTo(everyStage({ ...base, finish: NO_FINISH }, (id) => id).at(-1)!.size[0], 6);
      const back = type(slip, 1.5);
      expect(layupOf(back).strips.every((s) => s.locked === undefined)).toBe(true);
      expect(squareOf(back)!.columns).toBe(8);
      expect(Math.abs(squareOf(back)!.across - squareOf(back)!.along)).toBeLessThan(DEFAULT_DIMENSIONS.rounding / 2 + 1e-6);
    }

    // A strip typed wider than any stock can make squares of is not taken: the board stays as it was.
    {
      const base = withGrain(chess(), 'edge')!;
      const huge = withAutoFit(base, withLayup(base, { strips: layupOf(base).strips.map((s, i) => (i === 0 ? { ...s, width: 20 } : s)) }));
      expect(layupOf(huge).strips.map((s) => s.width)).toEqual(layupOf(base).strips.map((s) => s.width));
      expect(Math.abs(squareOf(huge)!.across - squareOf(huge)!.along)).toBeLessThan(DEFAULT_DIMENSIONS.rounding / 2 + 1e-6);
    }
  });

  it('what the review of the squares and the batch found', () => {
    const chess = (grain: 'end' | 'edge'): Design => {
      const made = { ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: DEFAULT_DIMENSIONS };
      return grain === 'end' ? made : withGrain(made, 'edge')!;
    };
    /** A board's squares (64 unless told otherwise, and square), its rows of slices and its size. */
    const seen = (d: Design, what: string, squares = 64) => {
      const last = everyStage({ ...d, finish: NO_FINISH }, (id) => id).at(-1)!;
      expect(last.error, what).toBeUndefined();
      expect(last.slices.flatMap((sl) => sl.pieces).filter((p) => p.species === 'walnut' || p.species === 'maple').length, what).toBe(squares);
      const sq = squareOf(d)!;
      expect(sq.across, what).toBeCloseTo(sq.along, 6);
      return { square: sq.across, rows: sq.rows, columns: sq.columns, size: last.size };
    };
    for (const grain of ['end', 'edge'] as const) {
      const start = chess(grain);
      // Held, made 16 square, let go, then made 12 again by its Length: eight rows, not the ten the longer stock would cut.
      const held = withAutoFit(start, { ...start, autoFit: true });
      const big = withAutoFit(held, { ...held, target: { ...held.target, length: 16 } });
      expect(seen(big, `${grain} big`).square).toBeCloseTo(2, 6);
      const free = withAutoFit(big, { ...big, autoFit: false });
      const small = withAutoFit(free, { ...free, target: { ...free.target, length: 12 } });
      expect(seen(small, `${grain} small`)).toMatchObject({ rows: 8, columns: 8 });
      expect(small.target, grain).toMatchObject({ length: 12, width: 12 });
      expect(seen(withSquare(free, 1.5), `${grain} square typed`).rows).toBe(8);
      // Its grain turned after that: still eight by eight and square.
      const turned = withGrain(free, grain === 'end' ? 'edge' : 'end')!;
      expect(seen(turned, `${grain} turned`)).toMatchObject({ rows: 8, columns: 8 });
      expect(Math.abs(seen(turned, grain).size[0] - seen(turned, grain).size[2]), grain).toBeLessThan(1e-6);
      // Stock typed longer on a board that does not hold its size is cut back to eight rows.
      expect(seen(withAutoFit(start, withLayup(start, { length: 20 })), `${grain} long stock`).rows).toBe(8);
      // The saw kerf or the rounding changed: eight rows still, square, and the target says the size.
      for (const dimensions of [{ ...DEFAULT_DIMENSIONS, kerf: 0.25 }, { ...DEFAULT_DIMENSIONS, rounding: 0.125 }]) {
        const changed = withAutoFit(start, { ...start, dimensions });
        const s = seen(changed, `${grain} ${JSON.stringify(dimensions)}`);
        expect(s.rows, grain).toBe(8);
        expect(changed.target.length, grain).toBeCloseTo(Math.max(s.size[0], s.size[2]), 6);
      }
      // Accent strips put between the slices are not squares: the squares stay the size they were, held or not.
      const accents = { id: 'accents', type: 'insert', species: 'cherry', thickness: 0.125, every: 1 } as const;
      const at = start.steps.findIndex((st) => st.type === 'glue' && start.steps.indexOf(st) > 1);
      const lined = withAutoFit(start, { ...start, steps: [...start.steps.slice(0, at), accents, ...start.steps.slice(at)] });
      expect(seen(lined, `${grain} accents`).square).toBeCloseTo(1.5, 6);
      const linedHeld = withAutoFit(lined, { ...lined, autoFit: true });
      expect(seen(linedHeld, `${grain} accents held`).square).toBeCloseTo(1.5, 6);
      // Held and not eight by eight (a ninth strip closing the pattern): the squares are still square.
      const nine = withAutoFit(held, withLayup(held, { closeWithFirst: true }));
      const n = seen(nine, `${grain} nine wide`, 72);
      expect([n.columns, n.rows], grain).toEqual([9, 8]);
      expect(Math.max(n.size[0], n.size[2]) / Math.min(n.size[0], n.size[2]), grain).toBeCloseTo(9 / 8, 2);
      // A side typed shorter than the borders leaves the board as it was, held or not.
      const border = { id: 'border', type: 'frame', species: 'cherry', width: 3, lineSpecies: 'cherry', line: 0, block: 3 } as const;
      for (const framed of [withAutoFit(held, { ...held, steps: [...held.steps.slice(0, -1), border, held.steps.at(-1)!] }), withAutoFit(start, { ...start, steps: [...start.steps.slice(0, -1), border, start.steps.at(-1)!] })]) {
        const tiny = withAutoFit(framed, { ...framed, target: { ...framed.target, width: 5 } });
        expect(tiny.target, grain).toEqual(framed.target);
        expect(seen(tiny, `${grain} tiny`).size).toEqual(seen(framed, grain).size);
      }
    }
    // A batch never changes the board: a kerf off the rounding step, where sums of slices and kerfs do not land on a step.
    const checkered = PRESETS.find((p) => p.key === 'checkerboard')!.make();
    for (const [length, batch] of [[22.75, { boards: 1, spare: 3 }], [19.25, { boards: 2, spare: 0 }], [21, { boards: 1, spare: 1 }]] as const) {
      const one: Design = { ...withLayup(checkered, { length }), autoFit: false, dimensions: { ...DEFAULT_DIMENSIONS, rounding: 0.125, kerf: 0.09375 } };
      const plain = everyStage({ ...one, finish: NO_FINISH }, (id) => id), many = everyStage({ ...one, finish: NO_FINISH, batch }, (id) => id);
      const what = `${length} ${JSON.stringify(batch)}`;
      expect(many.some((st) => st.error), what).toBe(false);
      for (const axis of [0, 1, 2]) expect(many.at(-1)!.size[axis], what).toBeCloseTo(plain.at(-1)!.size[axis], 9);
      const cut = plain.find((st) => st.title === 'Cross cut')!.slices.length;
      const b = batchOf({ ...one, batch })!;
      expect(b.keep, what).toBe(cut);
      expect(many.find((st) => st.title === 'Cross cut')!.slices.length, what).toBe(b.keep + b.extra);
      expect(b.keep + b.extra, what).toBeGreaterThanOrEqual(batch.boards * cut + batch.spare);
      expect(many.find((st) => st.title === 'Pick the slices')!.slices.length, what).toBe(cut);
    }
    // Trims before the cut, automatic or an odd size, are taken off before the slices are counted: the spares are the spares asked for.
    const end = chess('end');
    for (const trim of [{ auto: true, x0: 1, x1: 1 }, { auto: false, x0: 0.28, x1: 0.28 }]) {
      const trimmed = withCounts({ ...end, steps: end.steps.map((st) => (st.type === 'trim' ? { ...st, ...trim } : st)) });
      for (const batch of [{ boards: 2, spare: 1 }, { boards: 3, spare: 0 }]) {
        const b = batchOf({ ...trimmed, batch })!;
        expect([b.keep, b.extra], JSON.stringify([trim, batch])).toEqual([8, 8 * (batch.boards - 1) + batch.spare]);
      }
    }
    // The cut, not the pick, says the slices' width is the board's thickness.
    const picked = everyStage({ ...end, batch: { boards: 2, spare: 0 } }, (id) => id);
    expect(picked.find((st) => st.title === 'Cross cut')!.summary).toContain('The width of these slices is the thickness of the board');
    expect(picked.find((st) => st.title === 'Pick the slices')!.summary).not.toContain('thickness of the board');
    // A recipe whose cut does not run along the ripped length (a quarter turn first, a border first) makes one board at a time.
    const cutAt = end.steps.findIndex((st) => st.type === 'crosscut');
    for (const extra of [{ id: 'turn', type: 'rotate' }, { id: 'early', type: 'frame', species: 'cherry', width: 1, lineSpecies: 'cherry', line: 0, block: 3 }] as Step[]) {
      const odd: Design = { ...end, steps: [...end.steps.slice(0, cutAt), extra, ...end.steps.slice(cutAt)], batch: { boards: 2, spare: 1 } };
      expect(canBatch(odd), extra.type).toBe(false);
      expect(batchOf(odd), extra.type).toBeNull();
    }
    // Spare strips beside a spacer: the sentence counts the strips that have spares, not the spacer.
    const first = layupOf(end);
    const spaced: Design = { ...withLayup(end, { strips: [...first.strips, { id: 'gap', species: 'poplar', width: 0.5, spacer: true }] }), counts: undefined, batch: { boards: 1, spare: 0, strips: 3 } };
    const rip = everyStage(spaced, (id) => id)[0];
    expect(rip.error).toBeUndefined();
    expect(rip.summary).toContain('Rip 3 more than the panel needs, 2 walnut and 1 maple: pick the best 8 to use and keep the rest as spares.');
    expect(rip.stock!.filter((l) => l.spacer).map((l) => l.count)).toEqual([4]);
  });
});
