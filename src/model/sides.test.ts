import { describe, expect, it } from 'vitest';
import { DEFAULT_FINISH, NO_FINISH, PAN_CLEAR, PAN_PLAY, TOUCH_ORDER, cutThroughFace, facedPans, finishOf, orderOf, planesOf, sideNotes, sidePlans, tooLongToStand, withSide } from './finish';
import { volume } from './geometry';
import { hintsFor } from './hints';
import { originFilesOf, run } from './pipeline';
import { PRESETS } from './presets';
import { ATTACH_TITLE, filesForOrigin, filesForOriginNote, panLies, panPlan, sidesFilesFor } from './shaper';
import { validateDesign } from './storage';
import { BEST_SHAPER, DEFAULT_TOOLS, STAND_MOST, originFor, pilots, showStep, validTools, withGrooveBy, withPilot, withPilotJob, writeWith, type OriginUse, type Tools } from './tools';
import type { BoardSide, Design, Finish, Piece, SideCut, Stage, Vec3 } from './types';

type Sides = NonNullable<Finish['sides']>;
/** A wood called by its id, which is all a step here needs of its name. */
const names = (id: string) => id;
/** What is cut in each side: nothing, but for the sides given. */
const each = (picks: Partial<Record<BoardSide, SideCut>> = {}): Record<BoardSide, SideCut> => ({ ...DEFAULT_FINISH.sides.each, ...picks });
/** A handle in each end, a handle in each edge, and a handle in all four sides. */
const ENDS = each({ endA: 'handle', endB: 'handle' }), EDGES = each({ edgeA: 'handle', edgeB: 'handle' }), FOUR = { ...ENDS, edgeA: 'handle' as const, edgeB: 'handle' as const };
/** The side detail ticked, with those cuts. */
const sides = (picks: Record<BoardSide, SideCut>, more: Partial<Sides> = {}): Sides => ({ ...DEFAULT_FINISH.sides, on: true, each: picks, ...more });
/** The brick starter, 16 1/4″ × 13″ and 1 1/2″ thick, with this side detail and no other finishing unless `more` gives some. */
const board = (picks: Record<BoardSide, SideCut>, given: Partial<Sides> = {}, more: Partial<Finish> = {}): Design => {
  const d = PRESETS.find((p) => p.key === 'brick')!.make();
  return { ...d, finish: { ...NO_FINISH, ...more, sides: sides(picks, given) } };
};
const X = 16.25, T = 1.5, Z = 13;
/** The Origin cutting by hand on a Workstation, the juice groove its job. */
const HAND: OriginUse = { ...BEST_SHAPER, workstation: true, groove: true };
/** A shop with the Origin and a BenchPilot on a Workstation, the juice groove the Origin's job. */
const PILOT_SHOP: Tools = (() => {
  const t = withPilot(withGrooveBy(DEFAULT_TOOLS, true), true, true);
  return { ...t, shaper: { ...t.shaper, workstation: true } };
})();
/** The stages of the side detail. */
const mine = (stages: Stage[]) => stages.filter((s) => s.finish === 'sides');
/** Whether there is wood at a point of a stage's board. */
const wood = (stage: Stage, p: Vec3) => stage.slices[0].pieces.some((piece: Piece) => planesOf(piece).every(({ n, d }) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] <= d + 1e-9));
/** How much wood a stage's board is. */
const woodIn = (stage: Stage) => stage.slices[0].pieces.reduce((sum, p) => sum + volume(p), 0);
/** Points in the middle of where each side's cut would be: a handle's, half way up the side, and a sheet pan space's, low under it. */
const IN_HANDLE: Record<BoardSide, Vec3> = { endA: [0.25, T / 2, Z / 2], endB: [X - 0.25, T / 2, Z / 2], edgeA: [X / 2, T / 2, 0.25], edgeB: [X / 2, T / 2, Z - 0.25] };
const IN_SPACE: Record<BoardSide, Vec3> = { endA: [0.25, 0.25, Z / 2], endB: [X - 0.25, 0.25, Z / 2], edgeA: [X / 2, 0.25, 0.25], edgeB: [X / 2, 0.25, Z - 0.25] };
/** Which of those places are cut away in a stage's board, as the names of their sides. */
const gone = (stage: Stage, at: Partial<Record<BoardSide, Vec3>>) => (Object.keys(at) as BoardSide[]).filter((side) => !wood(stage, at[side]!)).join();

