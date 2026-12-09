import { describe, expect, it } from 'vitest';
import { Defaults } from './defaults';
import { run } from './pipeline';
import { PRESETS } from './presets';
import { BUILTIN_SPECIES, speciesById } from './species';
import { DEFAULT_ASK, PREP_TITLES, STOCK_STRIPES, breakDown, breakdownOf, breakdownSteps, contrasts, heightOf, leftoverText, needsOf, prepare, sawn, shortText, stockChoices, withPrep, woodsOnHand, type Need, type Shop, type StockResult } from './stock';
import { validStock, validateDesign } from './storage';
import type { RoughBoard, Stage } from './types';

/** A wood's name, as the app shows it. */
const names = (id: string) => speciesById(BUILTIN_SPECIES, id).name;
/** A full-kerf blade on a 10 inch saw. */
const SHOP: Shop = { kerf: 1 / 8, deepestCut: 3 };
/** A row of the wood on hand. */
const board = (species: string, thickness: number, width: number, length: number, more: Partial<RoughBoard> = {}): RoughBoard =>
  ({ id: `${species}-${thickness}-${width}-${length}`, species, thickness, width, length, count: 1, ...more });
/** Pieces wanted, at their rough size. */
const need = (species: string, count: number, thickness: number, width: number, length: number): Need => ({ species, count, thickness, width, length, use: 'the panel' });
/** The wood in the epic's example: a thick maple slab and a long thin walnut board. */
const EXAMPLE = [board('maple', 3.125, 14, 20), board('walnut', 0.8125, 6, 96)];
/** One choice from the wood on hand, worked out. */
const choice = (boards: RoughBoard[], key: string, ask = DEFAULT_ASK): StockResult => stockChoices(boards, ask).find((c) => c.key === key)!.make();

/** Cubic inches of the pieces a break-down makes and leaves, by wood, against what there was. */
function accounted(boards: RoughBoard[], needs: Need[], b: ReturnType<typeof breakDown>) {
  const woods = [...new Set(boards.map((x) => x.species))];
  return woods.map((species) => ({
    species,
    had: boards.filter((x) => x.species === species).reduce((v, x) => v + x.count * x.thickness * x.width * x.length, 0),
    pieces: needs.filter((n) => n.species === species).reduce((v, n) => v + n.count * n.thickness * n.width * n.length, 0),
    left: b.offcuts.filter((o) => o.species === species).reduce((v, o) => v + o.count * o.thickness * o.width * o.length, 0),
  }));
}

