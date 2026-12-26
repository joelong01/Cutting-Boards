import { describe, expect, it } from 'vitest';
import { DEFAULT_FINISH, NO_FINISH, finishOf, grooveGapWords, grooveStopWords, planesOf, sidePlans } from './finish';
import { volume } from './geometry';
import { NO_INLAY, artFrom, placedShapes, withArt } from './inlay';
import { grooveBare, grooveBroken, grooveChains, grooveEnds, grooveGapped, grooveLeft, grooveRuns, grooveStrips, grooveTurns } from './groove';
import { grooveBanks, grooveLies, grooveLine, grooveLines, groovePlan, grooveTrack } from './pilot';
import { originFilesOf, run } from './pipeline';
import { PRESETS } from './presets';
import { grooveCrossesInlay, grooveFileFor } from './shaper';
import { BUILTIN_SPECIES } from './species';
import { readSvg } from './svg';
import { BEST_SHAPER, DEFAULT_TOOLS, originFor, withGrooveBy, withPilot, type OriginUse } from './tools';
import type { BoardSide, Design, Finish, GroovePath, Piece, SideCut, Stage, Vec3 } from './types';

/** A wood called by its id, which is all a step here needs of its name. */
const names = (id: string) => id;
const X = 16.25, T = 1.5, Z = 13;
/** The Origin cutting by hand on a Workstation, the juice groove its job. */
const HAND: OriginUse = { ...BEST_SHAPER, workstation: true, groove: true };
/** The Origin with a BenchPilot on a Workstation, the juice groove its job. */
const PILOT: OriginUse = (() => {
  const t = withPilot(withGrooveBy(DEFAULT_TOOLS, true), true, true);
  return originFor({ ...t, shaper: { ...t.shaper, workstation: true } });
})();
/**
 * The brick starter, 16 1/4″ × 13″ and 1 1/2″ thick, with a juice groove 1/2″ in all round that is not cut over a space for a
 * sheet pan, and a space under each side given. `groove` and `sides` change either, and `more` the rest of the finishing.
 */
const board = (picks: Partial<Record<BoardSide, SideCut>>, groove: Partial<Finish['groove']> = {}, sides: Partial<NonNullable<Finish['sides']>> = {}, more: Partial<Finish> = {}): Design => {
  const d = PRESETS.find((p) => p.key === 'brick')!.make();
  return {
    ...d,
    finish: {
      ...NO_FINISH, ...more,
      groove: { ...DEFAULT_FINISH.groove, on: true, align: false, inset: 0.5, forPan: true, ...groove },
      sides: { ...DEFAULT_FINISH.sides, on: true, each: { ...DEFAULT_FINISH.sides.each, ...picks }, ...sides },
    },
  };
};
/** The stage that has the groove cut in it. */
const grooved = (stages: Stage[]) => stages.filter((s) => s.finish === 'groove').at(-1)!;
/** Whether there is wood at a point of a stage's board. */
const wood = (stage: Stage, p: Vec3) => stage.slices[0].pieces.some((piece: Piece) => planesOf(piece).every(({ n, d }) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] <= d + 1e-9));
/** How much wood a stage's board is. */
const woodIn = (stage: Stage) => stage.slices[0].pieces.reduce((sum, p) => sum + volume(p), 0);
/** A groove's line as this board has it: its middle 3/4″ in all round, cut with a 1/2″ bit. */
const LINE: GroovePath = { x0: 0.75, x1: X - 0.75, z0: 0.75, z1: Z - 0.75, rc: 0, width: 0.5, depth: 0.25 };
/** The gap over the space under edge B: 13 1/2″ long in the middle of a side 16 1/4″ long. */
const GAP_B = { side: 'edgeB' as const, from: 1.375, to: 14.875 };