describe('a side detail: for each side of the board a handle, a space for a sheet pan, or nothing', () => {
  it('is off unless asked for, in a new design and in one saved before there was one; ticked, it is no step until a side is picked; and it is the first of the finishing steps', () => {
    const d = PRESETS.find((p) => p.key === 'brick')!.make();
    expect(finishOf(d).sides).toEqual({ on: false, each: { endA: 'none', endB: 'none', edgeA: 'none', edgeB: 'none' }, depth: 0.5, pan: { length: 13, width: 9.5, height: 1 }, reach: 0.5 });
    expect(run(d).some((s) => s.finish === 'sides')).toBe(false);
    expect(finishOf(validateDesign(JSON.parse(JSON.stringify({ ...d, finish: { ...d.finish, sides: undefined } })))!).sides.on).toBe(false);
    expect(run(board(each())).some((s) => s.finish === 'sides')).toBe(false);
    // What is cut in a side is one of three things: anything else saved for it is nothing, and so is a side not saved at all.
    expect(finishOf({ finish: { ...DEFAULT_FINISH, sides: { on: true, each: { endA: 'holes', edgeB: 'pan' }, pan: { height: 2 } } as unknown as Sides } }).sides)
      .toEqual({ on: true, each: { endA: 'none', endB: 'none', edgeA: 'none', edgeB: 'pan' }, depth: 0.5, pan: { length: 13, width: 9.5, height: 2 }, reach: 0.5 });
    expect(TOUCH_ORDER[0]).toBe('sides');
    // An order saved before there were side details has none: the side detail goes ahead of everything in it.
    expect(orderOf(['groove', 'inlay', 'corners', 'chamfer', 'roundover'])).toEqual(['sides', 'groove', 'inlay', 'corners', 'chamfer', 'roundover']);
    expect(orderOf(['inlay', 'sides', 'corners', 'chamfer', 'roundover', 'groove'])).toEqual(['inlay', 'sides', 'corners', 'chamfer', 'roundover', 'groove']);
  });

  it('picks a handle for the side across too, since a board is lifted by two, and changes one side alone for anything else', () => {
    expect(withSide(each(), 'endA', 'handle')).toEqual(ENDS);
    expect(withSide(each(), 'edgeB', 'handle')).toEqual(EDGES);
    // The side across had a space for a sheet pan: the handle takes its place there.
    expect(withSide(each({ endB: 'pan', edgeB: 'pan' }), 'endA', 'handle')).toEqual(each({ endA: 'handle', endB: 'handle', edgeB: 'pan' }));
    // A space, or nothing, is its own side's: the second handle can be taken off again, or made a space.
    expect(withSide(ENDS, 'endB', 'none')).toEqual(each({ endA: 'handle' }));
    expect(withSide(ENDS, 'endB', 'pan')).toEqual(each({ endA: 'handle', endB: 'pan' }));
    expect(withSide(each(), 'endA', 'pan')).toEqual(each({ endA: 'pan' }));
  });

  it('cuts a handle a third of its side long and a third of the thickness wide, in the middle of both, in whichever sides have one', () => {
    const made = sidePlans([X, T, Z], sides(ENDS));
    // A third of 13″ is 4.333″, brought to the nearest 1/8″; a third of 1 1/2″ is 1/2″.
    expect(made.plans).toEqual(['endA', 'endB'].map((at) => ({ at, cut: 'handle', side: Z, thick: T, long: 4.375, from: (Z - 4.375) / 2, wide: 0.5, deep: 0.5 })));
    expect(made.skips).toEqual([]);
    expect(made.say).toBe('Rout a handle in end A and in end B: a slot with rounded ends, 4 3/8″ long and 1/2″ wide, 1/2″ deep into the wood, in the middle of the side and of the board\'s thickness.');
    // In the edges, the third is of the board's length: all four sides are two sentences, since the two kinds are not the same size.
    const all = sidePlans([X, T, Z], sides(FOUR));
    expect(all.plans.map((p) => [p.at, p.side, p.long, p.from])).toEqual([['endA', Z, 4.375, 4.3125], ['endB', Z, 4.375, 4.3125], ['edgeA', X, 5.375, 5.4375], ['edgeB', X, 5.375, 5.4375]]);
    expect(all.say).toBe(`${made.say} Rout a handle in edge A and in edge B: a slot with rounded ends, 5 3/8″ long and 1/2″ wide, 1/2″ deep into the wood, in the middle of the side and of the board's thickness.`);
    expect(sideNotes(all.plans)).toEqual([
      'The handles in end A and end B are each 4 3/8″ long and 1/2″ wide, a third of the side and a third of the board\'s thickness, and 1/2″ deep.',
      'The handles in edge A and edge B are each 5 3/8″ long and 1/2″ wide, a third of the side and a third of the board\'s thickness, and 1/2″ deep.',
    ]);

    const cut = mine(run(board(ENDS))).at(-1)!;
    // In the middle of each end there is no wood, as deep as the handle goes; past it, above it and beside it there is.
    expect(gone(cut, IN_HANDLE)).toBe('endA,endB');
    expect(wood(cut, [0.25, T / 2, Z / 2 + 2.1])).toBe(false);
    expect(wood(cut, [0.55, T / 2, Z / 2])).toBe(true);
    expect(wood(cut, [0.25, T / 2 + 0.3, Z / 2])).toBe(true);
    expect(wood(cut, [0.25, T / 2, Z / 2 + 2.3])).toBe(true);
    // Two slots with rounded ends are gone from the board, and nothing else: the facets that draw the round ends sit just outside the true curve.
    const slot = ((4.375 - 0.5) * 0.5 + Math.PI * 0.25 * 0.25) * 0.5;
    const less = X * T * Z - woodIn(cut);
    expect(less).toBeGreaterThan(2 * slot);
    expect(less).toBeLessThan(2 * slot * 1.03);
    expect(cut.size).toEqual([X, T, Z]);
    // Each side is its own: the edges alone, all four, and one handle with the one across from it taken off again.
    expect(gone(mine(run(board(EDGES))).at(-1)!, IN_HANDLE)).toBe('edgeA,edgeB');
    expect(gone(mine(run(board(FOUR))).at(-1)!, IN_HANDLE)).toBe('endA,endB,edgeA,edgeB');
    expect(gone(mine(run(board(each({ endB: 'handle' })))).at(-1)!, IN_HANDLE)).toBe('endB');
    expect(sideNotes(sidePlans([X, T, Z], sides(each({ endB: 'handle' }))).plans)[0].startsWith('The handle in end B is 4 3/8″ long')).toBe(true);
  });

  it('leaves a handle off, with the reason said once, where it does not fit', () => {
    /** Why the cuts of a side detail are left off a board that big, given what else is cut in it. */
    const skips = (size: Vec3, given: Partial<Sides> = {}, clear?: Parameters<typeof sidePlans>[2], picks = ENDS) => sidePlans(size, sides(picks, given), clear).skips;
    expect(skips([X, T, Z], { depth: 0 })).toEqual(['A handle needs a depth greater than zero.']);
    expect(skips([X, T, Z], { depth: 5 })).toEqual(['A handle 5″ deep is too deep for a board 16 1/4″ long.']);
    expect(skips([X, 0.25, Z])).toEqual(['A handle a third as wide as a board 1/4″ thick is too narrow to rout.']);
    expect(skips([X, T, Z], {}, { corner: 4.5 })).toEqual(['Handles do not fit between corners rounded to a 4 1/2″ radius on a side 13″ long.']);
    expect(skips([X, T, Z], {}, { under: 0.5 })).toEqual(['A handle in the middle of a board 1 1/2″ thick would cut into its 1/2″ edge detail.']);
    expect(skips([X, T, Z], {}, { under: 0.25, over: 0.125 })).toEqual([]);
    // A handle 4″ deep is too deep across the 13″ and not along the 16 1/4″: the ends have theirs, and the edges do not.
    const deep = sidePlans([X, T, Z], sides(FOUR, { depth: 4 }));
    expect([deep.plans.map((p) => p.at), deep.skips]).toEqual([['endA', 'endB'], ['A handle 4″ deep is too deep for a board 13″ wide.']]);
    // A groove nearer a side than the handle is deep, and deep enough to leave too little wood over the handle: it is each side's own distance.
    const groove = { x0: 0.5, x1: X - 1, z0: 1, z1: Z - 1, rc: 0, width: 0.5, depth: 0.4375 };
    const near = sidePlans([X, T, Z], sides(ENDS), { groove });
    expect([near.plans.map((p) => p.at), near.skips]).toEqual([['endB'], ['A handle 1/2″ deep would leave 1/16″ of wood between it and the juice groove, which is 1/4″ in from that side.']]);
    expect(skips([X, T, Z], {}, { groove: { ...groove, depth: 0.25 } })).toEqual([]);
    expect(skips([X, T, Z], {}, { groove: { ...groove, x0: 1 } })).toEqual([]);
    // Left off, it is said on its one stage, and the board is not cut.
    const off = mine(run(board(ENDS, { depth: 5 })));
    expect(off.map((s) => [s.title, s.warning])).toEqual([['Side detail', 'A handle 5″ deep is too deep for a board 16 1/4″ long.']]);
    expect(woodIn(off[0])).toBeCloseTo(X * T * Z, 6);
  });

  it('cuts a space for a sheet pan into each side that has one, at the bottom of it: as high as the pan is tall and a little, less what feet hold the board up, and as deep as is asked', () => {
    /** The cuts planned for those picks, in a board that big. */
    const plans = (picks: Record<BoardSide, SideCut>, given: Partial<Sides> = {}, size: Vec3 = [X, T, Z]) => sidePlans(size, sides(picks, given));
    // Under a long side the pan goes in long side first: 13″ and 1/2″ to spare, 3/16″ higher than the pan is tall, and 1/2″ deep into the side. It is cut with a 1/4″ bit unless it is told another.
    const long = plans(each({ edgeB: 'pan' }));
    expect(long.plans).toEqual([{ at: 'edgeB', cut: 'pan', side: X, thick: T, long: 13 + PAN_PLAY, from: (X - 13.5) / 2, wide: 0.5, deep: 1 + PAN_CLEAR, pan: { along: 13, lip: T - 1.1875, lift: 0, big: 13, small: 9.5, tall: 1, bit: 0.25, round: false } }]);
    expect(long.say).toBe('Rout a space for a sheet pan into edge B, at the bottom of the side and open to the bottom face: 13 1/2″ long in the middle of the side, 1 3/16″ high from the bottom face and 1/2″ deep into the wood. '
      + 'A pan 13″ × 9 1/2″ and 1″ tall slides under the edge long side first, with 5/16″ of the board over it. The 1/4″ bit leaves the two upper corners of the space rounded to a 1/8″ radius.');
    // A short side of this board has no room for 13″: the pan goes in short side first there. Under both, the two spaces are what the board is lifted by.
    const short = plans(each({ endA: 'pan', endB: 'pan' }));
    expect(short.plans.map((p) => [p.at, p.side, p.pan!.along, p.long, p.from])).toEqual([['endA', Z, 9.5, 10, 1.5], ['endB', Z, 9.5, 10, 1.5]]);
    expect(short.say).toBe('Rout two spaces for a sheet pan into end A and into end B, at the bottom of the side and open to the bottom face: each 10″ long in the middle of the side, 1 3/16″ high from the bottom face and 1/2″ deep into the wood. '
      + 'A pan 13″ × 9 1/2″ and 1″ tall slides under the edge short side first, with 5/16″ of the board over it. The 1/4″ bit leaves the two upper corners of each space rounded to a 1/8″ radius.');
    expect(sideNotes(short.plans)).toEqual(['The spaces under end A and end B are each 10″ long, 1/2″ more than the pan, 1 3/16″ high, 3/16″ more than the pan is tall, and 1/2″ deep into the side. That leaves 5/16″ of the board over the pan. '
      + 'Quarter sheet pans are not all one size: measure yours, rim and all, and type its sizes. It goes in short side first here, the side having no room for its length. '
      + 'The 1/4″ bit leaves the two upper corners of each space rounded to a 1/8″ radius.']);
    expect(sideNotes(long.plans)[0]).toContain('It goes in long side first here, so its width changes nothing.');
    // A full inch deep is there for the asking, and no more is cut than is asked for.
    expect(plans(each({ edgeB: 'pan' }), { reach: 1 }).plans[0].wide).toBe(1);
    // Handles come before spaces, and each kind goes round the board as its sides are written: the order they are cut in.
    expect(plans({ endA: 'pan', endB: 'handle', edgeA: 'pan', edgeB: 'pan' }).plans.map((p) => `${p.at} ${p.cut}`)).toEqual(['endB handle', 'endA pan', 'edgeA pan', 'edgeB pan']);
    // Feet hold the board up, and the space is that much shallower: as tall as the pan, and nothing is cut.
    const lifted = plans(each({ edgeB: 'pan' }), { lift: 0.35 });
    expect(lifted.plans[0].deep).toBeCloseTo(0.8375, 9);
    expect(lifted.say).toContain(', the board standing on feet 0.35″ tall.');
    expect(sideNotes(lifted.plans)[0]).toContain('3/16″ more than the pan is tall less the height of the feet, and 1/2″ deep into the side.');
    const skips = (given: Partial<Sides>, size: Vec3 = [X, T, Z], clear?: Parameters<typeof sidePlans>[2], picks = each({ edgeB: 'pan' })) => sidePlans(size, sides(picks, given), clear).skips.join(' | ');
    expect(skips({ lift: 1.25 })).toBe('No space is cut: the feet hold the board 1 1/4″ off the counter, and a sheet pan 1″ tall slides under it as it is.');
    // An edge detail on the top edges as big as the wood left over the pan would cut through it: 5/16″ is left, and a 3/8″ one is refused where a 1/4″ one is not.
    expect(sidePlans([X, T, Z], sides(each({ edgeB: 'pan' })), { over: 0.375 }).skips).toEqual(['The 3/8″ edge detail on the top edges would cut through the 5/16″ of the board that is left over the sheet pan: a smaller edge detail, a thicker board, or feet under it.']);
    expect(sidePlans([X, T, Z], sides(each({ edgeB: 'pan' })), { over: 0.25 }).skips).toEqual([]);
    expect(skips({}, [X, 1.25, Z])).toBe('A space 1 3/16″ high, for a sheet pan 1″ tall, would leave 1/16″ of a board 1 1/4″ thick over the pan. It needs 1/4″: a thicker board, or feet under it.');
    // A side 12″ long takes the pan short side first, with nothing to spare; one of 11″ takes it neither way.
    expect(plans(each({ edgeB: 'pan' }), {}, [12, T, 10]).plans[0].pan!.along).toBe(9.5);
    expect(skips({}, [11, T, 10])).toBe('A sheet pan 13″ × 9 1/2″ does not fit under a side 11″ long: its space is 1/2″ longer than the pan, and needs 1″ of board at each end of it.');
    expect(skips({ reach: 5 })).toBe('A space for a sheet pan 5″ deep goes too far into a board 13″ wide.');
    // A groove in the top that passes over the space must leave wood under it; one in the bottom would be cut across. This groove is 3/4″ in: a
    // space 1″ deep goes under it, and one 1/2″ deep, as a space is unless more is asked for, stops short of it.
    const groove = { x0: 1, x1: X - 1, z0: 1, z1: Z - 1, rc: 0, width: 0.5, depth: 0.25 };
    expect(skips({ reach: 1 }, [X, T, Z], { groove: { ...groove, depth: 0.125 } })).toBe('');
    expect(skips({ reach: 1 }, [X, T, Z], { groove })).toBe('A space 1 3/16″ high for the sheet pan would leave 1/16″ of wood under the juice groove that passes over it.');
    expect(skips({ reach: 1 }, [X, T, Z], { groove: { ...groove, bottom: true } })).toBe('The space for the sheet pan would cut across the juice groove in the bottom face.');
    expect(skips({ reach: 1 }, [X, T, Z], { groove: { ...groove, depth: 0.375, z1: Z - 1.5 } })).toBe('');
    expect(skips({}, [X, T, Z], { groove: { ...groove, depth: 0.375 } })).toBe('');
    expect(skips({}, [X, T, Z], { groove: { ...groove, bottom: true } })).toBe('');
    // Two spaces that would meet round a corner: the first is cut, and the second is not.
    const met = plans(each({ endB: 'pan', edgeB: 'pan' }), { reach: 2 });
    expect([met.plans.map((p) => p.at), met.skips]).toEqual([['endB'], ['The space for a sheet pan under edge B is not cut: it would run into the space for a sheet pan under end B.']]);
    expect(plans(each({ endB: 'pan', edgeB: 'pan' })).plans.map((p) => p.at)).toEqual(['endB', 'edgeB']);

    // The board: no wood under edge B in the middle of the side, 1/2″ into it and 1 3/16″ up; wood over it, past it and at the ends of the side.
    const cut = mine(run(board(each({ edgeB: 'pan' })))).at(-1)!;
    expect(gone(cut, IN_SPACE)).toBe('edgeB');
    expect(wood(cut, [X / 2 + 6.7, 1, Z - 0.4])).toBe(false);
    expect(wood(cut, [X / 2, 1.1, Z - 0.25])).toBe(false);
    expect(wood(cut, [X / 2, 1.25, Z - 0.25])).toBe(true);
    expect(wood(cut, [X / 2, 0.5, Z - 0.6])).toBe(true);
    expect(wood(cut, [1, 0.5, Z - 0.25])).toBe(true);
    // What is gone is the box of the space, less the little the bit leaves in its two upper corners: each at most a square the bit's radius on a side, as deep as the space.
    const box = 13.5 * 0.5 * 1.1875, corner = 0.125 * 0.125 * 0.5;
    expect(X * T * Z - woodIn(cut)).toBeLessThan(box - corner * 0.15);
    expect(X * T * Z - woodIn(cut)).toBeGreaterThan(box - 2 * corner * 0.25);
    // The bit comes in through the side: the upper corner seen there is wood, and a bit's radius down or along from it is not. The back of the space is square.
    expect(wood(cut, [(X - 13.5) / 2 + 0.02, 1.17, Z - 0.25])).toBe(true);
    expect(wood(cut, [(X - 13.5) / 2 + 0.02, 1, Z - 0.25])).toBe(false);
    expect(wood(cut, [(X - 13.5) / 2 + 0.13, 1.17, Z - 0.25])).toBe(false);
    expect(wood(cut, [(X - 13.5) / 2 + 0.02, 0.5, Z - 0.48])).toBe(false);
    // The same under an end, which is cut through that end.
    const ended = mine(run(board(each({ endA: 'pan' })))).at(-1)!;
    expect([wood(ended, [0.02, 1.17, 1.52]), wood(ended, [0.02, 1, 1.52]), wood(ended, [0.48, 0.5, 1.52])]).toEqual([true, false, false]);
    // Under both ends, and under all four sides.
    const both = mine(run(board(each({ endA: 'pan', endB: 'pan' })))).at(-1)!;
    expect(gone(both, IN_SPACE)).toBe('endA,endB');
    expect(X * T * Z - woodIn(both)).toBeCloseTo(2 * (X * T * Z - woodIn(mine(run(board(each({ endA: 'pan' })))).at(-1)!)), 6);
    expect(X * T * Z - woodIn(both)).toBeLessThan(2 * 10 * 0.5 * 1.1875);
    expect(gone(mine(run(board({ endA: 'pan', endB: 'pan', edgeA: 'pan', edgeB: 'pan' }))).at(-1)!, IN_SPACE)).toBe('endA,endB,edgeA,edgeB');
    // With the design's feet on, the cut is told their height.
    const footed = mine(run(board(each({ edgeB: 'pan' }), {}, { feet: { on: true, diameter: 0.82, height: 0.5, inset: 1 } }))).at(-1)!;
    expect(footed.sides![0].deep).toBeCloseTo(0.6875, 9);
    expect(footed.sides![0].pan).toMatchObject({ along: 13, lip: T - 0.6875, lift: 0.5 });
    // The feet are as tall as they are, whatever the board's sizes are rounded to: the common 0.35″ ones leave a space 1/16″ deeper than the pan needs, and not 3/8″ taken for them.
    const common = mine(run(board(each({ edgeB: 'pan' }), {}, { feet: { on: true, diameter: 0.82, height: 0.35, inset: 1 } }))).at(-1)!;
    expect(common.sides![0].deep).toBeCloseTo(1 + PAN_CLEAR - 0.35, 9);
  });

  it('rounds the upper corners of a sheet pan\'s space, as the side shows them, to the bit that cuts it: the Origin\'s clearing bit, or the juice groove\'s round-bottomed one', () => {
    const size: Vec3 = [X, T, Z], pan = each({ edgeB: 'pan' });
    // Told a bit, the space is that bit's: its two upper corners are rounded to half the bit's width.
    const flat = sidePlans(size, sides(pan, { bit: { width: 0.5 } }));
    expect(flat.plans[0].pan).toMatchObject({ bit: 0.5, round: false });
    expect(flat.say.endsWith('The 1/2″ bit leaves the two upper corners of the space rounded to a 1/4″ radius.')).toBe(true);
    // A round-bottomed one rounds the back of the space as well, and the step and the card's note say so.
    const round = sidePlans(size, sides(pan, { bit: { width: 0.5, round: true } }));
    expect(round.plans[0].pan).toMatchObject({ bit: 0.5, round: true });
    const said = 'The 1/2″ round-bottomed bit leaves the two upper corners of the space rounded to a 1/4″ radius, and rounds the back of it into the wood round it the same.';
    expect(round.say.endsWith(said)).toBe(true);
    expect(sideNotes(round.plans)[0].endsWith(said)).toBe(true);
    // A flat bit of any width cuts a space of any depth. A round-bottomed one is round for half its width, and a space goes in at least that far: a 1″ bit cuts one 1/2″ deep, and a wider one does not.
    expect(sidePlans(size, sides(pan, { bit: { width: 1.5 } })).skips).toEqual([]);
    expect(sidePlans(size, sides(pan, { bit: { width: 1, round: true } })).skips).toEqual([]);
    const wide = sidePlans(size, sides(pan, { bit: { width: 1.5, round: true } }));
    expect([wide.plans, wide.skips]).toEqual([[], ['A round-bottomed bit 1 1/2″ wide does not cut a space for a sheet pan 1/2″ deep: the space has to go in at least half the width of the bit.']]);
    // Which bit is the person's to say, and a design keeps it only as the juice groove's: anything else is the Origin's clearing bit, which is not written down. The bit's sizes are never kept.
    const saved = (given: object) => finishOf({ finish: { ...NO_FINISH, sides: { ...sides(pan), ...given } as Sides } }).sides;
    expect(saved({ panBit: 'groove' }).panBit).toBe('groove');
    for (const given of [{}, { panBit: 'clear' }, { panBit: 'saw' }]) expect('panBit' in saved(given)).toBe(false);
    expect('bit' in saved({ panBit: 'groove', bit: { width: 3 } })).toBe(false);

    // The steps give the cut its bit: the shop's clearing bit, whatever its width, or the bit the juice groove is set to, whether or not a groove is cut.
    const groove = { ...DEFAULT_FINISH.groove, on: true, align: false, inset: 0.5 };
    /** The step that cuts the space, for a side detail and a shop given so. */
    const cut = (given: Partial<Sides>, more: Partial<Finish> = {}, shop: OriginUse = HAND) => mine(run(board(pan, given, more), names, shop)).at(-1)!;
    expect(cut({}).sides![0].pan).toMatchObject({ bit: 0.25, round: false });
    expect(cut({}, {}, { ...HAND, clearBit: 0.125 }).sides![0].pan).toMatchObject({ bit: 0.125, round: false });
    expect(cut({}, {}, { ...HAND, clearBit: 0.125 }).summary).toContain('The 1/8″ bit leaves the two upper corners of the space rounded to a 1/16″ radius.');
    expect(cut({ panBit: 'groove' }).sides![0].pan).toMatchObject({ bit: 0.5, round: true });
    expect(cut({ panBit: 'groove' }, { groove: { ...groove, width: 0.75 } }).sides![0].pan).toMatchObject({ bit: 0.75, round: true });
    expect(cut({ panBit: 'groove' }, { groove: { ...groove, on: false, width: 0.75 } }).sides![0].pan).toMatchObject({ bit: 0.75, round: true });
    // A groove bit too wide for a space that deep is refused.
    expect(run(board(pan, { panBit: 'groove' }, { groove: { ...groove, width: 1.25 } }), names, HAND).find((s) => s.warning)!.warning).toContain('A round-bottomed bit 1 1/4″ wide does not cut a space for a sheet pan 1/2″ deep');

    // At the Origin the step names the bit, sets its width on the tool and takes the light passes a round-bottomed bit is given: the cut is as deep as the space goes into the side.
    const step = cut({ panBit: 'groove' }, { groove });
    expect(step.summary).toContain(said);
    expect(step.summary).toContain('A round-bottomed bit leaves low ridges between its passes in the floor of the cut, which is the back of the space, under the board. '
      + 'Empty it with the Origin and the 1/2″ juice groove (round-bottomed) bit, 1/2″ deep, in 7 passes.');
    expect(step.actions).toContain('Switch the spindle off and unplug it, fit the 1/2″ juice groove (round-bottomed) bit, and put the spindle back and plug it in.');
    expect(step.actions).toContain('Tap "Cut". Tap the bit diameter and set it to ⌀0.5 inch, exactly. If you have measured what this bit really cuts, set that.');
    // Seven passes that empty it, and the cut round the wall that takes it to the line.
    expect(step.screens!.map((s) => [s.bit, s.kind])).toEqual(Array.from({ length: 8 }, () => ['⌀0.5 inch', '1/2″ juice groove (round-bottomed)']));
    expect(step.screens!.map((s) => s.type)).toEqual([...Array.from({ length: 7 }, () => 'Pocket'), 'Inside']);
    expect(step.screens!.at(-1)!.depth).toBe('1/2″');
    const plain = cut({}, { groove });
    expect(plain.summary).not.toContain('round-bottomed');
    expect(plain.screens!.map((s) => s.depth)).toEqual(['1/4″', '1/2″', '1/2″']);
    // BenchPilot takes it a bit's width at a pass, which is all of it, and names the same bit.
    const piloted = cut({ panBit: 'groove' }, { groove }, originFor(PILOT_SHOP));
    expect(piloted.summary).toContain('Empty it with BenchPilot and the 1/2″ juice groove (round-bottomed) bit, 0.5 inch deep, in 1 pass.');
    expect(piloted.screens![0]).toMatchObject({ bit: '⌀0.5 inch', kind: '1/2″ juice groove (round-bottomed)', pilot: { passes: 1, pass: '0.5 inch' } });
    // The file is the side seen square on, and draws the two corners away from the bottom face at the bit's radius: 6.35 mm for the groove's bit, where the clearing bit's are 3.175 mm.
    // At the bottom face, 38.1 mm across the side, the space is not closed: it is drawn the bit's own width past it, 12.7 mm or 6.35 mm, so that the bit runs out of the wood.
    const file = (given: Partial<Sides>) => { const d = board(pan, given, { groove }); return originFilesOf(d, run(d, names, HAND), HAND, names).sides![0].text; };
    expect(file({ panBit: 'groove' })).toContain('<path d="M34.925 50.8L34.925 14.2875C34.925 10.7805 37.768 7.9375 41.275 7.9375L371.475 7.9375C374.982 7.9375 377.825 10.7805 377.825 14.2875L377.825 50.8Z" fill="#808080" stroke="none" shaper:cutDepth="12.7mm" id="sheet-pan-space" data-role="pan" />');
    expect(file({})).toContain('<path d="M34.925 44.45L34.925 11.1125C34.925 9.359 36.3465 7.9375 38.1 7.9375L374.65 7.9375C376.4035 7.9375 377.825 9.359 377.825 11.1125L377.825 44.45Z"');

    // The board: with the round-bottomed bit there is wood left where the back of the space meets the wood over the pan and its ends, and none of it is in the pan's way lower down or nearer the edge.
    const [rounded, square] = [cut({ panBit: 'groove' }, { groove }), plain], x0 = (X - 13.5) / 2;
    expect([wood(rounded, [X / 2, 1.18, Z - 0.45]), wood(square, [X / 2, 1.18, Z - 0.45])]).toEqual([true, false]);
    expect([wood(rounded, [x0 + 0.04, 1.15, Z - 0.1]), wood(square, [x0 + 0.04, 1.15, Z - 0.1])]).toEqual([true, false]);
    expect([wood(rounded, [X / 2, 1, Z - 0.45]), wood(rounded, [X / 2, 1.18, Z - 0.02]), wood(rounded, [x0 + 0.03, 0.5, Z - 0.2])]).toEqual([false, false, false]);
    // The back of it is round where it meets an end, which the flat bit leaves square, and the upper corners are rounder, as the line above shows.
    expect([wood(rounded, [x0 + 0.05, 0.5, Z - 0.45]), wood(square, [x0 + 0.05, 0.5, Z - 0.45])]).toEqual([true, false]);
    expect(woodIn(rounded)).toBeGreaterThan(woodIn(square) + 0.15);
    expect(woodIn(rounded)).toBeLessThan(woodIn(square) + 0.25);
  });

  it('is cut to the pan\'s own sizes: a change to one of them changes the space, the picture of the board and what is said, or is said to change nothing', () => {
    const size: Vec3 = [X, T, Z], pan = each({ edgeB: 'pan' });
    /** What is planned for a pan of those sizes. */
    const planned = (given: Partial<Sides['pan']>, picks = pan) => sidePlans(size, sides(picks, { pan: { ...DEFAULT_FINISH.sides.pan, ...given } }));
    /** How much wood the space for a pan of those sizes takes out of the board. */
    const gone = (given: Partial<Sides['pan']>, picks = pan) => X * T * Z - woodIn(mine(run(board(picks, { pan: { ...DEFAULT_FINISH.sides.pan, ...given } }))).at(-1)!);
    const usual = gone({});
    // Height: the space is as much lower as the pan is, with the same 3/16″ over it, and less wood is cut.
    const low = planned({ height: 0.75 });
    expect(low.plans.map((p) => [p.long, p.from, p.wide, p.deep])).toEqual([[13.5, 1.375, 0.5, 0.9375]]);
    expect(low.say).toContain('15/16″ high from the bottom face and 1/2″ deep into the wood. A pan 13″ × 9 1/2″ and 3/4″ tall slides under the edge long side first, with 9/16″ of the board over it.');
    expect(sideNotes(low.plans)[0]).toContain('15/16″ high, 3/16″ more than the pan is tall, and 1/2″ deep into the side. That leaves 9/16″ of the board over the pan.');
    expect(gone({ height: 0.75 }) / usual).toBeCloseTo(0.9375 / 1.1875, 2);
    // A pan too tall for the board is not cut, and the reason is said.
    expect(planned({ height: 1.25 }).skips).toEqual(['A space 1 7/16″ high, for a sheet pan 1 1/4″ tall, would leave 1/16″ of a board 1 1/2″ thick over the pan. It needs 1/4″: a thicker board, or feet under it.']);
    // Length: a pan that goes in long side first has a space 1/2″ longer than it, still in the middle of the side.
    const shorter = planned({ length: 12.5 });
    expect(shorter.plans.map((p) => [p.long, p.from, p.wide, p.deep])).toEqual([[13, 1.625, 0.5, 1.1875]]);
    expect(shorter.say).toContain('open to the bottom face: 13″ long in the middle of the side, ');
    expect(gone({ length: 12.5 })).toBeLessThan(usual - 0.25);
    // Width: under a long side it changes nothing but what the pan is called, and the card says so; under a short side, where the pan goes in short side first, it is the length of the space.
    const wider = planned({ width: 10 });
    expect(wider.plans.map((p) => [p.long, p.from, p.wide, p.deep])).toEqual([[13.5, 1.375, 0.5, 1.1875]]);
    expect(wider.say).toContain('A pan 13″ × 10″ and 1″ tall slides under the edge long side first');
    expect(sideNotes(wider.plans)[0]).toContain('Quarter sheet pans are not all one size: measure yours, rim and all, and type its sizes. It goes in long side first here, so its width changes nothing.');
    expect(gone({ width: 10 })).toBeCloseTo(usual, 9);
    const ends = each({ endA: 'pan' });
    expect(planned({ width: 10 }, ends).plans.map((p) => [p.long, p.from])).toEqual([[10.5, 1.25]]);
    expect(gone({ width: 10 }, ends)).toBeGreaterThan(gone({}, ends) + 0.25);
    // A design opened from a file keeps the sizes typed.
    expect(finishOf({ finish: { ...NO_FINISH, sides: sides(pan, { pan: { length: 12.5, width: 10, height: 0.75 } }) } }).sides.pan).toEqual({ length: 12.5, width: 10, height: 0.75 });
  });

  it('cuts the sides that fit and says why of the rest; it is the first of the finishing steps unless it is moved, and a later cut that leaves it too little wood says so', () => {
    // Feet 1 1/4″ tall make the space needless: the handles are cut, and the steps that cut them say what was left off.
    const mixed = mine(run(board({ ...ENDS, edgeB: 'pan' }, {}, { feet: { on: true, diameter: 0.82, height: 1.25, inset: 1 } }), names, HAND));
    const why = 'No space is cut: the feet hold the board 1 1/4″ off the counter, and a sheet pan 1″ tall slides under it as it is.';
    expect(mixed.map((s) => [s.title, s.warning ?? ''])).toEqual([
      ['Handles: stand the board on end, end A up', ''], ['Handles: rout the handle in end A', why],
      ['Handles: stand the board on end, end B up', ''], ['Handles: rout the handle in end B', why],
    ]);
    const d = board(each({ edgeB: 'pan' }), { reach: 1 }, { groove: { ...DEFAULT_FINISH.groove, on: true, align: false, inset: 0.75, depth: 0.125 }, corners: { on: true, radius: 0.5 } });
    /** The finishing steps of a board, in the order they are done. */
    const order = (stages: Stage[]) => stages.filter((s) => s.finish).map((s) => s.finish);
    expect(order(run(d))).toEqual(['built', 'sides', 'sides', 'corners', 'groove', 'sand']);
    expect(order(run({ ...d, finish: { ...d.finish!, order: ['inlay', 'corners', 'sides', 'chamfer', 'roundover', 'groove'] } }))).toEqual(['built', 'corners', 'sides', 'sides', 'groove', 'sand']);
    // A groove 1/4″ deep passing over the space would leave 1/16″ under it: the groove's step says so.
    const deep = run({ ...d, finish: { ...d.finish!, groove: { ...d.finish!.groove, depth: 0.25 } } });
    expect(deep.find((s) => s.finish === 'groove')!.warning).toBe('This does not fit with a step before it. A space 1 3/16″ high for the sheet pan would leave 1/16″ of wood under the juice groove that passes over it.');
    expect(run(d).find((s) => s.finish === 'groove')!.warning).toBeUndefined();
  });
});

