import { describe, expect, it } from 'vitest';
import { DIVIDE_TITLE, act } from './actions';
import { buildCutList } from './cutlist';
import { layupOf } from './design';
import { NO_FINISH } from './finish';
import { bbox } from './geometry';
import { batchOf, batchProblem, canBatch, canSplit, run, runSteps, splitOf } from './pipeline';
import { PRESETS, bandBoard, catalog } from './presets';
import { readSvg } from './svg';
import type { Design } from './types';

/** An accent band board 18 by 12, 1 1/2 thick: strips 18 1/2 long, 1/4 trimmed off each end. */
const band = (more: Partial<Design> = {}): Design => ({ ...bandBoard({ main: 'maple', big: 'bloodwood', small: 'walnut', target: { length: 18, width: 12, thickness: 1.5 } }), ...more });
/** The same board with no finishing, so that its steps are only its own. */
const bare = (boards: number): Design => band({ finish: NO_FINISH, batch: { boards, spare: 0 } });
/** A drawing 4 by 2 inches with one closed outline in it, as read from a file. */
const DRAWN = { name: 'knife.svg', drawing: readSvg('<svg xmlns="http://www.w3.org/2000/svg" width="4in" height="2in" viewBox="0 0 4 2"><rect width="4" height="2"/></svg>') };