describe('breaking rough boards down into the pieces wanted', () => {
  it('cross cuts to length, rips strips with a kerf between each, and keeps what is beside the last rip: worked by hand', () => {
    // 1 x 6 x 48, for four pieces 3/4 x 1 1/2 x 20. Two lengths of 20 fit in 48 with a kerf.
    // Across 6 inches go three strips 1 1/2 wide (three and two kerfs is 4 3/4; a fourth would need 6 3/8).
    // Four pieces: three from the first length, one from the second, leaving 6 - 1 5/8 = 4 3/8 beside it.
    const boards = [board('maple', 1, 6, 48)];
    const b = breakDown(boards, [need('maple', 4, 0.75, 1.5, 20)], SHOP);
    expect(b.ok).toBe(true);
    expect(b.cuts).toEqual([{ board: 0, length: 20, lengths: 2, stripWidth: 1.5, strips: 4, pieceThickness: 0.75, perStrip: 1, made: 4, use: 'the panel', twoPass: false }]);
    expect(b.offcuts).toEqual([
      { species: 'maple', thickness: 1, width: 4.375, length: 20, count: 1 },
      { species: 'maple', thickness: 1, width: 6, length: 48 - 2 * 20.125, count: 1 },
    ]);
    expect(breakdownSteps(b, boards, names)).toEqual([{
      board: '1″ × 6″ × 48″ hard maple',
      steps: ['Cross cut the board into two lengths of 20″.', 'From two lengths of 20″, rip four strips 1 1/2″ wide: four pieces for "the panel".'],
    }]);
    expect(leftoverText(b, names)).toBe('Left over: one piece 1″ × 4 3/8″ × 20″ hard maple; one piece 1″ × 6″ × 7 3/4″ hard maple.');
  });

  it('a strip thick enough for several pieces is laid on its side and ripped again, as an operation of its own', () => {
    // Thin lines 1/4 x 1 3/4 from 13/16 stock: strips 1 3/4 wide, each ripped into two (two and a kerf is 5/8).
    const boards = [board('walnut', 0.8125, 6, 96)];
    const b = breakDown(boards, [need('walnut', 6, 0.25, 1.75, 20)], SHOP);
    expect(b.cuts).toEqual([{ board: 0, length: 20, lengths: 1, stripWidth: 1.75, strips: 3, pieceThickness: 0.25, perStrip: 2, made: 6, use: 'the panel', twoPass: false }]);
    expect(breakdownSteps(b, boards, names)[0].steps).toEqual([
      'Cross cut the board into one length of 20″.',
      'From one length of 20″, rip three strips 1 3/4″ wide.',
      'Lay each of those 1 3/4″ strips on its side and rip it into two pieces 1/4″ thick: six pieces for "the panel".',
    ]);
  });

  it('smaller pieces are taken from what is left beside a rip before a fresh board is cut, and the board is not cross cut again for them', () => {
    // One 2 inch strip 24 long leaves 3 7/8 beside it, 24 long: two strips 1 1/2 wide come from that, cut to 12 first.
    const boards = [board('maple', 1, 6, 30)];
    const b = breakDown(boards, [need('maple', 1, 1, 2, 24), need('maple', 2, 1, 1.5, 12)], SHOP);
    expect(b.ok).toBe(true);
    expect(b.cuts.map((c) => [c.length, c.lengths, c.strips, c.rest])).toEqual([[24, 1, 1, undefined], [12, 1, 2, 24]]);
    expect(breakdownSteps(b, boards, names)[0].steps).toEqual([
      'Cross cut the board into one length of 24″.',
      'From one length of 24″, rip one strip 2″ wide: one piece for "the panel".',
      'Cross cut what is left of a 24″ length into one length of 12″.',
      'From that length, rip two strips 1 1/2″ wide: two pieces for "the panel".',
    ]);
  });

  it('never makes more than the wood holds: the pieces and what is left over are no more than there was', () => {
    const needs = [need('maple', 9, 1.5, 1.625, 19), need('walnut', 12, 0.6875, 1.625, 19), need('walnut', 5, 0.25, 1.25, 12)];
    const b = breakDown(EXAMPLE, needs, SHOP);
    expect(b.ok).toBe(true);
    for (const w of accounted(EXAMPLE, needs, b)) expect(w.pieces + w.left, w.species).toBeLessThanOrEqual(w.had + 1e-6);
  });

  it('a rip deeper than the saw cuts is made in two passes, and one more than twice as deep cannot be made', () => {
    const slab = [board('maple', 3.125, 14, 20)];
    const pieces = [need('maple', 4, 1.5, 3.125, 18)];
    expect(breakDown(slab, pieces, SHOP).cuts[0].twoPass).toBe(true);
    expect(breakdownSteps(breakDown(slab, pieces, SHOP), slab, names)[0].steps[1]).toContain('in two passes, turning the wood over between them');
    expect(breakDown(slab, pieces, { ...SHOP, deepestCut: 4 }).cuts[0].twoPass).toBe(false);
    const shallow = breakDown(slab, pieces, { ...SHOP, deepestCut: 1.5 });
    expect(shallow.ok).toBe(false);
    expect(shallow.short).toEqual([{ species: 'maple', count: 4, why: 'thin', thickness: 1.5, width: 3.125, length: 18 }]);
  });

  it('says what it is short of and why: no such wood, not enough, too short, too thin', () => {
    const boards = [board('walnut', 0.8125, 6, 30)];
    const why = (n: Need) => breakDown(boards, [n], SHOP).short[0];
    expect(shortText(why(need('cherry', 1, 0.5, 1, 10)), names)).toBe('It needs cherry, and none is listed.');
    expect(shortText(why(need('walnut', 40, 0.75, 1.5, 12)), names)).toBe('There is not enough black walnut.');
    expect(why(need('walnut', 40, 0.75, 1.5, 12)).count).toBe(40 - 2 * 3);
    expect(shortText(why(need('walnut', 1, 0.75, 1.5, 36)), names)).toBe('The black walnut is too short: it needs pieces 36″ long before milling.');
    expect(shortText(why(need('walnut', 1, 1.625, 1.75, 12)), names)).toBe('The black walnut is too thin: it needs pieces 1 5/8″ × 1 3/4″ before milling.');
  });

  it('leaves a board marked as left out alone', () => {
    const boards = [board('maple', 1, 6, 48, { use: 'out' })];
    expect(breakDown(boards, [need('maple', 1, 0.75, 1.5, 20)], SHOP).short[0].why).toBe('none');
  });
});

describe('the woods on hand', () => {
  it('are one wood per species, the most plentiful first, with a main wood before and an accent after', () => {
    expect(woodsOnHand(EXAMPLE).map((w) => w.species)).toEqual(['maple', 'walnut']);
    expect(woodsOnHand([board('maple', 1, 6, 20), board('walnut', 1, 6, 96), board('maple', 1, 6, 20)]).map((w) => [w.species, w.volume])).toEqual([['walnut', 576], ['maple', 240]]);
    expect(woodsOnHand([board('maple', 3, 14, 20, { use: 'accent' }), board('walnut', 1, 6, 20)]).map((w) => w.species)).toEqual(['walnut', 'maple']);
    expect(woodsOnHand([board('maple', 3, 14, 20), board('walnut', 1, 6, 20, { use: 'main' })]).map((w) => w.species)).toEqual(['walnut', 'maple']);
    expect(woodsOnHand([board('maple', 3, 14, 20), board('walnut', 1, 6, 20, { use: 'out' })]).map((w) => w.species)).toEqual(['maple']);
  });

  it('go together when their colours are far enough apart for a pattern to show', () => {
    expect(contrasts('maple', 'walnut')).toBe(true);
    expect(contrasts('maple', 'cherry')).toBe(true);
    expect(contrasts('maple', 'ash')).toBe(false);
    expect(contrasts('maple', 'maple')).toBe(false);
  });
});

