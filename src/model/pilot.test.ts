import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { finishOf } from './finish';
import { hintsFor } from './hints';
import { inlayAsBuilt } from './inlay';
import { fitOut, freeReach, grooveLies, grooveLine, groovePlan, limitsOf, pilotReach, pilotSupport, pocketPlan, RATING_WORDS } from './pilot';
import { run } from './pipeline';
import { defaultDesign, PRESETS } from './presets';
import { FEED_BASE, FEED_RANGE, feedStart, pilotFeed, filesForOrigin, filesForOriginNote, grooveFileFor, grooveStages as stagesOfGroove, grooveSvg, inlayPilot, pilotName, shaperFiles, testPockets } from './shaper';
import { speciesById, BUILTIN_SPECIES } from './species';
import { loadTools, saveTools, validateDesign } from './storage';
import {
  BEST_SHAPER, DEFAULT_TOOLS, NO_LIMITS, NO_PILOT, PILOT_RANGE, UPGRADE_SHELF, hasReach, measuring, mountOf, originFor, pilotInUse, pilots, resetTools, showStep, validPilot, validTools,
  withGrooveBy, withMeasured, withPilot, withPilotJob, writeWith, type PilotPlace, type ShaperSetup, type Tools, type TypedLimits,
} from './tools';
import type { Design, GroovePath, Stage } from './types';
import { unitsOf } from './units';

