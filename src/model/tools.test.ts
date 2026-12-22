import { afterEach, describe, expect, it, vi } from 'vitest';
import { run, runSteps } from './pipeline';
import { PRESETS } from './presets';
import { loadTools, saveTools } from './storage';
import {
  BEST_SHAPER, DEFAULT_TOOLS, JOB_LIST, NO_PILOT, TOOL_LIST, jobOf, oneMeasure, passFor, resetTools, showMilled, showStep, toolFor, toolsFor, unitsFor, validPilot, validShaper, validTools, writeWith,
  type Tools,
} from './tools';
import { IMPERIAL, showText, unitsOf, type Units } from './units';

/** The default tools with some of them changed. */
const withTools = (patch: Partial<Tools['tools']>, rest: Partial<Tools> = {}): Tools => ({ ...DEFAULT_TOOLS, ...rest, tools: { ...DEFAULT_TOOLS.tools, ...patch } });
/** A shop whose planer reads in millimetres and whose saw reads as the board does. */
const METRIC_PLANER = withTools({ planer: { have: true, measure: 'metric' } });

describe('the tools of the shop', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('take a pass as deep as its bit is wide unless a shallower one is typed, for cutting by hand and for BenchPilot alike', () => {
    // Nothing is typed to begin with: the bit's width is the Origin's own start for "Pass Depth" and what Shaper gives for hardwood.
    expect(BEST_SHAPER.pass).toBeNull();
    expect(NO_PILOT.pass).toBeNull();
    expect(passFor(null, 0.125)).toBe(0.125);
    expect(passFor(null, 0.5)).toBe(0.5);
    // A figure typed is used where it is less than the bit's width, and never where it is more.
    expect(passFor(0.1, 0.125)).toBe(0.1);
    expect(passFor(0.1, 0.0625)).toBe(0.0625);
    // A saved figure is kept. A field left empty is saved as nothing, and so is anything that is not a depth a bit could take.
    expect(validShaper({ pass: 0.0625 }).pass).toBe(0.0625);
    expect(validPilot({ pass: 0.0625 }).pass).toBe(0.0625);
    for (const none of [null, undefined, 0, -1, 5, 'deep', Number.NaN]) {
      expect(validShaper({ pass: none }).pass, String(none)).toBeNull();
      expect(validPilot({ pass: none }).pass, String(none)).toBeNull();
    }
    // Both come back from what was saved as they went in.
    const shop: Tools = { ...DEFAULT_TOOLS, shaper: { ...DEFAULT_TOOLS.shaper, pass: 0.1, pilot: { ...DEFAULT_TOOLS.shaper.pilot, pass: null } } };
    const back = validTools(JSON.parse(JSON.stringify(shop)));
    expect(back.shaper.pass).toBe(0.1);
    expect(back.shaper.pilot.pass).toBeNull();
    const other = validTools(JSON.parse(JSON.stringify({ ...shop, shaper: { ...shop.shaper, pass: null, pilot: { ...shop.shaper.pilot, pass: 0.1 } } })));
    expect(other.shaper.pass).toBeNull();
    expect(other.shaper.pilot.pass).toBe(0.1);
  });

  it('take the two old default pass depths, in tools saved before a pass could be left unsaid, as unsaid, and keep any other figure and anything saved since', () => {
    // Every shop's tools held 1/8″ by hand and 0.1″ in Pilot Mode, typed or not. Saved before lumber had a measurement of its own, which came with the same release, they are nobody's choice.
    const { lumber: _lumber, ...before } = JSON.parse(JSON.stringify({ ...DEFAULT_TOOLS, shaper: { ...DEFAULT_TOOLS.shaper, pass: 0.125, pilot: { ...DEFAULT_TOOLS.shaper.pilot, pass: 0.1 } } }));
    expect(validTools(before).shaper.pass).toBeNull();
    expect(validTools(before).shaper.pilot.pass).toBeNull();
    // A figure that was not the default was typed, and is kept, each on its own.
    const typed = validTools({ ...before, shaper: { ...before.shaper, pass: 0.0625, pilot: { ...before.shaper.pilot, pass: 0.08 } } });
    expect([typed.shaper.pass, typed.shaper.pilot.pass]).toEqual([0.0625, 0.08]);
    const half = validTools({ ...before, shaper: { ...before.shaper, pass: 0.1, pilot: { ...before.shaper.pilot, pass: 0.125 } } });
    expect([half.shaper.pass, half.shaper.pilot.pass]).toEqual([0.1, 0.125]);
    // Saved since, the same two figures are what the shop typed: they come back as they went in, and nothing else of the shop is touched.
    const since = validTools({ ...before, lumber: 'preferred' });
    expect([since.shaper.pass, since.shaper.pilot.pass]).toEqual([0.125, 0.1]);
    expect({ ...validTools(before).shaper, pass: 0.125, pilot: { ...validTools(before).shaper.pilot, pass: 0.1 } }).toEqual(since.shaper);
    // What comes back from the old tools is saved with a lumber measurement, so the next reading changes nothing more.
    expect(validTools(JSON.parse(JSON.stringify(validTools(before))))).toEqual(validTools(before));
  });

  it('start from defaults: the usual tools ticked, each read as the board is written, and every job with a tool that can do it', () => {
    expect(validTools(null)).toEqual(DEFAULT_TOOLS);
    expect(validTools('nonsense')).toEqual(DEFAULT_TOOLS);
    for (const { job } of JOB_LIST) expect(toolsFor(job)).toContain(DEFAULT_TOOLS.jobs[job]);
    for (const { id } of TOOL_LIST) expect(DEFAULT_TOOLS.tools[id].measure).toBe('board');
    expect(oneMeasure(writeWith(DEFAULT_TOOLS, IMPERIAL))).toBe(true);
  });

  it('saved tools are made whole: what is missing or not understood is the default, and a job stays only at a tool that can do it', () => {
    const mended = validTools({ tools: { planer: { have: true, measure: 'metric' }, tableSaw: { have: 'yes', measure: 'furlongs' } }, jobs: { rip: 'planer', crosscut: 'mitreSaw' }, preferred: 'decimal' });
    expect(mended.tools.planer).toEqual({ have: true, measure: 'metric' });
    expect(mended.tools.tableSaw).toEqual(DEFAULT_TOOLS.tools.tableSaw);
    expect(mended.tools.drumSander).toEqual(DEFAULT_TOOLS.tools.drumSander);
    expect(mended.jobs.rip).toBe('tableSaw');
    expect(mended.jobs.crosscut).toBe('mitreSaw');
    expect(mended.preferred).toBe('decimal');
    // Tools saved before lumber had a measurement of its own: it follows the preferred one. One that was set is kept, and nonsense is not.
    expect(mended.lumber).toBe('preferred');
    expect(validTools({ lumber: 'fraction' }).lumber).toBe('fraction');
    expect(validTools({ lumber: 'cords' }).lumber).toBe('preferred');
  });

  it('lumber is written the preferred way until it is given a way of its own, and then that way whatever the board and the tools are read in', () => {
    const metricBoard = { imperial: false, metric: true, decimal: false };
    const inMm = { ...DEFAULT_TOOLS, preferred: 'metric' as const };
    expect(writeWith(DEFAULT_TOOLS, IMPERIAL)('lumber')).toEqual(writeWith(DEFAULT_TOOLS, IMPERIAL)());
    expect(writeWith(inMm, IMPERIAL)('lumber')).toEqual(writeWith(inMm, IMPERIAL)());
    expect(writeWith(inMm, IMPERIAL)('lumber')).toMatchObject({ metric: true, imperial: false });
    // Set to inches, lumber is in inches while the finished board and the glue-ups stay in millimetres, on a board written in millimetres too.
    for (const board of [IMPERIAL, metricBoard]) {
      const yard = writeWith({ ...inMm, lumber: 'fraction' }, board);
      expect(yard('lumber')).toMatchObject({ imperial: true, metric: false, decimal: false });
      expect(yard()).toMatchObject({ metric: true, imperial: false });
    }
    // "As the board is written" is the board's own notation, whatever the preferred measurement is.
    expect(writeWith({ ...inMm, lumber: 'board' }, IMPERIAL)('lumber')).toEqual(IMPERIAL);
    // Reset puts it back.
    expect(resetTools({ ...inMm, lumber: 'fraction' }).lumber).toBe('preferred');
  });

  it('are kept on the machine for every design, and come back as the defaults when nothing or nonsense is kept', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    expect(loadTools()).toEqual(DEFAULT_TOOLS);
    saveTools(METRIC_PLANER);
    expect(loadTools()).toEqual(METRIC_PLANER);
    kept.set([...kept.keys()][0], '{not json');
    expect(loadTools()).toEqual(DEFAULT_TOOLS);
  });

  it('a job is done at the tool chosen for it, or the first one in the shop that can when that one is not', () => {
    expect(toolFor(DEFAULT_TOOLS, 'crosscut')).toBe('tableSaw');
    const mitre = withTools({ mitreSaw: { have: true, measure: 'metric' } }, { jobs: { ...DEFAULT_TOOLS.jobs, crosscut: 'mitreSaw' } });
    expect(toolFor(mitre, 'crosscut')).toBe('mitreSaw');
    // The mitre saw is chosen but no longer ticked: the table saw does it.
    expect(toolFor(withTools({}, { jobs: mitre.jobs }), 'crosscut')).toBe('tableSaw');
    // No tool that flattens: none, and its sizes are written the preferred way.
    const none = withTools({ planer: { have: false, measure: 'metric' } }, { preferred: 'decimal' });
    expect(toolFor(none, 'flatten')).toBeNull();
    expect(writeWith(none, IMPERIAL)('flatten')).toEqual(unitsFor('decimal', IMPERIAL));
  });

  it('with nothing set, every instruction of every starter board reads exactly as it did, in inches and in millimetres', () => {
    const metric: Units = { imperial: false, metric: true, step: 0.5 / 25.4 };
    for (const preset of PRESETS) {
      const design = preset.make();
      for (const board of [unitsOf(design), metric]) {
        const write = writeWith(DEFAULT_TOOLS, board);
        for (const s of runSteps(design)) expect(showStep(s.summary, s.job, write)).toBe(showText(s.summary, board));
      }
    }
  });

  it('each step knows its job: milling is three, a cut is the saw\'s, flattening its own, and gluing or turning is no tool\'s', () => {
    expect(jobOf('rip')).toBe('mill');
    expect(jobOf('crosscut')).toBe('crosscut');
    expect(jobOf('glue')).toBeUndefined();
    const stages = runSteps(PRESETS.find((p) => p.key === 'brick')!.make());
    const job = (title: string) => stages.find((s) => s.title === title)!.job;
    expect(job('Rip the strips')).toBe('mill');
    expect(job('Cross cut')).toBe('crosscut');
    expect(job('Make flat')).toBe('flatten');
    expect(job('Trim')).toBe('rip');
    // The groove is a job of its own: a shop may cut it with another tool than its edges.
    expect(job('Juice groove')).toBe('groove');
    expect(job('Top edge detail')).toBe('rout');
    expect(job('Glue up')).toBeUndefined();
    expect(job('Offset')).toBeUndefined();
    // Making a panel flat is one of two jobs, by its grain: long grain one way, or end grain and grain that runs more than one way.
    const flats = stages.filter((s) => s.title === 'Make flat');
    expect(flats.map((s) => s.job)).toEqual(['flatten', 'flattenAcross']);
    expect(flats[0].summary).toMatch(/^Scrape off the glue, then make both faces flat, down to [^,(]+″ thick \(planer or drum sander\): /);
    expect(flats[1].summary).toMatch(/^Scrape off the glue, then make both faces flat, down to [^,]+″ thick, with a drum sander or router sled: .* This is end grain/);
    const bordered = runSteps(PRESETS.find((p) => p.key === 'edge-grain-border')!.make()).filter((s) => s.title === 'Make flat');
    expect(bordered.at(-1)!.job).toBe('flattenAcross');
    expect(bordered.at(-1)!.summary).toMatch(/with a drum sander or router sled: .* The grain runs more than one way in this panel/);
    // The second job is the drum sander's once there is one; until then it falls to the planer.
    expect(toolFor(DEFAULT_TOOLS, 'flattenAcross')).toBe('planer');
    const sander = { ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, drumSander: { have: true, measure: 'metric' as const } } };
    expect(toolFor(sander, 'flattenAcross')).toBe('drumSander');
    expect(toolFor(sander, 'flatten')).toBe('planer');
    expect(writeWith(sander, IMPERIAL)('flattenAcross').metric).toBe(true);
    expect(writeWith(sander, IMPERIAL)('flatten').metric).toBe(false);
    // Milling a border is milling whatever the border is made of: a plain one, whose later actions have nothing to do, a mitred one, and one of blocks.
    const edge = PRESETS.find((p) => p.key === 'edge-grain-border')!.make();
    const mitred = { ...edge, steps: edge.steps.map((s) => (s.type === 'frame' ? { ...s, mitre: true } : s)) };
    for (const d of [edge, mitred]) expect(run(d).find((s) => s.title === 'Mill the border')!.job).toBe('mill');
    // A step that sets no size does not keep the job of the step before it.
    expect(stages.filter((s) => s.title === 'Glue up').every((s) => !('job' in s))).toBe(true);
  });

  it('a milling step writes each size for its own tool: the thickness as the planer is read, the width and length as the saw is', () => {
    const write = writeWith(METRIC_PLANER, IMPERIAL);
    expect(showStep('Mill 7 maple strips 2″ wide, 1 3/8″ thick and 24 1/2″ long. Check both sizes.', 'mill', write))
      .toBe('Mill 7 maple strips 2″ wide, 34.9 mm thick and 24 1/2″ long. Check both sizes.');
    // A size written a × b × c is thickness, width and length.
    expect(showStep('Mill 13 purpleheart strips 1/8″ × 1 1/4″ × 12 1/4″. Place one after every slice.', 'mill', write))
      .toBe('Mill 13 purpleheart strips 3.2 mm × 1 1/4″ × 12 1/4″. Place one after every slice.');
    expect(showStep('all 1 1/2″ thick and 20 1/2″ long: 11 maple strips 1 1/2″ wide', 'mill', write)).toBe('all 38.1 mm thick and 20 1/2″ long: 11 maple strips 1 1/2″ wide');
  });

  it('a step that is one job is written whole for that tool, and a step that is no tool\'s the preferred way', () => {
    const tools = withTools({ planer: { have: true, measure: 'metric' }, tableSaw: { have: true, measure: 'fraction' } }, { preferred: 'decimal' });
    const write = writeWith(tools, IMPERIAL);
    expect(showStep('Cross cut the panel into 13 slices, each 1 5/8″ wide (kerf 1/8″).', 'crosscut', write)).toBe('Cross cut the panel into 13 slices, each 1 5/8″ wide (kerf 1/8″).');
    expect(showStep('take off up to 1/16″, which leaves it 1 1/2″ thick.', 'flatten', write)).toBe('take off up to 1.6 mm, which leaves it 38.1 mm thick.');
    expect(showStep('Glue them edge to edge into a panel 12 1/4″ wide.', undefined, write)).toBe('Glue them edge to edge into a panel 12.25″ wide.');
  });

  it('a metric board with a saw read in fractions gets the saw\'s sizes in inches and the rest in millimetres', () => {
    const board: Units = { imperial: false, metric: true, step: 0.5 / 25.4 };
    const write = writeWith(withTools({ tableSaw: { have: true, measure: 'fraction' } }), board);
    expect(showStep('Mill 7 maple strips 2″ wide, 1 1/2″ thick and 24″ long.', 'mill', write)).toBe('Mill 7 maple strips 2″ wide, 38 mm thick and 24″ long.');
    expect(showStep('Glue them into a panel 14″ wide.', undefined, write)).toBe('Glue them into a panel 355.5 mm wide.');
  });

  it('a size in the cut list is written a dimension at a time only when the tools read differently', () => {
    expect(showMilled([1.5, 1.5, 19.25], writeWith(DEFAULT_TOOLS, IMPERIAL))).toBe('1 1/2″ × 1 1/2″ × 19 1/4″');
    expect(showMilled([1.5, 1.5, 19.25], writeWith(METRIC_PLANER, IMPERIAL))).toBe('38.1 mm × 1 1/2″ × 19 1/4″');
    expect(oneMeasure(writeWith(METRIC_PLANER, IMPERIAL))).toBe(false);
  });
});