describe('the boards offered from the wood on hand', () => {
  it('the example, a maple slab and a thin walnut board, is offered a striped board of both woods within the wood listed', () => {
    const r = choice(EXAMPLE, STOCK_STRIPES);
    expect(r.reason).toBeUndefined();
    const d = r.design!;
    expect(d.name).toBe('Hard maple and black walnut stripes');
    expect(d.stock).toEqual({ boards: EXAMPLE, deepestCut: Defaults.DeepestCut, copies: r.copies });
    expect(r.copies).toBeGreaterThanOrEqual(1);
    const stages = run(d);
    expect(stages.filter((s) => s.error || s.warning?.includes('Thinner than')).map((s) => s.error ?? s.warning)).toEqual([]);
    // End grain on top, at the thickness asked for.
    expect(d.steps.some((s) => s.type === 'turn')).toBe(true);
    expect(r.final!.size[1]).toBeCloseTo(1.5, 1);
    // The walnut is thinner than the panel, so its strips are turned on edge: none is wider than the board is thick, less its milling.
    const walnut = stages.flatMap((s) => s.stock ?? []).filter((l) => l.species === 'walnut');
    expect(walnut.length).toBeGreaterThan(0);
    for (const l of walnut) expect(Math.min(l.thickness, l.width)).toBeLessThanOrEqual(0.8125 - 0.125 + 1e-9);
    // Everything its cut list asks for, for every copy, comes out of the two boards.
    const needs = needsOf(d, stages, r.copies);
    const again = breakDown(EXAMPLE, needs, { kerf: 1 / 8, deepestCut: 3 });
    expect(again.ok).toBe(true);
    for (const w of accounted(EXAMPLE, needs, again)) expect(w.pieces + w.left, w.species).toBeLessThanOrEqual(w.had + 1e-6);
    // One more board is more than the wood holds.
    expect(breakDown(EXAMPLE, needsOf(d, stages, r.copies + 1), { kerf: 1 / 8, deepestCut: 3 }).ok).toBe(false);
    expect(r.leftover).toMatch(/^Left over: /);
    expect(r.unused).toEqual([]);
  });

  it('a design the wood cannot make comes back with the reason, not a board', () => {
    // A border is one strip of the second wood, 1 inch wide and as thick as the board: more than 13/16 stock holds.
    const border = choice(EXAMPLE, 'edge-grain-border');
    expect(border.design).toBeUndefined();
    expect(border.reason).toMatch(/^The black walnut is too thin: it needs pieces .* before milling\.$/);
    expect(choice(EXAMPLE, 'basket-weave').reason).toBe('It needs three woods; two are listed.');
    expect(choice([board('maple', 3.125, 14, 20), board('ash', 1.75, 6, 40)], STOCK_STRIPES).reason).toBe('The hard maple and the ash are too alike for the pattern to show.');
  });

  it('a design whose strips are wider than the wood is thick has them narrowed to what the wood gives, all alike, and its blocks kept square', () => {
    // Ordinary 1 inch lumber: a checkerboard's 1 1/2 inch squares become 7/8, the most 1 inch stock mills to.
    const lumber = [board('maple', 1, 6, 96, { count: 2 }), board('walnut', 1, 6, 96, { count: 2 })];
    const r = choice(lumber, 'checkerboard');
    expect(r.reason).toBeUndefined();
    const stages = run(r.design!);
    const strips = stages[0].stock!;
    expect(new Set(strips.map((l) => l.species))).toEqual(new Set(['maple', 'walnut']));
    for (const l of strips) {
      expect(Math.min(l.thickness, l.width)).toBeLessThanOrEqual(0.875 + 1e-9);
      expect(Math.abs(l.thickness - l.width)).toBeLessThan(0.07);
    }
    expect(new Set(strips.map((l) => l.width)).size).toBe(1);
  });

  it('a design that uses one wood says the other is not used', () => {
    const r = choice(EXAMPLE, 'brick');
    expect(r.design!.name).toBe('Hard maple brick');
    expect(r.unused).toEqual(['The black walnut is not used.']);
  });

  it('with one wood only, brick comes first and no striped board is offered', () => {
    const keys = stockChoices([board('maple', 3.125, 14, 20)], DEFAULT_ASK).map((c) => c.key);
    expect(keys[0]).toBe('brick');
    expect(keys).not.toContain(STOCK_STRIPES);
    expect(stockChoices(EXAMPLE, DEFAULT_ASK)[0].key).toBe(STOCK_STRIPES);
  });

  it('is no bigger than the largest board asked for, in the grain asked for, and no thinner in any piece than the minimum', () => {
    const ask = { ...DEFAULT_ASK, grain: 'edge' as const, thickness: 1, largest: { length: 14, width: 10 }, minStrip: 0.25 };
    const r = choice(EXAMPLE, STOCK_STRIPES, ask);
    const d = r.design!;
    expect(d.steps.some((s) => s.type === 'turn')).toBe(false);
    expect(d.target).toEqual({ length: 14, width: 10, thickness: 1 });
    expect(d.dimensions!.minWidth).toBe(0.25);
    const [x, y, z] = r.final!.size;
    expect(Math.max(x, z)).toBeLessThan(14 + 1);
    expect(Math.min(x, z)).toBeLessThan(10 + 1);
    expect(y).toBeCloseTo(1, 1);
    for (const l of run(d).flatMap((s) => s.stock ?? [])) expect(Math.min(l.thickness, l.width)).toBeGreaterThanOrEqual(0.25 - 1e-9);
  });
});