describe('several boards from a board that is one glue-up', () => {
  it('the glue-up is one board\'s and a board and a kerf more for each other board, worked by hand: 18 1/2 and 18 1/8 is 36 5/8 for two, 54 3/4 for three', () => {
    expect(layupOf(bare(1)).length).toBe(18.5);
    expect(run(bare(1)).at(-1)!.size).toEqual([18, 1.5, 12]);
    expect(splitOf(bare(1))).toBeNull();
    expect(splitOf(bare(2))).toEqual({ boards: 2, each: 18, kerf: 0.125, length: 36.625 });
    expect(splitOf(bare(3))).toEqual({ boards: 3, each: 18, kerf: 0.125, length: 54.75 });
    // The design's own kerf is the one between the boards.
    const wide = bare(2);
    expect(splitOf({ ...wide, dimensions: { ...wide.dimensions!, kerf: 0.25 } })!.length).toBe(36.75);
  });

  it('the strips are no more in number but longer, the panel is cross cut into boards once it is made, and the board that leaves is the one board', () => {
    const one = run(bare(1)), two = run(bare(2));
    // One step more, the cut, after the last of the board's own steps.
    expect(two.map((s) => s.title)).toEqual([...one.map((s) => s.title), DIVIDE_TITLE]);
    expect(two[0].stock!.map((l) => [l.species, l.count, l.width, l.length])).toEqual(one[0].stock!.map((l) => [l.species, l.count, l.width, 36.625]));
    const cut = two.find((s) => s.title === DIVIDE_TITLE)!, before = two[two.indexOf(cut) - 1];
    // Trimmed 1/4 at each end, the long panel is two boards and the kerf between them, with nothing over.
    expect(before.size).toEqual([36.125, 1.5, 12]);
    expect(cut.size).toEqual([18, 1.5, 12]);
    expect(cut.kind).toBe('panel');
    expect(cut.job).toBe('crosscut');
    expect(cut.summary).toBe('Cross cut the panel into 2 boards, each 18″ long (kerf 1/8″). From here on each step is shown for one board: do it 2 times, once for each board.');
    expect(two.some((s) => s.error || s.warning)).toBe(false);
    // The board is the same board: every piece of it, in the same place.
    const laid = (s: typeof cut) => s.slices[0].pieces.map((p) => { const b = bbox([p]); return [p.species, ...b.min, ...b.max].map((v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)).join(' '); });
    expect(laid(cut)).toEqual(laid(one.at(-1)!));
    expect(laid(cut)).toHaveLength(10);
    // The cut list asks for the longer strips, as many as one board takes.
    const lines = (d: Design) => buildCutList(run(d), d).lines.map((l) => [l.species, l.count, l.length]);
    expect(lines(bare(2))).toEqual(lines(bare(1)).map(([species, count]) => [species, count, 36.625]));
  });

  it('the wood is counted as making every board, and the last step is still the making flat it was, written for the planer and not the saw', () => {
    const yieldOf = (d: Design) => buildCutList(run(d), d).yield;
    const one = yieldOf(bare(1)), two = yieldOf(bare(2));
    expect(buildCutList(run(bare(2)), bare(2)).boards).toBe(2);
    expect(buildCutList(run(bare(1)), bare(1)).boards).toBe(1);
    // Two boards from twice the wood and a kerf: as much of it ends up in the boards as in one, not half as much.
    expect(two).toBeGreaterThan(one * 0.95);
    expect(two).toBeLessThan(1);
    // The same holds of boards taken as slices from the first glue-up.
    const chess: Design = catalog({ length: 12, width: 12, thickness: 2 }).find((o) => o.key === 'chess')!.make();
    const many: Design = { ...chess, batch: { boards: 2, spare: 0 } };
    expect(batchOf(many)).not.toBeNull();
    expect(yieldOf(many)).toBeGreaterThan(yieldOf(chess) * 0.95);
    const card = (d: Design) => runSteps(d).at(-1)!;
    expect(card(bare(2)).title).toBe(card(bare(1)).title);
    expect(card(bare(1)).job).toBeTruthy();
    expect(card(bare(2)).job).toBe(card(bare(1)).job);
    expect(card(bare(2)).size).toEqual([18, 1.5, 12]);
  });

  it('the finishing is done on each board: its steps are one board\'s, and the wood an inlay takes is counted once for each board and said so', () => {
    const made = (boards: number) => {
      const d: Design = { ...bandBoard({ main: 'maple', big: 'bloodwood', small: 'walnut', drawing: DRAWN, target: { length: 18, width: 12, thickness: 1.5 } }), batch: { boards, spare: 0 } };
      return run(d);
    };
    const one = made(1), three = made(3);
    expect(three.map((s) => s.title)).toEqual([...one.slice(0, 4).map((s) => s.title), DIVIDE_TITLE, ...one.slice(4).map((s) => s.title)]);
    const wood = (stages: typeof one) => stages.filter((s) => s.finish && s.stock?.length).map((s) => [s.title, s.stock!.map((l) => `${l.count} ${l.species}`).join()]);
    expect(wood(one)).toEqual([['Inlay: mill the wood for the pieces', '1 bloodwood']]);
    expect(wood(three)).toEqual([['Inlay: mill the wood for the pieces', '3 bloodwood']]);
    const milled = (stages: typeof one) => stages.find((s) => s.title === 'Inlay: mill the wood for the pieces')!.summary;
    expect(milled(three)).toBe(`${milled(one)} This is the wood for one board: mill it 3 times over, once for each board.`);
    expect(three.some((s) => s.error)).toBe(false);
  });

  it('boards too many for one glue-up are said so on the first step, and the recipe is one board\'s: twelve of these would be strips over 12 feet long', () => {
    // 18 1/2 and eleven more of 18 1/8 is 217 7/8, more than 144.
    const many = bare(12);
    expect(splitOf(many)).toBeNull();
    expect(batchProblem(many)).toBe('12 boards cannot be cut from one glue-up: its strips would be over 12 feet long. These steps and this wood are for one board. Ask for fewer boards.');
    const stages = run(many);
    expect(stages[0].warning).toBe(batchProblem(many));
    expect(stages.map((s) => s.title)).toEqual(run(bare(1)).map((s) => s.title));
    expect(stages[0].stock![0].length).toBe(18.5);
    // Seven fit: 18 1/2 and six of 18 1/8 is 127 1/4.
    expect(splitOf(bare(7))!.length).toBe(127.25);
    expect(batchProblem(bare(7))).toBeNull();
    expect(batchProblem(bare(1))).toBeNull();
  });

  it('only a board that is one glue-up takes it: one that is cross cut takes its boards as slices, and a 3D board and one cut from wood on hand take neither', () => {
    expect(canSplit(band())).toBe(true);
    expect(canBatch(band())).toBe(false);
    const stripes: Design = { ...PRESETS.find((p) => p.key === 'edge-grain-stripes')!.make(), batch: { boards: 2, spare: 0 } };
    expect(canSplit(stripes)).toBe(true);
    expect(run(stripes).filter((s) => s.title === DIVIDE_TITLE)).toHaveLength(1);
    const chess: Design = { ...catalog({ length: 12, width: 12, thickness: 2 }).find((o) => o.key === 'chess')!.make(), batch: { boards: 2, spare: 0 } };
    expect([canSplit(chess), canBatch(chess), splitOf(chess), !!batchOf(chess)]).toEqual([false, true, null, true]);
    expect(run(chess).some((s) => s.title === DIVIDE_TITLE)).toBe(false);
    const blocks: Design = { ...PRESETS.find((p) => p.key === 'tumbling-blocks')!.make(), batch: { boards: 2, spare: 0 } };
    expect([canSplit(blocks), splitOf(blocks)]).toEqual([false, null]);
    const onHand = band({ batch: { boards: 2, spare: 0 }, stock: { boards: [{ species: 'maple', thickness: 2, width: 8, length: 40, count: 2 }], use: 'strips', deepestCut: 3, copies: 1 } as unknown as Design['stock'] });
    expect([canSplit(onHand), splitOf(onHand)]).toEqual([false, null]);
  });

  it('the cut itself refuses a panel too short for the boards asked of it, and anything that is not a glued panel', () => {
    const stages = run(bare(1));
    const panel = stages.at(-1)!, strips = stages[0];
    const names = (id: string) => id;
    expect(act(panel, { type: 'divide', boards: 2, length: 8.9375, kerf: 0.125 }, names).size).toEqual([8.9375, 1.5, 12]);
    expect(act(panel, { type: 'divide', boards: 2, length: 8, kerf: 0.125 }, names).summary).toMatch(/each 8″ long \(kerf 1\/8″\)\. The last 1 7\/8″ is an offcut\./);
    expect(act(panel, { type: 'divide', boards: 2, length: 9, kerf: 0.125 }, names).error).toBe('The panel is too short to cut into 2 boards. Make the stock longer.');
    expect(act(strips, { type: 'divide', boards: 2, length: 9, kerf: 0.125 }, names).error).toBe('This works on a glued panel.');
  });
});
