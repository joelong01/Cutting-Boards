import { describe, expect, it } from 'vitest';
import { NO_FINISH } from './finish';
import { fitThickness, fitToTarget, withAutoFit, withCounts } from './fit';
import { volume } from './geometry';
import { convertGrain, grainOf, withGrain, type Grain } from './grain';
import { PRESETS, catalog, offerOf } from './presets';
import { DEFAULT_DIMENSIONS, layupOf, withLayup } from './design';
import { run } from './test-helpers';
import { validateDesign } from './storage';
import type { Design } from './types';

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
    // A repeat typed while the size is not held is the board's own: holding the size afterwards does not take the strips back.
    const made = { ...catalog({ length: 12, width: 12, thickness: 1.5 }).find((o) => o.key === 'chess')!.make(), dimensions: DEFAULT_DIMENSIONS };
    const wider = withAutoFit(made, withLayup(made, { repeat: 5 }));
    expect(wider.counts).toEqual({ repeat: 5, slices: 8 });
    expect(built(wider).squares).toBe(80);
    const held = withAutoFit(wider, { ...wider, autoFit: true });
    expect(layupOf(held).repeat).toBe(5);
    expect(built(held).squares).toBe(80);
    // A file from before counts were kept takes them from its strips.
    const { counts: _gone, ...old } = JSON.parse(JSON.stringify(wider));
    expect(validateDesign(old).counts).toEqual({ repeat: 5, slices: 10 });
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
});