describe('a juice groove that is not cut over a space for a sheet pan', () => {
  it('goes all the way round unless it is asked not to, and when there is no space to leave it off', () => {
    expect(finishOf({ finish: undefined }).groove.forPan).toBeUndefined();
    // Not asked for: the groove is over the space.
    const round = grooved(run(board({ edgeB: 'pan' }, { forPan: false })));
    expect(round.groovePath).toEqual(LINE);
    expect(grooveBroken(round.groovePath!)).toBe(false);
    expect(wood(round, [X / 2, T - 0.1, Z - 0.75])).toBe(false);
    // Asked for, with no space: nothing picked, the side detail unticked, a handle and no pan, and feet tall enough that no space is cut.
    for (const d of [
      board({}), board({ edgeB: 'pan' }, {}, { on: false }), board({ endA: 'handle', endB: 'handle' }),
      board({ edgeB: 'pan' }, {}, {}, { feet: { on: true, diameter: 0.82, height: 1.25, inset: 1 } }),
    ]) expect(grooved(run(d)).groovePath).toEqual(LINE);
    // A groove all the way round is the one closed line it always was, in its file as on the board.
    expect(grooveChains(LINE)).toEqual([]);
    expect(grooveTrack(LINE)).toEqual(['M0.75 0.75L15.5 0.75L15.5 12.25L0.75 12.25Z']);
    expect(grooveLines(LINE, [X, Z], grooveLies(LINE))).toEqual([grooveLine(LINE, [X, Z], grooveLies(LINE))]);
    expect(grooveBanks(LINE)).toHaveLength(2);
    expect([grooveRuns(LINE).length, grooveTurns(LINE).length, grooveEnds(LINE), grooveBare(LINE), grooveLeft(LINE), grooveGapped(LINE)]).toEqual([4, 4, [], [], [], []]);
    expect(grooveGapWords(LINE)).toBe('');
  });

  it('comes round the corner, stops in a round end where the space begins, and starts again where it ends', () => {
    const stages = run(board({ edgeB: 'pan' }));
    const cut = grooved(stages), path = cut.groovePath!;
    expect(path).toEqual({ ...LINE, gaps: [GAP_B] });
    // Along edge B there is a short run each side of the space: the middle of the bit stops half a bit short of it, so the round end comes just to it.
    expect(grooveRuns(path).filter((r) => r.side === 'edgeB')).toEqual([
      { side: 'edgeB', axis: 0, at: Z - 0.75, from: 0.75, to: 1.125, stops: [false, true] },
      { side: 'edgeB', axis: 0, at: Z - 0.75, from: 15.125, to: 15.5, stops: [true, false] },
    ]);
    expect(grooveRuns(path).filter((r) => r.side !== 'edgeB').map((r) => [r.side, r.from, r.to, r.stops.join()])).toEqual([['edgeA', 0.75, 15.5, 'false,false'], ['endB', 0.75, 12.25, 'false,false'], ['endA', 0.75, 12.25, 'false,false']]);
    expect(grooveEnds(path)).toEqual([{ x: 1.125, z: Z - 0.75, start: 270 }, { x: 15.125, z: Z - 0.75, start: 90 }]);
    expect(grooveBare(path)).toEqual([GAP_B]);
    expect(grooveGapped(path)).toEqual(['edgeB']);
    // The board: the groove is there along the other three sides and round both corners of edge B, and stops where the space begins.
    const at = (x: number, z: number, down = 0.1) => wood(cut, [x, T - down, z]);
    expect([at(0.75, 6), at(X - 0.75, 6), at(X / 2, 0.75), at(0.9, Z - 0.75), at(X - 0.9, Z - 0.75)]).toEqual([false, false, false, false, false]);
    expect([at(1.3, Z - 0.75, 0.05), at(X - 1.3, Z - 0.75, 0.05)]).toEqual([false, false]);
    expect([at(1.45, Z - 0.75, 0.01), at(X / 2, Z - 0.75, 0.01), at(X - 1.45, Z - 0.75, 0.01)]).toEqual([true, true, true]);
    // The space is under the stretch with no groove, and nowhere under the groove.
    expect(wood(cut, [X / 2, 0.5, Z - 0.25])).toBe(false);
    expect(wood(cut, [1.2, 0.5, Z - 0.25])).toBe(true);
    // Less is cut than by a groove all the way round: 13 1/2″ of groove, less the two round ends.
    const whole = grooved(run(board({ edgeB: 'pan' }, { forPan: false })));
    expect(woodIn(cut) - woodIn(whole)).toBeGreaterThan(1.1);
    expect(woodIn(cut) - woodIn(whole)).toBeLessThan(1.35);
    // It is said, in the step of a groove cut with a router as in the Origin's.
    const said = 'Its outer edge is 1/2″ in from the edge of the board all round, but it is not cut over the space for a sheet pan under edge B, where the pan catches what runs off the board. '
      + 'The groove comes round the corner, stops in a round end where the space begins, and starts again where it ends: along edge B it leaves the middle 13 1/2″ of the side with no groove.';
    expect(grooveGapWords(path)).toBe(said);
    // A router has nothing to stop it, so its step has the stops marked on the board first: both along the side from the one end.
    const marked = 'Mark where it stops before routing, with a pencil line across the path of the groove at each place: along edge B, 1 3/8″ and 14 7/8″ from end A. '
      + 'The groove comes up to each line and no further: stop the router short of the line, ease the bit up to it, and start again at the next line.';
    expect(grooveStopWords(path)).toBe(marked);
    expect(grooveStopWords(LINE)).toBe('');
    expect(grooveStopWords({ ...LINE, gaps: [GAP_B, { side: 'endA', from: 1.5, to: 11.5 }] })).toContain('at each place: along end A, 1 1/2″ and 11 1/2″ from edge A; along edge B, 1 3/8″ and 14 7/8″ from end A. ');
    expect(cut.summary).toBe(`Rout a juice groove in the top with a 1/2″ round-bottomed bit, 1/4″ deep. ${said} ${marked} Use a jig or template and take several light passes of 1/16″ to 1/8″. `
      + 'Guided by straight rails, the bit leaves the groove\'s outside corners rounded to its own 1/4″ radius and the inside corners sharp.');
    expect(cut.warning).toBeUndefined();
  });

  it('is the same groove whichever of it and the side detail is cut first, in either face, and has a gap over every space', () => {
    const d = board({ edgeB: 'pan' });
    const first = run({ ...d, finish: { ...d.finish!, order: ['groove', 'sides', 'inlay', 'corners', 'chamfer', 'roundover'] } });
    expect(first.filter((s) => s.finish).map((s) => s.finish)).toEqual(['built', 'groove', 'sides', 'sides', 'sand']);
    expect(grooved(first).groovePath).toEqual({ ...LINE, gaps: [GAP_B] });
    expect(first.some((s) => s.warning)).toBe(false);
    // In the bottom face the space would cut across a groove that went all the way round; with the gap it does not.
    const under = run(board({ edgeB: 'pan' }, { side: 'bottom' }, { reach: 1 }));
    expect(grooved(under).groovePath).toEqual({ ...LINE, bottom: true, gaps: [GAP_B] });
    expect(under.some((s) => s.warning)).toBe(false);
    expect(run(board({ edgeB: 'pan' }, { side: 'bottom', forPan: false }, { reach: 1 })).find((s) => s.warning)!.warning).toContain('The space for the sheet pan would cut across the juice groove in the bottom face.');
    // Under both ends there are two gaps, and the groove is two lines: one round each long side.
    const ends = grooved(run(board({ endA: 'pan', endB: 'pan' }))).groovePath!;
    expect(ends.gaps).toEqual([{ side: 'endA', from: 1.5, to: 11.5 }, { side: 'endB', from: 1.5, to: 11.5 }]);
    expect(grooveChains(ends)).toEqual([
      [[15.5, 11.75], [15.5, 12.25], [0.75, 12.25], [0.75, 11.75]],
      [[0.75, 1.25], [0.75, 0.75], [15.5, 0.75], [15.5, 1.25]],
    ]);
    expect(grooveEnds(ends)).toHaveLength(4);
    expect(grooveGapWords(ends)).toContain('it is not cut over the spaces for a sheet pan under end A and end B, where the pan catches what runs off the board.');
    expect(grooveGapWords(ends)).toContain('along end A and end B it leaves the middle 10″ of each side with no groove.');
    // Sides left bare for different lengths are said one after the other.
    expect(grooveGapWords({ ...LINE, gaps: [GAP_B, { side: 'endB', from: 1.5, to: 11.5 }] })).toContain('along end B it leaves the middle 10″ of the side with no groove and along edge B it leaves the middle 13 1/2″ of the side with no groove.');
  });

  it('lets a space go further into the board than the groove is from the edge, and higher, where the groove is not over it', () => {
    const size: Vec3 = [X, T, Z];
    const sides = { ...DEFAULT_FINISH.sides, on: true, each: { ...DEFAULT_FINISH.sides.each, edgeB: 'pan' as const }, reach: 1 };
    /** Why the space is left off, given that groove. */
    const skips = (groove: GroovePath) => sidePlans(size, sides, { groove }).skips.join(' | ');
    // All the way round, a groove 1/4″ deep leaves 1/16″ under it over a space that goes in past it; with the gap nothing is over the space.
    expect(skips(LINE)).toBe('A space 1 3/16″ high for the sheet pan would leave 1/16″ of wood under the juice groove that passes over it.');
    expect(skips({ ...LINE, gaps: [GAP_B] })).toBe('');
    expect(skips({ ...LINE, bottom: true })).toBe('The space for the sheet pan would cut across the juice groove in the bottom face.');
    expect(skips({ ...LINE, bottom: true, gaps: [GAP_B] })).toBe('');
    // A gap over another side is no help, and a groove far enough in that its runs along the ends pass over the space still does.
    expect(skips({ ...LINE, gaps: [{ side: 'edgeA', from: 1.375, to: 14.875 }] })).not.toBe('');
    expect(skips({ ...LINE, x0: 1.25, x1: X - 1.25, gaps: [GAP_B] })).toBe('A space 1 3/16″ high for the sheet pan would leave 1/16″ of wood under the juice groove that passes over it.');
    expect(skips({ ...LINE, rc: 1, gaps: [GAP_B] })).not.toBe('');
  });

  it('keeps a stretch to the straight part of its side: a gap that reaches a corner stops where the corner begins', () => {
    // Corners turned at 1″: the straight part of edge B is from 1 3/4″ to 14 1/2″, and the groove stops as it comes off each corner.
    const path: GroovePath = { ...LINE, rc: 1, gaps: [GAP_B] };
    expect(grooveRuns(path).filter((r) => r.side === 'edgeB').map((r) => [r.from, r.to, r.stops.join()])).toEqual([[1.75, 1.75, 'false,true'], [14.5, 14.5, 'true,false']]);
    expect(grooveBare(path)).toEqual([{ side: 'edgeB', from: 2, to: 14.25 }]);
    expect(grooveChains(path)).toEqual([[[1.75, 12.25], [0.75, 12.25], [0.75, 0.75], [15.5, 0.75], [15.5, 12.25], [14.5, 12.25]]]);
    // No line of no length is written into the file.
    const [d] = grooveTrack(path);
    expect(d.startsWith('M1.75 12.25C')).toBe(true);
    expect(d.endsWith(' 14.5 12.25')).toBe(true);
    expect(d).not.toMatch(/Z/);
    // A gap wholly in a corner takes nothing away, and two that overlap are one stretch.
    expect(grooveBroken({ ...LINE, rc: 1, gaps: [{ side: 'edgeB', from: 0.5, to: 1 }] })).toBe(false);
    expect(grooveRuns({ ...LINE, gaps: [{ side: 'edgeB', from: 3, to: 6 }, { side: 'edgeB', from: 5, to: 9 }] }).filter((r) => r.side === 'edgeB').map((r) => [r.from, r.to]))
      .toEqual([[0.75, 2.75], [9.25, 15.5]]);
    expect(grooveBare({ ...LINE, gaps: [{ side: 'edgeB', from: 5, to: 9 }, { side: 'edgeB', from: 3, to: 6 }] })).toEqual([{ side: 'edgeB', from: 3, to: 9 }]);
    // Two with a length of groove between them are two.
    expect(grooveRuns({ ...LINE, gaps: [{ side: 'edgeB', from: 3, to: 5 }, { side: 'edgeB', from: 7, to: 9 }] }).filter((r) => r.side === 'edgeB').map((r) => [r.from, r.to]))
      .toEqual([[0.75, 2.75], [5.25, 6.75], [9.25, 15.5]]);
  });

  it('is drawn as lines with ends: on the plan, in the picture of BenchPilot\'s plan, and in what it leaves of an inlay', () => {
    const path: GroovePath = { ...LINE, gaps: [GAP_B] };
    // One line, from the end past the space, round the board, to the end before it; as the board lies, and in millimetres for the file.
    expect(grooveTrack(path)).toEqual(['M1.125 12.25L0.75 12.25L0.75 0.75L15.5 0.75L15.5 12.25L15.125 12.25']);
    expect(grooveLines(path, [X, Z], grooveLies(path), 25.4)).toEqual(['M28.575 311.15L19.05 311.15L19.05 19.05L393.7 19.05L393.7 311.15L384.175 311.15']);
    // Turned end for end, the gap is on the far side and the line the other way round.
    expect(grooveLines(path, [X, Z], grooveLies(path, true))).toEqual(['M15.125 0.75L15.5 0.75L15.5 12.25L0.75 12.25L0.75 0.75L1.125 0.75']);
    // Its edges are one closed outline, round both ends.
    const [bank] = grooveBanks(path);
    expect(grooveBanks(path)).toHaveLength(1);
    expect(bank.startsWith('M1.125 12.5L0.75 12.5C')).toBe(true);
    expect(bank.endsWith('Z')).toBe(true);
    expect(bank).toContain('L15.25 1L1 1L1 12L1.125 12C');
    const plan = groovePlan(path, [X, Z], PILOT);
    expect([plan.paths, plan.cuts.length, plan.span]).toEqual([grooveTrack(path), 1, { x0: 0.75, x1: 15.5, y0: 0.75, y1: 12.25 }]);
    // What is cut of the face, and what is left of the band the groove would have cut.
    expect(grooveStrips(path)).toEqual([[0.5, 0.5, 15.75, 1], [15.25, 0.5, 15.75, 12.5], [0.5, 12, 1.375, 12.5], [14.875, 12, 15.75, 12.5], [0.5, 0.5, 1, 12.5]]);
    expect(grooveLeft(path)).toEqual([[1.375, 12, 14.875, 12.5]]);
    // An inlay lying over the stretch that is not cut is not cut into, where a groove all the way round would cut it away; one over the stretch that is cut still is.
    const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="2in" height="1in" viewBox="0 0 2 1"><rect width="2" height="1"/></svg>';
    /** An inlay of that drawing with its corner there. */
    const placed = (x: number, y: number) => { const inlay = withArt(NO_INLAY, artFrom(readSvg(drawing), 'drawing.svg', { length: X, width: Z }, BUILTIN_SPECIES, 'walnut', 'art-1')); return { ...inlay, art: inlay.art.map((a) => ({ ...a, x, y })) }; };
    // A drawing's place is from the middle of the board: 5 1/2″ toward edge B puts this one from 11 1/2″ to 12 1/2″ across, over the groove's band.
    const [overGap, overStub] = [placed(0, 5.5), placed(-7, 5.5)];
    expect(placedShapes(overGap, [X, Z]).map(({ box }) => [box.x, box.y, box.width, box.height])).toEqual([[X / 2 - 1, 11.5, 2, 1]]);
    expect([grooveCrossesInlay(LINE, overGap, [X, Z]), grooveCrossesInlay(path, overGap, [X, Z])]).toEqual([true, false]);
    expect([grooveCrossesInlay(LINE, overStub, [X, Z]), grooveCrossesInlay(path, overStub, [X, Z])]).toEqual([true, true]);
    expect(grooveCrossesInlay({ ...path, bottom: true }, overStub, [X, Z])).toBe(false);
  });

  it('is always cut from its file by the Origin, a line followed from one end to the other, with each pass set by hand', () => {
    const d = board({ edgeB: 'pan' });
    // By hand, with no margin from the pattern: a groove all the way round is cut inside a rectangle drawn on the tool, and this one from a file.
    const whole = run(board({ edgeB: 'pan' }, { forPan: false }), names, HAND);
    expect(grooved(whole).summary.startsWith('Draw a rectangle the size of the board on the Origin')).toBe(true);
    expect(grooveFileFor(whole, false, HAND, 'Brick')).toBeUndefined();
    const stages = run(d, names, HAND), cut = grooved(stages);
    expect(cut.title).toBe('Juice groove: rout the groove');
    expect(cut.summary.startsWith('Put "Hard-maple-brick - juice groove.svg" on the grid.')).toBe(true);
    expect(cut.summary).toContain('1/4″ deep, along the line in the file from one end of it to the other, then once more a hair deeper to clean up the bottom.');
    expect(cut.summary).toContain(grooveGapWords(cut.groovePath!));
    expect(cut.summary).not.toContain('Mark where it stops');
    expect(cut.actions!.some((a) => a.endsWith('measure it on the board. The line stops either side of the space for a sheet pan under edge B, and nothing is drawn over it.'))).toBe(true);
    const pass = cut.actions!.filter((a) => a.startsWith('Pass '));
    expect(pass).toHaveLength(cut.screens!.length - 1);
    expect(pass[0]).toContain('put the Origin over one end of the line, press the green button to plunge, wait for the bar on the screen to go, and follow the dashed line to its other end');
    expect(cut.actions!.some((a) => a.includes('all the way round') || a.includes('back to where the cut began'))).toBe(false);
    // The file: the board's outline as a guide, and the one line, which is not closed.
    const file = grooveFileFor(stages, false, HAND, 'Brick')!;
    expect(file.name).toBe('Brick - juice groove.svg');
    expect(file.text).toContain('<path d="M28.575 311.15L19.05 311.15L19.05 19.05L393.7 19.05L393.7 311.15L384.175 311.15" fill="none" stroke="#808080" stroke-width="0.05" shaper:cutDepth="6.35mm" id="juice-groove" data-role="groove" data-bit="12.7mm" />');
    expect(originFilesOf(d, stages, HAND, names).groove).toEqual({ ...file, name: 'Hard-maple-brick - juice groove.svg' });
    // With AutoPass in the shop the passes are still set by hand, and the step says so and has it switched off.
    const auto = grooved(run(d, names, { ...HAND, autoPass: true }));
    expect(auto.summary).not.toContain('with AutoPass taking it down');
    expect(auto.summary).toContain('Each pass is set by hand, with AutoPass off: these steps use AutoPass only for a line that comes back to where it began.');
    expect(auto.actions).toContain('Tap the AutoPass button at the top left of the screen if it shows blue, so that it is off.');
    expect(auto.screens!.every((s) => !s.auto)).toBe(true);
    expect(grooved(run(board({ edgeB: 'pan' }, { forPan: false, align: true }), names, { ...HAND, autoPass: true })).summary).toContain('with AutoPass taking it down a pass at a time');
    // Two gaps are two lines, each a path of its own, and every line is cut at a depth before the depth is changed.
    const two = run(board({ endA: 'pan', endB: 'pan' }), names, HAND), both = grooved(two);
    expect(both.summary).toContain('along each of the 2 lines in the file from one end to the other');
    expect(both.actions!.find((a) => a.startsWith('Pass 1 '))).toContain('put the Origin over one end of a line');
    expect(both.actions!.find((a) => a.startsWith('Pass 1 '))!.endsWith('Cut the other line the same way before the depth is changed.')).toBe(true);
    expect(grooveFileFor(two, false, HAND, 'Brick')!.text.match(/id="juice-groove-[12]"/g)).toEqual(['id="juice-groove-1"', 'id="juice-groove-2"']);
    // BenchPilot follows the same lines.
    const piloted = grooved(run(d, names, PILOT));
    expect(piloted.title).toBe('Juice groove: cut the groove with BenchPilot');
    expect(piloted.summary).toContain('0.25 inch deep, along the line in the file from one end of it to the other, in 1 pass.');
    expect(piloted.screens![0].pilot).toMatchObject({ file: 'Hard-maple-brick - juice groove.svg' });
  });
});