describe('a board started from the wood on hand, once open', () => {
  it('is checked against its wood as it stands: a change that needs more than there is shows as pieces short', () => {
    const d = choice(EXAMPLE, STOCK_STRIPES).design!;
    const stages = run(d);
    expect(breakdownOf(d, stages)!.ok).toBe(true);
    const greedy = { ...d, stock: { ...d.stock!, copies: 40 } };
    const short = breakdownOf(greedy, stages)!;
    expect(short.ok).toBe(false);
    expect(short.short[0].why).toBe('few');
  });

  it('a board started from a size has no wood on hand and no break-down', () => {
    const d = PRESETS.find((p) => p.key === 'brick')!.make();
    expect(d.stock).toBeUndefined();
    expect(breakdownOf(d, run(d))).toBeNull();
  });

  it('keeps its wood on hand when saved and opened, and a file from before there was any opens without', () => {
    const d = choice(EXAMPLE, STOCK_STRIPES).design!;
    expect(validateDesign(JSON.parse(JSON.stringify(d))).stock).toEqual(d.stock);
    const old = PRESETS.find((p) => p.key === 'brick')!.make();
    expect('stock' in validateDesign(JSON.parse(JSON.stringify(old)))).toBe(false);
  });
});

describe('resawing a thick board before it is cut up', () => {
  it('a board thick enough for two layers of the strips and their allowance is resawn into them, and one that is not is left whole: worked by hand', () => {
    // Strips milled 1 3/8 thick are cut 1 1/2 thick. A 3 1/8 plank holds two and the kerf between
    // (1 1/2 + 1/8 + 1 1/2); a 3 inch one does not; a 4 inch one holds two, 1 15/16 thick each.
    expect(prepare([board('maple', 3.125, 6, 20)], 1.375, SHOP)).toEqual([{ board: 0, count: 1, parts: 1, partWidth: 6, layers: 2, thickness: 1.5, twoPass: true, ripTwoPass: false }]);
    expect(prepare([board('maple', 3, 6, 20)], 1.375, SHOP)).toEqual([]);
    expect(prepare([board('maple', 4, 5, 20)], 1.5, SHOP)[0]).toMatchObject({ layers: 2, thickness: 1.9375 });
    // A board marked as left out is not resawn.
    expect(prepare([board('maple', 4, 5, 20, { use: 'out' })], 1.5, SHOP)).toEqual([]);
  });

  it('a board wider than the saw reaches through from both edges is first ripped into the fewest equal pieces it can reach through', () => {
    // 14 inches wide, a 3 inch cut from each edge reaches 6: three pieces, two kerfs gone, 4 9/16 each to the sixteenth below.
    expect(prepare([board('maple', 3.125, 14, 20)], 1.375, SHOP)[0]).toMatchObject({ parts: 3, partWidth: 4.5625, layers: 2, twoPass: true, ripTwoPass: true });
    // A plank no thicker than the saw cuts is ripped in one pass.
    expect(prepare([board('maple', 2.75, 14, 20)], 1.125, SHOP)[0]).toMatchObject({ parts: 3, ripTwoPass: false });
    // A band saw that cuts 6 inches deep resaws a 6 inch board in one pass.
    expect(prepare([board('maple', 3.125, 6, 20)], 1.375, { kerf: 1 / 8, deepestCut: 6 })[0]).toMatchObject({ parts: 1, twoPass: false });
  });

  it('cuts the pieces from the resawn boards, and says the resaw as operations of their own', () => {
    const boards = [board('maple', 3.125, 14, 20)];
    // Each of the six resawn boards, 4 9/16 wide, gives two strips of 1 1/2.
    const needs = [need('maple', 12, 1.5, 1.5, 19)];
    // A thirteenth is more than six resawn boards give; cut whole, the plank gives sixteen, so it is not resawn.
    const whole = sawn(boards, [need('maple', 13, 1.5, 1.5, 19)], SHOP, 1.375);
    expect([whole.ok, whole.preps]).toEqual([true, []]);
    const b = sawn(boards, needs, SHOP, 1.375);
    expect(b.ok).toBe(true);
    expect(b.preps).toHaveLength(1);
    // Every operation once: the six lengths are ripped alike, so that is one sentence, not six.
    expect(breakdownSteps(b, boards, names)[0].steps).toEqual([
      'Rip the board into three pieces 4 9/16″ wide, so the saw reaches through each one on edge. The wood is thicker than the saw cuts, so make each of these rips in two passes, turning it over between them.',
      'Resaw each piece on edge into two boards 1 1/2″ thick, in two passes, turning the wood over between them.',
      'Cross cut the resawn boards into six lengths of 19″.',
      'From six lengths of 19″, rip twelve strips 1 1/2″ wide: twelve pieces for "the panel".',
    ]);
    // What is left is as thick as a resawn board, not as the plank.
    expect(b.offcuts.every((o) => o.thickness <= 1.5 + 1e-9)).toBe(true);
  });

  it('is not done when a piece wanted is thicker than a resawn layer: the board is cut whole', () => {
    const boards = [board('maple', 3.125, 6, 20)];
    const b = sawn(boards, [need('maple', 1, 2.5, 2.5, 19)], SHOP, 1.375);
    expect(b.ok).toBe(true);
    expect(b.preps).toEqual([]);
  });

  it('the example: the maple slab is resawn down the middle, and the board comes out a little thinner than asked, not half the wood wasted', () => {
    // With edge grain on top the strips' thickness is the board's: 1 1/2 was asked for, and two
    // boards of 1 1/2 off the saw plane to 1 3/8 and flatten to 1 1/4.
    const edge = choice(EXAMPLE, STOCK_STRIPES, { ...DEFAULT_ASK, grain: 'edge' });
    expect(edge.breakdown!.preps).toMatchObject([{ board: 0, layers: 2, thickness: 1.5 }]);
    expect(edge.resawn).toEqual(['The 3 1/8″ × 14″ × 20″ hard maple is ripped into three pieces, and each piece is resawn into two boards 1 1/2″ thick.']);
    expect(edge.final!.size[1]).toBeCloseTo(1.25, 6);
    expect(edge.design!.target.thickness).toBeCloseTo(1.25, 6);
    expect(heightOf(run(edge.design!, names))).toBeCloseTo(1.375, 6);
    // With end grain on top the strips' thickness is the length of a block, so the board keeps the thickness asked for.
    const end = choice(EXAMPLE, STOCK_STRIPES);
    expect(end.breakdown!.preps).toHaveLength(1);
    expect(end.final!.size[1]).toBeCloseTo(1.5, 6);
    expect(heightOf(run(end.design!, names))).toBeLessThanOrEqual(1.375 + 1e-9);
  });

  it('a board that is thick enough as it is keeps the thickness asked for', () => {
    const r = choice([board('maple', 2, 8, 48), board('walnut', 2, 6, 48)], STOCK_STRIPES, { ...DEFAULT_ASK, grain: 'edge' });
    expect(r.final!.size[1]).toBeCloseTo(1.5, 6);
    expect(r.resawn).toEqual([]);
  });

  it('resawing and planing are the first operations of the recipe, each a stage of its own belonging to the first step', () => {
    const r = choice(EXAMPLE, STOCK_STRIPES, { ...DEFAULT_ASK, grain: 'edge' });
    const recipe = run(r.design!, names);
    const stages = withPrep(r.design!, recipe, breakdownOf(r.design!, recipe), names);
    const prep = stages.slice(0, stages.length - recipe.length);
    expect(prep.map((s) => s.title)).toEqual([PREP_TITLES.rip, PREP_TITLES.resaw, PREP_TITLES.plane]);
    expect(prep.map((s) => s.summary)).toEqual([
      'Rip the 3 1/8″ × 14″ × 20″ hard maple into three pieces 4 9/16″ wide, so the saw reaches through each one on edge. The wood is thicker than the saw cuts, so make each of these rips in two passes, turning it over between them.',
      'Resaw each 4 9/16″ piece of hard maple on edge into two boards 1 1/2″ thick, in two passes, turning the wood over between them.',
      'Plane the six resawn hard maple boards flat on both faces, to 1 3/8″ thick.',
    ]);
    // Three pieces, then six boards, then the six planed thinner; the walnut, cut on edge, is not among them.
    expect(prep.map((s) => s.slices.length)).toEqual([3, 6, 6]);
    expect(prep[1].size[1]).toBeCloseTo(1.5, 6);
    expect(prep[2].size[1]).toBeCloseTo(1.375, 6);
    expect(prep.every((s) => s.step === 0 && s.slices.every((sl) => sl.pieces[0].species === 'maple'))).toBe(true);
    expect(stages.slice(prep.length)).toEqual(recipe);
  });

  it('a board that only needs planing gets that one operation, and a board started from a size gets none', () => {
    const r = choice([board('maple', 2, 8, 48), board('walnut', 2, 6, 48)], STOCK_STRIPES, { ...DEFAULT_ASK, grain: 'edge' });
    const recipe = run(r.design!, names);
    const stages = withPrep(r.design!, recipe, breakdownOf(r.design!, recipe), names);
    const prep = stages.slice(0, stages.length - recipe.length);
    expect(prep.map((s) => s.title)).toEqual([PREP_TITLES.plane]);
    expect(prep[0].summary).toBe('Plane the 2″ × 8″ × 48″ hard maple to 1 5/8″ thick. Plane the 2″ × 6″ × 48″ black walnut to 1 5/8″ thick.');
    const plain = PRESETS[0].make();
    const steps = run(plain, names);
    expect(withPrep(plain, steps, breakdownOf(plain, steps), names)).toBe(steps);
  });
});