describe('a side detail at the Shaper Origin', () => {
  it('cuts each handle in two steps, the board stood up with that side up and the handle cut: against the Workstation\'s stops, with one scan and one grid for every side', () => {
    const stages = mine(run(board(ENDS), names, HAND));
    expect(stages.map((s) => s.title)).toEqual([
      'Handles: stand the board on end, end A up', 'Handles: rout the handle in end A',
      'Handles: stand the board on end, end B up', 'Handles: rout the handle in end B',
    ]);
    expect(stages.every((s) => s.job === 'inlay' && s.actions!.length > 0 && s.sides!.length === 2)).toBe(true);
    // The pictures follow the work: no handle, one, one, two.
    expect(stages.map((s) => gone(s, IN_HANDLE))).toEqual(['', 'endA', 'endA', 'endA,endB']);
    // On a Workstation the board stands against the Clamping Face and its stops: the pins on the left, where the grid's zero is, and the Support Bar.
    const [stand, rout, other, second] = stages;
    expect(stand.actions![0]).toContain('Stand the board on end against the Clamping Face of the Workstation, end A up, with the side of the board on your left against the two Vertical Alignment Pins on the left of the Clamping Face, so that it stands square.');
    expect(stand.actions!.some((a) => a.includes('"New Scan"') && a.endsWith('serve every side of the board that is stood against these pins and brought up to the Support Bar after this one.'))).toBe(true);
    expect(stand.actions!.at(-1)).toContain('its zero should be at the corner of end A where the face toward you meets the side on your left');
    expect(stand.summary).toContain('every side cut after this one is stood against them too, so this scan and this grid are the only ones made.');
    // The cut: the file placed by its corner, the handle where a rule can check it, a pocket taken down a pass at a time.
    expect(rout.summary.startsWith('Rout a handle in end A: a slot with rounded ends, 4 3/8″ long and 1/2″ wide, 1/2″ deep into the wood,')).toBe(true);
    expect(rout.summary).toContain('Put "Hard-maple-brick - end handle.svg" on the grid');
    expect(rout.summary).toContain('Empty it with the Origin and the 1/4″ up-spiral bit, 1/2″ deep, in 2 passes.');
    expect(rout.actions!.some((a) => a.includes('The handle should start ≈4.3125 inch in from the side on your left and ≈0.5 inch in from the face toward you'))).toBe(true);
    expect(rout.actions).toContain('Tap the outline of the handle and set its cut type to "Pocket". Set "Offset" to 0.');
    // By hand a "Pocket" cut stops a quarter of the bit's width short of its line, which is Shaper's own word: a last "Inside" cut at the whole depth takes the wall to it.
    expect(rout.screens!.map((s) => [s.name, s.type, s.offset, s.depth, s.kind])).toEqual([['Pass 1 of 2', 'Pocket', '0', '1/4″', '1/4″ up-spiral'], ['Pass 2 of 2', 'Pocket', '0', '1/2″', '1/4″ up-spiral'], ['Wall', 'Inside', '0', '1/2″', '1/4″ up-spiral']]);
    expect(rout.summary).toContain('in 2 passes. A last cut round the wall takes it to the line, which a "Pocket" cut stops short of.');
    expect(rout.actions!.find((a) => a.startsWith('Wall: '))).toBe('Wall: tap the outline of the handle and set its cut type to "Inside", with "Offset" at 0 and "Depth" at 1/2″, the whole depth. '
      + 'A "Pocket" cut stops short of the line by a quarter of the bit\'s width, 1/16″ with this bit, and this cut takes the wall to the line. '
      + 'Switch the spindle on, put the Origin over the outline, press the green button to plunge, wait for the bar on the screen to go, and follow the dashed line right round, keeping the small dot inside the circle. Press the orange button on the left handle to lift the bit.');
    expect(rout.actions!.findIndex((a) => a.startsWith('Wall: '))).toBe(rout.actions!.findIndex((a) => a.startsWith('Pass 2 of 2')) + 1);
    // A handle under one and a half widths of the bit has nothing a "Pocket" cut can reach: every pass goes round its wall, which empties it. A board measured 15/16″ thick has a handle 5/16″ wide.
    const thin = mine(run({ ...board(ENDS), built: { thickness: 0.9375 } }, names, HAND)).find((s) => s.screens)!;
    expect(thin.sides![0].wide).toBeCloseTo(0.3125, 9);
    expect(thin.screens!.map((s) => s.type)).toEqual(thin.screens!.map(() => 'Inside'));
    expect(thin.summary).toContain('round the wall: it is too narrow for this bit to empty as a pocket.');
    expect(thin.actions).toContain('Tap the outline of the handle and set its cut type to "Inside". Set "Offset" to 0. A "Pocket" cut stops short of the line by a quarter of the bit\'s width, and this is too narrow for this bit to empty that way: the cut round the wall empties it.');
    // In Pilot Mode there is no such cut: Shaper says the pocket is fully cleared there, with no change of cut type.
    expect(mine(run(board(ENDS), names, originFor(PILOT_SHOP))).flatMap((s) => s.screens ?? []).map((s) => s.type)).toEqual(['Pocket', 'Pocket']);
    expect(second.summary.startsWith('Rout a handle in end B: a slot with rounded ends,')).toBe(true);
    // The second end is stood against the same stops, which is the owner's way of it: no scan, no grid, and nothing placed. The handle placed for
    // the first is where this one goes, the blue of the first cut is erased, and the bit stays in.
    expect(other.summary).toBe('Stand the board on end with end B up, against the stops end A stood against: the two Vertical Alignment Pins on the left of the Clamping Face, and the Support Bar. '
      + 'End B then lies where the Origin already has the grid, with its corner on the zero, so nothing is scanned anew and no grid is set. The handle placed for end A is where this one goes. The board must not move until the handle is cut.');
    expect(other.actions).toHaveLength(4);
    expect(other.actions![0]).toContain('end B up, with the side of the board on your left against the two Vertical Alignment Pins end A was stood against, on the left of the Clamping Face.');
    expect(other.actions![1]).toContain('slide the board up until end B touches the Support Bar');
    expect(other.actions![3]).toBe('Do not scan, and do not set the grid again: end B stands against the stops end A stood against, so it lies where end A lay, with its corner on the grid\'s zero.');
    expect(other.actions!.some((a) => /"New Scan"|"Add to Scan"|"Grid"|Point 1/.test(a))).toBe(false);
    expect(second.summary).toContain('Nothing is placed: "Hard-maple-brick - end handle.svg" is on the grid already, where it was placed for end A, and end B now stands there. Empty it with the Origin');
    expect(second.actions![0].startsWith('Import nothing and place nothing: "Hard-maple-brick - end handle.svg" was placed for end A, and end B stands where end A stood. Check it with the Origin over end B:')).toBe(true);
    expect(second.actions![0].endsWith('measure it on the board. If it lies anywhere else, the board is not against the pins or not up to the Support Bar: take it down and stand it again.')).toBe(true);
    expect(second.actions![1]).toBe('Erase what the screen shows as cut: it is the cut made in end A, and nothing is cut in end B yet. Move the Origin over a blue cut line until "Erase Cuts" shows at the top right of the screen, tap it, and tap "ERASE" to confirm. '
      + 'The blue is how the screen shows how much of an outline is emptied, and this one must start with none.');
    expect(second.actions![2]).toBe('Leave the 1/4″ up-spiral bit in the Origin: end A was cut with it, and its diameter and the speed of the spindle stay as they were set.');
    expect(second.actions![3]).toContain('tap "Z Touch" and wait for the green tick: the board has been clamped again, and the bit finds end B as it stands now.');
    expect(second.actions!.some((a) => /"Import"|"Anchor"|"Position"|unplug it, fit/.test(a))).toBe(false);
    expect(second.actions!.some((a) => a.includes('still on the screen'))).toBe(false);
    // The first cut erases nothing and fits its bit: there is no cut before it.
    expect(rout.actions!.some((a) => a.includes('"Erase Cuts"') || a.startsWith('Leave the'))).toBe(false);
    expect(rout.actions!.some((a) => a.includes('unplug it, fit the 1/4″ up-spiral bit'))).toBe(true);
    // Its sizes are written as the Origin is read.
    const metric = writeWith({ ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have: true, measure: 'metric' } } }, { imperial: true, metric: false, decimal: false });
    expect(showStep(rout.summary, rout.job, metric)).toContain('the 1/4″ up-spiral bit, 12.7 mm deep');
    // Off a Workstation the board is held between scrap, and the tape lies on that.
    const bench = mine(run(board(ENDS), names, { ...HAND, workstation: false }));
    expect(bench[0].actions![0]).toContain('between two straight pieces of scrap at least 3″ wide whose top edges are level with end A');
    // There are no stops there, so each side has a scan and a grid of its own, and the second says why; its file is placed again and its bit fitted.
    expect(bench[0].actions).toContain('A new scan is a new workspace with nothing drawn in it.');
    expect(bench[2].actions).toContain('A new scan is a new workspace with nothing drawn in it: in the workspace end A was cut in, the handle placed there lies where this one goes, and both would be cut.');
    expect(bench[2].actions!.some((a) => a.includes('"New Scan"'))).toBe(true);
    expect(bench[2].actions!.some((a) => a.startsWith('Point 3:'))).toBe(true);
    expect(bench[2].summary).not.toContain('stops');
    expect(bench[3].actions![0]).toBe('Tap "Import", then "My Files", and choose "Hard-maple-brick - end handle.svg".');
    expect(bench[3].actions!.some((a) => a.includes('"Erase Cuts"') || a.startsWith('Leave the'))).toBe(false);

    // A handle in an edge is cut with the board stood on that edge, from a file as long as the board. All four are eight steps and two files.
    const edges = mine(run(board(EDGES), names, HAND));
    expect(edges.map((s) => s.title)).toEqual([
      'Handles: stand the board on edge, edge A up', 'Handles: rout the handle in edge A',
      'Handles: stand the board on edge, edge B up', 'Handles: rout the handle in edge B',
    ]);
    expect(edges[1].summary).toContain('Put "Hard-maple-brick - edge handle.svg" on the grid: it is edge A seen square on');
    const four = run(board(FOUR), names, HAND);
    expect(mine(four).map((s) => gone(s, IN_HANDLE))).toEqual(['', 'endA', 'endA', 'endA,endB', 'endA,endB', 'endA,endB,edgeA', 'endA,endB,edgeA', 'endA,endB,edgeA,edgeB']);
    // The edges are longer than the ends, and their handle is another file: the scan is added to, the file placed on the grid as it is, and the ends'
    // handle left alone. The second edge is cut from the outline placed for the first, with nothing added to the scan.
    const [, , , , edgeUp, edgeCut, edgeUp2, edgeCut2] = mine(four);
    expect(edgeUp.actions!.some((a) => a.includes('"New Scan"') || a.startsWith('Point 1:'))).toBe(false);
    expect(edgeUp.actions![3]).toBe('Do not make a new scan, and do not set the grid again: edge A stands against the stops end A stood against, so its corner is where the grid\'s zero already is. '
      + 'Add to the scan instead, so that the screen shows the whole of edge A, which is longer than what was scanned: on the Origin tap "Scan", then "Add to Scan", and scan the Workstation\'s tape in along the whole length of edge A. The workspace, its grid and what is placed in it stay as they are.');
    expect(edgeCut.actions![0]).toBe('Tap "Import", then "My Files", and choose "Hard-maple-brick - edge handle.svg".');
    expect(edgeCut.actions).toContain('The outline of the handle placed for end A is still on the screen: it is cut, and nothing more is done to it. Only the outline of the handle is tapped and emptied here.');
    expect(edgeCut.actions!.some((a) => a.startsWith('Erase what the screen shows as cut: it is the cut made in end B, and nothing is cut in edge A yet.'))).toBe(true);
    expect(edgeUp2.actions!.some((a) => a.includes('"Add to Scan"') || a.includes('"New Scan"'))).toBe(false);
    expect(edgeCut2.actions![0].startsWith('Import nothing and place nothing: "Hard-maple-brick - edge handle.svg" was placed for edge A,')).toBe(true);
    expect(edgeCut2.actions).toContain('The outline of the handle placed for end A is still on the screen: it is cut, and nothing more is done to it. Only the outline of the handle is tapped and emptied here.');
    const files = sidesFilesFor(four, HAND, 'Brick');
    expect(files.map((f) => [f.name, /width="[^"]+" height="[^"]+"/.exec(f.text)![0]])).toEqual([['Brick - end handle.svg', 'width="330.2mm" height="38.1mm"'], ['Brick - edge handle.svg', 'width="412.75mm" height="38.1mm"']]);
    expect(files[0].text).toContain('<path d="M115.8875 12.7L214.3125 12.7C');
    // Cut by hand too, the file carries the depth of its cut, as every file for the Origin does: 1/2″ is 12.7 mm.
    expect(files[0].text).toContain('stroke="none" shaper:cutDepth="12.7mm" id="handle"');

    // A handle the Origin's small bit is too wide for is not planned, so no board is drawn with it cut: its one step says why, and with a space to cut as well, the step that cuts the space does.
    const thick = { ...HAND, clearBit: 0.75, detailBit: 0.625 };
    const none = 'No bit of the Origin\'s cuts the handles: each is 1/2″ wide, a third of the board\'s thickness, and the small bit is 5/8″.';
    expect(mine(run(board(ENDS), names, thick)).map((s) => [s.title, s.warning])).toEqual([['Side detail', none]]);
    expect(mine(run(board({ ...ENDS, edgeB: 'pan' }), names, thick)).map((s) => [s.title, s.warning])).toEqual([['Sheet pan space: stand the board on edge, edge B up', undefined], ['Sheet pan space: rout the space under edge B', none]]);
    const spaceOnly = mine(run(board({ ...ENDS, edgeB: 'pan' }), names, thick));
    expect(spaceOnly.at(-1)!.sides!.map((p) => p.cut)).toEqual(['pan']);
    // Half way up the sides, only the space is open: no slot is in either end.
    expect(gone(spaceOnly.at(-1)!, IN_HANDLE)).toBe('edgeB');
    // A bit exactly as wide as the handle has no room to go round it: a board measured 3/4″ thick has a handle 1/4″ wide, and the 1/8″ bit cuts it, not the 1/4″.
    const quarter = mine(run({ ...board(ENDS), built: { thickness: 0.75 } }, names, HAND)).find((s) => s.screens)!;
    expect(quarter.sides![0].wide).toBe(0.25);
    expect(quarter.summary).toContain('Empty it with the Origin and the 1/8″ up-spiral bit, 1/2″ deep, in 4 passes.');
    expect(sidesFilesFor(run(board({ ...ENDS, edgeB: 'pan' }), names, thick), thick, 'Brick').map((f) => f.name)).toEqual(['Brick - edge sheet pan space.svg']);
    // One narrower than the clearing bit is cut with the small one.
    expect(mine(run(board(ENDS), names, { ...HAND, clearBit: 0.75 }))[1].summary).toContain('the 1/8″ up-spiral bit');
  });

  it('cuts each space for a sheet pan through its side, the board stood up with that side up, its top face against the Workstation and its bottom face toward the person', () => {
    const d = board(each({ edgeB: 'pan' }));
    const stages = mine(run(d, names, HAND));
    expect(stages.map((s) => s.title)).toEqual(['Sheet pan space: stand the board on edge, edge B up', 'Sheet pan space: rout the space under edge B']);
    expect(stages.every((s) => s.job === 'inlay' && s.actions!.length > 0 && s.sides!.length === 1)).toBe(true);
    // Stood up as for a handle, but not either way round: the space is at the bottom face, and the bit runs out through it, away from the Workstation.
    expect(stages[0].summary).toBe('Stand the board on edge with edge B up and its bottom face toward you, level with the Workstation\'s tape, and show it to the Origin: it is scanned, and three touches of the probe tell the Origin where edge B lies. '
      + 'The board is stood against the Workstation\'s stops, the two Vertical Alignment Pins on the left of the Clamping Face, and the Support Bar: every side cut after this one is stood against them too, so this scan and this grid are the only ones made. The board must not move until the space is cut.');
    expect(stages[0].actions![0]).toBe('Stand the board on edge against the Clamping Face of the Workstation, edge B up, with the side of the board on your left against the two Vertical Alignment Pins on the left of the Clamping Face, so that it stands square. '
      + 'Its top face goes against the Clamping Face and its bottom face toward you: the space is cut at the bottom face, and the bit runs out through that face, away from the Workstation. Lower the Shelf out of the way, or take it off, if the board does not clear it.');
    expect(stages[0].actions!.some((a) => a.startsWith('Move the Support Bar toward you') && a.endsWith('leave room for the bit between the board and the Support Bar.'))).toBe(true);
    expect(stages[0].actions!.some((a) => a.includes('"New Scan"'))).toBe(true);
    expect(stages[0].actions!.some((a) => a.startsWith('Point 3: touch the side of the board on your left'))).toBe(true);
    expect(gone(stages[0], IN_SPACE)).toBe('');
    // The cut is as deep as the space goes into the side: 1/2″, in two passes of a 1/4″ bit, where the same space cut through the bottom face would be 1 3/16″ deep.
    expect(stages[1].summary).toBe('Rout a space for a sheet pan into edge B, at the bottom of the side and open to the bottom face: 13 1/2″ long in the middle of the side, 1 3/16″ high from the bottom face and 1/2″ deep into the wood. '
      + 'A pan 13″ × 9 1/2″ and 1″ tall slides under the edge long side first, with 5/16″ of the board over it. The 1/4″ bit leaves the two upper corners of the space rounded to a 1/8″ radius. '
      + 'Put "Hard-maple-brick - edge sheet pan space.svg" on the grid: it is edge B seen square on, with the space drawn on it as a pocket against the face toward you, so with the corner of its blue outline on the grid\'s zero the space is in the middle of edge B, at the bottom face. '
      + 'The space is drawn 1/4″ past the face toward you, the width of the bit: the bit runs right out of the wood there, so the space meets that face square and no skin of wood is left standing. Empty it with the Origin and the 1/4″ up-spiral bit, 1/2″ deep, in 2 passes. A last cut round the wall takes it to the line, which a "Pocket" cut stops short of.');
    expect(stages[1].actions!.some((a) => a.includes('here that is edge B, ≈16.25 inch along the face toward you and ≈1.5 inch across. The space should start ≈1.375 inch in from the side on your left and reach ≈1.1875 inch back from the face toward you: measure it on the board'))).toBe(true);
    expect(stages[1].actions).toContain('Check that this bit can cut 1/2″ deep before anything is cut: its cutting edges must be at least that long. One that is shorter rubs its shank on the wall of the cut, and burns it.');
    // The Origin itself may not go that deep with a short bit. By hand the first pass is shallow, so the whole depth is tried before wood is cut.
    expect(stages[1].actions![stages[1].actions!.findIndex((a) => a.startsWith('Check that this bit can cut')) + 1]).toBe('Before anything is cut, see that the Origin can go 1/2″ deep with this bit: with the spindle off, set "Depth" to 1/2″, the whole depth of this cut. '
      + 'If the Origin says "Cut depth is too large; defaulting to maximum cut depth", cut nothing: "Depth" then reads the deepest it can go with this bit as it is fitted, which is not deep enough.');
    expect(stages[1].actions).toContain('Tap the outline of the space and set its cut type to "Pocket". Set "Offset" to 0.');
    // An outline closed at the bottom face left the bit's round in each corner there and a skin of wood between, which the owner's first space had: it is drawn the
    // bit's width past the face, so the file is that much taller than the side, and its corner is placed that far toward the person, beyond the grid's zero.
    expect(stages[1].actions).toContain('Tap "Position". Tap "X" and type 0, then tap "Y" and type −0.25 inch. The file is drawn that far past the board, where the bit runs out of the wood, so its corner goes that far beyond the grid\'s zero.');
    const stoodFile = sidesFilesFor(run(board(each({ edgeB: 'pan' })), names, HAND), HAND, 'Brick')[0].text;
    expect(stoodFile).toContain('width="412.75mm" height="44.45mm"');
    expect(stoodFile).toContain('<path d="M0 0H412.75V38.1H0Z" fill="none" stroke="#0000ff"');
    // A handle is in the middle of its side and runs out nowhere: its file is placed with its corner on the zero.
    expect(mine(run(board(ENDS), names, HAND))[1].actions).toContain('Tap "Position". Tap "X" and type 0, then tap "Y" and type 0.');
    // With no Workstation the board stands between two pieces of scrap, and the one toward the person covers the face the grid would be set from: the grid is set from
    // that scrap's face, and the file placed the scrap's thickness further away, less what it is drawn past the board. BenchPilot, fixed to a bench, does not cut a board stood up.
    const benched = mine(run(board(each({ edgeB: 'pan' })), names, { ...HAND, workstation: false }));
    expect(benched[0].actions!.some((a) => a.startsWith('Point 1: slide the Origin until the probe touches that face of the scrap gently'))).toBe(true);
    expect(benched[0].actions!.at(-1)).toContain('The corner of edge B is the thickness of that scrap further from you: the file is placed that far away.');
    expect(benched[1].actions).toContain('Measure the thickness of the scrap that stands between you and the board with calipers. Tap "Position". Tap "X" and type 0, then tap "Y" and type that thickness, less 0.25 inch: '
      + 'the grid\'s zero is on the face of that scrap, and the board starts its thickness beyond it, while the file is drawn past the board toward you, where the bit runs out of the wood.');
    expect(mine(run(board(ENDS), names, { ...HAND, workstation: false }))[1].actions).toContain('Measure the thickness of the scrap that stands between you and the board with calipers. Tap "Position". Tap "X" and type 0, then tap "Y" and type that thickness: '
      + 'the grid\'s zero is on the face of that scrap, and the board starts its thickness beyond it.');
    const benchPilot = originFor({ ...PILOT_SHOP, shaper: { ...PILOT_SHOP.shaper, workstation: false } });
    expect(mine(run(board(ENDS), names, benchPilot)).map((s) => s.title)).toEqual(['Handles: stand the board on end, end A up', 'Handles: rout the handle in end A', 'Handles: stand the board on end, end B up', 'Handles: rout the handle in end B']);
    expect(sidesFilesFor(run(board(ENDS), names, benchPilot), benchPilot, 'Brick').map((f) => f.name)).toEqual(['Brick - end handle.svg']);
    // With no Workstation the bit runs out into the scrap that stands against that face, and the step says so.
    expect(mine(run(board(each({ edgeB: 'pan' })), names, { ...HAND, workstation: false })).at(-1)!.summary).toContain('the bit runs right out of the wood there, into the scrap against that face, so the space meets that face square');
    expect(stages[1].actions!.at(-1)).toBe('Switch the spindle off. Unclamp the board and take it down.');
    expect(stages[1].screens!.map((s) => [s.type, s.depth])).toEqual([['Pocket', '1/4″'], ['Pocket', '1/2″'], ['Inside', '1/2″']]);
    expect(gone(stages[1], IN_SPACE)).toBe('edgeB');
    // The file is that side seen square on, as long as the side and as wide as the board is thick: the space against the face toward the person, at the
    // bottom of the drawing, 1 3/16″ of the 1 1/2″ up it, and its two corners away from that face turned at the bit's radius.
    const file = sidesFilesFor(run(d, names, HAND), HAND, 'Brick');
    expect(file.map((f) => f.name)).toEqual(['Brick - edge sheet pan space.svg']);
    expect(file[0].text).toContain('width="412.75mm" height="44.45mm"');
    expect(file[0].text).toContain('id="side" data-role="guide"');
    expect(file[0].text).toContain('<path d="M34.925 44.45L34.925 11.1125C34.925 9.359 36.3465 7.9375 38.1 7.9375L374.65 7.9375C376.4035 7.9375 377.825 9.359 377.825 11.1125L377.825 44.45Z" fill="#808080" stroke="none" shaper:cutDepth="12.7mm" id="sheet-pan-space" data-role="pan" />');

    // Under both ends, which is also what the board is lifted by: each end in turn against the same stops, the second cut from the outline placed for the first.
    const ends = board(each({ endA: 'pan', endB: 'pan' }));
    const both = mine(run(ends, names, HAND));
    expect(both.map((s) => s.title)).toEqual([
      'Sheet pan space: stand the board on end, end A up', 'Sheet pan space: rout the space under end A',
      'Sheet pan space: stand the board on end, end B up', 'Sheet pan space: rout the space under end B',
    ]);
    expect(both.map((s) => gone(s, IN_SPACE))).toEqual(['', 'endA', 'endA', 'endA,endB']);
    expect(both[1].summary.startsWith('Rout a space for a sheet pan into end A, at the bottom of the side and open to the bottom face: 10″ long in the middle of the side,')).toBe(true);
    expect(both[2].summary).toContain('with end B up and its bottom face toward you, against the stops end A stood against:');
    expect(both[2].summary).toContain('The space placed for end A is where this one goes.');
    expect(both[2].actions!.some((a) => /"New Scan"|"Add to Scan"|Point 1/.test(a))).toBe(false);
    expect(both[3].summary).toContain('Nothing is placed: "Hard-maple-brick - end sheet pan space.svg" is on the grid already, where it was placed for end A, and end B now stands there. '
      + 'The space is drawn 1/4″ past the face toward you, the width of the bit: the bit runs right out of the wood there, so the space meets that face square and no skin of wood is left standing. Empty it with the Origin');
    expect(both[3].actions![0]).toContain('The space should start ≈1.5 inch in from the side on your left and reach ≈1.1875 inch back from the face toward you: measure it on the board. If it lies anywhere else,');
    // Off a Workstation the second end is scanned afresh, so that the first is not cut again.
    expect(mine(run(ends, names, { ...HAND, workstation: false }))[2].actions).toContain('A new scan is a new workspace with nothing drawn in it: in the workspace end A was cut in, the space placed there lies where this one goes, and both would be cut.');
    const two = sidesFilesFor(run(ends, names, HAND), HAND, 'Brick');
    expect(two.map((f) => f.name)).toEqual(['Brick - end sheet pan space.svg']);
    expect(two[0].text).toContain('width="330.2mm" height="44.45mm"');
    expect(two[0].text).toContain('<path d="M38.1 44.45L38.1 11.1125C38.1 9.359 39.5215 7.9375 41.275 7.9375L288.925 7.9375C290.6785 7.9375 292.1 9.359 292.1 11.1125L292.1 44.45Z" fill="#808080" stroke="none" shaper:cutDepth="12.7mm" id="sheet-pan-space"');

    // A space under a long side with a handle in each short one, the owner's board: the two handles first, and then the space, every one with the board stood up.
    const mixed = mine(run(board({ ...ENDS, edgeB: 'pan' }), names, HAND));
    expect(mixed.map((s) => s.title)).toEqual([
      'Handles: stand the board on end, end A up', 'Handles: rout the handle in end A', 'Handles: stand the board on end, end B up', 'Handles: rout the handle in end B',
      'Sheet pan space: stand the board on edge, edge B up', 'Sheet pan space: rout the space under edge B',
    ]);
    // Only the ends are looked at for handles here: the middle of edge B's side is inside the space under it.
    expect(mixed.map((s) => [gone(s, { endA: IN_HANDLE.endA, endB: IN_HANDLE.endB }), gone(s, IN_SPACE)].join('/'))).toEqual(['/', 'endA/', 'endA/', 'endA,endB/', 'endA,endB/', 'endA,endB/edgeB']);
    // The space uses the same stops and the same grid. Edge B is longer than the ends that were scanned, so the scan is added to, which the owner asked
    // for in place of a new one: the zero is right without it, but the screen would not show the whole side. The handle's outline is left alone.
    expect(mixed[4].summary).toBe('Stand the board on edge with edge B up and its bottom face toward you, against the stops end A stood against: the two Vertical Alignment Pins on the left of the Clamping Face, and the Support Bar. '
      + 'Edge B then lies where the Origin already has the grid, with its corner on the zero, so nothing is scanned anew and no grid is set. Edge B is longer than what was scanned, so the scan is added to, to show the whole of it. The board must not move until the space is cut.');
    expect(mixed[4].actions).toHaveLength(5);
    expect(mixed[4].actions![0]).toContain('Its top face goes against the Clamping Face and its bottom face toward you');
    expect(mixed[4].actions![3].startsWith('Do not make a new scan, and do not set the grid again: edge B stands against the stops end A stood against,')).toBe(true);
    expect(mixed[4].actions![3]).toContain('tap "Scan", then "Add to Scan", and scan the Workstation\'s tape in along the whole length of edge B.');
    expect(mixed[4].actions!.some((a) => a.includes('"New Scan"') || a.startsWith('Point 1:'))).toBe(false);
    expect(mixed[5].summary).toContain('Put "Hard-maple-brick - edge sheet pan space.svg" on the grid:');
    // On the same grid as the handles, the space's file goes the bit's width toward the person: it is drawn that far past the bottom face.
    expect(mixed[5].actions![2]).toBe('Tap "Position". Tap "X" and type 0, then tap "Y" and type −0.25 inch. The file is drawn that far past the board, where the bit runs out of the wood, so its corner goes that far beyond the grid\'s zero.');
    expect(mixed[5].actions).toContain('The outline of the handle placed for end A is still on the screen: it is cut, and nothing more is done to it. Only the outline of the space is tapped and emptied here.');
    expect(mixed[5].actions!.some((a) => a.startsWith('Erase what the screen shows as cut: it is the cut made in end B, and nothing is cut in edge B yet.'))).toBe(true);
    // The bit of the handles stays in for a space cut with it; the juice groove's bit is another, and is fitted.
    expect(mixed[5].actions!.some((a) => a.startsWith('Leave the 1/4″ up-spiral bit in the Origin: end B was cut with it'))).toBe(true);
    const grooved = mine(run(board({ ...ENDS, edgeB: 'pan' }, { panBit: 'groove' }), names, HAND));
    expect(grooved[5].actions!.some((a) => a.startsWith('Leave the'))).toBe(false);
    expect(grooved[5].actions!.some((a) => a.startsWith('Switch the spindle off and unplug it, fit the 1/2″'))).toBe(true);
    // A space under an end, after handles in the edges: the end is shorter than what was scanned, and nothing is added to the scan.
    const short = mine(run(board({ ...EDGES, endA: 'pan' }), names, HAND));
    expect(short[4].title).toBe('Sheet pan space: stand the board on end, end A up');
    expect(short[4].actions![3]).toBe('Do not scan, and do not set the grid again: end A stands against the stops edge A stood against, so it lies where edge A lay, with its corner on the grid\'s zero.');
    // With handles in all four sides, two outlines are in the workspace when the space is cut.
    const all = mine(run(board({ ...FOUR, edgeB: 'pan' }), names, HAND));
    expect(all.at(-1)!.actions).toContain('The outlines placed before this one, the handle placed for end A and the handle placed for edge A, are still on the screen: they are cut, and nothing more is done to them. Only the outline of the space is tapped and emptied here.');
    expect(sidesFilesFor(run(board({ ...ENDS, edgeB: 'pan' }), names, HAND), HAND, 'Brick').map((f) => f.name)).toEqual(['Brick - end handle.svg', 'Brick - edge sheet pan space.svg']);

    // Under all four sides: four times stood up, two files. No side is cut lying down, so none has to be turned away from the Workstation.
    const round = run(board({ endA: 'pan', endB: 'pan', edgeA: 'pan', edgeB: 'pan' }), names, HAND);
    expect(mine(round).filter((_, i) => i % 2).map((s) => s.title)).toEqual(['Sheet pan space: rout the space under end A', 'Sheet pan space: rout the space under end B', 'Sheet pan space: rout the space under edge A', 'Sheet pan space: rout the space under edge B']);
    expect(mine(round).map((s) => gone(s, IN_SPACE)).at(-1)).toBe('endA,endB,edgeA,edgeB');
    expect(sidesFilesFor(round, HAND, 'Brick').map((f) => f.name)).toEqual(['Brick - end sheet pan space.svg', 'Brick - edge sheet pan space.svg']);

    // With no Workstation the board stands between two pieces of scrap, the bottom face toward the person all the same.
    const bench = mine(run(d, names, { ...HAND, workstation: false }));
    expect(bench[0].actions![0]).toBe('Stand the board on edge with edge B up, between two straight pieces of scrap at least 3″ wide whose top edges are level with edge B, and clamp the whole of it so that nothing can move: the Origin rides on those edges, and the tape lies on them. '
      + 'The bottom face of the board goes toward you: the space is cut at that face.');
  });

  it('cuts a space through the bottom face, the board lying face down, where that is picked, and always under a side longer than a Workstation takes stood up', () => {
    // A Workstation takes a side up to 422 mm stood up, which is the owner's figure. Up to that the choice is the person's, and on edge unless they pick otherwise.
    expect(STAND_MOST).toBeCloseTo(422 / 25.4, 12);
    const stand = { stand: STAND_MOST };
    expect([tooLongToStand([422 / 25.4, T, Z], stand, 'edgeA'), tooLongToStand([422.5 / 25.4, T, Z], stand, 'edgeA'), tooLongToStand([422.5 / 25.4, T, Z], stand, 'endA'), tooLongToStand([30, T, 30], {}, 'edgeA')]).toEqual([false, true, false, false]);
    expect([cutThroughFace([X, T, Z], stand, 'edgeB'), cutThroughFace([X, T, Z], { ...stand, panFace: true }, 'edgeB'), cutThroughFace([19, T, Z], stand, 'edgeB'), cutThroughFace([19, T, Z], stand, 'endA')]).toEqual([false, true, true, false]);
    expect(facedPans([19, T, Z], { ...stand, each: each({ endA: 'pan', edgeA: 'pan', edgeB: 'pan' }) })).toEqual(['edgeB', 'edgeA']);
    // The choice is saved with the design, and anything else saved for it is on edge.
    expect(finishOf(validateDesign(JSON.parse(JSON.stringify(board(each({ edgeB: 'pan' }), { panFace: true }))))).sides.panFace).toBe(true);
    expect('panFace' in finishOf(validateDesign(JSON.parse(JSON.stringify(board(each({ edgeB: 'pan' }), { panFace: 'yes' as never }))))).sides).toBe(false);

    // Picked: the board is attached bottom face up, with the space's edge toward the person, and the space is emptied from a file of the whole face.
    const d = board(each({ edgeB: 'pan' }), { panFace: true });
    const stages = mine(run(d, names, HAND));
    expect(stages.map((s) => s.title)).toEqual([ATTACH_TITLE, 'Sheet pan space: rout the space']);
    expect(stages[1].sides![0].pan!.face).toBe(true);
    {
      // An inside corner of the space, seen from below, is drawn as a curve: all the way round its 1/8″ quarter circle the wood starts
      // within 0.002″ of the true arc. Three flats to a corner stood 0.004″ off it between them, and read as a nick.
      const plan = stages[1].sides![0], q = 0.125;
      const cx = plan.from + q, cz = Z - plan.wide + q;
      for (let a = 0; a <= 90; a += 7.5) {
        const cos = Math.cos((a * Math.PI) / 180), sin = Math.sin((a * Math.PI) / 180);
        expect(wood(stages[1], [cx - (q - 0.001) * cos, 0.1, cz - (q - 0.001) * sin]), `in the space at ${a}°`).toBe(false);
        expect(wood(stages[1], [cx - (q + 0.002) * cos, 0.1, cz - (q + 0.002) * sin]), `wood at ${a}°`).toBe(true);
      }
    }
    expect(stages[0].actions![0]).toContain('bottom face up, with edge A toward the Workstation\'s tape, edge B toward you and end B on your left');
    expect(stages[0].summary).toContain('The board lies face down for this, as the card has it: the space is cut through the bottom face, as deep as it is high. The board must not move until the space is cut.');
    expect(stages[1].summary.startsWith('Rout a space for a sheet pan in the bottom face, in the middle of edge B: 13 1/2″ long, 1/2″ in from the edge and 1 3/16″ deep, open to the edge. '
      + 'A pan 13″ × 9 1/2″ and 1″ tall slides under the edge long side first, with 5/16″ of the board over it. The 1/4″ bit leaves the two inside corners of the space rounded to a 1/8″ radius. '
      + 'Put "Hard-maple-brick - sheet pan space, bottom face.svg" on the grid. It is the whole bottom face of the board as it lies, with the space drawn on it as a pocket,')).toBe(true);
    // It is cut as deep as the space is high, which is why on edge is the easier: 1 3/16″ in five passes, against 1/2″ in two.
    expect(stages[1].summary).toContain('Empty it with the Origin and the 1/4″ up-spiral bit, 1 3/16″ deep, in 5 passes.');
    expect(stages[1].screens!.map((s) => [s.type, s.depth])).toEqual([['Pocket', '15/64″'], ['Pocket', '15/32″'], ['Pocket', '23/32″'], ['Pocket', '61/64″'], ['Pocket', '1 3/16″'], ['Inside', '1 3/16″']]);
    expect(stages[1].actions!.some((a) => a.includes('the space under edge B, the edge toward you, should reach ≈0.5 inch in from it, and start ≈1.375 inch in from end B, on your left'))).toBe(true);
    expect(stages[1].actions!.some((a) => a.startsWith('Set stock of the board\'s own thickness against edge B, the edge toward you, and fix it'))).toBe(true);
    expect(stages[1].actions).toContain('Check that this bit can cut 1 3/16″ deep before anything is cut: its cutting edges must be at least that long. One that is shorter rubs its shank on the wall of the cut, and burns it.');
    // Face down the cut is as deep as the space is high, which an Origin with a short bit does not reach: the owner's stopped at 17.4 mm of 31.8.
    // The whole depth is tried before the first pass, and the step's hint says why the Origin falls short and what cures it; the step that attaches the board has none of it.
    const tried = stages[1].actions!.findIndex((a) => a.startsWith('Before anything is cut, see that the Origin can go 1 3/16″ deep with this bit: with the spindle off, set "Depth" to 1 3/16″, the whole depth of this cut. If the Origin says "Cut depth is too large; defaulting to maximum cut depth", cut nothing:'));
    expect(tried).toBeGreaterThan(0);
    expect(tried).toBeLessThan(stages[1].actions!.findIndex((a) => a.startsWith('Pass 1 of 5')));
    const all = run(d, names, HAND);
    expect(hintsFor(stages[1], all)).toEqual([expect.stringMatching(/^The Origin's spindle travels only so far down, and a short bit uses up much of that travel before it touches the wood\. .* says "Cut depth is too large" .* Shaper says to try another Z Touch first\. .* the cure is a longer bit: .* feet under the board make the space lower by their own height\.$/)]);
    expect(hintsFor(stages[0], all).some((h) => h.includes('Cut depth is too large'))).toBe(false);
    // In Pilot Mode the depth is the file's and the message comes of itself: the step says to cut nothing when it does.
    const flown = mine(run(d, names, originFor(PILOT_SHOP))).at(-1)!;
    expect(flown.actions).toContain('If the Origin says "Cut depth is too large; defaulting to maximum cut depth", cut nothing: it cannot go 1.1875 inch deep with this bit as it is fitted, and "Depth" then reads the deepest it can go, which is not deep enough.');
    expect(hintsFor(flown, run(d, names, originFor(PILOT_SHOP)))).toHaveLength(1);
    expect(stages.map((s) => gone(s, IN_SPACE))).toEqual(['', 'edgeB']);
    // The bit stands upright, so what it rounds is the two inside corners seen from below, and the corners seen on the side are square: the other way
    // about from a space cut on edge. Just inside an upper corner of the side there is no wood; just inside a back corner there is.
    const upper: Vec3 = [1.375 + 0.01, 1.1875 - 0.01, Z - 0.25], back: Vec3 = [1.375 + 0.01, 0.5, Z - 0.5 + 0.01];
    const onEdge = mine(run(board(each({ edgeB: 'pan' })), names, HAND)).at(-1)!;
    expect([wood(stages[1], upper), wood(stages[1], back)]).toEqual([false, true]);
    expect([wood(onEdge, upper), wood(onEdge, back)]).toEqual([true, false]);
    expect(woodIn(stages[1])).toBeLessThan(woodIn(stages[0]));
    // The words on the card follow the cut.
    expect(sideNotes(stages[1].sides!)[0].startsWith('The space under edge B is 13 1/2″ long, 1/2″ more than the pan, 1/2″ in from the edge and 1 3/16″ deep, 3/16″ more than the pan is tall.')).toBe(true);
    // The file is the bottom face as the board lies: the space against the edge at the bottom of the drawing, its inside corners turned at the bit's
    // radius, and carrying its depth, 1 3/16″.
    const file = sidesFilesFor(run(d, names, HAND), HAND, 'Brick');
    expect(file.map((f) => f.name)).toEqual(['Brick - sheet pan space, bottom face.svg']);
    // The space is not closed at the edge of the board, 330.2 mm down the drawing: it is drawn the bit's width past it, 6.35 mm, and the file is that much taller than the face.
    expect(file[0].text).toContain('width="412.75mm" height="336.55mm"');
    expect(file[0].text).toContain('<path d="M0 0H412.75V330.2H0Z" fill="none" stroke="#0000ff"');
    expect(stages[1].summary).toContain('so with its blue outline on the edges of the board the space is where the design has it. The space is drawn 1/4″ past the edge of the board, the width of the bit: '
      + 'the bit runs right out of the wood there and into the stock set against the edge, so the space meets the edge square and no skin of wood is left standing.');
    expect(stages[1].actions).toContain('Tap "Position". Tap "X" and type 0, then tap "Y" and type −0.25 inch. The file is drawn that far past the board, where the bit runs out of the wood, so its corner goes that far beyond the grid\'s zero.');
    expect(stages[1].actions!.find((a) => a.startsWith('Set stock of the board\'s own thickness'))!.endsWith('the Origin\'s base hangs past the board there, and the bit runs 1/4″ out past the edge and cuts into this stock. Use scrap for it.')).toBe(true);
    // BenchPilot is told where the middle of the bit goes, and past the end on the left that is said in words, not as a distance less than nothing.
    const leftRun = mine(run(board(each({ endB: 'pan' }), { panFace: true }), names, originFor(PILOT_SHOP)))[0].actions![0];
    expect(leftRun).toContain('The middle of the bit goes from ≈0.125 inch outside end B to ≈0.375 inch inside it, and from');
    expect(leftRun).not.toMatch(/≈-/);
    // A space under the end on the left runs out to the left: what is drawn is moved right by the bit's width in a file that much wider, and the file's corner goes that far left of the zero.
    const ended = board(each({ endB: 'pan' }), { panFace: true });
    const endFile = sidesFilesFor(run(ended, names, HAND), HAND, 'Brick')[0].text;
    expect(endFile).toContain('width="419.1mm" height="330.2mm"');
    expect(endFile).toContain('<path d="M6.35 0H419.1V330.2H6.35Z" fill="none" stroke="#0000ff"');
    expect(endFile).toMatch(/<path d="M0 [\d.]+L[\d.]+ [\d.]+C[^"]*L0 [\d.]+Z" fill="#808080"/);
    expect(mine(run(ended, names, HAND)).at(-1)!.actions).toContain('Tap "Position". Tap "X" and type −0.25 inch, then tap "Y" and type 0. The file is drawn that far past the board, where the bit runs out of the wood, so its corner goes that far beyond the grid\'s zero.');
    expect(file[0].text).toContain('<path d="M34.925 336.55L34.925 320.675C34.925 318.9215 36.3465 317.5 38.1 317.5L374.65 317.5C376.4035 317.5 377.825 318.9215 377.825 320.675L377.825 336.55Z" fill="#808080" stroke="none" shaper:cutDepth="30.162mm" id="sheet-pan-space-edge-b"');
    expect(filesForOriginNote([], undefined, file)).toBe('1 file: the space for the sheet pan, drawn on the bottom face.');
    // The face that is up is told to the step, on a bench as on a Workstation, whichever edge is toward the person; and a space under edge A too has the board turned round and attached again.
    const onBench = mine(run(d, names, { ...HAND, workstation: false }));
    expect(onBench[0].actions![0].startsWith('Lay the board on the bench bottom face up, with edge B toward you and end B on your left,')).toBe(true);
    const twice = mine(run(board(each({ edgeA: 'pan', edgeB: 'pan' }), { panFace: true }), names, HAND));
    expect(twice.filter((s) => s.title === ATTACH_TITLE).map((s) => s.actions![0].slice(0, 120))).toEqual([
      'Fix the board to the Shelf of the Workstation bottom face up, with edge A toward the Workstation\'s tape, edge B toward y',
      'Fix the board to the Shelf of the Workstation bottom face up, with edge B toward the Workstation\'s tape, edge A toward y',
    ]);
    // A bit wider than twice the distance in would have its middle off the board: refused face down, where on edge a flat bit of any width cuts it.
    const fat = { ...HAND, clearBit: 0.75 };
    expect(mine(run(board(each({ edgeB: 'pan' }), { panFace: true, reach: 0.25 }), names, fat)).map((s) => s.warning)).toEqual(['A bit 3/4″ wide does not cut a space for a sheet pan 1/4″ in from the edge: the space has to go in at least half the width of the bit.']);
    expect(mine(run(board(each({ edgeB: 'pan' }), { reach: 0.25 }), names, fat)).some((s) => s.warning)).toBe(false);

    // The owner's board: 478 mm long, a handle in each end and a space under a long edge. The ends are stood up, and the edge is too long to be:
    // its space is cut face down whatever is picked, and the step says why.
    const long: Design = { ...board({ ...ENDS, edgeA: 'pan' }), built: { length: 478 / 25.4 } };
    const mixed = mine(run(long, names, HAND));
    expect(mixed.map((s) => s.title)).toEqual([
      'Handles: stand the board on end, end A up', 'Handles: rout the handle in end A', 'Handles: stand the board on end, end B up', 'Handles: rout the handle in end B',
      ATTACH_TITLE, 'Sheet pan space: rout the space',
    ]);
    expect(mixed[4].summary).toContain('The board lies face down for this: edge A is 18.819″ long, and a Workstation takes a side no longer than 16.614″ stood up.');
    expect(mixed[4].actions![0]).toContain('bottom face up, with edge B toward the Workstation\'s tape, edge A toward you and end A on your left');
    expect(mixed[4].actions!.some((a) => a.includes('"New Scan"'))).toBe(true);
    expect(mixed.map((s) => [gone(s, { endA: IN_HANDLE.endA }), gone(s, { edgeA: [478 / 25.4 / 2, 0.25, 0.25] })].join('/'))).toEqual(['/', 'endA/', 'endA/', 'endA/', 'endA/', 'endA/edgeA']);
    expect(originFilesOf(long, run(long, names, HAND), HAND, names).sides.map((f) => f.name)).toEqual(['Hard-maple-brick - end handle.svg', 'Hard-maple-brick - sheet pan space, bottom face.svg']);
    // At 422 mm it is still stood up, and with no Workstation there is no such limit.
    const just: Design = { ...board(each({ edgeA: 'pan' })), built: { length: 422 / 25.4 } };
    expect(mine(run(just, names, HAND)).map((s) => s.title)).toEqual(['Sheet pan space: stand the board on edge, edge A up', 'Sheet pan space: rout the space under edge A']);
    expect(mine(run(long, names, { ...HAND, workstation: false })).at(-1)!.title).toBe('Sheet pan space: rout the space under edge A');
    // A handle is cut through its side and no other way: in a side too long to stand up it is left off, and the card says why.
    const handled: Design = { ...board(FOUR), built: { length: 478 / 25.4 } };
    const cut = mine(run(handled, names, HAND));
    expect(cut.at(-1)!.sides!.map((p) => p.at)).toEqual(['endA', 'endB']);
    expect(cut.at(-1)!.warning).toBe('A handle is cut with the board stood up, and a side 18.819″ long is more than the 16.614″ a Workstation takes stood up: the handles in the edges are not cut.');
    expect(mine(run(handled, names, { ...HAND, workstation: false })).at(-1)!.sides!.map((p) => p.at)).toEqual(['endA', 'endB', 'edgeA', 'edgeB']);

    // Under both ends face down it is one attaching and one file, end B on the left and end A on the right. With one under each edge
    // the board is turned round for edge A's, attached again and scanned afresh.
    const both = mine(run(board(each({ endA: 'pan', endB: 'pan' }), { panFace: true }), names, HAND));
    expect(both.map((s) => s.title)).toEqual([ATTACH_TITLE, 'Sheet pan space: rout the spaces']);
    expect(both.map((s) => gone(s, IN_SPACE))).toEqual(['', 'endA,endB']);
    expect(both[1].summary.startsWith('Rout two spaces for a sheet pan in the bottom face, in the middle of end A and of end B: each 10″ long,')).toBe(true);
    expect(both[1].actions).toContain('Tap the outlines of the spaces and set the cut type of each to "Pocket". Set "Offset" to 0.');
    const round = run(board(each({ endA: 'pan', edgeA: 'pan', edgeB: 'pan' }), { panFace: true }), names, HAND);
    expect(mine(round).map((s) => s.title)).toEqual([ATTACH_TITLE, 'Sheet pan space: rout the spaces', ATTACH_TITLE, 'Sheet pan space: rout the space under edge A']);
    expect(mine(round).map((s) => gone(s, IN_SPACE))).toEqual(['', 'endA,edgeB', 'endA,edgeB', 'endA,edgeA,edgeB']);
    expect(mine(round)[2].summary).toContain('The board is turned round for the space under edge A, which was against the Workstation when the others were cut. It is scanned afresh,');
    expect(sidesFilesFor(round, HAND, 'Brick').map((f) => f.name)).toEqual(['Brick - sheet pan space, bottom face.svg', 'Brick - sheet pan space, bottom face, edge A.svg']);
    expect(panLies(mine(round)[0].sides!).map((l) => [l.lies.near, l.lies.left, l.turned, l.plans.map((p) => p.at).join()])).toEqual([['B', 'B', false, 'endA,edgeB'], ['A', 'A', true, 'edgeA']]);
    expect(panLies(mine(run(board(each({ edgeB: 'pan' })), names, HAND))[0].sides!)).toEqual([]);

    // With BenchPilot: the board put where BenchPilot reaches, the reach said, and the depth in the file. The bit stays half its width inside the outline, at the edge too.
    const origin = originFor(PILOT_SHOP);
    const pan = mine(run(d, names, origin));
    expect(pan.map((s) => s.title)).toEqual([ATTACH_TITLE, 'Sheet pan space: cut the space with BenchPilot']);
    expect(pan[0].actions![0]).toContain('The middle of the bit goes from ≈1.5 inch to ≈14.75 inch from end B, and from ≈12.625 inch to ≈13.125 inch from edge A, the edge away from you.');
    // The board is 13″ wide: the middle of the bit goes half its width past the edge toward the person, so that the whole bit leaves the wood.
    expect(pan[1].summary).toContain('1.1875 inch deep, in 5 passes. The depth is the file\'s. BenchPilot\'s reach: Check on tool.');
    const [lie] = panLies(pan[1].sides!);
    expect(panPlan(lie, [X, Z], origin).span).toEqual({ x0: 1.5, x1: 14.75, y0: 12.625, y1: 13.125 });
    expect(panPlan(lie, [X, Z], origin)).toMatchObject({ face: 'bottom', near: 'B', left: 'B', board: [X, Z] });
    expect(sidesFilesFor(run(d, names, origin), origin, 'Brick')[0].name).toBe('Brick - sheet pan space, bottom face for BenchPilot.svg');
  });

  it('gives BenchPilot every cut, from files that carry the depth, unless the job is taken back into the hand', () => {
    const origin = originFor(PILOT_SHOP);
    expect(pilots(origin, 'sides')).toBe(true);
    expect(origin.byPilot).toEqual({ inlay: true, groove: true });
    // Taken back, it alone is cut by hand, and that is all that is saved of it.
    const back = withPilotJob(PILOT_SHOP, 'sides', false);
    expect(originFor(back).byPilot).toEqual({ inlay: true, groove: true, sides: false });
    expect(pilots(originFor(back), 'sides')).toBe(false);
    expect(validTools(JSON.parse(JSON.stringify(back))).shaper.pilot.sides).toBe(false);
    expect('sides' in validTools(JSON.parse(JSON.stringify(PILOT_SHOP))).shaper.pilot).toBe(false);
    expect('sides' in withPilotJob(back, 'sides', true).shaper.pilot).toBe(false);
    // With no BenchPilot in use nothing is its job.
    expect(pilots(HAND, 'sides')).toBe(false);

    const handles = mine(run(board(ENDS), names, origin));
    expect(handles.map((s) => s.title)).toEqual([
      'Handles: stand the board on end, end A up', 'Handles: cut the handle in end A with BenchPilot',
      'Handles: stand the board on end, end B up', 'Handles: cut the handle in end B with BenchPilot',
    ]);
    expect(handles[1].summary).toContain('Put "Hard-maple-brick - end handle for BenchPilot.svg" on the grid');
    expect(handles[1].summary).toContain('Empty it with BenchPilot and the 1/4″ up-spiral bit, 0.5 inch deep, in 2 passes. The depth is the file\'s. BenchPilot\'s reach: Check on tool.');
    expect(handles[1].screens).toHaveLength(1);
    expect(handles[1].screens![0]).toMatchObject({ name: 'Pocket run', type: 'Pocket', offset: '0', depth: '0.5 inch', pilot: { file: 'Hard-maple-brick - end handle for BenchPilot.svg', paths: 'The outline of the handle', passes: 2, depthFrom: 'file' } });
    expect(handles[1].actions!.some((a) => a.startsWith('Dock the Origin in BenchPilot'))).toBe(true);
    expect(handles[1].actions!.at(-1)).toBe('Unclamp the board and take it down.');
    // The second handle: stood against the stops, nothing scanned or placed, and what the screen shows as cut erased, since a run goes on from it.
    expect(handles[2].summary).not.toContain('BenchPilot');
    expect(handles[2].actions!.some((a) => /"New Scan"|"Add to Scan"|Point 1/.test(a))).toBe(false);
    expect(handles[3].summary).toContain('Nothing is placed: "Hard-maple-brick - end handle for BenchPilot.svg" is on the grid already, where it was placed for end A, and end B now stands there. '
      + 'What is on the screen is checked with the Origin in the hand, before it is docked in BenchPilot. Empty it with BenchPilot');
    expect(handles[3].actions!.some((a) => a.endsWith('tap "ERASE" to confirm. A run in Pilot Mode goes on from what the screen shows as cut, and this one must start from nothing.'))).toBe(true);
    expect(handles[3].actions!.some((a) => a.startsWith('Take '))).toBe(false);
    expect(handles[3].actions!.some((a) => a.includes('cut nothing more until the board has been stood against the pins and brought up to the Support Bar again, and the outline on the screen lies on the cut.'))).toBe(true);
    expect(handles[3].screens![0]).toMatchObject({ pilot: { paths: 'The outline of the handle' } });
    // A space cut after the handles: the scan added to with the Origin in the hand, and the handle's outline taken out of the run.
    const after = mine(run(board({ ...ENDS, edgeB: 'pan' }), names, origin));
    expect(after[4].summary).toContain('so the scan is added to, to show the whole of it, with the Origin in the hand: it is not docked in BenchPilot yet.');
    expect(after[5].summary).toContain('The outline of the handle placed for end A is still in the workspace: it is taken out of this run before the cut starts, which the step says how to do. Empty it with BenchPilot');
    expect(after[5].actions!.some((a) => a.startsWith('Take the outline of the handle placed for end A out of this run before it starts. It is still in this workspace, which is kept from one side of the board to the next, and Pilot Mode may have it selected:')
      && a.endsWith('Start only when the preview shows the outline of the space and no other path.'))).toBe(true);
    expect(after[5].actions!.some((a) => a.includes('still on the screen'))).toBe(false);
    expect(after[5].screens![0]).toMatchObject({ pilot: { paths: 'The outline of the space, and not the outline of the handle placed for end A' } });
    expect(mine(run(board(ENDS), names, originFor(back))).map((s) => s.title)[1]).toBe('Handles: rout the handle in end A');
    // The file: the end seen square on, the handle a pocket in the middle of it, with its depth for Pilot Mode.
    const [file] = sidesFilesFor(run(board(ENDS), names, origin), origin, 'Brick');
    expect(file.name).toBe('Brick - end handle for BenchPilot.svg');
    expect(file.text).toContain('fill="#808080" stroke="none" shaper:cutDepth="12.7mm" id="handle"');

    // A space for a sheet pan: stood up as a handle is, and the reach said. The depth in the file is how far the space goes into the side.
    const pan = mine(run(board(each({ edgeB: 'pan' })), names, origin));
    expect(pan.map((s) => s.title)).toEqual(['Sheet pan space: stand the board on edge, edge B up', 'Sheet pan space: cut the space under edge B with BenchPilot']);
    expect(pan[0].summary).toContain('The Origin is not docked in BenchPilot yet: the scan and the grid are done by hand.');
    expect(pan[1].summary).toContain('Put "Hard-maple-brick - edge sheet pan space for BenchPilot.svg" on the grid');
    expect(pan[1].summary).toContain('Empty it with BenchPilot and the 1/4″ up-spiral bit, 0.5 inch deep, in 2 passes. The depth is the file\'s. BenchPilot\'s reach: Check on tool.');
    // The middle of the bit stays half its width inside the outline, which is drawn the bit's width past the bottom face: 13 1/4″ along the side, and 1 3/16″ across it, half a bit beyond the face.
    expect(pan[1].summary).toContain('To cut the space for the sheet pan the middle of the bit travels ≈13.25 inch side to side and ≈1.1875 inch near to far.');
    expect(pan[1].screens![0]).toMatchObject({ name: 'Pocket run', type: 'Pocket', offset: '0', depth: '0.5 inch', pilot: { file: 'Hard-maple-brick - edge sheet pan space for BenchPilot.svg', paths: 'The outline of the space', passes: 2, depthFrom: 'file' } });
    expect(pan[1].actions!.at(-1)).toBe('Unclamp the board and take it down.');
    const [panFile] = sidesFilesFor(run(board(each({ edgeB: 'pan' })), names, origin), origin, 'Brick');
    expect(panFile.name).toBe('Brick - edge sheet pan space for BenchPilot.svg');
    expect(panFile.text).toContain('fill="#808080" stroke="none" shaper:cutDepth="12.7mm" id="sheet-pan-space"');
  });

  it('is cut for the board as it was measured, and its files are saved with the rest', () => {
    const d: Design = { ...board({ ...ENDS, edgeB: 'pan' }), built: { width: 314 / 25.4 } };
    const stages = run(d, names, HAND);
    const cut = mine(stages).at(-1)!;
    expect(cut.sides![0].side).toBeCloseTo(314 / 25.4, 9);
    expect(cut.exact).toBe(true);
    const files = originFilesOf(d, stages, HAND, names);
    expect(files.sides.map((f) => f.name)).toEqual(['Hard-maple-brick - end handle.svg', 'Hard-maple-brick - edge sheet pan space.svg']);
    expect(files.sides[0].text).toContain('width="314mm" height="38.1mm"');
    expect(files.sides[1].text).toContain('width="412.75mm" height="44.45mm"');
    // The files are as wide as the board is thick, so its thickness is measured with its length and width: the step that measures the board asks for it
    // whenever a side is cut, and a thickness typed there is the one every cut across it and both files are made for.
    const measure = (st: Stage[]) => st.find((s) => s.finish === 'built')!;
    expect(measure(stages).actions![2]).toBe('Measure the thickness of the board with calipers, at the middle of each of its four sides. It should be 1 1/2″, to within 1/32″: a handle or a space for a sheet pan is placed across it.');
    expect(measure(stages).entered!.said).toContain('You entered nothing for its thickness, so that is taken to be as the recipe makes it: 1 1/2″.');
    expect(measure(stages).entered!.means).toContain('its file for the Shaper Origin is drawn as wide as the board is thick: 1 1/2″.');
    // A board with no side detail is not asked for it.
    const plain = PRESETS.find((p) => p.key === 'brick')!.make();
    expect(measure(run(plain, names, HAND)).actions!.some((a) => a.includes('thickness of the board'))).toBe(false);
    const thin: Design = { ...board({ ...ENDS, edgeB: 'pan' }), built: { thickness: 37 / 25.4 } };
    const thinned = run(thin, names, HAND), plans = mine(thinned).at(-1)!.sides!;
    expect(measure(thinned).actions![2]).toContain('It should be 1.457″, to within 1/32″: a handle or a space for a sheet pan is placed across it.');
    expect(measure(thinned).entered!.said).toContain('You entered a thickness of 1.457″ for the board.');
    expect(measure(thinned).entered!.means).toContain('drawn as wide as the board is thick: 1.457″, not the 1 1/2″ the recipe makes.');
    expect(plans.map((p) => p.thick)).toEqual([37 / 25.4, 37 / 25.4, 37 / 25.4]);
    // The handle is a third of the real thickness, to the nearest 1/16″, and in the middle of it: 12.15 mm from each face in the file, not 12.7.
    expect(plans[0].wide).toBe(0.5);
    const thinFiles = originFilesOf(thin, thinned, HAND, names).sides;
    expect(thinFiles.map((f) => /width="[^"]+" height="[^"]+"/.exec(f.text)![0])).toEqual(['width="330.2mm" height="37mm"', 'width="412.75mm" height="43.35mm"']);
    expect(thinFiles[0].text).toContain('<path d="M115.8875 12.15L214.3125 12.15C');
    // The space keeps its height from the bottom face, which is the bottom of the drawing: 1 3/16″ up from 37 mm is 6.8375 mm from the top of it.
    expect(thinFiles[1].text).toContain('<path d="M34.925 43.35L34.925 10.0125C');
    expect(mine(thinned).find((s) => s.title === 'Handles: rout the handle in end A')!.actions!.some((a) => a.includes('≈1.4567 inch across. The handle should start ≈4.3125 inch in from the side on your left and ≈0.4783 inch in from the face toward you'))).toBe(true);
    // A space under an end is on a side as long as the board was measured wide.
    const ended: Design = { ...board(each({ endA: 'pan' })), built: { width: 314 / 25.4 } };
    expect(originFilesOf(ended, run(ended, names, HAND), HAND, names).sides[0].text).toContain('width="314mm" height="44.45mm"');
    expect(files.all).toEqual(files.sides);
    // With nothing ticked there is no file.
    const bare = PRESETS.find((p) => p.key === 'brick')!.make();
    expect(originFilesOf(bare, run(bare, names, HAND), HAND, names).sides).toEqual([]);
    // What is said of the files counts them and names them.
    const groove = { name: 'b - juice groove.svg', text: '', type: 'image/svg+xml' };
    const pan = { name: 'b - end sheet pan space.svg', text: '', type: 'image/svg+xml' };
    expect(filesForOrigin([], groove, files.sides)).toEqual([groove, ...files.sides]);
    expect(filesForOriginNote([], undefined, [files.sides[0]])).toBe('1 file: the handle for the ends, which is placed on each in turn.');
    expect(filesForOriginNote([], undefined, files.sides)).toBe('2 files: the handle for the ends, which is placed on each in turn, and the space for a sheet pan under an edge, which is placed on each edge that has one.');
    expect(filesForOriginNote([], groove, [pan])).toBe('2 files: the juice groove, as the line the middle of the bit follows, and the space for a sheet pan under an end, which is placed on each end that has one.');
    expect(filesForOriginNote([{ name: 'b - pockets.svg', text: '', type: 'image/svg+xml' }], undefined, [pan]))
      .toBe('2 files. The inlay\'s 1: the pockets, the same pockets alone for a trial cut in scrap, the pieces of each wood, and a list of the pieces. And the space for a sheet pan under an end, which is placed on each end that has one.');
  });

  it('is no scan of the board as it lies: every cut of it is made with the board stood up, in a workspace of its own, so a groove cut after it scans for itself', () => {
    const groove = { ...DEFAULT_FINISH.groove, on: true, align: false };
    const origin = originFor(PILOT_SHOP);
    /** The step that attaches the board for the groove. */
    const attach = (d: Design, setup: OriginUse) => run(d, names, setup).find((s) => s.finish === 'groove' && s.title === ATTACH_TITLE)!;
    for (const d of [board(each({ edgeB: 'pan' }), {}, { groove }), board(each({ edgeB: 'pan' }), {}, { groove: { ...groove, side: 'bottom' } }), board(ENDS, {}, { groove })]) {
      const attached = attach(d, HAND);
      expect(attached.summary).not.toContain('not scanned again');
      expect(attached.actions!.some((a) => a.includes('"New Scan"'))).toBe(true);
    }
    // A space cut through the bottom face is the board lying on the Shelf: a groove in the top goes back to its scan, and one in the bottom, the
    // space's own face, is scanned for itself.
    const laid = attach(board(each({ edgeB: 'pan' }), { panFace: true }, { groove }), HAND);
    expect(laid.summary).toContain('It is not scanned again: the Workstation\'s tape was scanned for the space for the sheet pan');
    expect(laid.actions!.some((a) => a.startsWith('Do not scan again:'))).toBe(true);
    expect(attach(board(each({ edgeB: 'pan' }), { panFace: true }, { groove: { ...groove, side: 'bottom' } }), HAND).summary).not.toContain('not scanned again');
    const laidRun = run(board(each({ edgeB: 'pan' }), { panFace: true }, { groove }), names, origin).find((s) => s.title === 'Juice groove: cut the groove with BenchPilot')!;
    expect(laidRun.actions!.some((a) => a.startsWith('Take what was drawn for the space for the sheet pan out of this run before it starts.'))).toBe(true);
    // In Pilot Mode the groove's run has nothing of the space's to leave out: that was drawn in another workspace.
    const run2 = run(board(each({ edgeB: 'pan' }), {}, { groove }), names, origin).find((s) => s.title === 'Juice groove: cut the groove with BenchPilot')!;
    expect(run2.actions!.some((a) => a.startsWith('Take what was drawn for'))).toBe(false);
    expect(run2.summary).not.toContain('is still in the workspace');
  });
});