/** What the woods are called. */
const names = (id: string) => speciesById(BUILTIN_SPECIES, id).name;
/** A file of the horse board as it was exported for the cut by hand, with one kind of line ending. */
const kept = (name: string) => readFileSync(new URL(`./fixtures/horse/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** The horse board: 18.9″ × 12.4″ as measured, a horse inlaid with the board turned end for end, and a juice groove. */
const horse = (): Design => {
  const saved = JSON.parse(kept('horse.board'));
  return validateDesign(saved.design ?? saved)!;
};

/** A shop with the Origin and a BenchPilot on a Workstation, the Origin read in millimetres, and the juice groove the Origin's job. */
const PILOT_SHOP: Tools = (() => {
  const t = withPilot(withGrooveBy(DEFAULT_TOOLS, true), true, true);
  // This shop has typed a pass depth of its own for BenchPilot, a tenth of an inch: a little under the width of its 1/8″ bit.
  return { ...t, tools: { ...t.tools, shaperOrigin: { have: true, measure: 'metric' } }, shaper: { ...t.shaper, workstation: true, pilot: { ...t.shaper.pilot, pass: 0.1 } } };
})();
/** That shop with limits measured on its Workstation and the board put at `board` from the point they were measured from. */
const measured = (limits: TypedLimits, board: PilotPlace['board'] = [0, 0], tools: Tools = PILOT_SHOP): Tools =>
  ({ ...tools, shaper: { ...tools.shaper, pilot: { ...tools.shaper.pilot, places: { ...tools.shaper.pilot.places, [mountOf(tools.shaper)]: { limits, board } } } } });
/** Millimetres as inches. */
const mm = (v: number) => v / 25.4;

/** The horse board's groove: the line the middle of the bit follows, 1″ in from each end and 3/4″ in from each long side of a board 18.9″ × 12.4″. */
const GROOVE: GroovePath = { x0: 1, x1: 17.9, z0: 0.75, z1: 11.65, rc: 0, width: 0.5, depth: 0.25 };
const BOARD: [number, number] = [18.9, 12.4];

describe('a BenchPilot in the shop', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is not there until it is ticked: new settings, and settings saved before there was one, open with none', () => {
    expect(DEFAULT_TOOLS.shaper.pilot).toEqual(NO_PILOT);
    expect(NO_PILOT.have).toBe(false);
    expect(validTools(null).shaper.pilot).toEqual(NO_PILOT);
    // Settings as they were saved before there was a BenchPilot: an Origin on a Workstation, and nothing said of a pilot.
    const old = validTools({ tools: { shaperOrigin: { have: true, measure: 'metric' } }, jobs: { groove: 'shaperOrigin' }, shaper: { clearBit: 0.25, detailBit: 0.125, workstation: true } });
    expect(old.shaper.pilot).toEqual(NO_PILOT);
    expect(old.shaper.workstation).toBe(true);
    expect(originFor(old).byPilot).toBeUndefined();
    expect(pilots(originFor(old), 'inlay')).toBe(false);
  });

  it('is mended when what was saved is damaged: each figure that is a length is kept, one that is not is an empty box and never a 0, and nothing is checked against boxes that are not all typed', () => {
    const p = validPilot({
      have: true, inlay: 'yes', groove: true, shelf: 'huge', pass: 5, adaptive: 0,
      places: { workstation: { limits: { left: 0, right: 18, rear: 0.5, front: 11 }, board: [1, 'x'] }, bench: { limits: { left: 5, right: 2, rear: 0, front: 1 }, board: 'here' } },
    });
    expect(p).toEqual({
      have: true, inlay: NO_PILOT.inlay, groove: true, shelf: 'standard', pass: NO_PILOT.pass, adaptive: NO_PILOT.adaptive,
      places: { workstation: { limits: { left: 0, right: 18, rear: 0.5, front: 11 }, board: [1, null] }, bench: { limits: { left: 5, right: 2, rear: 0, front: 1 }, board: [null, null] } },
    });
    // The Workstation's four limits are whole. The distance that was damaged is an empty box, not a 0: nothing says where the board lies, and no cut in it is said to fit.
    const onWs: ShaperSetup = { ...BEST_SHAPER, workstation: true, pilot: p };
    expect(measuring(p.places.workstation)).toBe('unplaced');
    expect(limitsOf(onWs)).toEqual({ left: 0, right: 18, rear: 0.5, front: 11 });
    expect(pilotReach({ what: 'the pockets', path: { x0: 2, x1: 4, y0: 2, y1: 4 } }, onWs).rating).toBe('check');
    // With that distance typed, as a 0 or as anything else, the same cut is set against the limits where it lies.
    const placed: ShaperSetup = { ...onWs, pilot: { ...p, places: { ...p.places, workstation: { ...p.places.workstation, board: [1, 0] } } } };
    expect(pilotReach({ what: 'the pockets', path: { x0: 2, x1: 4, y0: 2, y1: 4 } }, placed).rating).toBe('fits');
    // The bench's are a slip, right typed smaller than left. They are what was typed, so they are there the next time Tools is opened, and nothing is checked against them.
    expect(measuring(p.places.bench)).toBe('slip');
    expect(hasReach(p.places.bench.limits!)).toBe(false);
    expect(limitsOf({ ...BEST_SHAPER, workstation: false, pilot: p })).toBeNull();
    // One limit that was not saved: the three that were are kept, and its box is empty.
    expect(validPilot({ places: { workstation: { limits: { left: 0, right: 18, rear: 0 } } } }).places.workstation.limits).toEqual({ left: 0, right: 18, rear: 0, front: null });
    // A figure the boxes would not take, below zero or bigger than any bench, is not a measurement: it is not turned into one by dropping its sign.
    expect(validPilot({ places: { workstation: { limits: { left: -1, right: 18, rear: 0, front: 500 }, board: [-2, 3] } } }).places.workstation).toEqual({ limits: { left: null, right: 18, rear: 0, front: null }, board: [null, 3] });
    // Limits put by when the tick was taken off are kept the same way, figure by figure, and dropped when none of them is a length.
    expect(validPilot({ places: { bench: { limits: null, last: { left: 1, right: 17, rear: 2, front: 15 } } } }).places.bench).toEqual({ limits: null, last: { left: 1, right: 17, rear: 2, front: 15 }, board: [null, null] });
    expect(validPilot({ places: { bench: { limits: null, last: { left: 1, right: 'far' } } } }).places.bench).toEqual({ limits: null, last: { left: 1, right: null, rear: null, front: null }, board: [null, null] });
    expect(validPilot({ places: { bench: { limits: null, last: { left: 'far' } } } }).places.bench).toEqual({ limits: null, board: [null, null] });
    expect(validPilot('nonsense')).toEqual(NO_PILOT);
    expect(validPilot({ shelf: 'upgrade', pass: 0.0625, adaptive: false })).toMatchObject({ shelf: 'upgrade', pass: 0.0625, adaptive: false });
  });

  it('does nothing without the Origin it carries, which is offered and not ticked behind the owner\'s back', () => {
    const alone = withPilot(DEFAULT_TOOLS, true);
    expect(alone.shaper.pilot.have).toBe(true);
    expect(alone.tools.shaperOrigin.have).toBe(false);
    expect(pilotInUse(alone)).toBe(false);
    expect(originFor(alone).byPilot).toBeUndefined();
    // The offer taken up: the Origin is in the shop, and the inlay, which is its job, is suggested for BenchPilot.
    const both = withPilot(DEFAULT_TOOLS, true, true);
    expect(both.tools.shaperOrigin.have).toBe(true);
    expect(pilotInUse(both)).toBe(true);
    // The groove is the router table's, and stays there: it is not a Pilot job.
    expect(originFor(both).byPilot).toEqual({ inlay: true, groove: false });
    expect(both.jobs.groove).toBe('routerTable');
    // With the Origin taken out of the shop again there is no Pilot job left, whatever is saved.
    const gone: Tools = { ...both, tools: { ...both.tools, shaperOrigin: { ...both.tools.shaperOrigin, have: false } } };
    expect(gone.shaper.pilot.have).toBe(true);
    expect(originFor(gone).byPilot).toBeUndefined();
  });

  it('is suggested for every job that is already the Origin\'s, and one job can be switched back to the hand', () => {
    expect(originFor(PILOT_SHOP).byPilot).toEqual({ inlay: true, groove: true });
    const grooveByHand = withPilotJob(PILOT_SHOP, 'groove', false);
    expect(originFor(grooveByHand).byPilot).toEqual({ inlay: true, groove: false });
    expect(originFor(withPilotJob(PILOT_SHOP, 'inlay', false)).byPilot).toEqual({ inlay: false, groove: true });
    // Nothing set for cutting by hand is touched by any of it.
    const { pilot: _p, ...hand } = grooveByHand.shaper, { pilot: _q, ...was } = withGrooveBy(DEFAULT_TOOLS, true).shaper;
    expect(hand).toEqual({ ...was, workstation: true });
    // A groove given back to the router table is no Pilot job, though the setting is kept for when it comes back.
    const table = withGrooveBy(PILOT_SHOP, false);
    expect(table.shaper.pilot.groove).toBe(true);
    expect(originFor(table).byPilot).toEqual({ inlay: true, groove: false });
  });

  it('is mounted on what the Origin is used on: the Workstation setting is the one choice', () => {
    expect(mountOf(PILOT_SHOP.shaper)).toBe('workstation');
    expect(mountOf({ ...PILOT_SHOP.shaper, workstation: false })).toBe('bench');
    // Each mounting keeps its own measurements.
    const ws = measured({ left: 0, right: 18, rear: 0, front: 11 }, [1, 2]);
    expect(limitsOf(ws.shaper)).toEqual({ left: 0, right: 18, rear: 0, front: 11 });
    expect(limitsOf({ ...ws.shaper, workstation: false })).toBeNull();
  });

  it('keeps what was set when it is taken out, keeps what was measured through a reset, and comes back from storage as it was saved', () => {
    const set = measured({ left: 0.5, right: 18.25, rear: 0, front: mm(298) }, [1, 0.25], { ...PILOT_SHOP, shaper: { ...PILOT_SHOP.shaper, pilot: { ...PILOT_SHOP.shaper.pilot, shelf: 'upgrade', pass: 0.08, adaptive: false } } });
    const out = withPilot(set, false);
    expect(out.shaper.pilot).toEqual({ ...set.shaper.pilot, have: false });
    expect(originFor(out).byPilot).toBeUndefined();
    const reset = resetTools(set);
    expect(reset.shaper.pilot).toEqual({ ...NO_PILOT, places: set.shaper.pilot.places });
    expect({ ...reset, shaper: { ...reset.shaper, pilot: NO_PILOT } }).toEqual(DEFAULT_TOOLS);
    // Saved and loaded, in the browser's storage here: the desktop app keeps the same text in its own settings.
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    saveTools(set);
    expect(loadTools()).toEqual(set);
    expect(validTools(JSON.parse(JSON.stringify(set)))).toEqual(set);
  });

  it('starts the limits as empty boxes when they are said to be measured, never as Shaper\'s figures, and puts them by when that is unsaid', () => {
    const none = PILOT_SHOP.shaper.pilot.places.workstation;
    const on = withMeasured(none, true);
    expect(on.limits).toEqual(NO_LIMITS);
    expect(on.limits).toEqual({ left: null, right: null, rear: null, front: null });
    // Where the board lies is not typed either: its two boxes are empty, not zeros.
    expect(none.board).toEqual([null, null]);
    expect(measuring(none)).toBe('none');
    // Nothing is checked against empty boxes: a tick alone is not a measurement.
    expect(measuring(on)).toBe('part');
    expect(hasReach(on.limits!)).toBe(false);
    expect(hasReach({ left: 0, right: 18, rear: 0, front: 11 })).toBe(true);
    // Two boxes typed and two left empty are not four limits: an empty box is not a 0.
    const half: PilotPlace = { ...on, limits: { ...NO_LIMITS, right: 18, front: 11 } };
    expect(hasReach(half.limits!)).toBe(false);
    expect(measuring(half)).toBe('part');
    // With the two zeros typed they are: the bit reaching the point the others are measured from is a measurement.
    const zeros: PilotPlace = { ...on, limits: { left: 0, right: 18, rear: 0, front: 11 } };
    expect(hasReach(zeros.limits!)).toBe(true);
    // The measuring is whole only when both distances to the board are typed as well, and a typed 0 is one.
    expect(measuring(zeros)).toBe('unplaced');
    expect(measuring({ ...zeros, board: [0, null] })).toBe('unplaced');
    expect(measuring({ ...zeros, board: [0, 0] })).toBe('whole');
    // Typed in, then unticked: the numbers are put by, and come back with the tick.
    const typed: PilotPlace = { ...on, limits: { left: 0.5, right: 18.25, rear: 0, front: 11.75 }, board: [1, 0.25] };
    const off = withMeasured(typed, false);
    expect(off).toEqual({ limits: null, last: typed.limits, board: [1, 0.25] });
    expect(withMeasured(off, true)).toEqual(typed);
    // Unticked twice, or with nothing typed, nothing is lost and nothing made up.
    expect(withMeasured(off, false)).toEqual(off);
    expect(withMeasured(none, false)).toEqual(none);
    // What is put by is saved with the rest.
    const shop = measured(typed.limits!, typed.board);
    const putBy: Tools = { ...shop, shaper: { ...shop.shaper, pilot: { ...shop.shaper.pilot, places: { ...shop.shaper.pilot.places, workstation: off } } } };
    expect(validTools(JSON.parse(JSON.stringify(putBy)))).toEqual(putBy);
  });

  it('leaves each job where it was put when BenchPilot is taken out of the shop and put back', () => {
    const grooveByHand = withPilotJob(PILOT_SHOP, 'groove', false);
    const back = withPilot(withPilot(grooveByHand, false), true);
    expect(back).toEqual(grooveByHand);
    expect(originFor(back).byPilot).toEqual({ inlay: true, groove: false });
    // A groove given to the Origin after BenchPilot was ticked is BenchPilot's to begin with, as an inlay is.
    const later = withGrooveBy(withPilot(DEFAULT_TOOLS, true, true), true);
    expect(originFor(later).byPilot).toEqual({ inlay: true, groove: true });
  });
});

describe('whether BenchPilot can reach a cut', () => {
  const ws: ShaperSetup = PILOT_SHOP.shaper, bench: ShaperSetup = { ...ws, workstation: false };
  /** A setup with limits measured on the Workstation. */
  const withLimits = (limits: TypedLimits, board: PilotPlace['board'] = [0, 0]) => measured(limits, board).shaper;
  /** A sentence as an Origin read in millimetres has it. */
  const metric = (text: string) => showStep(text, 'groove', writeWith(PILOT_SHOP, unitsOf(horse())));

  it('with nothing measured, a cut that fits the range Shaper gives is to be checked on the tool, and is never said to fit', () => {
    const plan = groovePlan(GROOVE, BOARD, ws);
    expect(plan.reach.rating).toBe('check');
    expect(RATING_WORDS[plan.reach.rating]).toBe('Check on tool');
    // The middle of the bit travels 16.9″ by 10.9″, which is 429.26 mm by 276.86 mm.
    expect(plan.reach.size[0]).toBeCloseTo(16.9, 9);
    expect(plan.reach.size[1]).toBeCloseTo(10.9, 9);
    expect(plan.reach.size[0] * 25.4).toBeCloseTo(429.26, 2);
    expect(plan.reach.size[1] * 25.4).toBeCloseTo(276.86, 2);
    // Shaper gives about 18″ by 11″ on a Workstation: 0.1″ to spare near to far, which is the tighter way, and 1.1″ side to side.
    expect(plan.reach.range).toEqual(PILOT_RANGE.workstation);
    expect(plan.reach.tight!.side).toBe('front');
    expect(plan.reach.tight!.by).toBeCloseTo(0.1, 9);
    expect(plan.reach.limits).toBeNull();
    expect(plan.reach.text).toMatch(/^The limits of this BenchPilot have not been measured\./);
    expect(plan.reach.text).toContain('if the board lies in the right place under it');
    // The preview shows what the settings rule out, not how far BenchPilot can go: the reach is tried by hand, with the spindle off.
    expect(plan.reach.text).toContain('The Origin pushed by hand right round the cut, docked and with the spindle off, shows whether the bit can get to every path where the work lies');
    expect(plan.reach.text).not.toContain('"Preview Cuts"');
    expect(metric(plan.reach.text)).toContain('travels 429.5 mm side to side and 277 mm near to far');
    // On a bench Shaper gives an overall range, not a cutting range: it is no better than a check either.
    const onBench = groovePlan(GROOVE, BOARD, bench);
    expect(onBench.reach.rating).toBe('check');
    expect(onBench.reach.text).toContain('an overall range of about');
    expect(onBench.mount).toBe('bench');
  });

  it('a cut bigger than the range is out of reach, and is told where it would fit', () => {
    // A groove on a wider board: its line is 11.5″ from one long side to the other.
    const wide = groovePlan({ ...GROOVE, z1: 12.25 }, [18.9, 13], ws);
    expect(wide.reach.rating).toBe('out');
    expect(wide.reach.text).toMatch(/^BenchPilot on a Workstation cannot reach the groove/);
    expect(wide.reach.text).toContain('near to far, where Shaper gives about');
    expect(wide.reach.text).not.toContain('side to side, where');
    // It would fit a BenchPilot on a bench, and can always be cut by hand: the design is not touched.
    expect(wide.reach.text).toContain('Mounted on a bench with no Workstation');
    expect(wide.reach.text).toContain('"Handheld" under Tools');
    expect(wide.reach.text).toContain('Nothing in the design is changed.');
    expect(groovePlan({ ...GROOVE, z1: 12.25 }, [18.9, 13], bench).reach.rating).toBe('check');
    // Too long both ways, even for a bench: both are said, and no bench is offered.
    const huge = pilotReach({ what: 'the groove', path: { x0: 0, x1: 20, y0: 0, y1: 18 } }, ws);
    expect(huge.rating).toBe('out');
    expect(huge.text).toContain('side to side, where');
    expect(huge.text).toContain('near to far, where');
    expect(huge.text).not.toContain('Mounted on a bench');
  });

  it('with limits measured, sets the cut against all four of them where the board lies: the example of the epic', () => {
    // With the edge of the board away from the person at zero, the line toward them is 295.91 mm away.
    const plan = groovePlan(GROOVE, BOARD, withLimits({ left: 0, right: 18, rear: 0, front: mm(280) }));
    expect(plan.span.y1 * 25.4).toBeCloseTo(295.91, 2);
    // Limits of 0 to 280 mm miss it by 15.91 mm, though 276.86 mm of travel is less than 280.
    expect(plan.reach.rating).toBe('out');
    expect(plan.reach.misses).toHaveLength(1);
    expect(plan.reach.misses![0].side).toBe('front');
    expect(plan.reach.misses![0].by * 25.4).toBeCloseTo(15.91, 2);
    expect(metric(plan.reach.text)).toContain('on the side toward you by 15.91 mm');
    // The cut is small enough to fit, so the move that brings it in is given: away from the person, by as much.
    expect(plan.reach.move![0]).toBe(0);
    expect(plan.reach.move![1] * 25.4).toBeCloseTo(-15.91, 2);
    // The board's corner is on the point the limits were measured from, so that move takes it past the point: Tools has no box for a place there, and that is said.
    expect(metric(plan.reach.text)).toContain('The cut is small enough to fit, with the board moved 15.91 mm away from you. That takes the board\'s corner past the point the limits were measured from, away from you, and Tools has no box for that');
    expect(plan.reach.text).toContain('measure the limits again from a point further away from you');
    expect(plan.reach.text).not.toContain('"Board, toward you"');
    expect(plan.reach.text).toContain('Or cut it by hand with the Origin');
    // The board an inch toward the person, under limits that would cover it: the move is given, and with it what to type under Tools for where the board then lies.
    const near = groovePlan(GROOVE, BOARD, withLimits({ left: 0, right: 18, rear: mm(18), front: mm(298) }, [0, 1]));
    expect(near.reach.rating).toBe('out');
    expect(near.reach.move![1] * 25.4).toBeCloseTo(-23.31, 2);
    expect(metric(near.reach.text)).toContain('with the board moved 23.31 mm away from you it lies inside them. Put it there, and under Tools set "Board, from the left" to 0 mm and "Board, toward you" to 2.09 mm.');
    // Limits of 18 to 298 mm cover it: the least room is 1.05 mm, on the side away from the person.
    const covered = groovePlan(GROOVE, BOARD, withLimits({ left: 0, right: 18, rear: mm(18), front: mm(298) }));
    expect(covered.reach.rating).toBe('fits');
    expect(RATING_WORDS[covered.reach.rating]).toBe('Fits measured limits');
    expect(covered.reach.tight!.side).toBe('rear');
    expect(covered.reach.tight!.by * 25.4).toBeCloseTo(1.05, 2);
    expect(metric(covered.reach.text)).toBe('With the board where Tools has it, the least room is on the side away from you: 1.05 mm.');
    // The reach is given from the board's corner, for the picture.
    expect(covered.reach.limits!.y0 * 25.4).toBeCloseTo(18, 6);
    expect(covered.reach.limits!.y1 * 25.4).toBeCloseTo(298, 6);
  });

  it('does not take limits that are not all typed, or that give the bit nowhere to go, for a measurement: the cut is checked against the range Shaper gives, and the limits are said to be unfinished', () => {
    // A cut 4″ by 3″ in the board, which limits of 0 to 18″ and 0 to 11″ would cover with room to spare.
    const small = { what: 'the pockets', path: { x0: 2, x1: 6, y0: 2, y1: 5 } };
    // The four boxes as the tick leaves them, and two of them typed: the far limits of 18″ and 11″, with the near ones left empty.
    for (const limits of [NO_LIMITS, { ...NO_LIMITS, right: 18, front: 11 }]) {
      const plan = groovePlan(GROOVE, BOARD, withLimits(limits));
      expect(plan.reach.rating).toBe('check');
      expect(plan.reach.limits).toBeNull();
      expect(plan.reach.text).toMatch(/^Not all four limits of this BenchPilot are typed under Tools yet, so none of them is used: an empty box is not a limit of 0\./);
      expect(plan.reach.text).toContain('Shaper gives about');
      // An empty box is not taken for a limit of 0: the small cut is not said to fit limits nobody finished typing.
      expect(pilotReach(small, withLimits(limits)).rating).toBe('check');
    }
    // With the two zeros typed they are four limits, and the same cut fits them.
    const typed = { left: 0, right: 18, rear: 0, front: 11 };
    expect(pilotReach(small, withLimits(typed)).rating).toBe('fits');
    // A slip, right typed smaller than left, is said to be one.
    const slip = groovePlan(GROOVE, BOARD, withLimits({ left: 5, right: 2, rear: 0, front: 11 }));
    expect(slip.reach.rating).toBe('check');
    expect(slip.reach.limits).toBeNull();
    expect(slip.reach.text).toMatch(/^The limits typed under Tools for this BenchPilot give the bit nowhere to go, so they are not used/);
    expect(slip.reach.text).toContain('Shaper gives about');
    // Four good limits and no place typed for the board: the cut is small enough to lie inside them, and that is all that can be said. It is to be checked, not said to fit.
    for (const board of [[null, null], [null, 0], [0, null]] as PilotPlace['board'][]) {
      const unplaced = pilotReach(small, withLimits(typed, board));
      expect(unplaced.rating).toBe('check');
      expect(unplaced.limits).toBeNull();
      expect(unplaced.text).toMatch(/^The limits of this BenchPilot are measured, and Tools does not say where the board lies from the point they were measured from/);
      expect(unplaced.text).toContain('with 14 inch to spare side to side and 8 inch near to far');
      expect(unplaced.text).toContain('0 for a corner on the point itself');
    }
    // A cut longer than the measured travel is out of reach wherever the board is put, placed or not.
    const long = pilotReach({ what: 'the groove', path: { x0: 0, x1: 19, y0: 0, y1: 5 } }, withLimits(typed, [null, null]));
    expect(long.rating).toBe('out');
    expect(long.text).toContain('the cut is 1 inch longer side to side than the reach measured on it, so no place for the board brings it in');
    // The step that fixes the board down does not send it to "where Tools has it" either: without a measurement that place means nothing.
    const all = run(horse(), names, originFor(measured(NO_LIMITS, [3, 2]))), made = all.filter((s) => s.finish === 'groove');
    expect(all.find((s) => s.title === 'Attach the board to the Workstation')!.actions![0]).toMatch(/^Before the board is fixed down, put it so that the cut lies under the middle of BenchPilot's travel\./);
    expect(made[0].summary).toContain('BenchPilot\'s reach: Check on tool. Not all four limits of this BenchPilot are typed under Tools yet');
    expect(made[0].warning).toBeUndefined();
    // Nor with four good limits and the board not placed: "where Tools has it" is nowhere yet.
    const loose = run(horse(), names, originFor(measured(typed, [null, null]))).filter((s) => s.title === 'Attach the board to the Workstation');
    expect(loose).toHaveLength(1);
    expect(loose[0].actions![0]).toMatch(/^Before the board is fixed down, put it so that the cut lies under the middle of BenchPilot's travel\./);
  });

  it('gives a place for the board that fits when it is typed back as it is written, in inches and in millimetres', () => {
    /** The place a sentence gives for the board's corner, read back as it would be typed under Tools: in inches, or in the millimetres an Origin read in them shows. */
    const typedBack = (text: string, inMm: boolean): [number, number] | null => {
      const m = (inMm ? metric(text) : text).match(/set "Board, from the left" to ([\d.]+) (?:inch|mm) and "Board, toward you" to ([\d.]+) (?:inch|mm)/);
      return m ? [Number(m[1]) / (inMm ? 25.4 : 1), Number(m[2]) / (inMm ? 25.4 : 1)] : null;
    };
    // The groove's line is 10.9″ near to far. Limits a hair apart, each leaving a different sliver of room, and the board put where the cut is out of them.
    let tried = 0;
    for (let i = 0; i < 60; i++) {
      const limits = { left: 0.1 + i * 0.00037, right: 18.2 + i * 0.00011, rear: 0.3 + i * 0.00013, front: 11.95 + i * 0.00029 };
      for (const board of [[0, 1], [0.9, 0], [0.7, 0.8], [0, 0.4 + i * 0.00041]] as [number, number][]) {
        const reach = groovePlan(GROOVE, BOARD, withLimits(limits, board)).reach;
        if (reach.rating !== 'out') continue;
        for (const inMm of [false, true]) {
          const to = typedBack(reach.text, inMm);
          expect(to, reach.text).not.toBeNull();
          // Typed as written, the place brings the cut inside the limits: never "out of reach" again by a hair of rounding.
          expect(groovePlan(GROOVE, BOARD, withLimits(limits, to!)).reach.rating, `${JSON.stringify(limits)} ${JSON.stringify(board)} ${inMm ? 'mm' : 'inch'} ${JSON.stringify(to)}`).toBe('fits');
          tried++;
        }
      }
    }
    expect(tried).toBeGreaterThan(200);
    // Three ten-thousandths of an inch of room, from 0.25″ to 0.2503″. The nearest place, 0.2503″, would be written 6.36 mm, which is past it:
    // the place given is one that is inside as it reads both ways, 0.2501 inch and 6.35 mm.
    const tight = { left: 0, right: 18, rear: 1, front: 11.9003 };
    const snug = groovePlan(GROOVE, BOARD, withLimits(tight, [0, 2])).reach;
    expect(snug.rating).toBe('out');
    expect(snug.text).toContain('under Tools set "Board, from the left" to 0 inch and "Board, toward you" to 0.2501 inch.');
    expect(metric(snug.text)).toContain('under Tools set "Board, from the left" to 0 mm and "Board, toward you" to 6.35 mm.');
    for (const inMm of [false, true]) expect(groovePlan(GROOVE, BOARD, withLimits(tight, typedBack(snug.text, inMm)!)).reach.rating).toBe('fits');
    // Room that falls between two figures that can be written has no place to give, and none is made up: the cut is the hand's.
    const none = groovePlan(GROOVE, BOARD, withLimits({ left: 0, right: 18, rear: 1.00003, front: 11.90007 }, [0, 2])).reach;
    expect(none.rating).toBe('out');
    expect(none.move).toBeUndefined();
    expect(none.text).toContain('The cut is small enough to fit, with so little to spare that no place for the board that can be typed under Tools brings it in: cut it by hand with the Origin');
    expect(none.text).not.toContain('"Board, toward you"');
  });

  it('counts the first cut that widens a pocket into the reach, and says how far a wall can be cut wider', () => {
    // A pocket 1″ square, 1″ in from the corner of the board, cut with a 1/8″ bit: the middle of the bit goes no nearer the corner than 1.0625″.
    const square = ['M1 1L2 1L2 2L1 2Z'];
    /** The pocket's plan under limits whose left one is `left`, in a shop whose fit step is `fitStep`, on an Origin read in inches or in millimetres. */
    const planFor = (left: number, fitStep = BEST_SHAPER.fitStep, inMm = false) => {
      const shop = measured({ left, right: 18, rear: 0, front: 11 });
      return pocketPlan(square, [18, 12], false, 0.125, { ...shop.shaper, fitStep, ...(inMm ? { metric: true } : {}) });
    };
    // The pocket itself is exactly inside a left limit of 1.0625″. The first fit run, at −0.001 inch, is not: it is out of reach by that thousandth, and it is said before the board is fixed.
    const edge = planFor(1.0625);
    expect(edge.span.x0).toBeCloseTo(1.0625, 9);
    expect(edge.reach.rating).toBe('out');
    expect(edge.reach.misses).toEqual([{ side: 'left', by: expect.closeTo(0.001, 9) }]);
    expect(edge.reach.text).toContain('The first cut that widens a pocket is counted in: it takes the bit 0.001 inch further out than the pockets themselves.');
    // The place it gives for the board is one that fits when it is typed.
    expect(edge.reach.text).toContain('set "Board, from the left" to 0.001 inch and "Board, toward you" to 0 inch');
    expect(pocketPlan(square, [18, 12], false, 0.125, measured({ left: 1.0625, right: 18, rear: 0, front: 11 }, [0.001, 0]).shaper).reach.rating).toBe('fits');
    // On an Origin read in millimetres a thousandth of an inch is entered as 0.03 mm, which is more: that is the cut counted in.
    expect(planFor(1.0625 - 0.001).reach.rating).toBe('fits');
    expect(planFor(1.0625 - 0.001, BEST_SHAPER.fitStep, true).reach.rating).toBe('out');
    expect(metric(planFor(1.0625, BEST_SHAPER.fitStep, true).reach.text)).toContain('it takes the bit 0.03 mm further out than the pockets themselves');
    // With room for it, the cut fits, and the room for cutting wider is said to the thousandth below: 0.0125″ to the limit is an offset of −0.012 inch, not −0.013.
    const room = planFor(1.05);
    expect(room.reach.rating).toBe('fits');
    expect(room.reach.tight).toEqual({ side: 'left', by: expect.closeTo(0.0115, 9) });
    expect(room.reach.widen).toBe(0.012);
    expect(room.reach.text).toBe('With the board where Tools has it, the least room is on your left: 0.0115 inch. That is what is left once a pocket has been cut wider by the first fit run: in all, a wall can be cut wider by an offset as far as −0.012 inch before the bit meets that limit.');
    // To the thousandth below, not the nearest: 0.012996″ to the limit is still −0.012 inch, though 0.33 mm, as −0.013 inch is written in millimetres, would be inside it.
    expect(planFor(1.049504).reach.widen).toBe(0.012);
    // A coarser fit step is counted in as it is set: 0.005″ under the same limit leaves 0.0075″.
    expect(planFor(1.05, 0.005).reach.tight!.by).toBeCloseTo(0.0075, 9);
    expect(planFor(1.05, 0.005).reach.widen).toBe(0.012);
    // The trial cut in scrap is widened the same way, so its reach has the same cut counted in: the fit step further out all round, as an Origin read in millimetres enters it.
    const scrap = testPockets(inlayAsBuilt(finishOf(horse()).inlay, horse().built?.inlay), [18.9, 12.4], BEST_SHAPER.detailBit)!;
    const bare = freeReach('the pockets of the trial cut', scrap.shapes.map((s) => s.d), -BEST_SHAPER.detailBit / 2, ws).size;
    const trial = inlayPilot(inlayAsBuilt(finishOf(horse()).inlay, horse().built?.inlay), [18.9, 12.4], originFor(PILOT_SHOP))!.test!.size;
    expect(fitOut(BEST_SHAPER.fitStep, true) * 25.4).toBeCloseTo(0.03, 9);
    expect(fitOut(BEST_SHAPER.fitStep)).toBe(0.001);
    // To half a thousandth: the outline is offset as a polygon, which is not exact to the last ten-thousandth.
    expect(trial[0] - bare[0]).toBeCloseTo(2 * fitOut(BEST_SHAPER.fitStep, true), 3);
    expect(trial[1] - bare[1]).toBeCloseTo(2 * fitOut(BEST_SHAPER.fitStep, true), 3);
    // A groove is not cut wider afterward, and nothing of the kind is said of it.
    const groove = groovePlan(GROOVE, BOARD, withLimits({ left: 0, right: 18, rear: mm(18), front: mm(298) }));
    expect(groove.reach.widen).toBeUndefined();
    expect(groove.reach.text).not.toContain('cut wider');
  });

  it('checks side to side as well, and follows a board that is put somewhere else', () => {
    const limits = { left: 0, right: 18, rear: mm(18), front: mm(298) };
    // The board half an inch too far to the right: the line's right end is 0.4″ past the reach.
    const shifted = groovePlan(GROOVE, BOARD, withLimits(limits, [0.5, 0]));
    expect(shifted.reach.rating).toBe('out');
    expect(shifted.reach.misses!.map((m) => m.side)).toEqual(['right']);
    expect(shifted.reach.misses![0].by).toBeCloseTo(0.4, 9);
    expect(shifted.reach.move![0]).toBeCloseTo(-0.4, 9);
    expect(shifted.reach.move![1]).toBe(0);
    expect(shifted.reach.text).toContain('to your left');
    expect(shifted.reach.text).toContain('under Tools set "Board, from the left" to 0.1 inch and "Board, toward you" to 0 inch');
    // Moved toward the person by an inch as well, it passes two sides, and both are named.
    const both = groovePlan(GROOVE, BOARD, withLimits(limits, [0.5, 1]));
    expect(both.reach.misses!.map((m) => m.side)).toEqual(['right', 'front']);
    expect(both.reach.text).toMatch(/on your right by .* and on the side toward you by /);
    // A reach narrower than the cut: no place for the board brings it in, and none is offered.
    const narrow = groovePlan(GROOVE, BOARD, withLimits({ left: 0, right: 16, rear: mm(18), front: mm(298) }));
    expect(narrow.reach.rating).toBe('out');
    expect(narrow.reach.move).toBeUndefined();
    expect(narrow.reach.text).toContain('longer side to side than the reach, so no place for the board brings it in');
  });

  it('lays a board out as it lies in front of the person: as drawn, turned end for end, or bottom face up', () => {
    // A pocket 2″ by 1″ whose corner is 10″ from end A and 1″ from edge A, cut with a 1/8″ bit kept inside its line.
    const pocket = 'M10 1L12 1L12 2L10 2Z';
    const drawn = pocketPlan([pocket], [18, 12], false, 0.125, ws);
    expect([drawn.near, drawn.left, drawn.face]).toEqual(['B', 'A', 'top']);
    expect([drawn.span.x0, drawn.span.x1, drawn.span.y0, drawn.span.y1].map((v) => Math.round(v * 1e4) / 1e4)).toEqual([10.0625, 11.9375, 1.0625, 1.9375]);
    // Turned end for end, end B is on the left and edge B away from the person: everything is measured from the opposite corner.
    const turned = pocketPlan([pocket], [18, 12], true, 0.125, ws);
    expect([turned.near, turned.left]).toEqual(['A', 'B']);
    expect([turned.span.x0, turned.span.x1, turned.span.y0, turned.span.y1].map((v) => Math.round(v * 1e4) / 1e4)).toEqual([6.0625, 7.9375, 10.0625, 10.9375]);
    // The travel is the same either way, and so is what is cut.
    expect(turned.reach.size.map((v) => Math.round(v * 1e4) / 1e4)).toEqual([1.875, 0.875]);
    expect(turned.cuts).toHaveLength(1);
    // A groove in the bottom face: the board is turned over on its length, so edge A is toward the person and end A stays on the left.
    const under = groovePlan({ ...GROOVE, z0: 0.5, bottom: true }, BOARD, ws);
    expect([under.near, under.left, under.face]).toEqual(['A', 'A', 'bottom']);
    expect(under.span.y0).toBeCloseTo(12.4 - 11.65, 9);
    expect(under.span.y1).toBeCloseTo(12.4 - 0.5, 9);
    const over = groovePlan({ ...GROOVE, z0: 0.5 }, BOARD, ws);
    expect([over.span.y0, over.span.y1]).toEqual([0.5, 11.65]);
    // The groove's two edges are drawn as well as its line, and a corner radius is followed.
    expect(over.cuts).toHaveLength(2);
    expect(groovePlan({ ...GROOVE, rc: 1 }, BOARD, ws).paths[0]).toContain('C');
  });

  it('measures work that is put where it suits against the size of the reach alone', () => {
    const outline = ['M0 0L5 0L5 4L0 4Z'];
    // A piece cut outside its line with a 1/8″ bit and a 0.02″ roughing offset: the bit's middle goes 0.0825″ outside it.
    const none = freeReach('the pieces', outline, 0.0825, ws);
    expect(none.rating).toBe('check');
    expect(none.size.map((v) => Math.round(v * 1e4) / 1e4)).toEqual([5.165, 4.165]);
    expect(none.text).not.toContain('if the board lies');
    // With limits measured it fits wherever the board is put, because it is not the board.
    const fits = freeReach('the pieces', outline, 0.0825, withLimits({ left: 2, right: 12, rear: 1, front: 9 }, [30, 30]));
    expect(fits.rating).toBe('fits');
    expect(fits.text).toMatch(/^There is 4\.835 inch to spare side to side and 3\.835 inch near to far/);
    const tooBig = freeReach('the pieces', outline, 0.0825, withLimits({ left: 2, right: 6, rear: 1, front: 9 }));
    expect(tooBig.rating).toBe('out');
    expect(tooBig.text).toContain('1.165 inch too far side to side');
    // A pocket keeps the bit inside its line.
    expect(freeReach('the pockets of the trial cut', outline, -0.0625, ws).size.map((v) => Math.round(v * 1e4) / 1e4)).toEqual([4.875, 3.875]);
  });

  it('tries work that is put where it suits a quarter turn round as well, and leaves a fit that needs the turn to be checked on the tool', () => {
    // A blank 4″ by 9 1/2″ under limits 10″ side to side and 8″ near to far: as its file lays it out it is too long near to far, and turned it is not.
    const tall = ['M0 0L4 0L4 9.5L0 9.5Z'];
    const limits = withLimits({ left: 2, right: 12, rear: 1, front: 9 });
    const turned = freeReach('the pieces', tall, 0.0825, limits);
    expect(turned.rating).toBe('check');
    expect(turned.turn).toBe(true);
    expect(turned.text).toMatch(/^As its file lays it out, the pieces cannot be reached/);
    expect(turned.text).toContain('Laid a quarter turn round it is inside them, with 0.335 inch to spare side to side and 3.835 inch near to far');
    expect(turned.text).toContain('turn the wood a quarter turn on the bench, and place the file turned the same way');
    // How a file is turned as it is placed was not read in Shaper\'s guides, and that is said, not made up.
    expect(turned.text).toContain('Shaper\'s guides were not read for how a file is turned as it is placed');
    // The same with nothing measured, against the 18″ by 11″ Shaper gives on a Workstation: 12″ near to far is too far, and 12″ side to side is not.
    const unmeasured = freeReach('the pieces', ['M0 0L4 0L4 12L0 12Z'], 0.0825, ws);
    expect(unmeasured.rating).toBe('check');
    expect(unmeasured.turn).toBe(true);
    expect(unmeasured.text).toContain('Laid a quarter turn round it is within that');
    // Work that fits as its file lays it out is not turned, and work too big both ways round is out of reach.
    expect(freeReach('the pieces', ['M0 0L5 0L5 4L0 4Z'], 0.0825, limits).turn).toBeUndefined();
    expect(freeReach('the pieces', ['M0 0L12 0L12 12L0 12Z'], 0.0825, ws).rating).toBe('out');
    // The board itself is never turned to make a cut fit: it lies as its grid and its file have it.
    expect(pilotReach({ what: 'the groove', path: { x0: 0, x1: 4, y0: 0, y1: 12 } }, ws).rating).toBe('out');
  });

  it('says what holds the board up on a Workstation, which is a different thing from how far the bit goes', () => {
    const upgrade: ShaperSetup = { ...ws, pilot: { ...ws.pilot, shelf: 'upgrade' } };
    // The Shelf Upgrade Kit's shelf is 410 mm by 280 mm: the horse board hangs past it both ways.
    expect(UPGRADE_SHELF.map((v) => Math.round(v * 25.4))).toEqual([410, 280]);
    const s = pilotSupport(BOARD, upgrade)!;
    expect(s.over[0] * 25.4).toBeCloseTo(480.06 - 410, 2);
    expect(s.over[1] * 25.4).toBeCloseTo(314.96 - 280, 2);
    expect(s.text).toContain('prop up what hangs past the Shelf');
    // How far it hangs past is measured with a rule, so it is written for one: 70.06 mm is said as 70 mm, and 2.7583″ as 2 3/4″.
    expect(metric(s.text!)).toContain('by about 70 mm side to side and about 35 mm near to far');
    expect(showStep(s.text!, 'groove', writeWith(DEFAULT_TOOLS, unitsOf(defaultDesign())))).toContain('by about 2 3/4″ side to side and about 1 3/8″ near to far');
    // A board a hair bigger than the shelf needs no propping, and nothing is said.
    expect(pilotSupport([UPGRADE_SHELF[0] + 0.01, 11], upgrade)!.text).toBeUndefined();
    // A board that lies wholly on it has nothing said.
    expect(pilotSupport([16, 11], upgrade)).toEqual({ shelf: UPGRADE_SHELF, over: [0, 0] });
    // Shaper gives no size for the Workstation's own shelf: it is said, and no size is made up.
    expect(pilotSupport(BOARD, ws)!.shelf).toBeNull();
    expect(pilotSupport(BOARD, ws)!.text).toContain('Shaper gives no size');
    // On a bench the bench is under all of it.
    expect(pilotSupport(BOARD, bench)).toBeUndefined();
    // Changing the shelf changes the support and not the reach: a board can hang past the shelf and its cut still fit.
    expect(groovePlan(GROOVE, BOARD, upgrade).reach).toEqual(groovePlan(GROOVE, BOARD, ws).reach);
    expect(groovePlan(GROOVE, BOARD, upgrade).support).not.toEqual(groovePlan(GROOVE, BOARD, ws).support);
  });
});

describe('the horse board cut with BenchPilot', () => {
  const design = horse();
  const origin = originFor(PILOT_SHOP);
  const stages = run(design, names, origin);
  const write = writeWith(PILOT_SHOP, unitsOf(design));
  /** A stage's words as the Origin, read in millimetres, has them. */
  const said = (s: Stage) => [s.summary, ...(s.actions ?? [])].map((t) => showStep(t, s.job, write, s.exact)).join('\n');
  const inlayStages = stages.filter((s) => s.finish === 'inlay'), grooveStages = stages.filter((s) => s.finish === 'groove');
  const at = stages.find((s) => s.finish === 'inlay')!;
  const size: [number, number] = [at.size[0], at.size[2]];
  const inlay = inlayAsBuilt(finishOf(design).inlay, design.built?.inlay);
  /** Every outline in a file, as it is written there. */
  const outlines = (svg: string) => [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);

  it('is the board that was measured, with its pocket where the files cut by hand have it', () => {
    expect(size.map((v) => Math.round(v * 2540) / 100)).toEqual([480.06, 314.96]);
    const plan = inlayPilot(inlay, size, origin)!;
    // Turned end for end: end B on the left, and edge B away from the person, at the Workstation's tape.
    expect([plan.pockets.left, plan.pockets.near, plan.pockets.face, plan.pockets.mount]).toEqual(['B', 'A', 'top', 'workstation']);
    // The pocket starts 44.45 mm from end B, and 150.49 mm from edge A, which is toward the person.
    // One pocket, the horse, and the bit's middle runs inside its wall.
    expect(plan.pockets.cuts).toHaveLength(1);
    expect(plan.pockets.paths).toHaveLength(1);
    const walls = plan.pockets.span, r = BEST_SHAPER.detailBit / 2;
    expect((walls.x0 - r) * 25.4).toBeCloseTo(44.45, 1);
    expect((size[1] - (walls.y1 + r)) * 25.4).toBeCloseTo(150.49, 1);
    // Nothing is measured, so the pockets, the trial cut and the pieces are each to be checked on the tool.
    expect(plan.pockets.reach.rating).toBe('check');
    expect(plan.test!.rating).toBe('check');
    expect(plan.pieces.map((p) => [p.wood, p.reach.rating])).toEqual([['yellowheart', 'check']]);
  });

  it('gives BenchPilot files of its own, with the outlines of the files cut by hand, and leaves those as they were to the byte', () => {
    const files = shaperFiles(inlay, size, origin, names, 'horse');
    expect(files.map((f) => f.name)).toEqual(['horse - pockets for BenchPilot.svg', 'horse - test pockets for BenchPilot.svg', 'horse - Yellowheart pieces for BenchPilot.svg', 'horse - inlay pieces.csv']);
    const [pockets, test, pieces, list] = files.map((f) => f.text.replace(/\r\n/g, '\n'));
    // The same outlines, to the character, as the files the horse's pieces were cut from.
    expect(outlines(pockets)).toEqual(outlines(kept('horse - pockets.svg')));
    expect(outlines(test)).toEqual(outlines(kept('horse - test pockets.svg')));
    expect(outlines(pieces)).toEqual(outlines(kept('horse - Yellowheart pieces.svg')));
    expect(list).toBe(kept('horse - inlay pieces.csv'));
    // A pocket is marked as one to be emptied, grey with no line, and carries its depth: 5.784 mm.
    // The trial's is half as deep: 2.892 mm.
    for (const [svg, deep] of [[pockets, '5.784'], [test, '2.892']]) {
      expect(svg).toContain(`fill="#808080" stroke="none" shaper:cutDepth="${deep}mm"`);
      expect(svg).not.toContain('fill="#ffffff"');
      // The blue outline is still a guide, which the Origin does not cut.
      expect(svg).toMatch(/fill="none" stroke="#0000ff"[^>]* data-role="guide"/);
    }
    // The pieces are outside cuts with no depth of their own: each of the two runs has its depth set on the screen.
    expect(pieces).toContain('fill="#000000" stroke="#000000"');
    expect(pieces).not.toContain('shaper:cutDepth');
    expect(kept('horse - Yellowheart pieces.svg')).toContain('shaper:cutDepth="7.054mm"');
    // Switched back to the hand, with the BenchPilot still in the shop, the files are the ones kept, byte for byte.
    const byHand = shaperFiles(inlay, size, originFor(withPilotJob(PILOT_SHOP, 'inlay', false)), names, 'horse');
    expect(byHand.map((f) => f.name)).toEqual(['horse - pockets.svg', 'horse - test pockets.svg', 'horse - Yellowheart pieces.svg', 'horse - inlay pieces.csv']);
    for (const f of byHand) expect(f.text.replace(/\r\n/g, '\n'), f.name).toBe(kept(f.name));
    expect(pilotName('horse - pockets.svg')).toBe('horse - pockets for BenchPilot.svg');
  });

  it('exports the juice groove\'s file with the inlay\'s: every file a step names is in the one set', () => {
    const inlayFiles = shaperFiles(inlay, size, origin, names, 'horse');
    const groove = grooveFileFor(stages, finishOf(design).groove.align, origin, 'horse');
    // The groove is cut in the board as it is attached for the inlay, which the horse has turned end for end: its file is drawn that way round.
    expect(grooveStages[0].lies).toBe('turned');
    expect(groove).toEqual({ name: 'horse - juice groove.svg', text: grooveSvg(grooveStages[0].groovePath!, size, true), type: 'image/svg+xml' });
    // Turned, a groove nearer one end and one edge is drawn half a turn round: what was 1″ from end A and 1/2″ from edge A is that far from the right and the bottom of the file.
    const lop: GroovePath = { x0: 1, x1: 16, z0: 0.5, z1: 11, rc: 0, width: 0.5, depth: 0.25 };
    const line = (svg: string) => /<path d="([^"]+)"[^>]*id="juice-groove"/.exec(svg)![1];
    expect(line(grooveSvg(lop, [18, 12]))).toBe('M25.4 12.7L406.4 12.7L406.4 279.4L25.4 279.4Z');
    expect(line(grooveSvg(lop, [18, 12], true))).toBe('M431.8 292.1L50.8 292.1L50.8 25.4L431.8 25.4Z');
    expect(groovePlan(lop, [18, 12], origin, true)).toMatchObject({ face: 'top', near: 'A', left: 'B' });
    // The file that is saved is drawn as the step that cuts the groove has the board lying: turned for the horse, and as drawn without that.
    const lopped = stages.map((s): Stage => (s.finish === 'groove' && s.groovePath ? { ...s, groovePath: lop, size: [18, s.size[1], 12] } : s));
    expect(line(grooveFileFor(lopped, true, origin, 'horse')!.text)).toBe('M431.8 292.1L50.8 292.1L50.8 25.4L431.8 25.4Z');
    expect(line(grooveFileFor(lopped.map((s): Stage => ({ ...s, lies: undefined })), true, origin, 'horse')!.text)).toBe('M25.4 12.7L406.4 12.7L406.4 279.4L25.4 279.4Z');
    expect(groovePlan(lop, [18, 12], origin)).toMatchObject({ face: 'top', near: 'B', left: 'A' });
    const all = filesForOrigin(inlayFiles, groove);
    expect(all.map((f) => f.name)).toEqual(['horse - pockets for BenchPilot.svg', 'horse - test pockets for BenchPilot.svg', 'horse - Yellowheart pieces for BenchPilot.svg', 'horse - inlay pieces.csv', 'horse - juice groove.svg']);
    // Every drawing a step tells the person to choose, or offers for a trial, is one of them, and there is no other.
    const asked = new Set([...stages.map(said).join('\n').matchAll(/"(horse - [^"]+\.svg)"/g)].map((m) => m[1]));
    expect([...asked].sort()).toEqual(all.map((f) => f.name).filter((n) => n.endsWith('.svg')).sort());
    const parts = 'the pockets, the same pockets alone for a trial cut in scrap, the pieces of each wood, and a list of the pieces';
    expect(filesForOriginNote(inlayFiles, groove)).toBe(`5 files. The inlay's 4: ${parts}. And the juice groove, as the line the middle of the bit follows. The inlay's are made for BenchPilot, and named so.`);
    // By hand, a groove lined up with the pattern is cut from the same file, and it is exported with the files cut by hand.
    const hand = originFor(withPilot(PILOT_SHOP, false));
    /** The horse board with its groove lined up with the pattern, or not. */
    const lined = (align: boolean): Design => ({ ...design, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, align } } });
    expect(grooveFileFor(run(lined(true), names, hand), true, hand, 'horse')).toEqual(groove);
    expect(filesForOriginNote(shaperFiles(inlay, size, hand, names, 'horse'), groove)).toBe(`5 files. The inlay's 4: ${parts}. And the juice groove, as the line the middle of the bit follows.`);
    // Not lined up, the Origin cuts it by hand inside a rectangle drawn on the tool: its steps name no file, and none is exported.
    const loose = run(lined(false), names, hand);
    expect(loose.map(said).join('\n')).not.toContain('juice groove.svg');
    expect(grooveFileFor(loose, false, hand, 'horse')).toBeUndefined();
    // BenchPilot follows a line whether the groove is lined up or not, so there is a file either way.
    expect(grooveFileFor(run(lined(false), names, origin), false, origin, 'horse')!.name).toBe('horse - juice groove.svg');
    // A groove that is the router table's is cut against a template: no file of the Origin's.
    const table = originFor(withGrooveBy(PILOT_SHOP, false));
    expect(grooveFileFor(run(design, names, table), true, table, 'horse')).toBeUndefined();
    expect(filesForOriginNote(inlayFiles, undefined)).toBe(`The inlay's 4 files: ${parts}. The inlay's are made for BenchPilot, and named so.`);
    // A board with no inlay whose groove is cut from a file still has that file to export.
    expect(filesForOrigin([], groove)).toEqual([groove]);
    expect(filesForOriginNote([], groove)).toBe('1 file: the juice groove, as the line the middle of the bit follows.');
    expect(filesForOrigin([], undefined)).toEqual([]);
    expect(filesForOriginNote([], undefined)).toBe('');
  });

  it('draws a groove that is not the same at both ends the way round the board lies when it is cut: the file, the step that places it and BenchPilot\'s plan are one line', () => {
    // No board's own groove differs from end to end: however its margin is set, it is the same all round, and the brick board's is 3/8″ in from every edge.
    // So a line that does differ is put in its place: its outer edge 3/8″ from end A and 1 5/8″ from end B, which turned end for end is another line.
    const brick = PRESETS.find((p) => p.key === 'brick')!.make(), f = finishOf(brick);
    /** That board with its groove in a face, and with the horse inlaid as drawn or turned end for end, or with no inlay. */
    const board = (side: 'top' | 'bottom', turned?: boolean): Design => ({
      ...brick, name: 'Brick',
      finish: { ...f, groove: { ...f.groove, on: true, inset: 1, width: 0.5, depth: 0.25, cornerRadius: 0, align: true, side }, inlay: turned === undefined ? { ...f.inlay, on: false } : { ...inlay, on: true, turned } },
    });
    /** Every point of a line of path data. */
    const points = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    /** The groove's line as path data in a file. */
    const line = (svg: string) => /<path d="([^"]+)"[^>]*id="juice-groove"/.exec(svg)![1];
    /** Where a file has the groove's line on a board `size`: how far it is from the file's left, its right and its bottom, in inches. */
    const inFile = (svg: string, [X, Z]: [number, number]) => {
      const pts = points(line(svg));
      return [Math.min(...pts.map((p) => p[0])) / 25.4, X - Math.max(...pts.map((p) => p[0])) / 25.4, Z - Math.max(...pts.map((p) => p[1])) / 25.4].map((v) => Math.round(v * 1e4) / 1e4);
    };
    /** Where the step that places the file says its line should be: how far in from the end on the left, and from the edge toward the person. */
    const placed = (cut: Stage) => {
      const m = /the groove's line should be ≈([\d.]+) inch in from end ([AB]) and ≈([\d.]+) inch in from edge ([AB])/.exec(cut.actions!.join(' '))!;
      return { left: m[2], x: Number(m[1]), near: m[4], y: Number(m[3]) };
    };
    /**
     * A board's groove as its steps and its exported file have it, in a shop, with the line that differs from end to end in the place of its own (`own`):
     * the groove's steps written again for that line, in the board as it lies, whether it was attached for an inlay or by a step of the groove's.
     */
    const seen = (d: Design, setup = origin) => {
      const made = run(d, names, setup), first = made.findIndex((s) => s.finish === 'groove'), was = made.findIndex((s) => s.finish === 'groove' && !!s.groovePath);
      const own = made[was].groovePath!, lies = made[was].lies;
      const again = stagesOfGroove(made[first - 1], { ...made[was], groovePath: { ...own, x0: 0.625, x1: 14.375, z0: 1.25, z1: 11.75 } }, setup, 'Brick - juice groove.svg',
        lies ? (lies === 'turned' ? { near: 'A', left: 'B' } : { near: 'B', left: 'A' }) : undefined);
      // The steps written again are the board's own, one for one, but for the line.
      expect(again.map((s) => s.title)).toEqual(made.slice(first, first + again.length).map((s) => s.title));
      const all = [...made.slice(0, first), ...again, ...made.slice(first + again.length)], at = was, cut = all[at];
      const board: [number, number] = [cut.size[0], cut.size[2]];
      const file = grooveFileFor(all, true, setup, 'Brick')!.text;
      return { all, at, cut, own, board, file, where: inFile(file, board), says: placed(cut), plan: groovePlan(cut.groovePath!, board, setup, cut.lies === 'turned') };
    };
    const alone = seen(board('top')), drawn = seen(board('top', false)), turned = seen(board('top', true));
    expect(alone.board).toEqual([16.25, 13]);
    // A line that is not the same all round is said side by side, where the board's own is said once, for all four sides.
    expect(alone.cut.summary).toContain('Its outer edge is 3/8″ and 1 5/8″ in from the two ends and 1″ in from the two long sides.');
    expect(alone.own).toMatchObject({ x0: 0.625, x1: 15.625, z0: 0.625, z1: 12.375 });
    expect(alone.cut.groovePath).toMatchObject({ x0: 0.625, x1: 14.375, z0: 1.25, z1: 11.75 });
    // Fixed down for itself, or for an inlay cut as the board is drawn, end A is on the left: the line is 5/8″ from the file's left and 1 7/8″ from its right.
    for (const s of [alone, drawn]) {
      expect(s.where).toEqual([0.625, 1.875, 1.25]);
      expect(s.says).toEqual({ left: 'A', x: 0.625, near: 'B', y: 1.25 });
      expect(s.plan).toMatchObject({ near: 'B', left: 'A' });
    }
    expect(alone.cut.lies).toBeUndefined();
    expect(drawn.cut.lies).toBe('drawn');
    // Fixed down turned end for end for the inlay, end B is on the left, and so it is in the file: 1 7/8″ from its left and 5/8″ from its right.
    expect(turned.cut.lies).toBe('turned');
    expect(turned.where).toEqual([1.875, 0.625, 1.25]);
    expect(turned.says).toEqual({ left: 'B', x: 1.875, near: 'A', y: 1.25 });
    expect(turned.plan).toMatchObject({ near: 'A', left: 'B' });
    expect(turned.cut.summary).toContain('turned end for end as the board lies');
    // The step that fixes the board down, just before, puts that end on the left and that edge toward the person.
    const fixed = turned.all[turned.at - 1];
    expect(fixed.title).toBe('Attach the board to the Workstation');
    expect(fixed.lies).toBe('turned');
    expect(said(fixed)).toMatch(/edge A toward you and end B on your left/);
    // Cut by hand on a bench it is the same file, drawn the same way round.
    const hand = originFor(withPilot(withGrooveBy(DEFAULT_TOOLS, true), false));
    expect(seen(board('top', true), hand).file).toBe(turned.file);
    expect(seen(board('top', true), hand).says).toEqual(turned.says);
    expect(seen(board('top'), hand).file).toBe(alone.file);
    // The file's line is the line of BenchPilot's plan, which its picture draws, point for point: one line, in millimetres in the file.
    for (const s of [alone, drawn, turned]) {
      const planned = points(s.plan.paths[0]).map((p) => p.map((v) => Math.round(v * 25.4 * 1e3) / 1e3));
      expect(points(line(s.file)).map((p) => p.map((v) => Math.round(v * 1e3) / 1e3))).toEqual(planned);
    }
    // In the bottom face the board is turned over on its length, not turned end for end: end A is still on the left, and edge A is toward the person.
    const under = seen(board('bottom'));
    expect(under.where).toEqual([0.625, 1.875, 1.25]);
    expect(under.says).toEqual({ left: 'A', x: 0.625, near: 'A', y: 1.25 });
    expect(under.plan).toMatchObject({ face: 'bottom', near: 'A', left: 'A' });
    // A groove nearer one long side than the other shows it: 1 3/4″ from edge A in the board, it is that far from the bottom of the bottom face's file,
    // and the step that places the file says so. In the top's file, where edge B is at the bottom, the same line is 1 1/4″ up.
    const lop = { ...under.cut.groovePath!, z0: 1.75 }, top = { ...lop, bottom: undefined };
    const [, cutUnder] = stagesOfGroove(under.all[under.at - 2], { ...under.cut, groovePath: lop }, origin, 'Brick - juice groove.svg');
    expect(inFile(grooveSvg(lop, under.board), under.board)).toEqual([0.625, 1.875, 1.75]);
    expect(placed(cutUnder)).toEqual({ left: 'A', x: 0.625, near: 'A', y: 1.75 });
    expect(inFile(grooveSvg(top, under.board), under.board)).toEqual([0.625, 1.875, 1.25]);
    expect(inFile(grooveSvg(top, under.board, true), under.board)).toEqual([1.875, 0.625, 1.75]);
    // How the board lies is one fact, and the line is drawn from it: the edge toward the person and the end on their left.
    expect([grooveLies(top), grooveLies(top, true), grooveLies(lop), grooveLies(lop, true)]).toEqual([{ near: 'B', left: 'A' }, { near: 'A', left: 'B' }, { near: 'A', left: 'A' }, { near: 'B', left: 'B' }]);
    // A corner turned at a radius is turned with the board: the line starts on its own first corner, wherever the board puts that.
    const round = { ...top, rc: 0.5 };
    expect(grooveLine(round, under.board, grooveLies(round))).toMatch(/^M1\.125 1\.75L13\.875 1\.75C/);
    expect(grooveLine(round, under.board, grooveLies(round, true))).toMatch(/^M15\.125 11\.25L2\.375 11\.25C/);
    expect(grooveLine(round, under.board, grooveLies(round), 25.4)).toMatch(/^M28\.575 44\.45L352\.425 44\.45C/);
  });

  it('gives a pocket one depth, the one its file carries, in every step that speaks of it', () => {
    // The horse's pocket is 5.784 mm deep in the wood as it was measured: the step that measures says 5.78 mm, as the steps that cut do, not the 5.8 mm of a rule.
    // The measuring step is no tool's, so it is written the shop's preferred way: here that is millimetres too.
    const preferred = writeWith({ ...PILOT_SHOP, preferred: 'metric' }, unitsOf(design));
    /** A stage's words in that shop. */
    const inMm = (s: Stage) => [s.summary, ...(s.actions ?? []), ...(s.entered ? [s.entered.said, s.entered.means] : [])].map((t) => showStep(t, s.job, preferred, s.exact)).join('\n');
    const measure = stages.find((s) => s.finish === 'built')!;
    expect(inMm(measure)).toContain('and the pockets 5.78 mm deep');
    expect(said(inlayStages[3])).toContain('bit alone, 5.78 mm deep');
    // A pocket 3/16″ deep in wood that was not measured: the file says 4.7625 mm, which a rule would be given as 4.8 mm.
    const { built: _measured, ...asDesigned } = design;
    const plain: Design = { ...asDesigned, finish: { ...finishOf(design), inlay: { ...finishOf(design).inlay, depth: 0.1875, stock: 0.25 } } };
    const made = run(plain, names, origin);
    const cut = made.find((s) => s.title === 'Inlay: cut the pockets with BenchPilot')!, fit = made.find((s) => s.title === 'Inlay: insert the inlay')!;
    expect(cut.exact).toBeFalsy();
    for (const s of [made.find((x) => x.finish === 'built')!, cut, fit]) {
      expect(inMm(s), s.title).toContain('4.76 mm');
      expect(inMm(s), s.title).not.toContain('4.8 mm');
    }
    expect(said(cut)).toContain('"Depth" should read 4.76 mm');
    expect(cut.screens![0].depth).toBe('0.1875 inch');
    expect(fit.screens![0].depth).toBe('0.1875 inch');
    // Cut by hand the depth is typed, pass by pass, and is written as it is typed: the measuring step says the same as those steps.
    const byHand = run(plain, names, originFor(withPilot(PILOT_SHOP, false)));
    expect(inMm(byHand.find((x) => x.finish === 'built')!)).toContain('and the pockets 4.8 mm deep');
  });

  it('writes the steps for BenchPilot: one cut for the pockets with the small bit, and no clearing or wall cuts', () => {
    expect(inlayStages.map((s) => s.title)).toEqual([
      'Inlay: mill the wood for the pieces',
      'Inlay: rout the Yellowheart pieces with BenchPilot',
      'Attach the board to the Workstation',
      'Inlay: cut the pockets with BenchPilot',
      'Inlay: insert the inlay',
      'Inlay: make the pieces flush',
    ]);
    // From the step that attaches the board until the pieces are in, the board lies turned, and the pictures are drawn so: no other step of the inlay says how it lies.
    expect(inlayStages.map((s) => s.lies)).toEqual([undefined, undefined, 'turned', 'turned', 'turned', undefined]);
    // Attached, the board has nothing cut in it. The pockets are empty in the picture of the step that cuts them, and have their pieces in the picture of the step that inserts the inlay.
    expect(inlayStages.map((s) => s.inlay?.filled)).toEqual([undefined, undefined, undefined, false, true, true]);
    // The board is attached in a step of its own: put under BenchPilot's travel, fixed to the Shelf with double-sided tape, brought level, scanned and its grid set, in that order.
    const attach = [
      /^Before the board is fixed down, put it so that the cut lies under the middle of BenchPilot's travel\./, /^Fix the board to the Shelf of the Workstation top face up, .*: thin double-sided tape under it, or clamps kept clear of where the Origin will run\./,
      /^Bring the top of the board level with the Workstation's tape/, /^On the Origin tap "Scan", then "New Scan", then "Start Scan"/, /^Look at the tape indicator/, /Fit the engraving bit upside down/, /^Tap "Design", then "Grid"/, /^Point 3: touch end /, /^Look at the grid on the screen/,
    ].map((re) => inlayStages[2].actions!.findIndex((a) => re.test(a)));
    expect(attach.every((n) => n >= 0), JSON.stringify(attach)).toBe(true);
    expect(attach).toEqual([...attach].sort((a, b) => a - b));
    expect(attach[attach.length - 1]).toBe(inlayStages[2].actions!.length - 1);
    expect(inlayStages[2].summary).toMatch(/^Attach the board to the Workstation and show it to the Origin: it is fixed to the Shelf, brought level with the Workstation's tape and scanned, and two of its edges are touched so that the Origin knows where it lies\. The Workstation has its own tape, so none is laid on the board\. The board is turned end for end for this\. .* The Origin is not docked in BenchPilot yet: the scan and the grid are done by hand\. From here until every piece fits, the board and the Shelf must not move\./);
    expect(inlayStages[2].screens).toBeUndefined();
    expect(inlayStages[2].actions!.join(' ')).not.toMatch(/Tap "Import"|up-spiral bit|Dock the Origin/);
    // The step that cuts the pockets places their file, fits the bit, docks the Origin and makes the run: it attaches nothing.
    const led = [
      /^Tap "Import", then "My Files", and choose "horse - pockets for BenchPilot\.svg"\./, /^Press the green button to place it\./,
      /fit the 1\/8″ up-spiral bit/, /^Dock the Origin in BenchPilot/, /^Pocket run:/, /^Leave the board and the Shelf exactly as they are, and the Origin docked\.$/,
    ].map((re) => inlayStages[3].actions!.findIndex((a) => re.test(a)));
    expect(led.every((n) => n >= 0)).toBe(true);
    expect(led).toEqual([...led].sort((a, b) => a - b));
    expect(led[0]).toBe(0);
    expect(inlayStages[3].summary).toMatch(/^Put "horse - pockets for BenchPilot\.svg" on the grid\. It is the whole top of the board, drawn turned end for end as the board lies, so with its corner on the grid's zero every pocket is where the design has it\. The file is placed with the Origin in the hand, before it is docked in BenchPilot\. Cut the pocket with BenchPilot and the 1\/8″ up-spiral bit alone/);
    expect(inlayStages[3].inlay).toMatchObject({ filled: false });
    expect(inlayStages[1].inlay).toBeUndefined();
    for (const s of inlayStages.slice(3)) expect(s.actions!.join(' '), s.title).not.toMatch(/Fix the board to the Shelf|tap "Scan"|Point 3: touch/);
    expect(inlayStages[4].actions!.join(' ')).not.toMatch(/Tap "Import"/);
    const pockets = inlayStages[3], text = said(pockets);
    expect(text).toContain('with BenchPilot and the 1/8″ up-spiral bit alone, 5.78 mm deep');
    expect(text).toContain('no larger bit clears first and no cut round the wall follows');
    // The bit is fitted and touched off by hand, then the Origin is docked and Pilot Mode brought up.
    // The way is tried by hand with the spindle off before the run is previewed, and the spindle is switched on for the run and off after it.
    const order = ['fit the 1/8″ up-spiral bit', '"Z Touch"', 'Dock the Origin in BenchPilot', 'change to "Pilot"', '"Roughing Passes" off', 'Pocket run:', 'With the spindle off, push the Origin by hand', 'Check that BenchPilot is still fastened down',
      'it should count 3 passes', '"Preview Cuts"', 'Switch the dust extractor and the spindle on, tap "Start Cut"', 'Then switch the spindle off.', 'If a run stops before its end, switch the spindle off and find out why',
      'To go on with a run that stopped, once nothing is loose and nothing has moved', 'look at the floor of each', 'Where wood is left standing'];
    // In the actions, that is: the summary speaks of the preview too, when it says the reach is to be checked.
    const done = pockets.actions!.map((a) => showStep(a, pockets.job, write, pockets.exact)).join('\n');
    const found = order.map((words) => done.indexOf(words));
    expect(found.every((n) => n >= 0), JSON.stringify(found)).toBe(true);
    expect([...found].sort((a, b) => a - b)).toEqual(found);
    // The cut type and the depth are the file's, and the step says to check both.
    // A path's cut type is read with the Origin over it, and the file's depth is cut in place of the Origin's own.
    // The groove's line is on the screen with the pockets': the Origin is put over the pockets' outlines, and the groove's line is not made a pocket.
    expect(text).toContain('push the Origin by hand over each pocket\'s outline in turn, leaving the juice groove\'s line alone, and check that the cut type on the left of the screen reads "Pocket", as the file marks it');
    expect(text).toContain('"Depth" should read 5.78 mm: that is the depth in the file, and Pilot Mode cuts to it in place of the Origin\'s own depth. Leave it as it reads.');
    expect(text).not.toContain('does not change it');
    // The settings button has no word on it: it is told by where it is.
    expect(text).toContain('and then the settings button at the top right of the list of passes');
    expect(text).toContain('set it to 2.54 mm');
    expect(text).toContain('do not start until none is red');
    expect(text).toContain('within reach of the Emergency Stop');
    // The spindle is switched on and off by hand, in plain words: nothing is said of what BenchPilot might do with it.
    expect(text).not.toMatch(/Shaper's guides do not say|starts the spindle|do what the screen asks/);
    expect(text).toContain('red there means the bit cannot clear that pocket as it is set');
    // A run that stopped is not started again as if it had been paused: something stopped it, and the spindle goes off before it is looked for.
    expect(text).not.toContain('If the run was stopped before its end, switch the spindle on');
    expect(text).toContain('If a run stops before its end, switch the spindle off and find out why before anything else is done. A run that stops by itself was stopped by something: wood come loose and caught under the Origin, or a clamp, the cord or the hose in its way. Clear it with the spindle off, and put right what caused it. '
      + 'If the board or the Shelf has moved at all, the Origin no longer knows where the board is: cut nothing more until the board has been scanned, the grid set and the file placed again.');
    // It is gone on with only with nothing loose, nothing moved and the cut already made still on the screen, and then as any run is made: watched, and the spindle switched off after it.
    expect(text).toContain('To go on with a run that stopped, once nothing is loose and nothing has moved: press the green button on the right handle for "Preview Cuts", and check that what is already cut still shows in blue on the screen. The run goes on from where it stopped only while it does. '
      + 'Then switch the dust extractor and the spindle on, tap "Start Cut" and take your hands off the Origin. Stay beside it until it stops, within reach of the Emergency Stop, which cuts the power to BenchPilot and to the Origin. Then switch the spindle off.');
    // Wood left standing after a whole run is a place the bit cannot get into, and is not cut the same way again.
    expect(text).toContain('Where wood is left standing after a run that went to its end, the bit cannot get into that place, and the same cut would leave the same wood: pare it out with a narrow chisel, or fit a smaller bit as this one was fitted and make the run again.');
    expect(text).not.toContain('run the same cut again');
    expect(text).not.toMatch(/"Inside"|larger bit has been|Wall, pass|Clearing, pass/);
    expect(pockets.screens).toEqual([{
      name: 'Pocket run', type: 'Pocket', offset: '0', depth: '0.2277 inch', bit: '⌀0.125 inch', kind: '1/8″ up-spiral',
      // The groove's line is on the screen with the pockets', so the paths of this run are said to leave it out; and the feed the step starts
      // the run at is with the rest of what BenchPilot is set to.
      pilot: { file: 'horse - pockets for BenchPilot.svg', paths: 'Every pocket\'s outline, and not the juice groove\'s line', passes: 3, pass: '0.1 inch', depthFrom: 'file', adaptive: true, feed: { said: 'start at about 290 millimetres a minute', shown: 'start ≈ 290 MMPM' } },
    }]);
    // The files named are the ones the export writes.
    expect(said(inlayStages[3])).toContain('choose "horse - pockets for BenchPilot.svg"');
    expect(said(inlayStages[2])).toContain('"horse - test pockets for BenchPilot.svg"');
    // The scan, the grid and the placing are by hand, and the board is put where the cut can be reached before it is fixed.
    expect(said(inlayStages[2])).toContain('The Origin is not docked in BenchPilot yet: the scan and the grid are done by hand.');
    expect(said(inlayStages[3])).toContain('The file is placed with the Origin in the hand, before it is docked in BenchPilot.');
    expect(inlayStages[2].actions![0]).toMatch(/^Before the board is fixed down, put it so that the cut lies under the middle of BenchPilot's travel\./);
    // The board is attached for the groove too, which runs further out than the pocket: it is the groove's line that has to be in reach.
    expect(showStep(inlayStages[2].actions![0], 'inlay', write)).toContain('from 19 mm to 461 mm from end B');
    const noGroove = run({ ...design, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, on: false } } }, names, origin).find((s) => s.title === 'Attach the board to the Workstation')!;
    expect(showStep(noGroove.actions![0], 'inlay', write)).toContain('from 46 mm to 171.5 mm from end B');
  });

  it('cuts the pieces in two runs from a file with no depth, the first stopping short of the bottom of the wood', () => {
    const pieces = inlayStages[1], text = said(pieces);
    expect(text).toContain('choose "horse - Yellowheart pieces for BenchPilot.svg"');
    // 6.8 mm wood: rough to 6.4 mm in three passes at +0.51 mm, then clean to 7.06 mm, as the epic has it.
    expect(text).toContain('Rough run: push the Origin by hand over each outline in turn and check that the cut type on the left of the screen reads "Outside", as the file marks it. Set "Offset" to +0.51 mm and "Depth" to 6.4 mm');
    expect(text).toContain('This file carries no depth of its own, so the depth on the screen is the depth cut.');
    expect(text).toContain('Clean run: set "Offset" to 0 and "Depth" to 7.06 mm');
    // Pilot Mode's own roughing would go to full depth before its finishing pass: it is switched off, and the skin is left by the first run.
    expect(text).toContain('Switch "Roughing Passes" off.');
    expect(text).toContain('the skin left holds every piece');
    expect(pieces.screens!.map((s) => [s.name, s.type, s.offset, s.depth, s.pilot!.passes, s.pilot!.depthFrom])).toEqual([
      ['Rough run', 'Outside', '+0.02 inch', '0.252 inch', 3, 'screen'],
      ['Clean run', 'Outside', '0', '0.278 inch', 3, 'screen'],
    ]);
    // Each run is checked and made in full: the passes, the preview, the start with the spindle on, and the spindle off after it.
    expect(pieces.actions!.filter((a) => a.startsWith('Press the green button on the right handle for "Preview Cuts" and look at every path'))).toHaveLength(2);
    expect(pieces.actions!.filter((a) => a.startsWith('Check that BenchPilot is still fastened down'))).toHaveLength(2);
    // What to do with a run that stops is said once, for both: wood for the pieces that has moved is not found again, and is started afresh.
    expect(pieces.actions!.filter((a) => a.startsWith('If a run stops before its end'))).toEqual([expect.stringContaining('If the wood has moved at all, the cuts already made no longer lie where the file has them: start again with fresh wood.')]);
    expect(pieces.actions!.filter((a) => a.startsWith('Switch the dust extractor and the spindle on, tap "Start Cut"') && a.endsWith('Then switch the spindle off.'))).toHaveLength(2);
    // The way is tried by hand once, before the first run: the second run follows the same paths.
    expect(pieces.actions!.filter((a) => a.startsWith('With the spindle off, push the Origin by hand'))).toHaveLength(1);
    expect(pieces.actions!.findIndex((a) => a.startsWith('With the spindle off, push'))).toBeLessThan(pieces.actions!.findIndex((a) => a.includes('"Preview Cuts"')));
    expect(text).toContain('Lift the latches on the left and right of the dock by their finger handles, and pull the Origin away.');
    expect(text).toContain('strap the Origin\'s power cord to the dust hose');
  });

  it('cuts a tight pocket wider one outline at a time, from the last offset tried and never by the same allowance twice', () => {
    const fit = inlayStages[4], text = [fit.summary, ...fit.actions!].join('\n');
    // This shop's Origin is read in millimetres: a thousandth of an inch is entered as 0.03 mm, and every figure after it is so many of that step.
    expect(said(fit)).toContain('Fit run, for a piece that will not start: push the Origin by hand over that piece\'s outline, set its cut type, on the left of the screen, to "Inside", set "Offset" to −0.03 mm');
    // Read in inches it is the thousandth itself.
    const { metric: _mm, ...readInInches } = origin;
    const byInch = run(design, names, readInInches).filter((s) => s.finish === 'inlay')[4].actions!.join('\n');
    expect(byInch).toContain('set "Offset" to −0.001 inch');
    expect(byInch).toContain('make the fit run again at −0.002 inch, then −0.003 inch');
    expect(byInch).toContain('go on from that figure by the same step, not from zero: after −0.003 inch the next is −0.004 inch, and then −0.005 inch.');
    // A path is chosen with the Origin over it and the green button on the handle, not by a tap on the screen.
    expect(text).toContain('tap "Edit Selection", then "Deselect All". With the Origin still over the outline, press the green button on the right handle to select it, and tap "Confirm Selection".');
    expect(text).not.toContain('tap that piece\'s outline');
    // A negative offset widens a pocket: the step says so, and does not leave the sign to be found out.
    expect(text).toContain('A negative offset moves an "Inside" cut outward from the outline, and so makes the pocket bigger.');
    expect(text).not.toContain('use the other sign');
    expect(said(fit)).toContain('make the fit run again at −0.06 mm, then −0.09 mm');
    expect(text).toContain('Each figure is the whole offset from the outline as drawn and takes the place of the last one: an allowance already cut is not added again.');
    // An offset found in a test pocket is gone on from, with figures to show it: three steps, then four, then five, each the same step wider.
    expect(said(fit)).toContain('go on from that figure by the same step, not from zero: after −0.09 mm the next is −0.12 mm, and then −0.15 mm.');
    expect(said(fit)).toContain('leave "Depth" at 5.78 mm, which the file sets');
    expect(showStep(fit.screens![0].offset, 'inlay', write)).toBe('−0.03 mm');
    expect(fit.screens![0]).toMatchObject({ name: 'Fit run', type: 'Inside', pilot: { depthFrom: 'file', paths: 'One outline: the tight piece\'s' } });
    // The step stands on its own: its run is set, chosen, counted, made and switched off by its own actions, and it sends the reader to no other step.
    const order = ['If you cut a test pocket and found the offset that fits, cut every wall to it before any piece is tried', 'Clean the dust out of the pockets', 'Fit run, for a piece that will not start',
      'With the spindle off, push the Origin by hand right round that outline', 'Check that BenchPilot is still fastened down', 'Choose that outline alone',
      'it should count 3 passes', 'Switch the dust extractor and the spindle on, tap "Start Cut"', 'Then switch the spindle off.', 'If a run stops before its end', 'Try the piece.', 'When every piece starts in its pocket'];
    const found = order.map((words) => text.indexOf(words));
    expect(found.every((n) => n >= 0), JSON.stringify(found)).toBe(true);
    expect([...found].sort((a, b) => a - b)).toEqual(found);
    expect(text).not.toMatch(/as the pockets were|the last step|the step before/);
    expect(text).toContain('select every pocket\'s outline, and not the juice groove\'s line, where the run below chooses one outline');
    // A fit run takes the bit further out than the cut before it. With nothing measured, the way is tried by hand before each wider one.
    expect(text).toContain('a fit run takes the bit further out than any cut before it, by its offset, and the bit must still get to every part of the cut line. Do this before every fit run at an offset bigger than the last.');
    // The Origin comes out of BenchPilot when the fitting is done, and the board comes off the Workstation: then the pieces are glued in, in the same step.
    const done = fit.actions!.findIndex((a) => /^When every piece starts in its pocket, lift the latches.* Then take the board off the Workstation\.$/.test(a));
    expect(done).toBeGreaterThan(fit.actions!.findIndex((a) => a.startsWith('Fit run, for a piece that will not start')));
    expect(fit.actions!.slice(done + 1).map((a) => a.split(' ').slice(0, 3).join(' '))).toEqual(['Brush a thin', 'Set its piece', 'Do the rest', 'Lay waxed paper']);
    expect(fit.summary).toMatch(/ With BenchPilot a wall is cut wider one outline at a time\. When every piece starts, glue each into its pocket and leave it to set\.$/);
    // The settings shown beside the step are still the fit run's.
    expect(fit.screens!.map((s) => s.name)).toEqual(['Fit run']);
  });

  it('says at every run BenchPilot makes how fast to feed, with a figure to start from that it calls its own opinion: Shaper\'s figure for an Origin moved by hand, changed for the depth of the pass, the kind of cut and the wood', () => {
    // The figure, in inches a minute. Shaper's own point of departure is a bit cutting as deep as it is wide, in hardwood.
    expect(FEED_BASE).toBe(10);
    expect(FEED_RANGE).toEqual([1, 45]);
    expect(feedStart({ bit: 0.25, deep: 0.25, kind: 'full', woods: ['maple'] })).toBe(10);
    // A shallower pass is fed faster in proportion and a deeper one slower, by no more than half either way.
    expect(feedStart({ bit: 0.25, deep: 0.2, kind: 'full', woods: ['maple'] })).toBeCloseTo(12.5);
    expect(feedStart({ bit: 0.25, deep: 0.05, kind: 'full', woods: ['maple'] })).toBe(15);
    expect(feedStart({ bit: 0.25, deep: 0.4, kind: 'full', woods: ['maple'] })).toBeCloseTo(6.25);
    expect(feedStart({ bit: 0.25, deep: 1, kind: 'full', woods: ['maple'] })).toBe(5);
    // A cut that only skims a wall is fed twice as fast.
    expect(feedStart({ bit: 0.25, deep: 0.25, kind: 'wall', woods: ['maple'] })).toBe(20);
    // A wood harder than hard maple is fed a quarter slower, and one such wood in a board is enough. A wood the shop added itself is not known, and changes nothing.
    for (const hard of ['purpleheart', 'padauk', 'yellowheart', 'hickory', 'bloodwood', 'wenge']) expect(feedStart({ bit: 0.25, deep: 0.25, kind: 'full', woods: [hard] }), hard).toBe(7.5);
    for (const plain of ['maple', 'walnut', 'cherry', 'canarywood', 'white-oak', 'sapele', 'ash', 'teak', 'beech', 'poplar', 'a-wood-of-the-shop']) expect(feedStart({ bit: 0.25, deep: 0.25, kind: 'full', woods: [plain] }), plain).toBe(10);
    expect(feedStart({ bit: 0.25, deep: 0.25, kind: 'full', woods: ['walnut', 'padauk'] })).toBe(7.5);
    // The owner's own cut, which the Origin fed at 13.4 with Adaptive Speed on: a 1/8″ bit 3 mm deep in a pocket.
    expect(Math.round(feedStart({ bit: 0.125, deep: 3 / 25.4, kind: 'full', woods: ['walnut'] }))).toBe(11);

    /** The feed action of each step that has one, by the step's title. */
    const feeds = (made: Stage[]) => made.flatMap((s) => (s.actions ?? []).filter((a) => a.startsWith('The feed rate, ')).map((a) => [s.title, a] as const));
    const fed = feeds(stages);
    // Every step with a run of BenchPilot's has it once, straight after the settings of the run or the fit run it is for.
    expect(fed.map(([title]) => title)).toEqual(stages.filter((s) => s.screens?.some((screen) => screen.pilot)).map((s) => s.title));
    expect(fed.map(([title]) => title)).toEqual(['Inlay: rout the Yellowheart pieces with BenchPilot', 'Juice groove: cut the groove with BenchPilot', 'Inlay: cut the pockets with BenchPilot', 'Inlay: insert the inlay']);
    // This Origin is read in millimetres and has Adaptive Speed on: the feed is in millimetres a minute, as its screen marks it, and "AUTO" is explained.
    for (const [title, a] of fed) {
      expect(a, title).toMatch(/^The feed rate, which is how fast BenchPilot moves the bit through the wood, shows at the bottom right of the screen while a cut runs, marked "MMPM"\. It is set on the Origin's display, or with the feedrate knob on the side of BenchPilot, from 25 to about 1140 millimetres a minute, and can be turned while a cut runs\. With "Adaptive Speed" on, the screen reads "AUTO" beside it and the Origin adjusts the feed itself as it cuts: the figure here is then for a feed you set yourself, and something to hold the Origin's own against\. Start this cut at about \d+ millimetres a minute\. /);
      // The figure is called what it is, and what it was worked out from is said.
      expect(a, title).toContain('That figure is this app\'s opinion and not Shaper\'s, which gives no feed for BenchPilot: start there, test it in scrap of the same wood, and adjust. It is the 250 millimetres a minute Shaper gives for an Origin moved by hand in hardwood, its bit cutting as deep as it is wide, taken ');
      expect(a, title).toMatch(/ The feed is right when the cut sounds even, the wall comes out clean and the bit throws chips, not dust\. Wood that scorches is being rubbed: feed faster, or turn the speed dial on the spindle down a number\. A rough or stepped wall, or an Origin that labours, means the feed is too fast\. Write down the feed a good cut was made at, and use it for the next cut like this one\.$/);
      expect(a, title).not.toMatch(/inch|″/);
    }
    /** The figure and what it was changed for, in each step. */
    const told = (made: readonly (readonly [string, string])[]) => made.map(([, a]) => /Start this cut at about (\d+ \w+ a minute)\..* as deep as it is wide(?:, taken (.*?))?\. The feed is right/.exec(a)!.slice(1, 3));
    const shallow = 'faster because this pass is shallower than the bit is wide';
    expect(told(fed)).toEqual([
      // Yellowheart, harder than hard maple, in passes of this shop's 0.1 inch with the 1/8″ bit.
      ['260 millimetres a minute', `${shallow} and a quarter slower because this wood is harder than hard maple`],
      // The board has a harder wood in it among its walnut: the groove and the pockets cross it.
      ['290 millimetres a minute', `${shallow} and a quarter slower because some of the wood in this cut is harder than hard maple`],
      ['290 millimetres a minute', `${shallow} and a quarter slower because some of the wood in this cut is harder than hard maple`],
      // The fit run only skims the wall.
      ['570 millimetres a minute', `${shallow}, twice as fast because this cut only skims a wall that is already there and a quarter slower because some of the wood in this cut is harder than hard maple`],
    ]);
    // The drawing of each run's settings has the same figure: the owner asked for what BenchPilot is set to beside what the Origin is, and the
    // feed is the part of it they had to ask for at the bench. Every run of BenchPilot's has one, short for the drawing and in words beside it.
    const drawn = stages.flatMap((s) => (s.screens ?? []).map((screen) => [s.title, screen.name, screen.pilot?.feed] as const));
    expect(drawn).toEqual([
      ['Inlay: rout the Yellowheart pieces with BenchPilot', 'Rough run', { said: 'start at about 260 millimetres a minute', shown: 'start ≈ 260 MMPM' }],
      ['Inlay: rout the Yellowheart pieces with BenchPilot', 'Clean run', { said: 'start at about 260 millimetres a minute', shown: 'start ≈ 260 MMPM' }],
      ['Juice groove: cut the groove with BenchPilot', 'Groove run', { said: 'start at about 290 millimetres a minute', shown: 'start ≈ 290 MMPM' }],
      ['Inlay: cut the pockets with BenchPilot', 'Pocket run', { said: 'start at about 290 millimetres a minute', shown: 'start ≈ 290 MMPM' }],
      ['Inlay: insert the inlay', 'Fit run', { said: 'start at about 570 millimetres a minute', shown: 'start ≈ 570 MMPM' }],
    ]);
    for (const s of stages) for (const screen of s.screens ?? []) expect(s.actions!.join(' '), `${s.title}: ${screen.name}`).toContain(`Start this cut at about ${screen.pilot!.feed.said.replace('start at about ', '')}.`);
    // An Origin read in inches, with Adaptive Speed off: inches a minute, the range as Shaper gives it, and nothing of "AUTO" or "MMPM".
    const inches = { ...PILOT_SHOP, tools: { ...PILOT_SHOP.tools, shaperOrigin: { have: true, measure: 'decimal' as const } }, shaper: { ...PILOT_SHOP.shaper, pilot: { ...PILOT_SHOP.shaper.pilot, adaptive: false } } };
    const plain = feeds(run(design, names, originFor(inches)));
    expect(told(plain).map(([figure]) => figure)).toEqual(['10 inches a minute', '11 inches a minute', '11 inches a minute', '23 inches a minute']);
    for (const [title, a] of plain) {
      expect(a, title).toMatch(/^The feed rate, which is how fast BenchPilot moves the bit through the wood, shows at the bottom right of the screen while a cut runs\. It is set on the Origin's display, or with the feedrate knob on the side of BenchPilot, from 1 to 45 inches a minute, and can be turned while a cut runs\. Start this cut at about /);
      expect(a, title).toContain('It is the 10 inches a minute Shaper gives for an Origin moved by hand in hardwood');
      expect(a, title).not.toMatch(/AUTO|MMPM|millimetres/);
    }
    // The drawing of each run's settings has the same figures, marked as an Origin read in inches marks them.
    expect(run(design, names, originFor(inches)).flatMap((s) => s.screens ?? []).map((screen) => screen.pilot!.feed)).toEqual([10, 10, 11, 11, 23].map((n) => ({ said: `start at about ${n} inches a minute`, shown: `start ≈ ${n} in/min` })));
    // A pass as deep as the bit is wide, in a wood no harder than hard maple, is Shaper's figure as it stands, and nothing is said to have been taken from it.
    const whole = pilotFeed(originFor(inches), { bit: 0.125, deep: 0.125, kind: 'full', woods: ['walnut'] });
    expect(whole).toContain('Start this cut at about 10 inches a minute.');
    expect(whole).toContain('It is the 10 inches a minute Shaper gives for an Origin moved by hand in hardwood, its bit cutting as deep as it is wide. The feed is right when');
    // A pass deeper than the bit is wide is said to be slower for it.
    expect(pilotFeed(originFor(inches), { bit: 0.125, deep: 0.2, kind: 'full', woods: ['walnut'] })).toContain('Start this cut at about 6 inches a minute. That figure is this app\'s opinion and not Shaper\'s, which gives no feed for BenchPilot: start there, test it in scrap of the same wood, and adjust. It is the 10 inches a minute Shaper gives for an Origin moved by hand in hardwood, its bit cutting as deep as it is wide, taken slower because this pass is deeper than the bit is wide.');
    // A trial in scrap is cut at the feed the board will be, and says that it is the board's wood the figure allows for.
    expect(pilotFeed(originFor(inches), { bit: 0.125, deep: 0.125, kind: 'full', woods: ['walnut', 'wenge'] }, true)).toContain('Start this cut at about 8 inches a minute.');
    expect(pilotFeed(originFor(inches), { bit: 0.125, deep: 0.125, kind: 'full', woods: ['walnut', 'wenge'] }, true)).toContain(', taken a quarter slower because the board, which is cut at the feed this trial is, has wood in it that is harder than hard maple. ');
    expect(pilotFeed(originFor(inches), { bit: 0.125, deep: 0.125, kind: 'full', woods: ['walnut'] }, true)).toBe(whole);
    // Cut by hand, the Origin is moved by the person: no step speaks of a feed rate to set.
    const hand = run(design, names, originFor(withPilot(PILOT_SHOP, false)));
    expect(hand.flatMap((s) => s.actions ?? []).filter((a) => /feed rate|feedrate/.test(a))).toEqual([]);
  });

  it('attaches a face of the board once for everything cut in it: the groove and then the pockets, in one scan and on one grid', () => {
    const ATTACH = 'Attach the board to the Workstation';
    /** The steps of a build that make a new scan of the board, and the actions that go back to a scan. */
    const scans = (made: Stage[]) => made.flatMap((s) => (s.actions ?? []).filter((a) => /^On the Origin tap "Scan", then "New Scan".* over the board /.test(a)).map(() => s.title));
    const returns = (made: Stage[]) => made.flatMap((s) => (s.actions ?? []).filter((a) => a.startsWith('Do not scan again: ')).map((a) => [s.title, a]));
    const fixes = (made: Stage[]) => made.filter((s) => (s.actions ?? []).some((a) => /^(Fix the board to the Shelf|Lay the board on the bench)/.test(a))).map((s) => s.title);
    /** The steps done with the Origin on the board, in the order they are done. */
    const atOrigin = (made: Stage[]) => made.filter((s) => s.title === ATTACH || s.title === 'Tape and scan the board' || /^Juice groove: |^Inlay: (cut|clear|rout the (small )?pockets|insert)/.test(s.title)).map((s) => s.title);
    // The horse board has an inlay and a groove in its top: attached once, the groove is cut, then the pockets, and it comes off when the pieces fit.
    expect(atOrigin(stages)).toEqual([ATTACH, 'Juice groove: cut the groove with BenchPilot', 'Inlay: cut the pockets with BenchPilot', 'Inlay: insert the inlay']);
    expect(fixes(stages)).toEqual([ATTACH]);
    expect(scans(stages)).toEqual([ATTACH]);
    expect(returns(stages)).toEqual([]);
    expect(stages.filter((s) => s.actions?.some((a) => a.startsWith('Point 3: touch end '))).map((s) => s.title)).toEqual([ATTACH]);
    const attach = inlayStages[2], [groove] = grooveStages, pockets = inlayStages[3], insert = inlayStages[4];
    expect(grooveStages).toHaveLength(1);
    expect(attach.summary).toContain('The board is attached once for everything cut in this face: the juice groove is cut first, then the pockets, and the board comes off only when the pieces fit.');
    // The board is put where BenchPilot's bit reaches both cuts: the groove runs further out than the pockets.
    expect(showStep(attach.actions![0], 'inlay', write)).toContain('The middle of the bit goes from 19 mm to 461 mm from end B, and from 19 mm to 296 mm from edge B, the edge away from you.');
    // The groove is cut in the board as it lies, turned end for end, from a file drawn that way round and placed on the same grid.
    expect(groove.lies).toBe('turned');
    expect(groove.summary).toMatch(/^Put "horse - juice groove\.svg" on the grid\. It is the whole top of the board with the middle of the groove drawn on it, turned end for end as the board lies, so with its corner on the grid's zero the groove is where the design has it\. The file is placed with the Origin in the hand, before it is docked in BenchPilot\. Cut the juice groove in the top with BenchPilot/);
    expect(showStep(groove.actions![3], 'groove', write)).toContain('the groove\'s line should be 19 mm in from end B and 19 mm in from edge A: measure it on the board');
    // It attaches nothing and takes nothing off: the Origin comes out of BenchPilot, for the next file to be placed by hand, and the board stays.
    expect(groove.actions!.join(' ')).not.toMatch(/Fix the board to the Shelf|tap "Scan"|Point 3: touch|Take the board off/);
    expect(groove.actions!.slice(-2)).toEqual(['Lift the latches on the left and right of the dock by their finger handles, and pull the Origin away.', 'Leave the board and the Shelf exactly as they are: the pockets of the inlay are cut next, in the board as it lies.']);
    expect(groove.inlay).toBeUndefined();
    expect(pockets.groovePath).toEqual(groove.groovePath);
    // The groove's line is still on the screen when the pockets are cut and fitted: a run of the pockets leaves it out.
    // The owner, at the bench, found the groove still selected when the pockets were run, and was saved only by a first pass shallower than
    // the groove. So taking it out is an action of its own, between the preview and the start, that says what happens if it is left in; the
    // head of the step says it is coming; and the paths on the Origin's screen for the run leave the groove out.
    const TAKE_OUT = 'Take the juice groove out of this run before it starts. The groove\'s line is still on the Origin\'s screen from the cut before, and it is still selected: Pilot Mode cuts every path that is selected, so left as it is BenchPilot runs this bit round the groove as well, and spoils the board. In the preview, tap "Edit Selection", then "Deselect All". Select the pocket\'s outline, with the Origin over it and the green button on the right handle, and tap "Confirm Selection". Start only when the preview shows the pocket and no path along the groove.';
    const takeOut = pockets.actions!.indexOf(TAKE_OUT);
    expect(pockets.actions!.filter((a) => a.includes(' out of this run '))).toEqual([TAKE_OUT]);
    expect(pockets.actions![takeOut - 1]).toMatch(/^Press the green button on the right handle for "Preview Cuts"/);
    expect(pockets.actions![takeOut + 1]).toMatch(/^Switch the dust extractor and the spindle on, tap "Start Cut"/);
    expect(pockets.summary).toContain(' The juice groove\'s line is still on the screen and still selected: it is taken out of this run before the cut starts, which the step says how to do.');
    expect(pockets.screens![0].pilot!.paths).toBe('Every pocket\'s outline, and not the juice groove\'s line');
    // A board with no groove has no line to take out, and its run says nothing of one.
    const noGroove = run({ ...design, finish: { ...design.finish!, groove: { ...design.finish!.groove, on: false } } }, names, origin).find((s) => s.title === 'Inlay: cut the pockets with BenchPilot')!;
    expect(`${noGroove.summary} ${noGroove.actions!.join(' ')}`).not.toMatch(/juice groove/);
    expect(noGroove.screens![0].pilot!.paths).toBe('Every outline');
    expect(noGroove.actions!.join(' ')).toContain('Pocket run: push the Origin by hand over each outline in turn and check that the cut type');
    /** The actions of a step that take something out of a run, and where they come: the action before and the one after. */
    const taken = (s: Stage) => s.actions!.flatMap((a, i) => (/^Take .* out of this run before it starts\./.test(a) ? [[s.actions![i - 1].slice(0, 55), a, s.actions![i + 1].slice(0, 45)]] : []));
    const PREVIEW = 'Press the green button on the right handle for "Preview', START = 'Switch the dust extractor and the spindle on,';
    // A groove cut by hand in that attaching was in no run of BenchPilot's. What was drawn for it, a line from a file or the rectangle it was
    // cut inside, is on the screen all the same: it is taken out too, and is said only to be there and perhaps selected, which is all that is known.
    for (const align of [true, false]) {
      const byHand = run({ ...design, finish: { ...design.finish!, groove: { ...design.finish!.groove, align } } }, names, originFor(withPilotJob(PILOT_SHOP, 'groove', false)));
      expect(byHand.find((st) => st.title === 'Juice groove: rout the groove')!.actions!.join(' '), String(align)).toContain(align ? 'Tap "Import", then "My Files", and choose "horse - juice groove.svg".' : 'Tap "Design", then "Create", then "Rectangle".');
      const s = byHand.find((st) => st.title === 'Inlay: cut the pockets with BenchPilot')!;
      expect(taken(s), String(align)).toEqual([[PREVIEW, 'Take the juice groove out of this run before it starts. What was drawn for the juice groove is still on the Origin\'s screen, and Pilot Mode may have it selected: Pilot Mode cuts every path that is selected, so left as it is BenchPilot runs this bit round it as well, and spoils the board. In the preview, tap "Edit Selection", then "Deselect All". Select the pocket\'s outline, with the Origin over it and the green button on the right handle, and tap "Confirm Selection". Start only when the preview shows the pocket and no other path.', START]]);
      expect(`${s.summary} ${s.actions!.join(' ')}`, String(align)).not.toMatch(/still selected|groove's line is still/);
      expect(s.summary).toContain(' What was drawn for the juice groove is still on the screen: it is taken out of this run before the cut starts, which the step says how to do.');
      expect(s.screens![0].pilot!.paths).toBe('Every pocket\'s outline, and not what was drawn for the juice groove');
    }
    // A groove in the bottom face is cut in an attaching of its own, in the workspace the top was cut in: what was drawn for the cut made
    // first is still there, over the face that is now up, and the run in this face takes it out the same way. Inlay first, it is the pockets'
    // outlines that are in the groove's run.
    const faces = (order: ReturnType<typeof finishOf>['order']) => run({ ...design, finish: { ...finishOf(design), order, groove: { ...finishOf(design).groove, side: 'bottom' } } }, names, origin);
    const grooveLater = faces(finishOf(design).order).find((s) => s.title === 'Juice groove: cut the groove with BenchPilot')!;
    expect(taken(grooveLater)).toEqual([[PREVIEW, 'Take what was drawn for the inlay out of this run before it starts. It is still in this workspace, where the board lay with its other face up, and Pilot Mode may have it selected: Pilot Mode cuts every path that is selected, so left as it is BenchPilot runs this bit round it, in this face, as well, and spoils the board. In the preview, tap "Edit Selection", then "Deselect All". Select the groove\'s line, with the Origin over it and the green button on the right handle, and tap "Confirm Selection". Start only when the preview shows the groove\'s line and no other path.', START]]);
    expect(grooveLater.summary).toMatch(/[^ ] What was drawn for the inlay is still in the workspace: it is taken out of this run before the cut starts, which the step says how to do\.$/);
    expect(grooveLater.screens![0].pilot!.paths).toBe('The groove\'s line, and not what was drawn for the inlay');
    // Groove first, it is the groove's line that is in the pockets' run.
    const pocketsLater = faces(['groove', 'inlay', 'corners', 'chamfer', 'roundover']).find((s) => s.title === 'Inlay: cut the pockets with BenchPilot')!;
    expect(taken(pocketsLater)).toEqual([[PREVIEW, 'Take what was drawn for the juice groove out of this run before it starts. It is still in this workspace, where the board lay with its other face up, and Pilot Mode may have it selected: Pilot Mode cuts every path that is selected, so left as it is BenchPilot runs this bit round it, in this face, as well, and spoils the board. In the preview, tap "Edit Selection", then "Deselect All". Select the pocket\'s outline, with the Origin over it and the green button on the right handle, and tap "Confirm Selection". Start only when the preview shows the pocket and no other path.', START]]);
    expect(pocketsLater.summary).toContain(' What was drawn for the juice groove is still in the workspace: it is taken out of this run before the cut starts, which the step says how to do.');
    expect(pocketsLater.screens![0].pilot!.paths).toBe('Every pocket\'s outline, and not what was drawn for the juice groove');
    expect(pocketsLater.actions!.join(' ')).toContain('push the Origin by hand over each pocket\'s outline in turn, leaving what was drawn for the juice groove alone, and check');
    // The groove of the top face, cut first in its own run, has nothing else in its workspace and takes nothing out.
    expect(taken(groove)).toEqual([]);
    expect(groove.screens![0].pilot!.paths).toBe('The groove\'s line');
    // With more than one pocket the action speaks of them all.
    const art = design.finish!.inlay!.art[0];
    const two = run({ ...design, finish: { ...design.finish!, inlay: { ...design.finish!.inlay!, art: [art, { ...art, id: 'second', x: -art.x, shapes: art.shapes.map((sh) => ({ ...sh, id: `${sh.id}-2` })) }] } } }, names, origin).find((s) => s.title === 'Inlay: cut the pockets with BenchPilot')!;
    expect(taken(two).map((t) => t[1].replace(/^.*"Deselect All"\. /, ''))).toEqual(['Select each pocket\'s outline in turn, with the Origin over it and the green button on the right handle, and tap "Confirm Selection". Start only when the preview shows the pockets and no path along the groove.']);
    expect(insert.actions!.join(' ')).toContain('select every pocket\'s outline, and not the juice groove\'s line, where the run below chooses one outline.');
    expect(insert.actions!.join(' ')).not.toContain('tap "Select All"');
    expect(insert.actions!.some((a) => /Then take the board off the Workstation\.$/.test(a))).toBe(true);
    // The order the cards are in does not change that: with the groove's card first, the steps are the same ones.
    const grooveFirst = run({ ...design, finish: { ...finishOf(design), order: ['groove', 'inlay', 'corners', 'chamfer', 'roundover'] } }, names, origin);
    expect(grooveFirst.map((s) => s.title)).toEqual(stages.map((s) => s.title));
    // Every later step starts from the board with both in it.
    for (const s of stages.slice(stages.indexOf(inlayStages[5]) + 1)) expect([s.title, !!s.groovePath, s.inlay?.filled]).toEqual([s.title, true, true]);
    // A groove that is not the Origin's is cut where its card is, and the inlay's steps say nothing of it.
    const elsewhere = run(design, names, { ...origin, groove: false });
    expect(atOrigin(elsewhere).slice(0, 3)).toEqual([ATTACH, 'Inlay: cut the pockets with BenchPilot', 'Inlay: insert the inlay']);
    expect(elsewhere.filter((s) => s.finish === 'inlay').map((s) => `${s.summary} ${s.actions!.join(' ')}`).join(' ')).not.toMatch(/juice groove/);
    expect(elsewhere.filter((s) => s.finish === 'inlay').map((s) => s.actions!.join(' ')).join(' ')).toContain('tap "Select All" where the run below chooses one outline.');
    // A groove in the bottom face is another face: the board is attached again for it, bottom face up, when the inlay is done. On a
    // Workstation that is not another scan: the tape is the Workstation's own, and the Origin goes back to the scan made for the inlay.
    const under = run({ ...design, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, side: 'bottom' } } }, names, origin);
    expect(atOrigin(under)).toEqual([ATTACH, 'Inlay: cut the pockets with BenchPilot', 'Inlay: insert the inlay', ATTACH, 'Juice groove: cut the groove with BenchPilot']);
    expect(scans(under)).toEqual([ATTACH]);
    const again = under.filter((s) => s.title === ATTACH)[1];
    expect(again.finish).toBe('groove');
    expect(returns(under)).toEqual([[ATTACH, 'Do not scan again: the Workstation\'s tape is as it was when it was scanned for the inlay, and the Origin has kept that scan. On the Origin tap "Scan", then "Workspaces", and tap the workspace the inlay was cut in. A workspace scanned from tape the Origin can see is shown bright, and this one is the last used unless the Origin has done other work since.']]);
    const order = [/^Before the board is fixed down/, /^Fix the board to the Shelf of the Workstation bottom face up/, /^Bring the top of the board level with the Workstation's tape/, /^Do not scan again: /, /^Only if that workspace is greyed out, which is the Origin not knowing the tape it sees: tap "Scan", then "New Scan", then "Start Scan"/, /^Look at the tape indicator/, /^Point 3: touch end A, near edge A/]
      .map((re) => again.actions!.findIndex((a) => re.test(a)));
    expect(order.every((n) => n >= 0), JSON.stringify(order)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(again.summary).toMatch(/^Attach the board to the Workstation again, the other face up\. It is not scanned again: the Workstation's tape was scanned for the inlay and has not changed, so the Origin goes back to that workspace\. The grid is set afresh from the edges of the board, which has been off the Shelf since\. What was drawn for the inlay is still in the workspace, where the board lay then: leave it, and cut nothing of it\. The Origin is not docked in BenchPilot yet: the grid is set by hand\. /);
    expect(hintsFor(again, under).map((h) => h.split(' ').slice(0, 4).join(' '))).toContain('Give the board a');
    // With that groove's card first, it is the groove that scans and the inlay that goes back to its scan.
    const underFirst = run({ ...design, finish: { ...finishOf(design), order: ['groove', 'inlay', 'corners', 'chamfer', 'roundover'], groove: { ...finishOf(design).groove, side: 'bottom' } } }, names, origin);
    expect(scans(underFirst)).toEqual([ATTACH]);
    expect(underFirst.find((s) => s.title === ATTACH)!.finish).toBe('groove');
    expect(returns(underFirst).map(([title, a]) => [title, /scanned for the juice groove, and the Origin has kept that scan\. .* tap the workspace the juice groove was cut in\./.test(a)])).toEqual([[ATTACH, true]]);
    // A groove in the bottom that is not the Origin's left no scan: the inlay scans the board.
    expect(returns(run({ ...design, finish: { ...finishOf(design), order: ['groove', 'inlay', 'corners', 'chamfer', 'roundover'], groove: { ...finishOf(design).groove, side: 'bottom' } } }, names, { ...origin, groove: false }))).toEqual([]);
    // A board with no inlay is attached and scanned for its groove, which is then the two steps of its own.
    const alone = run({ ...design, finish: { ...finishOf(design), inlay: { ...finishOf(design).inlay, on: false } } }, names, origin);
    expect(alone.filter((s) => s.finish === 'groove').map((s) => s.title)).toEqual([ATTACH, 'Juice groove: cut the groove with BenchPilot']);
    expect(scans(alone)).toEqual([ATTACH]);
    expect(alone.find((s) => s.finish === 'groove' && s.screens)!.actions!.slice(-1)).toEqual(['Take the board off the Workstation.']);
    expect(alone.find((s) => s.finish === 'groove' && s.screens)!.lies).toBeUndefined();
    // On the bench it is the same, with tape laid on the board: taped and scanned once for the top. Another face is taped and scanned
    // afresh, since the tape came off with the board.
    const byHand = { ...originFor(withPilot(PILOT_SHOP, false)), workstation: false };
    const bench = run(design, names, byHand);
    expect(atOrigin(bench)).toEqual(['Tape and scan the board', 'Juice groove: rout the groove', 'Inlay: clear the large pockets', 'Inlay: rout the small pockets and every wall', 'Inlay: insert the inlay']);
    expect(fixes(bench)).toEqual(['Tape and scan the board']);
    expect(bench.find((s) => s.title === 'Juice groove: rout the groove')!.actions!.slice(-1)).toEqual(['Switch the spindle off. Leave the board, its clamps and its tape exactly as they are: the pockets of the inlay are cut next, in the board as it lies.']);
    const benchUnder = run({ ...design, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, side: 'bottom' } } }, names, byHand);
    expect(fixes(benchUnder)).toEqual(['Tape and scan the board', 'Tape and scan the board']);
    expect(returns(benchUnder)).toEqual([]);
    for (const s of benchUnder.filter((b) => b.title === 'Tape and scan the board')) expect(s.actions!.some((a) => a.startsWith('On the Origin tap "Scan", then "New Scan", then "Start Scan".'))).toBe(true);
    // With BenchPilot on that bench both are scanned by hand before the Origin is docked, and each step says so.
    const pilotUnder = run({ ...design, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, side: 'bottom' } } }, names, originFor({ ...PILOT_SHOP, shaper: { ...PILOT_SHOP.shaper, workstation: false } }));
    expect(pilotUnder.filter((s) => s.title === 'Tape and scan the board').map((s) => s.summary.includes('The Origin is not docked in BenchPilot yet: the scan and the grid are done by hand.'))).toEqual([true, true]);
    // The steps are written for the order the work is done in, not the order of the cards. The horse's groove has its card after the top
    // edge's and is cut before that edge all the same: a groove 3/8″ from the edge, which a 1/2″ rounded edge would then cut into, is left out
    // and said to be, in a step of its own after the inlay's, and the board is attached for the inlay alone.
    const into = run({ ...design, finish: { ...finishOf(design), roundover: { ...finishOf(design).roundover, radius: 0.5 }, groove: { ...finishOf(design).groove, inset: 0.375, align: false } } }, names, origin);
    expect(finishOf(design).order.indexOf('groove')).toBeGreaterThan(finishOf(design).order.indexOf('roundover'));
    expect(into.filter((s) => s.finish === 'groove').map((s) => [s.title, s.warning, !!s.groovePath])).toEqual([['Juice groove', 'A juice groove 3/8″ from the edge would cut into the 1/2″ rounded edge.', false]]);
    expect(atOrigin(into)).toEqual([ATTACH, 'Inlay: cut the pockets with BenchPilot', 'Inlay: insert the inlay']);
    expect(into.find((s) => s.title === ATTACH)!.summary).not.toContain('attached once for everything cut in this face');
    expect(into.findIndex((s) => s.finish === 'groove')).toBeGreaterThan(into.findIndex((s) => s.title === 'Inlay: make the pieces flush'));
  });

  it('cuts the groove along the line in its file, to the depth in the file and no deeper', () => {
    expect(grooveStages.map((s) => s.title)).toEqual(['Juice groove: cut the groove with BenchPilot']);
    const cut = grooveStages[0], text = said(cut);
    // The groove of the epic: a 1/2″ bit, 1/4″ deep, its outer edge 1/2″ in from every edge, which is where the board's 1 1/2″ strips put it.
    expect(cut.groovePath).toMatchObject({ x0: 0.75, x1: 18.15, z0: 0.75, z1: 11.65, width: 0.5, depth: 0.25 });
    expect(cut.summary).toContain('Its outer edge is 1/2″ in from the edge of the board all round.');
    // Three passes of no more than the tenth of an inch this shop has typed for BenchPilot, and no pass a hair deeper than the groove is drawn.
    expect(text).toContain('in 3 passes');
    expect(text).toContain('Switch "Pass Depth" on and set it to 2.54 mm.');
    expect(text).toContain('The depth is the file\'s, and nothing is cut deeper than the groove is drawn.');
    // A cut on the line takes no offset on the Origin: the step sets none, and the screen is drawn with none.
    expect(text).toContain('Groove run: push the Origin by hand over the groove\'s line and check that the cut type on the left of the screen reads "On-line", as the file marks it. An "On-line" cut takes no offset.');
    expect(text).not.toContain('Set "Offset"');
    // The depth is the one the file carries, to the hundredth the screen shows: 6.35 mm, not the 6.3 mm a rule would be given.
    expect(text).toContain('"Depth" should read 6.35 mm: that is the depth in the file');
    expect(text).toContain('it should count 3 passes, none deeper than 2.54 mm');
    expect(text).not.toMatch(/Final pass|hair deeper|tenth of a millimetre|AutoPass/);
    expect(cut.screens).toEqual([{
      name: 'Groove run', type: 'On-line', offset: 'none', depth: '0.25 inch', bit: '⌀0.5 inch', kind: '1/2″ juice groove (round-bottomed)',
      pilot: { file: 'horse - juice groove.svg', paths: 'The groove\'s line', passes: 3, pass: '0.1 inch', depthFrom: 'file', adaptive: true, feed: { said: 'start at about 290 millimetres a minute', shown: 'start ≈ 290 MMPM' } },
    }]);
    // The file is the one a groove cut by hand from a file uses: the line in grey, on the line, with the depth in it.
    expect(said(grooveStages[0])).toContain('choose "horse - juice groove.svg"');
    // It is placed before the bit is fitted and the Origin docked.
    const run1 = ['Tap "Import", then "My Files", and choose "horse - juice groove.svg".', 'Press the green button to place it.', 'Switch the spindle off and unplug it, fit the 1/2″ juice groove (round-bottomed) bit', 'Dock the Origin in BenchPilot', 'Groove run: '].map((start) => cut.actions!.findIndex((a) => a.startsWith(start)));
    expect(run1.every((n) => n >= 0), JSON.stringify(run1)).toBe(true);
    expect(run1).toEqual([...run1].sort((a, b) => a - b));
    expect(grooveSvg(cut.groovePath!, size)).toMatch(/fill="none" stroke="#808080"[^>]* shaper:cutDepth="6\.35mm"/);
    // The Origin's base rides on the work, and the groove is close to the edge.
    expect(text).toContain('Set stock of the board\'s own thickness against every edge of the board that the Origin\'s base will hang past');
    // 0.1″ of the travel Shaper gives is left near to far: to be checked on the tool.
    expect(cut.summary).toContain('BenchPilot\'s reach: Check on tool.');
    expect(text).toContain('which leaves about 15 mm side to side and 2.5 mm near to far');
    expect(cut.warning).toBeUndefined();
  });

  it('cuts every groove from a file: one not lined up with the pattern, which by hand is cut inside a rectangle, and one in the bottom face', () => {
    /** The horse board with its groove changed, and the titles and words of the groove's steps in a shop. */
    const grooved = (patch: Partial<ReturnType<typeof finishOf>['groove']>, tools: Tools) => {
      const changed: Design = { ...design, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, ...patch } } };
      const made = run(changed, names, originFor(tools)).filter((s) => s.finish === 'groove');
      return { made, titles: made.map((s) => s.title.replace('Juice groove: ', '')), words: made.map(said).join('\n') };
    };
    // Not lined up with the pattern: by hand the Origin cuts inside a rectangle drawn on it, and needs no file.
    const byHand = grooved({ align: false }, withPilotJob(PILOT_SHOP, 'groove', false));
    expect(byHand.titles).toEqual(['rout the groove']);
    expect(byHand.made[0].actions![0]).toBe('Tap "Design", then "Create", then "Rectangle".');
    // BenchPilot follows a line, so the same groove is cut from its file, as a groove lined up is.
    const plain = grooved({ align: false }, PILOT_SHOP);
    expect(plain.titles).toEqual(['cut the groove with BenchPilot']);
    expect(plain.made[0].actions![0]).toBe('Tap "Import", then "My Files", and choose "horse - juice groove.svg".');
    expect(plain.words).not.toMatch(/rectangle/);
    expect(plain.made[0].groovePath).toMatchObject(byHand.made[0].groovePath!);
    expect(plain.made[0].summary).toContain('Its outer edge is 3/4″ in from the edge of the board all round.');
    // In the bottom face the board is turned over on its length: bottom face up, edge A toward the person, end A still on their left.
    const under = grooved({ side: 'bottom' }, PILOT_SHOP);
    expect(under.titles).toEqual(['Attach the board to the Workstation', 'cut the groove with BenchPilot']);
    expect(under.made[1].summary).toContain('Cut the juice groove in the bottom face with BenchPilot');
    expect(under.words).toContain('bottom face up, with edge B toward the Workstation\'s tape, edge A toward you and end A on your left');
    expect(under.words).toContain('from 19 mm to 296 mm from edge B, the edge away from you');
    expect(under.words).toContain('It is the whole bottom face of the board with the middle of the groove drawn on it');
    // The picture is made from the same plan as those words.
    const drawn = groovePlan(under.made[1].groovePath!, size, origin);
    expect([drawn.face, drawn.near, drawn.left]).toEqual(['bottom', 'A', 'A']);
    expect(drawn.span.y0 * 25.4).toBeCloseTo(19.05, 2);
  });

  it('cut with BenchPilot, the pictures still show the pieces on their wood and the trial\'s pocket in its scrap', () => {
    const real = inlayAsBuilt(finishOf(design).inlay, design.built?.inlay);
    const rout = inlayStages.find((s) => s.title === 'Inlay: rout the Yellowheart pieces with BenchPilot')!;
    expect(rout.beside).toHaveLength(1);
    expect(rout.besideCuts).toHaveLength(1);
    expect(rout.besideCuts![0].kerf).toBe(origin.detailBit);
    expect(rout.besideCuts![0].outlines.length).toBeGreaterThan(0);
    expect(inlayStages.filter((s) => s.besideCuts)).toEqual([rout]);
    const trial = run({ ...design, finish: { ...design.finish!, inlay: { ...design.finish!.inlay!, test: true } } }, names, origin).filter((s) => s.title.startsWith('Test Inlay: '));
    const test = testPockets(real, [inlayStages[0].size[0], inlayStages[0].size[2]], origin.detailBit)!;
    // The scrap is in the wood there is most of in the board, and its pocket is on it in the step that builds it.
    expect(trial.map((s) => s.beside![0].pieces[0].species)).toEqual(['walnut', 'walnut']);
    const pocket = [{ outlines: test.shapes.map((s) => s.d) }];
    // Tried, the Yellowheart piece stands in the walnut's pocket.
    expect(trial.map((s) => s.besideCuts)).toEqual([pocket, [{ ...pocket[0], woods: ['yellowheart'], stands: real.stock - real.depth / 4 }]]);
  });

  it('with "Cut Test Pocket" ticked, makes the trial in scrap with BenchPilot as the board\'s pockets are made: one pocket run from the test file, the pieces tried, and the Origin taken out before the board is scanned', () => {
    const tried = run({ ...design, finish: { ...design.finish!, inlay: { ...design.finish!.inlay!, test: true } } }, names, origin).filter((s) => s.finish === 'inlay');
    const trial = tried.filter((s) => s.title.startsWith('Test Inlay: '));
    const at = tried.findIndex((s) => (s.actions ?? []).some((a) => a.startsWith('Fix the board to the Shelf of the Workstation')));
    expect(tried.slice(at - 2, at)).toEqual(trial);
    expect(trial.map((s) => s.title)).toEqual(['Test Inlay: build the test pocket', 'Test Inlay: verify the inlay fits']);
    // The board's own steps are as they were, but for the offer of a trial in the step that scans the board.
    const rest = tried.filter((s) => !s.title.startsWith('Test Inlay: '));
    const ins = inlayStages.findIndex((s) => s.title === 'Inlay: insert the inlay');
    rest.forEach((s, i) => expect(s, s.title).toEqual(i === 2 ? { ...inlayStages[2], summary: inlayStages[2].summary.replace(/ The fit can be tried in scrap before this: .*? in from its corner\.(?: BenchPilot cannot reach the whole of it either\.)?/, '') } : i === ins ? { ...inlayStages[ins], actions: s.actions, screens: s.screens } : inlayStages[i]));
    // The fit run's settings in that step are the same but for the feed: after a trial it is the trial's, and with none it is a figure to start at.
    expect(rest[ins].screens).toEqual([{ ...inlayStages[ins].screens![0], pilot: { ...inlayStages[ins].screens![0].pilot!, feed: { said: 'the feed the fit run in the test pocket was made at', shown: 'as the trial' } } }]);
    expect(inlayStages[ins].screens![0].pilot!.feed).toEqual({ said: 'start at about 570 millimetres a minute', shown: 'start ≈ 570 MMPM' });
    // After a trial the step that inserts the inlay says first to cut every wall to the offset found, at the feed the trial's fit run was made
    // at, and gives no second feed to choose between. Without a trial it offers the offset, and gives a feed of its own for the fit run.
    const [after, plain] = [rest[ins].actions!, inlayStages[ins].actions!];
    expect(after[0]).toMatch(/^Cut every wall to the "Offset" the test pocket found, before any piece is tried, at the feed the fit run in the test pocket was made at\. If that "Offset" was 0, the walls are there already and this run is not made\. That is the fit run set out below/);
    expect(plain[0]).toMatch(/^If you cut a test pocket and found the offset that fits, cut every wall to it before any piece is tried\. That is the fit run set out below/);
    const fed = plain.findIndex((a) => a.startsWith('The feed rate, '));
    expect(plain[fed - 1]).toMatch(/^Fit run, for a piece that will not start:/);
    expect(after[fed]).toBe('Make this run at the feed the fit run in the test pocket was made at: the "Offset" that fits at one feed may not be the one that fits at another. The feed rate shows at the bottom right of the screen while a cut runs, and is set on the Origin\'s display or with the feedrate knob on the side of BenchPilot.');
    expect(after.filter((a, i) => i !== 0 && i !== fed)).toEqual(plain.filter((a, i) => i !== 0 && i !== fed));
    expect(rest).toHaveLength(inlayStages.length);
    expect(rest[2].summary).not.toContain('test pockets');
    // The scrap is scanned and the file placed by hand, the Origin not yet docked.
    expect(trial[0].summary).toContain('The Origin is not docked in BenchPilot yet: the scan and the placing of the file are done by hand.');
    // Before it is fixed down the scrap is put within BenchPilot's reach, as the board is: the patch the pocket takes is said, since nothing else says where it must lie.
    expect(trial[0].actions![0]).toMatch(/^Before the scrap is fixed down, put it under the middle of BenchPilot's travel: the pocket takes a patch of the scrap about [^,]+ by [^,]+, 1″ in from its corner, and BenchPilot has to carry the bit over all of it\./);
    expect(trial[0].actions![1]).toMatch(/^Fix the scrap to the Shelf of the Workstation/);
    expect(trial[0].summary).toMatch(/ Put "horse - test pockets for BenchPilot\.svg" on the scrap\. It is the same pocket alone, half as deep as the board's: the trial is for the fit round the wall and not for the depth, and a piece started in a shallow pocket lifts out again\./);
    // The pocket run is the board's, from the file of the trial, to half the board's depth: 2 passes of this shop's 0.1 inch where the board takes 3, and BenchPilot's reach said for the scrap.
    const [cut, board] = [trial[0], inlayStages.find((s) => s.title === 'Inlay: cut the pockets with BenchPilot')!];
    expect(board.screens![0]).toMatchObject({ depth: '0.2277 inch', pilot: { passes: 3 } });
    // In the scrap there is no groove's line to leave out, so its paths are every outline; its feed is the board's, which is why it is tried here.
    expect(cut.screens).toEqual([{ ...board.screens![0], depth: '0.1139 inch', pilot: { ...board.screens![0].pilot!, file: 'horse - test pockets for BenchPilot.svg', paths: 'Every outline', passes: 2, feed: { said: 'start at about 290 millimetres a minute', shown: 'start ≈ 290 MMPM' } } }]);
    expect(`${cut.summary} ${cut.actions!.join(' ')}`).not.toMatch(/juice groove/);
    expect(cut.summary).toMatch(/ Cut the pocket in the scrap with BenchPilot and the 1\/8″ up-spiral bit alone, 0\.1139 inch deep\./);
    expect(cut.summary).toMatch(/BenchPilot's reach: Check on tool\. The limits of this BenchPilot have not been measured\. To cut the pockets of the trial cut/);
    expect(cut.actions!.join(' ')).toContain('If the scrap has moved at all, the cuts already made no longer lie where the file has them: start again on a fresh piece of scrap.');
    // Nothing in it speaks of the board but the feed: the trial is cut at the feed the board will be, and says whose wood that feed allows for.
    expect(cut.actions!.filter((a) => !a.startsWith('The feed rate, ')).join(' ')).not.toMatch(/the board/);
    expect(cut.actions!.filter((a) => a.startsWith('The feed rate, '))).toHaveLength(1);
    expect(cut.actions![cut.actions!.length - 1]).toBe('Leave the scrap and the Shelf exactly as they are, and the Origin docked.');
    // Once the file is placed, the actions before the last are the board's own after its file is placed, but for what is said of work that has moved.
    const placed = cut.actions!.findIndex((a) => a.startsWith('Tap "Import", then "My Files", and choose "horse - test pockets for BenchPilot.svg".'));
    expect(placed).toBeGreaterThan(1);
    const boardPlaced = board.actions!.findIndex((a) => a.startsWith('Press the green button to place it.'));
    expect(boardPlaced).toBeGreaterThan(1);
    expect(board.actions!.length - boardPlaced).toBeGreaterThan(4);
    expect(cut.actions!.slice(placed + 1, -1).map((a) => a.replace(/If the scrap has moved.*fresh piece of scrap\./, ''))).toEqual(board.actions!.slice(boardPlaced + 1, -1).filter((a) => !a.startsWith('Take the juice groove out of this run')).map((a) => a.replace(/If the board or the Shelf has moved.*placed again\./, '').replace('each pocket\'s outline in turn, leaving the juice groove\'s line alone, and check', 'each outline in turn and check').replace('"Depth" should read 0.2277 inch', '"Depth" should read 0.1139 inch').replace('it should count 3 passes', 'it should count 2 passes').replace('because some of the wood in this cut is harder', 'because the board, which is cut at the feed this trial is, has wood in it that is harder')));
    // The pieces are tried, and the Origin comes out of BenchPilot: the board is scanned by hand. The depth is the file's, and is given in the shop's millimetres.
    const verify = trial[1];
    expect(said(verify)).toContain('Try the piece in the pocket cut for it in the scrap.');
    expect(said(cut)).toContain('bit alone, 2.89 mm deep.');
    expect(said(verify)).toContain('The pocket is half as deep as the board\'s, which is enough to show the fit: the depth is not tried here.');
    expect(said(verify)).not.toMatch(/depth rod|Check how deep/);
    expect(said(verify)).toContain('is cut wider by 0.03 mm at a time');
    expect(said(verify)).not.toMatch(/inch|″|to within/);
    // The run that cuts a tight pocket wider is in this step, with the Origin's screen for it: an "Inside" cut of the one outline from the trial's
    // file, the first fit step outward, at the depth that file sets. The owner, at the bench, had to ask which cut type it was.
    expect(verify.screens).toEqual([{ ...cut.screens![0], name: 'Fit run', type: 'Inside', offset: expect.stringMatching(/^−0\.0011\d* inch$/), pilot: { ...cut.screens![0].pilot!, paths: 'One outline: the tight piece\'s', feed: { said: 'start at about 570 millimetres a minute', shown: 'start ≈ 570 MMPM' } } }]);
    expect(showStep(verify.screens![0].offset, 'inlay', write)).toBe('−0.03 mm');
    expect(said(verify)).toContain('Fit run, for a piece that will not start: push the Origin by hand over that piece\'s outline, set its cut type, on the left of the screen, to "Inside", set "Offset" to −0.03 mm, and leave "Depth" at 2.89 mm, which the file sets.');
    expect(said(verify)).toContain('The cut type for a fit is "Inside", and neither "On-line" nor "Outside".');
    expect(said(verify)).toContain('make the fit run again at −0.06 mm, then −0.09 mm');
    expect(said(verify)).toContain('it should count 2 passes');
    expect(said(verify)).toContain('If the scrap has moved at all');
    // It has a picture too: the scrap with the piece standing in its pocket.
    expect(verify.besideCuts![0].woods).toEqual(['yellowheart']);
    expect(verify.actions![verify.actions!.length - 2]).toBe('Write down the "Offset" at which the piece starts, or 0 if it started as first cut. It is the "Offset" the pockets in the board are fitted from. Write down the feed the fit run was made at with it: the board\'s walls are cut to that "Offset" at the same feed.');
    // The fit run has a feed to start at, twice the pocket run's since it only skims the wall, and the board's fit run is to be made at whatever feed this one is.
    const feeds = [cut, verify].map((s) => /Start this cut at about (\d+) millimetres a minute\./.exec(s.actions!.find((a) => a.startsWith('The feed rate, '))!)![1]);
    expect(feeds).toEqual(['290', '570']);
    expect(verify.actions![verify.actions!.findIndex((a) => a.startsWith('The feed rate, ')) + 1]).toBe('Whatever feed the fit run is made at here, make it at the same feed in the board: the "Offset" that fits at one feed may not be the one that fits at another.');
    expect(verify.actions![verify.actions!.length - 1]).toBe('Lift the latches on the left and right of the dock by their finger handles, and pull the Origin away. Then take the scrap off the Workstation. Keep the scrap: its pockets show how the fit was found.');
    for (const s of trial) {
      for (const screen of s.screens ?? []) expect(s.actions!.filter((a) => a.startsWith(`${screen.name}:`) || a.startsWith(`${screen.name},`)), `${s.title}: ${screen.name}`).toHaveLength(1);
      // The board is not drawn with pockets while they are only in scrap.
      expect(s.inlay, s.title).toBeUndefined();
      expect(`${s.summary} ${(s.actions ?? []).join(' ')} ${s.warning ?? ''}`, s.title).not.toMatch(/\b(front|rear)\b|\bthe back\b/);
    }
    // The hints are the trial's own: the scrap's wood, the untried guides on the run BenchPilot makes, and no offer of a trial on the step that scans the board.
    const all = run({ ...design, finish: { ...design.finish!, inlay: { ...design.finish!.inlay!, test: true } } }, names, origin);
    expect(hintsFor(trial[0], all)).toHaveLength(5);
    expect(hintsFor(trial[0], all)[0]).toMatch(/^The offset that fits changes with the wood: a pocket in soft scrap gives a little where a harder board will not\./);
    // The pockets are near the corner of a small piece: what the Origin's base rides on there is said.
    expect(hintsFor(trial[0], all)[1]).toMatch(/^The pockets are only 1″ in from the corner of the scrap, so the Origin's base hangs past its edges there/);
    expect(hintsFor(trial[0], all)[2]).toMatch(/^The last moment a wrong placing costs nothing is before the first cut\./);
    expect(hintsFor(trial[0], all)[3]).toMatch(/^The steps for BenchPilot are written from Shaper's guides and have not been tried at a bench\./);
    expect(hintsFor(trial[1], all).join(' ')).not.toContain('its pocket is too small');
    expect(hintsFor(trial[1], all)[0]).toMatch(/^The test pocket is half as deep as the board's, on purpose\. A piece that starts in it fits/);
    expect(hintsFor(trial[1], all).join(' ')).not.toMatch(/too shallow|Z Touch/);
    expect(hintsFor(trial[1], all)[1]).toMatch(/^If anything else is wrong with the fit, adjust what needs it/);
    expect(hintsFor(trial[1], all).join(' ')).toContain('Too tight at one offset and a little loose at the next is common');
    expect(hintsFor(rest[2], all).join(' ')).not.toContain('cut a test pocket in scrap before you touch the board');
    expect(hintsFor(inlayStages[2], stages)[0]).toContain('cut a test pocket in scrap before you touch the board');
  });

  it('says of every cut whether BenchPilot can reach it, names each run once, and never says "front" or "rear"', () => {
    const cutting = [...inlayStages, ...grooveStages].filter((s) => s.screens);
    expect(cutting.map((s) => s.title)).toEqual(['Inlay: rout the Yellowheart pieces with BenchPilot', 'Inlay: cut the pockets with BenchPilot', 'Inlay: insert the inlay', 'Juice groove: cut the groove with BenchPilot']);
    for (const s of cutting) {
      // Every run on a screen is a run the step makes, named the same.
      for (const screen of s.screens!) expect(s.actions!.filter((a) => a.startsWith(`${screen.name}:`) || a.startsWith(`${screen.name},`)), `${s.title}: ${screen.name}`).toHaveLength(1);
      expect(s.screens!.every((screen) => screen.pilot)).toBe(true);
    }
    for (const s of cutting.filter((c) => c.title !== 'Inlay: insert the inlay')) expect(s.summary, s.title).toMatch(/BenchPilot's reach: Check on tool\. The limits of this BenchPilot have not been measured\./);
    for (const s of [...inlayStages, ...grooveStages]) expect(`${s.summary} ${(s.actions ?? []).join(' ')} ${s.warning ?? ''}`, s.title).not.toMatch(/\b(front|rear)\b|\bthe back\b/);
    // The hint that these steps are from Shaper's guides and untried is on each step BenchPilot cuts, and names no side either.
    for (const s of cutting.filter((c) => c.title !== 'Inlay: insert the inlay')) expect(hintsFor(s, stages).filter((h) => /^The steps for BenchPilot are written from Shaper's guides and have not been tried at a bench\./.test(h)), s.title).toHaveLength(1);
    expect(hintsFor(inlayStages[2], stages)[0]).toContain('"horse - test pockets for BenchPilot.svg"');
  });

  it('checks BenchPilot before every run, and says once in each step what to do with a run that stops: the pieces\' two runs, the pockets, the fit and the groove', () => {
    const cutting = [...inlayStages, ...grooveStages].filter((s) => s.screens);
    expect(cutting).toHaveLength(4);
    for (const s of cutting) {
      /** Where in the step's actions those that start with some words are. */
      const places = (words: string) => s.actions!.map((a, i) => (a.startsWith(words) ? i : -1)).filter((i) => i >= 0);
      const starts = places('Switch the dust extractor and the spindle on, tap "Start Cut"'), checks = places('Check that BenchPilot is still fastened down');
      // One run for each screen, and one check before each: after the run before it, so the clean run of the pieces has its own.
      expect(starts, s.title).toHaveLength(s.screens!.length);
      expect(checks, s.title).toHaveLength(starts.length);
      starts.forEach((at, n) => {
        expect(checks[n], s.title).toBeLessThan(at);
        if (n) expect(checks[n], s.title).toBeGreaterThan(starts[n - 1]);
      });
      // As Shaper's safety guide has it: fastened down, and the Origin powered through the Emergency Stop Box.
      expect(s.actions![checks[0]], s.title).toBe('Check that BenchPilot is still fastened down, by its mounting hardware or by clamps, and cannot rock or slide: driven far toward you, one that is loose can tip. '
        + 'Check that the Origin\'s power cord is plugged into the outlet on the Emergency Stop Box, and not into the wall or a dust extractor: only then does the Emergency Stop cut the power to the Origin.');
      // A run that stops: the spindle off and the cause found, once, after the last run. Going on is a second action, and ends with the spindle switched off as every run does.
      const stops = places('If a run stops before its end, switch the spindle off and find out why before anything else is done.'), resumes = places('To go on with a run that stopped, once nothing is loose and nothing has moved:');
      expect(stops, s.title).toHaveLength(1);
      expect(resumes, s.title).toEqual([stops[0] + 1]);
      expect(stops[0], s.title).toBeGreaterThan(starts[starts.length - 1]);
      expect(s.actions![resumes[0]], s.title).toMatch(/check that what is already cut still shows in blue on the screen\. .* Stay beside it until it stops, within reach of the Emergency Stop, .* Then switch the spindle off\.$/);
      // No action switches the spindle on that does not also watch the run and switch it off: nothing sends a stopped run straight back to cutting.
      for (const a of s.actions!) if (/switch the (dust extractor and the )?spindle on/i.test(a)) expect(a, s.title).toMatch(/Stay beside it until it stops.* Then switch the spindle off\.$/);
    }
    // On a bench it is the clamps and the tape that may have moved.
    const bench = run(design, names, originFor({ ...PILOT_SHOP, shaper: { ...PILOT_SHOP.shaper, workstation: false } }));
    expect(bench.find((s) => s.title === 'Inlay: cut the pockets with BenchPilot')!.actions!.join('\n')).toContain('If the board, a clamp or the tape has moved at all, the Origin no longer knows where the board is');
  });

  it('gives "Pass Depth" as a setting of the Origin, never brought onto the board\'s rounding, and counts the passes from the figures as they are entered', () => {
    const { built: _measured, ...asDesigned } = design;
    /** The horse board as designed, its pockets 3/16″ deep in 1/4″ wood, written in a notation at a rounding. */
    const written = (notation: 'fraction' | 'metric', rounding: number): Design =>
      ({ ...asDesigned, dimensions: { ...asDesigned.dimensions!, notation, rounding }, finish: { ...finishOf(design), inlay: { ...finishOf(design).inlay, depth: 0.1875, stock: 0.25 } } });
    /** A shop whose "Pilot pass depth" is `pass`, its Origin read in `measure`. */
    const shopAt = (pass: number, measure: Tools['tools']['shaperOrigin']['measure']): Tools =>
      ({ ...PILOT_SHOP, tools: { ...PILOT_SHOP.tools, shaperOrigin: { have: true, measure } }, shaper: { ...PILOT_SHOP.shaper, pilot: { ...PILOT_SHOP.shaper.pilot, pass } } });
    /** The steps BenchPilot cuts of a board in a shop, each with its words as the Origin is read. */
    const cutsOf = (board: Design, tools: Tools) => {
      const by = writeWith(tools, unitsOf(board));
      return run(board, names, originFor(tools, unitsOf(board))).filter((s) => s.finish === 'inlay' && s.screens)
        .map((s) => ({ s, words: [s.summary, ...s.actions!].map((t) => showStep(t, s.job, by, s.exact)).join('\n') }));
    };
    // 3/32″ on a board written in sixteenths, the Origin read as the board is written: the setting is 0.0938 inch, not the 1/8″ the board's rounding would make of it.
    const sixteenths = cutsOf(written('fraction', 1 / 16), shopAt(0.09375, 'board'));
    expect(sixteenths.map((c) => c.s.title)).toEqual(['Inlay: rout the Yellowheart pieces with BenchPilot', 'Inlay: cut the pockets with BenchPilot', 'Inlay: insert the inlay']);
    for (const { s, words } of sixteenths) {
      if (s.title !== 'Inlay: insert the inlay') expect(words, s.title).toContain('Switch "Pass Depth" on and set it to 0.0938 inch.');
      expect(words, s.title).toMatch(/it should count \d+ pass(es)?, none deeper than 0\.0938 inch\./);
      expect(words, s.title).not.toMatch(/Pass Depth" on and set it to 1\/8″|none deeper than 1\/8″/);
      for (const screen of s.screens!) expect(screen.pilot!.pass, s.title).toBe('0.0938 inch');
    }
    // A pocket 3/16″ deep at 0.0938 inch a pass is two passes.
    expect(sixteenths[1].words).toContain('it should count 2 passes, none deeper than 0.0938 inch.');
    expect(sixteenths[1].s.screens![0].pilot!.passes).toBe(2);
    // The same shop with the Origin read in millimetres enters that pass as 2.38 mm, a hair less: 4.76 mm of depth is then three passes, and the step counts three.
    const inMm = cutsOf(written('fraction', 1 / 16), shopAt(0.09375, 'metric'));
    expect(inMm[1].words).toContain('Switch "Pass Depth" on and set it to 2.38 mm.');
    expect(inMm[1].words).toContain('it should count 3 passes, none deeper than 2.38 mm.');
    expect(inMm[1].s.screens![0].pilot!.passes).toBe(3);
    // 1/64″ on a board written to the millimetre: 0.4 mm, not the 0 mm the rounding would make of it, and the count is that of 0.4 mm passes.
    const wholeMm = cutsOf(written('metric', 1 / 25.4), shopAt(0.015625, 'board'));
    for (const { s, words } of wholeMm) {
      if (s.title !== 'Inlay: insert the inlay') expect(words, s.title).toContain('Switch "Pass Depth" on and set it to 0.4 mm.');
      expect(words, s.title).toMatch(/it should count \d+ passes, none deeper than 0\.4 mm\./);
      expect(words, s.title).not.toMatch(/set it to 0 mm|none deeper than 0 mm/);
    }
    expect(wholeMm[1].words).toContain('it should count 12 passes, none deeper than 0.4 mm.');
    // The juice groove's pass is a setting too, and the same one: 0.1 inch on an Origin read in inches, whatever the board is rounded to.
    const grooveOf = (board: Design, tools: Tools) => {
      const s = run(board, names, originFor(tools, unitsOf(board))).find((x) => x.title === 'Juice groove: cut the groove with BenchPilot')!;
      return [s.summary, ...s.actions!].map((t) => showStep(t, s.job, writeWith(tools, unitsOf(board)), s.exact)).join('\n');
    };
    expect(grooveOf(written('fraction', 1 / 16), shopAt(0.1, 'board'))).toContain('Switch "Pass Depth" on and set it to 0.1 inch.');
    // Written to the millimetre the groove is 6 mm deep, and the pass is still the 2.54 mm entered on the Origin: three passes.
    expect(grooveOf(written('metric', 1 / 25.4), shopAt(0.1, 'board'))).toContain('it should count 3 passes, none deeper than 2.54 mm.');
  });

  it('keeps "Pass Depth" to the width of a bit narrower than the shop\'s figure, in every run of the pieces, the pockets and the fit, and says why', () => {
    // A 1/16″ detail bit in a shop whose Pilot pass depth is 0.1″, set for a 1/8″ bit. The horse is too fine in places for neither: a plain pocket is cut here.
    const tools: Tools = { ...PILOT_SHOP, tools: { ...PILOT_SHOP.tools, shaperOrigin: { have: true, measure: 'decimal' } }, shaper: { ...PILOT_SHOP.shaper, detailBit: 0.0625 } };
    const { built: _measured, ...asDesigned } = design;
    const board: Design = { ...asDesigned, finish: { ...finishOf(design), inlay: { ...finishOf(design).inlay, depth: 0.2, stock: 0.25 } } };
    const cuts = run(board, names, originFor(tools, unitsOf(board))).filter((s) => s.finish === 'inlay' && s.screens);
    expect(cuts.map((s) => s.title)).toEqual(['Inlay: rout the Yellowheart pieces with BenchPilot', 'Inlay: cut the pockets with BenchPilot', 'Inlay: insert the inlay']);
    for (const s of cuts) {
      const words = s.actions!.join('\n');
      // Every run is set to the bit's width, on the screen's table and in the count.
      for (const screen of s.screens!) expect(screen.pilot!.pass, `${s.title}: ${screen.name}`).toBe('0.0625 inch');
      expect(words, s.title).toMatch(/none deeper than 0\.0625 inch\./);
      expect(words, s.title).not.toMatch(/none deeper than 0\.1 inch|set it to 0\.1 inch/);
      // Where the setting is made, the step says why it is not the figure under Tools.
      if (s.title !== 'Inlay: insert the inlay') {
        expect(words, s.title).toContain('Switch "Pass Depth" on and set it to 0.0625 inch, the width of this bit, which is where the Origin itself starts it: the 0.1 inch set under Tools is more than the bit is wide.');
      }
    }
    // A pocket 0.2″ deep at 1/16″ a pass is four passes, where the shop's 0.1″ would have made it two.
    expect(cuts[1].screens![0].pilot!.passes).toBe(4);
    expect(cuts[2].screens![0].pilot!.passes).toBe(4);
    // A bit as wide as the shop's figure or wider is given that figure, and nothing is said of the bit.
    expect(inlayStages[3].actions!.join('\n')).toContain('Switch "Pass Depth" on and set it to 0.1 inch. Switch "Adaptive Speed"');
    // The juice groove's pass is kept to its own bit the same way: a Pilot pass depth of 3/4″ is cut at the 1/2″ its bit is wide.
    const deep: Tools = { ...tools, shaper: { ...PILOT_SHOP.shaper, pilot: { ...PILOT_SHOP.shaper.pilot, pass: 0.75 } } };
    const groove = run(design, names, originFor(deep, unitsOf(design))).find((s) => s.title === 'Juice groove: cut the groove with BenchPilot')!;
    expect(groove.actions!.join('\n')).toContain('Switch "Pass Depth" on and set it to 0.5 inch, the width of this bit, which is where the Origin itself starts it: the 0.75 inch set under Tools is more than the bit is wide.');
    expect(groove.screens![0].pilot).toMatchObject({ pass: '0.5 inch', passes: 1 });
    expect(grooveStages[0].actions!.join('\n')).not.toContain('the width of this bit');
    // Cutting by hand keeps its own deepest pass: nothing of this is said there.
    const byHand = run(board, names, originFor(withPilot(tools, false), unitsOf(board))).filter((s) => s.finish === 'inlay');
    expect(byHand.map((s) => (s.actions ?? []).join('\n')).join('\n')).not.toContain('the width of this bit');
  });

  it('with no pass depth typed, sets every run in Pilot Mode to the width of its own bit, and cuts the juice groove as Pilot Mode does and not as a hand does', () => {
    // The shop as Tools gives it: nothing typed for "Pilot pass depth", so a pass is as deep as its bit is wide, which is where the Origin starts "Pass Depth".
    expect(withPilot(withGrooveBy(DEFAULT_TOOLS, true), true, true).shaper.pilot.pass).toBeNull();
    const shop: Tools = { ...PILOT_SHOP, shaper: { ...PILOT_SHOP.shaper, pilot: { ...PILOT_SHOP.shaper.pilot, pass: null } } };
    const by = writeWith(shop, unitsOf(design));
    const made = run(design, names, originFor(shop, unitsOf(design)));
    /** A step's words as this shop reads them. */
    const words = (s: Stage) => [s.summary, ...s.actions!].map((t) => showStep(t, s.job, by, s.exact)).join('\n');
    const why = ', the width of this bit, which is where the Origin itself starts it.';
    // The inlay's 1/8″ bit: 3.18 mm a pass on an Origin read in millimetres, in every run of the pieces and the pockets.
    for (const title of ['Inlay: rout the Yellowheart pieces with BenchPilot', 'Inlay: cut the pockets with BenchPilot']) {
      const s = made.find((x) => x.title === title)!;
      expect(words(s), title).toContain(`Switch "Pass Depth" on and set it to 3.18 mm${why}`);
      expect(words(s), title).toMatch(/none deeper than 3\.18 mm\./);
      expect(words(s), title).not.toContain('set under Tools');
      for (const screen of s.screens!) expect(screen.pilot!.pass, `${title}: ${screen.name}`).toBe('0.125 inch');
    }
    // The groove's 1/2″ bit: 12.7 mm a pass, so a groove 1/4″ deep is one pass, where the tenth of an inch typed in the other shop made it three.
    const title = 'Juice groove: cut the groove with BenchPilot';
    const groove = made.find((s) => s.title === title)!;
    expect(words(groove)).toContain('all the way round, in 1 pass.');
    expect(words(groove)).toContain(`Switch "Pass Depth" on and set it to 12.7 mm${why}`);
    expect(words(groove)).toContain('it should count 1 pass, none deeper than 12.7 mm.');
    expect(groove.screens![0].pilot).toMatchObject({ passes: 1, pass: '0.5 inch', depthFrom: 'file' });
    expect(words(groove)).not.toMatch(/Final pass|hair deeper|AutoPass/);
    // The groove pass under Tools is for a hand feeding the wide bit. BenchPilot's groove is the same whatever that is set to.
    const shallow: Tools = { ...shop, shaper: { ...shop.shaper, groovePass: 0.04 } };
    expect(run(design, names, originFor(shallow, unitsOf(design))).find((s) => s.title === title)!.actions).toEqual(groove.actions);
    // Taken back into the hand, the groove goes down by that groove pass again: 2 mm at a time, four passes and one to clean the bottom.
    const hand = (tools: Tools) => run(design, names, originFor(withPilotJob(tools, 'groove', false), unitsOf(design))).find((s) => s.title === 'Juice groove: rout the groove')!;
    expect(hand(shop).screens!.map((s) => s.name)).toEqual(['Pass 1 of 4', 'Pass 2 of 4', 'Pass 3 of 4', 'Pass 4 of 4', 'Final pass']);
    expect(hand(shallow).screens!.length).toBe(8);
    // And by hand too no pass is deeper than the bit is wide: a groove pass of 3/4″ is the 1/2″ bit's own width, and the 1/4″ groove one pass.
    expect(hand({ ...shop, shaper: { ...shop.shaper, groovePass: 0.75 } }).screens!.map((s) => s.name)).toEqual(['Pass 1 of 1', 'Final pass']);
    // With AutoPass that is the figure it is given: "Pass Depth" at the bit's 1/2″, not the 3/4″ under Tools.
    const auto = hand({ ...shop, shaper: { ...shop.shaper, groovePass: 0.75, autoPass: true } });
    expect(auto.actions!.join('\n')).toContain('set "Pass Depth" to 1/2″: 1 pass.');
    expect(auto.actions!.join('\n')).not.toContain('3/4″');
    expect(auto.screens![0]).toMatchObject({ name: 'Every pass but the last', auto: '1/2″' });
  });

  it('says of a down-spiral bit in Pilot Mode to stop a run that packs with dust, since its passes follow each other with no stop between them', () => {
    const down: Tools = { ...PILOT_SHOP, shaper: { ...PILOT_SHOP.shaper, detailFlute: 'down' } };
    const made = run(design, names, originFor(down)).filter((s) => s.finish === 'inlay');
    const pieces = made.find((s) => s.title === 'Inlay: rout the Yellowheart pieces with BenchPilot')!, pockets = made.find((s) => s.title === 'Inlay: cut the pockets with BenchPilot')!;
    for (const s of [pieces, pockets]) {
      // Nothing is vacuumed between passes: there is no moment between them with the Origin stopped.
      expect(s.summary, s.title).not.toContain('between passes');
      expect(s.summary, s.title).toContain('Pilot Mode makes the passes of a run one after another with no stop between them.');
      expect(s.summary, s.title).toMatch(/If dust is packing the (cut|pocket), stop the run, switch the spindle off and wait for the bit to stop turning, vacuum, and go on with the run as a run that stopped is gone on with\./);
    }
    // The pieces are two runs, and are vacuumed between those. The pockets are one.
    expect(pieces.summary).toContain('keep the dust extractor on, and vacuum the cut out between the runs, with the spindle off.');
    expect(pockets.summary).toContain('A down-spiral bit presses its dust down into the pocket: keep the dust extractor on. Pilot Mode makes');
    // A bit that lifts its dust has nothing of this said.
    expect(inlayStages[3].summary).not.toContain('dust is packing');
    // Cut by hand a pass ends with the Origin in the hand and the bit lifted, and the pocket is vacuumed between passes as before.
    const byHand = run(design, names, originFor(withPilot(down, false))).filter((s) => s.finish === 'inlay');
    expect(byHand.map((s) => s.summary).join('\n')).toContain('out between passes');
  });

  it('says in the fit step how far an offset can go when measured limits leave little room, and nothing of it when they leave plenty', () => {
    /** The fit step's actions with limits measured on the Workstation and the board at a place. */
    const fitWith = (limits: TypedLimits, board: PilotPlace['board']) => run(design, names, originFor(measured(limits, board))).find((s) => s.title === 'Inlay: insert the inlay')!.actions!.map((a) => showStep(a, 'inlay', write, true));
    const plan = inlayPilot(inlay, size, originFor(measured({ left: 0, right: 18, rear: 0, front: 11 })))!.pockets;
    // A limit toward the person 0.02″ past where the middle of the bit goes for the pockets, which is 0.51 mm: an offset is said to go as far as the
    // thousandth of an inch below that, 0.019″, which the Origin read in millimetres has as 0.48 mm.
    const tight = { left: 0, right: 18, rear: 0, front: plan.span.y1 + 0.02 };
    const little = fitWith(tight, [0, 0]);
    expect(little.filter((a) => a.startsWith('Where the board lies, the limits measured on this BenchPilot leave room for an offset as far as'))).toEqual([
      'Where the board lies, the limits measured on this BenchPilot leave room for an offset as far as −0.48 mm and no further: the least room is on the side toward you. Set no offset beyond that.',
    ]);
    expect(little.some((a) => a.startsWith('With the spindle off, push the Origin by hand right round that outline'))).toBe(false);
    // With inches of room nothing is said of it: no fit offset comes near.
    const plenty = fitWith({ left: 0, right: 18, rear: 0, front: 11 }, [0, 0]);
    expect(plenty.some((a) => /leave room for an offset|push the Origin by hand right round that outline/.test(a))).toBe(false);
    // Limits measured and the board not placed: the reach is not known where the board lies, so the way is tried by hand, as with nothing measured.
    expect(fitWith({ left: 0, right: 18, rear: 0, front: 11 }, [null, null]).some((a) => a.startsWith('With the spindle off, push the Origin by hand right round that outline'))).toBe(true);
  });

  it('levels the larger shelf of the Shelf Upgrade Kit with its leg, and the Workstation\'s own shelf without one', () => {
    /** The words of every step that fixes work to the Shelf, in a shop. */
    const levelled = (tools: Tools) => run(design, names, originFor(tools)).filter((s) => (s.actions ?? []).some((a) => a.startsWith('Bring the top of the'))).map((s) => ({ title: s.title, actions: s.actions! }));
    const kit: Tools = { ...PILOT_SHOP, shaper: { ...PILOT_SHOP.shaper, pilot: { ...PILOT_SHOP.shaper.pilot, shelf: 'upgrade' } } };
    const withKit = levelled(kit), own = levelled(PILOT_SHOP);
    // The wood for the pieces is fixed to the Shelf and levelled, and so is the board, once for the pockets and the groove.
    expect(withKit.map((s) => s.title)).toEqual(['Inlay: rout the Yellowheart pieces with BenchPilot', 'Attach the board to the Workstation']);
    expect(own.map((s) => s.title)).toEqual(withKit.map((s) => s.title));
    for (const s of withKit) {
      // As the kit's manual has it: the Shelf pushed up to the bar and locked with the leg hanging, the leg stood on the floor, then the dial.
      const order = ['With the Adjustable Support Leg hanging clear of the floor, fit the Support Bar in its levelling position above the Shelf and clamp it at both ends', 'Release the Lock Handle, push the whole Shelf up', 'fasten the Lock Handle',
        'Press the Coarse Adjustment Button on the Adjustable Support Leg and lower the leg until its Base stands on the floor.', 'look from the side for a gap under the bar: turn the Fine Adjustment Dial on the leg until there is none', 'Take the Support Bar away.', '"Start Scan"'];
      const text = s.actions.join('\n'), found = order.map((words) => text.indexOf(words));
      expect(found.every((n) => n >= 0), `${s.title} ${JSON.stringify(found)}`).toBe(true);
      expect([...found].sort((a, b) => a - b), s.title).toEqual(found);
      expect(text, s.title).not.toContain('move the Lock Handle to "Adjustable"');
      expect(text, s.title).not.toMatch(/\b(front|rear)\b|\bthe back\b/);
    }
    // The Workstation's own shelf has no leg: nothing is said of one.
    for (const s of own) {
      expect(s.actions.join('\n'), s.title).toContain('move the Lock Handle to "Adjustable", slide the Shelf up');
      expect(s.actions.join('\n'), s.title).not.toMatch(/Support Leg|Fine Adjustment Dial|Coarse Adjustment Button/);
    }
    // The shelf is asked of a shop with a BenchPilot: with it taken out, the steps cut by hand are the ones written before there was one.
    expect(run(design, names, originFor(withPilot(kit, false)))).toEqual(run(design, names, originFor(withPilot(PILOT_SHOP, false))));
    // Still in the shop with both jobs cut by hand, the shelf is the kit's all the same, and is levelled as the kit's: for the pieces' wood, and for the board once.
    const hand = run(design, names, originFor(withPilotJob(withPilotJob(kit, 'inlay', false), 'groove', false)));
    expect(hand.some((s) => /BenchPilot/.test(`${s.title} ${s.summary}`))).toBe(false);
    expect(hand.filter((s) => (s.actions ?? []).some((a) => a.includes('Fine Adjustment Dial'))).map((s) => s.title)).toEqual(['Inlay: rout the Yellowheart pieces', 'Attach the board to the Workstation']);
  });

  it('lowers the probe to the flat part of an edge that is already shaped, and says how to set the grid from square edges', () => {
    const PROBE = 'Press the green button to lower the probe until it is beside';
    /** The action that lowers the probe in a step that sets the grid, as the Origin read in millimetres has it. */
    const probe = (s: Stage) => showStep(s.actions!.find((a) => a.includes(PROBE))!, s.job, write, s.exact);
    const ATTACH = 'Attach the board to the Workstation';
    /** The horse board without its inlay and with its finishing changed, and the step that attaches it for the groove: the one that sets the grid. */
    const gridOf = (patch: Partial<ReturnType<typeof finishOf>>, setup = origin) => {
      const made = run({ ...design, finish: { ...finishOf(design), inlay: { ...finishOf(design).inlay, on: false }, ...patch } }, names, setup);
      return { made, grid: made.find((s) => s.title === ATTACH)! };
    };
    // A groove with no inlay is cut where its card is, last, after both edges are rounded over 1/4″: the probe goes below the one and stops short of the other.
    const { made: alone, grid } = gridOf({});
    expect(grid.finish).toBe('groove');
    expect(probe(grid)).toContain('until it is beside the flat part of the edge, more than 6.3 mm below the face that is up and no nearer than 6.3 mm to the face that is down, then tap "Set Depth". '
      + 'The edges of the board are already shaped, and a probe that meets the shaped part finds the edge short of where it is.');
    expect(hintsFor(grid, alone)).toHaveLength(2);
    expect(hintsFor(grid, alone)[1]).toContain('The ↑ on this cut\'s card, "Do this earlier", moves the cut ahead of the edge details');
    // The horse's own board is attached first, for its inlay and its groove, from edges that are still square: the probe is lowered beside the edge, and nothing more is said.
    expect(probe(inlayStages[2])).toContain('until it is beside the edge, then tap "Set Depth".');
    expect(probe(inlayStages[2])).not.toContain('shaped');
    expect(hintsFor(inlayStages[2], stages).join(' ')).not.toContain('Do this earlier');
    // Moved after the edge details, the step that attaches it has the hint too, after the others it has.
    const late = run({ ...design, finish: { ...finishOf(design), order: ['corners', 'chamfer', 'roundover', 'inlay', 'groove'] } }, names, origin);
    const lateAttach = late.find((s) => s.title === ATTACH)!;
    expect(probe(lateAttach)).toContain('The edges of the board are already shaped');
    expect(hintsFor(lateAttach, late).slice(-1)[0]).toContain('The ↑ on this cut\'s card, "Do this earlier", moves the cut ahead of the edge details');
    // The groove moved ahead of the edge details: the edges are square when it is cut, and the hint has nothing to say.
    const early = gridOf({ order: ['inlay', 'groove', 'corners', 'chamfer', 'roundover'] });
    expect(probe(early.grid)).not.toContain('shaped');
    expect(hintsFor(early.grid, early.made)).toHaveLength(1);
    expect(hintsFor(early.grid, early.made).join(' ')).not.toContain('Do this earlier');
    // Bottom face up, the detail on the face that is up is the bottom's: 1/8″ there and 1/4″ on the top, which lies down.
    const under = gridOf({ chamfer: { ...finishOf(design).chamfer, size: 0.125 }, groove: { ...finishOf(design).groove, side: 'bottom' } });
    expect(probe(under.grid)).toContain('more than 3.2 mm below the face that is up and no nearer than 6.3 mm to the face that is down');
    // One edge shaped and the other square: only the shaped one is spoken of.
    const top = gridOf({ chamfer: { ...finishOf(design).chamfer, on: false } });
    expect(probe(top.grid)).toContain('until it is beside the flat part of the edge, more than 6.3 mm below the face that is up, then tap "Set Depth".');
    // Cut by hand the grid is set the same way, and says the same.
    const byHand = gridOf({}, originFor(withPilot(PILOT_SHOP, false))).grid;
    expect(probe(byHand)).toBe(probe(grid));
  });

  it('warns of a cut that cannot be reached at the step that fixes the board down, and changes nothing in the design', () => {
    // The limits of the epic's example: 0 to 280 mm near to far, with the board's far edge at zero.
    const short = measured({ left: 0, right: 18, rear: 0, front: mm(280) });
    const out = run(design, names, originFor(short));
    // The board is attached once, for the groove and the pockets: the step that puts it down says what cannot be reached, and so does the cut.
    const groove = out.filter((s) => s.finish === 'groove'), attach = out.find((s) => s.title === 'Attach the board to the Workstation')!;
    expect(groove).toHaveLength(1);
    expect(attach.warning).toMatch(/^BenchPilot cannot reach the groove where the board lies now/);
    expect(showStep(attach.warning!, 'groove', write)).toContain('on the side toward you by 15.91 mm');
    expect(groove[0].warning).toBe(attach.warning);
    expect(groove[0].summary).toMatch(/BenchPilot's reach: Out of reach\.$/);
    // With limits measured the board is put where Tools has it, which is where the reach was checked. The horse's board lies turned end for end.
    expect(attach.actions![0]).toContain('put it where Tools has it');
    expect(attach.actions![0]).toContain('the corner where end B meets edge B, which is the corner away from you on your left, goes on that point');
    // A board whose every cut is in reach has no warning where it is attached.
    expect(inlayStages[2].warning).toBeUndefined();
    // The pockets are well inside the same limits: they fit, and say on which side there is least room.
    const pockets = out.find((s) => s.title === 'Inlay: cut the pockets with BenchPilot')!;
    expect(pockets.summary).toContain('BenchPilot\'s reach: Fits measured limits. With the board where Tools has it, the least room is on the side away from you');
    expect(pockets.warning).toBeUndefined();
    // Nothing is clipped, moved or resized: the groove and the files are what they were.
    expect(groove[0].groovePath).toEqual(grooveStages[0].groovePath);
    expect(shaperFiles(inlay, size, originFor(short), names, 'horse')).toEqual(shaperFiles(inlay, size, origin, names, 'horse'));
  });

  it('switches one job back to the hand and leaves the other with BenchPilot, and with both in the hand is as it was before there was one', () => {
    const before = run(design, names, originFor(withPilot(PILOT_SHOP, false)));
    // Both jobs by hand, the BenchPilot still in the shop: every step is the one written before.
    const hand = run(design, names, originFor(withPilotJob(withPilotJob(PILOT_SHOP, 'inlay', false), 'groove', false)));
    expect(hand).toEqual(before);
    expect(before.some((s) => /BenchPilot/.test(`${s.title} ${s.summary} ${(s.actions ?? []).join(' ')}`))).toBe(false);
    // The groove by hand and the inlay with BenchPilot.
    const mixed = run(design, names, originFor(withPilotJob(PILOT_SHOP, 'groove', false)));
    expect(mixed.filter((s) => s.finish === 'groove')).toEqual(before.filter((s) => s.finish === 'groove'));
    expect(mixed.filter((s) => s.finish === 'inlay').map((s) => s.title)).toEqual(inlayStages.map((s) => s.title));
    expect(mixed.find((s) => s.title === 'Juice groove: rout the groove')!.actions!.join(' ')).toContain('Final pass');
    // On a bench the board is taped and scanned as it is by hand, and the Workstation is not spoken of.
    const bench = run(design, names, originFor({ ...PILOT_SHOP, shaper: { ...PILOT_SHOP.shaper, workstation: false } }));
    const benchInlay = bench.filter((s) => s.finish === 'inlay');
    expect(benchInlay.slice(2, 4).map((s) => s.title)).toEqual(['Tape and scan the board', 'Inlay: cut the pockets with BenchPilot']);
    expect(benchInlay[2].actions!.some((a) => a.startsWith('Lay the board on the bench'))).toBe(true);
    expect(benchInlay.map((s) => `${s.summary} ${(s.actions ?? []).join(' ')}`).join(' ')).not.toContain('Workstation');
    expect(benchInlay[3].summary).toContain('Shaper gives an overall range of about');
  });

  it('changes no board that BenchPilot does not cut: a design with no inlay, and a groove that is the router table\'s', () => {
    const tools = withPilot(DEFAULT_TOOLS, true, true);
    expect(run(defaultDesign(), names, originFor(tools))).toEqual(run(defaultDesign(), names, originFor(DEFAULT_TOOLS)));
    // An old design opens and builds with a BenchPilot in the shop: its groove, given to the Origin, is cut from the file.
    const old = run(defaultDesign(), names, originFor(withPilot(withGrooveBy(DEFAULT_TOOLS, true), true)));
    const cut = old.find((s) => s.title === 'Juice groove: cut the groove with BenchPilot')!;
    expect(cut.screens![0].pilot!.file).toMatch(/ - juice groove\.svg$/);
    expect(old.some((s) => s.error)).toBe(false);
  });
});