describe('the bordered brick board from the wood on hand', () => {
  it('uses thin wood for what it is good for: the example makes end-grain maple bricks with a 1/4 inch walnut line round each, the walnut split in two', () => {
    const r = choice(EXAMPLE, 'brick-grid', { ...DEFAULT_ASK, minStrip: 0.25 });
    const stages = run(r.design!, names);
    expect(stages.filter((s) => s.error || s.warning)).toEqual([]);
    expect(r.design!.name).toBe('Hard maple and black walnut bordered brick');
    expect(r.copies).toBe(2);
    expect(r.final!.size[1]).toBeCloseTo(1.5, 6);
    // Every walnut piece asked for is a 1/4 inch line: along the first panel, and between the slices.
    const walnut = needsOf(r.design!, stages).filter((n) => n.species === 'walnut');
    expect(walnut.map((n) => n.use).sort()).toEqual(['First glue-up: runs the length of the panel', 'Second glue-up: between the cross-cut slices']);
    expect(walnut.every((n) => n.thickness === 0.25)).toBe(true);
    // The 13/16 walnut gives two such lines from each strip, laid on its side.
    const cuts = r.breakdown!.cuts.filter((c) => c.board === 1);
    expect(cuts.length).toBeGreaterThan(0);
    expect(cuts.every((c) => c.perStrip === 2 && c.pieceThickness === 0.25)).toBe(true);
    // Brickwork: every other row is slid along by half a block and half a line.
    // On the bench, a row's walnut lines sit about over the middle of the next row's blocks, not in line with its lines.
    const offset = stages.find((st) => st.title === 'Offset')!;
    const lines = (row: number) => offset.slices[row].pieces.filter((p) => p.species === 'walnut').map((p) => Math.min(...p.faces.flat().map((v) => v[2])));
    const period = lines(0)[1] - lines(0)[0];
    const slid = (lines(1)[0] - lines(0)[0]) / period;
    expect(slid).toBeGreaterThan(0.45);
    expect(slid).toBeLessThan(0.55);
    // And the lines between the rows are there in the finished board, running its whole width.
    expect(stages.some((st) => st.title === 'Insert accent strips')).toBe(true);
  });
});

/** How far the second row of a recipe's Offset stage is slid past the first, as a part of one brick and its line: 0.5 is brickwork. */
function slid(stages: Stage[], line: string): number {
  const offset = stages.find((st) => st.title === 'Offset')!;
  const lines = (row: number) => offset.slices[row].pieces.filter((p) => p.species === line).map((p) => Math.min(...p.faces.flat().map((v) => v[2]))).sort((a, b) => a - b);
  const period = lines(0)[1] - lines(0)[0];
  const part = ((lines(1)[0] - lines(0)[0]) / period) % 1;
  return part < 0 ? part + 1 : part;
}

describe('what the review of the wood on hand found', () => {
  it('bordered brick from thin lumber, its bricks narrowed to what the wood gives, is still brickwork: the rows slide half a brick as it now is', () => {
    const lumber = [board('maple', 1, 6, 96, { count: 3 }), board('walnut', 1, 6, 96, { count: 2 })];
    const r = choice(lumber, 'brick-grid', { ...DEFAULT_ASK, minStrip: 0.25 });
    expect(r.reason).toBeUndefined();
    const stages = run(r.design!, names);
    // The bricks are narrower than the starter's 2 inches, which is what used to leave the slide a whole brick and line.
    expect((r.design!.steps[0] as { strips: { width: number }[] }).strips[0].width).toBeLessThan(1);
    expect(slid(stages, 'walnut')).toBeGreaterThan(0.45);
    expect(slid(stages, 'walnut')).toBeLessThan(0.55);
  });

  it('a wood that is both a spacer and a real part of the board is counted for the real part: only the spacer strips are left out', () => {
    // A design whose spacer wood is also the wood of its main strips.
    const brick = PRESETS.find((p) => p.key === 'brick')!.make();
    const first = brick.steps[0] as { strips: { id: string; species: string; width: number }[] };
    const d = { ...brick, steps: [{ ...first, strips: [...first.strips, { id: 'sp', species: first.strips[0].species, width: 0.125, spacer: true }] }, ...brick.steps.slice(1)] } as typeof brick;
    const stages = run(d, names);
    const lines = stages.flatMap((st) => st.stock ?? []);
    expect(lines.some((l) => l.spacer)).toBe(true);
    const needs = needsOf(d, stages);
    expect(needs.length).toBe(lines.filter((l) => !l.spacer).length);
    expect(needs.length).toBeGreaterThan(0);
    expect(needs.every((n) => n.species === first.strips[0].species)).toBe(true);
  });

  it('with poplar as the main wood of the double border, whose spacers are poplar too, the poplar is counted and is not called unused', () => {
    const r = choice([board('poplar', 2, 8, 96, { use: 'main', count: 2 }), board('walnut', 2, 8, 96, { count: 2 }), board('wenge', 2, 8, 96, { count: 2 })], 'double');
    if (r.design) {
      expect(needsOf(r.design, run(r.design, names)).some((n) => n.species === 'poplar')).toBe(true);
      expect(r.unused).toEqual([]);
    } else expect(r.reason).not.toMatch(/poplar is not used/);
  });

  it('only the boards of a row that are cut into are resawn: the rest are left whole, and said to be', () => {
    // Four slabs, and two pieces wanted: one slab resawn gives them.
    const rack = [board('maple', 3.125, 6, 20, { count: 4 })];
    const b = sawn(rack, [need('maple', 2, 1.5, 1.5, 19)], SHOP, 1.375);
    expect(b.preps).toMatchObject([{ board: 0, count: 1 }]);
    expect(breakdownSteps(b, rack, names)[0].steps[0]).toBe('Resaw one of the boards on edge into two boards 1 1/2″ thick, in two passes, turning the wood over between them.');
    expect(b.offcuts).toContainEqual({ species: 'maple', thickness: 3.125, width: 6, length: 20, count: 3 });
    // A second, bigger plank that nothing is cut from is not resawn at all.
    const two = [board('maple', 3.125, 6, 20), board('maple', 3.125, 14, 30)];
    const c = sawn(two, [need('maple', 2, 1.5, 1.5, 19)], SHOP, 1.375);
    expect(c.preps.map((p) => p.board)).toEqual([0]);
    expect(c.offcuts).toContainEqual({ species: 'maple', thickness: 3.125, width: 14, length: 30, count: 1 });
  });

  it('a resawn board is planed to the strips\' thickness only when every piece cut from it lies flat at that thickness', () => {
    // Walnut as thick as the maple, used for 1/8 inch lines: its strips are ripped again on their side, which needs the thickness the saw left.
    const thick = [board('maple', 3.125, 8, 40), board('walnut', 3.125, 8, 40)];
    const r = choice(thick, 'maple-purpleheart');
    expect(r.reason).toBeUndefined();
    const recipe = run(r.design!, names);
    const breakdown = breakdownOf(r.design!, recipe)!;
    const stages = withPrep(r.design!, recipe, breakdown, names);
    const plane = stages.find((st) => st.title === PREP_TITLES.plane);
    const height = heightOf(recipe);
    for (const [at, b] of thick.entries()) {
      const mine = breakdown.cuts.filter((c) => c.board === at);
      const flat = mine.every((c) => c.perStrip === 1 && Math.abs(c.pieceThickness - (height + 0.125)) < 1e-6);
      expect((plane?.summary ?? '').includes(names(b.species).toLowerCase()), b.species).toBe(mine.length > 0 && flat);
    }
    // The walnut's lines are ripped from strips laid on their side, so it is among the boards not planed.
    expect(breakdown.cuts.some((c) => c.board === 1 && c.perStrip > 1)).toBe(true);
  });

  it('with edge grain on top, strips taller than the lumber is thick are turned on edge and narrowed to it, not refused', () => {
    // 1 1/4 lumber for a board 1 1/2 thick: the strips stand 1 5/8 tall, so they can be no wider than 1 1/8.
    const lumber = [board('maple', 1.25, 6, 96, { count: 4 }), board('walnut', 1.25, 6, 96, { count: 2 })];
    const r = choice(lumber, 'brick-grid', { ...DEFAULT_ASK, grain: 'edge', minStrip: 0.25 });
    expect(r.reason).toBeUndefined();
    expect(r.final!.size[1]).toBeCloseTo(1.5, 6);
    const maple = run(r.design!, names)[0].stock!.filter((l) => l.species === 'maple');
    for (const l of maple) expect(Math.min(l.thickness, l.width)).toBeLessThanOrEqual(1.125 + 1e-9);
  });

  it('keeps the open board\'s way of writing sizes and its saw kerf, and works the wood out with that kerf', () => {
    const dimensions = { notation: 'metric' as const, rounding: 0, minWidth: 0.125, kerf: 0.09375 };
    const r = choice(EXAMPLE, STOCK_STRIPES, { ...DEFAULT_ASK, dimensions });
    expect(r.design!.dimensions).toEqual({ ...dimensions, minWidth: DEFAULT_ASK.minStrip });
    expect(breakdownOf(r.design!, run(r.design!, names))!.ok).toBe(true);
  });

  it('of a row of boards that only need planing, only those cut into are planed and drawn', () => {
    // A board made for one board of each wood, and then four of each on the rack.
    const made = choice([board('maple', 2, 8, 48), board('walnut', 2, 6, 48)], STOCK_STRIPES, { ...DEFAULT_ASK, grain: 'edge' }).design!;
    const r = { design: { ...made, stock: { ...made.stock!, boards: made.stock!.boards.map((row) => ({ ...row, count: 4 })) } } };
    const recipe = run(r.design!, names);
    const b = breakdownOf(r.design!, recipe)!;
    expect(b.ok).toBe(true);
    // Four boards of each are far more than one cutting board takes.
    expect(b.used.every((n) => n >= 1 && n < 4)).toBe(true);
    const [plane] = withPrep(r.design!, recipe, b, names);
    expect(plane.title).toBe(PREP_TITLES.plane);
    const said = (n: number) => (n === 1 ? 'Plane one of the' : `Plane ${['', 'one', 'two', 'three'][n]} of the`);
    expect(plane.summary.startsWith(`${said(b.used[0])} 2″ × 8″ × 48″ hard maple to `)).toBe(true);
    expect(plane.summary).toContain(`${said(b.used[1])} 2″ × 6″ × 48″ black walnut to `);
    expect(plane.summary).not.toMatch(/the four boards/);
    expect(plane.slices.filter((sl) => sl.pieces[0].species === 'maple')).toHaveLength(b.used[0]);
    expect(plane.slices.filter((sl) => sl.pieces[0].species === 'walnut')).toHaveLength(b.used[1]);
  });

  it('ripping strips again says how many pieces that makes in all when it is more than are wanted', () => {
    // Ten pieces 1/4 thick from strips that give seven each: two strips, fourteen pieces, ten wanted.
    const boards = [board('walnut', 2.5, 3.75, 30)];
    const b = breakDown(boards, [need('walnut', 10, 0.25, 1.75, 20)], SHOP);
    expect(b.ok).toBe(true);
    const [cut] = b.cuts;
    expect(cut.strips * cut.perStrip).toBeGreaterThan(cut.made);
    const steps = breakdownSteps(b, boards, names)[0].steps.join(' ');
    expect(steps).toMatch(new RegExp(`rip it into \\S+ pieces 1/4″ thick: \\S+ in all, of which ten are for "the panel"\\.`));
    expect(steps).not.toMatch(/thick: ten pieces for/);
    // Where the strips give just what is wanted, it says only that.
    const exact = breakDown(boards, [need('walnut', cut.strips * cut.perStrip, 0.25, 1.75, 20)], SHOP);
    expect(breakdownSteps(exact, boards, names)[0].steps.join(' ')).not.toMatch(/in all/);
  });

  it('wood on hand damaged in a file is mended or dropped, never passed on as it is', () => {
    const good = { id: 'a', species: 'maple', thickness: 1, width: 6, length: 48, count: 2 };
    expect(validStock({ boards: [good] })).toEqual({ boards: [good], deepestCut: Defaults.DeepestCut, copies: 1 });
    expect(validStock({ boards: [null, 7, { ...good, thickness: 'thick' }, { ...good, length: -4 }, { ...good, species: 3 }] })).toBeUndefined();
    expect(validStock({ boards: 'none' })).toBeUndefined();
    const mended = validStock({ boards: [{ ...good, id: undefined, count: 1e9, use: 'firewood' }, null], deepestCut: NaN, copies: 2.7 })!;
    expect(mended.boards).toHaveLength(1);
    expect(mended.boards[0]).toMatchObject({ species: 'maple', count: 999 });
    expect(mended.boards[0].id).toBeTruthy();
    expect('use' in mended.boards[0]).toBe(false);
    expect([mended.deepestCut, mended.copies]).toEqual([Defaults.DeepestCut, 2]);
    // A row of no boards is not wood on hand, and neither is a board bigger than any board is: sawn up, it would be millions of pieces.
    expect(validStock({ boards: [{ ...good, count: 0 }, { ...good, count: undefined }, { ...good, width: 1e9 }, { ...good, length: 1e12 }, { ...good, thickness: 30 }] })).toBeUndefined();
    expect(validStock({ boards: [good], deepestCut: 1e300 })!.deepestCut).toBe(12);
    // A design whose wood is all damaged opens as a board started from a size.
    const d = PRESETS.find((p) => p.key === 'brick')!.make();
    expect('stock' in validateDesign({ ...JSON.parse(JSON.stringify(d)), stock: { boards: [null] } })).toBe(false);
    // And one with no number of copies is taken as one board, with a break-down that really is worked out.
    const open = validateDesign({ ...JSON.parse(JSON.stringify(choice(EXAMPLE, STOCK_STRIPES).design!)), stock: { boards: EXAMPLE } });
    expect(open.stock!.copies).toBe(1);
    expect(breakdownOf(open, run(open, names))!.cuts.length).toBeGreaterThan(0);
  });

  it('says on the card everything that is done to a resawn board: how many of a row, and the rip first', () => {
    const rack = [board('maple', 3.125, 6, 30, { count: 3 }), board('walnut', 0.8125, 6, 96)];
    const r = choice(rack, STOCK_STRIPES, { ...DEFAULT_ASK, grain: 'edge', largest: { length: 12, width: 9 } });
    expect(r.resawn).toHaveLength(1);
    expect(r.resawn[0]).toMatch(/^(Each|One|Two) of the three boards of 3 1\/8″ × 6″ × 30″ hard maple (is|are) resawn into two boards 1 1\/2″ thick\.$/);
  });
});

