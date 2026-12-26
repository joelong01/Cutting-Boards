import { describe, expect, it } from 'vitest';
import { ACTIONS, EMPTY, act, type Action } from './actions';
import { bbox, volume } from './geometry';
import { grainOf, withGrain } from './grain';
import { buildCutList } from './cutlist';
import { layupOf, withLayup } from './design';
import { fitToTarget } from './fit';
import { inches, parseLength } from './fractions';
import { validateDesign } from './storage';
import { BUILT_TITLE, builtDiffers, LAST_CHANCE_BLOCKS, LAST_CHANCE_SLICES, LAST_CHANCE_THICKNESS, actionsOf, applyStep, perform, run as runStages, runSteps as run, stepStages } from './pipeline';
import { PRESETS, newStep } from './presets';
import type { Design, Finish, Stage, Step } from './types';
import { showStep, type Write } from './tools';
import { TOUCH_ORDER, finishOf, moved, orderOf } from './finish';

const names = (id: string) => id;
/** Total volume of the wood on the bench. */
const vol = (s: Stage) => s.slices.reduce((v, sl) => v + sl.pieces.reduce((a, p) => a + volume(p), 0), 0);
/** A panel of two strips, 12 long and 1 thick, cross cut into slices 1.5 wide. */
const sliced = (): Stage => {
  const strips = act(EMPTY, { type: 'rip', strips: [{ id: 'a', species: 'maple', width: 2 }, { id: 'b', species: 'walnut', width: 2 }], thickness: 1, length: 12, repeat: 2 }, names);
  return act(act(strips, { type: 'glue' }, names), { type: 'crosscut', width: 1.5, kerf: 0.125, angle: 0 }, names);
};
const ALL = { mode: 'all' } as const;

describe('primitive actions', () => {
  it('a design is its steps\' actions, done in order from a clear bench: rip the strips, glue them up, and on', () => {
    const design = PRESETS.find((p) => p.key === 'checkerboard')!.make();
    expect(design.steps.slice(0, 2).map((s) => s.type)).toEqual(['strips', 'glue']);
    const actions: Action[] = design.steps.flatMap((s) => actionsOf(s));
    expect(actions.slice(0, 2).map((a) => a.type)).toEqual(['rip', 'glue']);
    const end = actions.reduce((stage, action) => act(stage, action, names), EMPTY);
    // The stage of the last step; the Finish stage, if there is one, comes after it.
    const last = run(design, names)[design.steps.length - 1];
    expect(end.size).toEqual(last.size);
    expect(vol(end)).toBeCloseTo(vol(last), 9);
    expect(end.slices[0].pieces.map((p) => p.species)).toEqual(last.slices[0].pieces.map((p) => p.species));
  });

  it('every step is made of actions the engine knows', () => {
    const types = ['strips', 'rip', 'crosscut', 'turn', 'flip', 'shift', 'insert', 'glue', 'trim', 'flatten', 'rotate', 'frame', 'panel', 'combine'] as const;
    for (const type of types) {
      const actions = actionsOf(newStep(type));
      expect(actions.length, type).toBeGreaterThan(0);
      for (const a of actions) expect(ACTIONS[a.type], `${type}: ${a.type}`).toBeTypeOf('function');
    }
  });

  it('turning to end grain, flipping and the quarter turn are all the one rotate action', () => {
    expect(actionsOf({ id: 't', type: 'turn', sel: ALL })).toEqual([{ type: 'rotate', axis: 'z', angle: 90, sel: ALL }]);
    expect(actionsOf({ id: 'f', type: 'flip', sel: ALL, how: 'end' })).toEqual([{ type: 'rotate', axis: 'y', angle: 180, sel: ALL }]);
    expect(actionsOf({ id: 'f', type: 'flip', sel: ALL, how: 'face' })).toEqual([{ type: 'rotate', axis: 'z', angle: 180, sel: ALL }]);
    expect(actionsOf({ id: 'r', type: 'rotate' })).toEqual([{ type: 'rotate', axis: 'y', angle: 90 }]);
  });

  it('rotate 90 about a slice\'s length stands it up: its fibres point up and its width and height swap', () => {
    const before = sliced();
    const after = act(before, { type: 'rotate', axis: 'z', angle: 90, sel: ALL }, names);
    expect(before.slices[0].pieces[0].grain.map((n) => Math.abs(Math.round(n)))).toEqual([1, 0, 0]);
    expect(after.slices[0].pieces[0].grain.map((n) => Math.abs(Math.round(n)))).toEqual([0, 1, 0]);
    const a = bbox(before.slices[0].pieces), b = bbox(after.slices[0].pieces);
    expect(+(b.max[1] - b.min[1]).toFixed(6)).toBe(+(a.max[0] - a.min[0]).toFixed(6));
    expect(+(b.max[0] - b.min[0]).toFixed(6)).toBe(+(a.max[1] - a.min[1]).toFixed(6));
    expect(after.summary).toMatch(/^Roll every slice onto its side, so the end grain faces up \(all \d+\)\.$/);
  });

  it('rotate takes any angle: 45 leans the slices over, keeps all the wood and says the angle', () => {
    const before = sliced();
    const after = act(before, { type: 'rotate', axis: 'z', angle: 45, sel: ALL }, names);
    expect(after.error).toBeUndefined();
    expect(vol(after)).toBeCloseTo(vol(before), 9);
    const g = after.slices[0].pieces[0].grain;
    expect(Math.abs(g[0])).toBeCloseTo(Math.SQRT1_2, 9);
    expect(Math.abs(g[1])).toBeCloseTo(Math.SQRT1_2, 9);
    expect(after.summary).toMatch(/^Turn every slice 45° about its length \(all \d+\)\.$/);
    // The same through a step of a design.
    const step: Step = { id: 't', type: 'turn', sel: ALL, angle: 45 };
    expect(applyStep(before, step, names).slices[0].pieces[0].grain).toEqual(g);
  });

  it('a board is end grain or edge grain only by whether its steps stand the slices up', () => {
    const design = PRESETS.find((p) => p.key === 'checkerboard')!.make();
    expect(grainOf(design)).toBe('end');
    const flat = { ...design, steps: design.steps.filter((s) => s.type !== 'turn') };
    expect(grainOf(flat)).toBe('edge');
    /** Whether the wood of the last panel before finishing has its fibres pointing up. */
    const up = (d: Design) => Math.abs(run(d)[d.steps.length - 1].slices[0].pieces[0].grain[1]) > 0.9;
    expect(up(design)).toBe(true);
    expect(up(flat)).toBe(false);
  });

  it('a second panel is two operations, each with its own stage: mill its strips (the slices go aside), then glue it up', () => {
    const before = sliced();
    const step = { ...newStep('panel'), thickness: 0.75 } as Extract<Step, { type: 'panel' }>;
    expect(actionsOf(step).map((a) => a.type)).toEqual(['rip', 'glue']);
    const mill = act(before, { type: 'rip', strips: step.strips, thickness: 0.75, extra: 0, second: true }, names);
    // Clearing the bench is part of milling, not a step of its own: the slices wait to one side.
    expect(mill.kind).toBe('strips');
    expect(mill.aside).toHaveLength(before.slices.length);
    expect(mill.summary).toMatch(new RegExp(`^Set the ${before.slices.length} slices aside, in order\\. Now a second panel: mill `));
    const panel = act(mill, { type: 'glue' }, names);
    const stages = stepStages(before, step, names);
    expect(stages.map((s) => `${s.title} (${s.kind})`)).toEqual(['Mill the second panel (strips)', 'Glue up (panel)']);
    expect(stages[0].summary).toBe(mill.summary);
    expect(stages[1].summary).toBe(panel.summary);
    expect(stages.every((s) => s.aside?.length === before.slices.length)).toBe(true);
    // Seen whole, the step is its operations' sentences one after another.
    const viaStep = applyStep(before, step, names);
    expect(panel.size).toEqual(viaStep.size);
    expect(viaStep.summary).toBe(`${mill.summary} ${panel.summary}`);
    expect(viaStep.stock).toEqual(mill.stock);
    expect(viaStep.aside).toHaveLength(before.slices.length);
  });

  it('planks that take a face of another wood are milled, then faced, then glued up: three operations', () => {
    const before = sliced();
    const strips = [{ id: 'a', species: 'walnut', width: 2, faces: { species: 'cherry', thickness: 0.125 } }, { id: 'b', species: 'maple', width: 1 }];
    const step = { ...newStep('panel'), strips, thickness: 1, repeat: 2, length: 8 } as Extract<Step, { type: 'panel' }>;
    expect(actionsOf(step).map((a) => a.type)).toEqual(['rip', 'glueFaces', 'glue']);
    const [mill, faced, glued] = stepStages(before, step, names);
    expect([mill.title, faced.title, glued.title]).toEqual(['Mill the second panel', 'Glue the faces on', 'Glue up']);
    // Milled, each plank and its two faces lie apart: three pieces for a faced strip, one for a plain one.
    expect(mill.slices).toHaveLength(2 * (3 + 1));
    expect(mill.slices.every((sl) => sl.pieces.length === 1)).toBe(true);
    expect(mill.summary).toContain('mill 2 walnut planks 3/4″ thick and 4 cherry face strips 1/8″ thick, all 2″ wide, 8″ long. Also mill 2 maple strips 1″ wide, 1″ thick.');
    expect(mill.summary).not.toContain('glued');
    // Faced, they are the four strips of the panel, the faced ones three layers thick.
    expect(faced.slices.map((sl) => sl.pieces.length)).toEqual([3, 1, 3, 1]);
    expect(faced.summary).toBe('Glue a cherry face to both sides of each of the 2 walnut planks. Each then counts as one strip 1″ thick.');
    expect(faced.faced).toBeUndefined();
    expect(glued.kind).toBe('panel');
    expect(+glued.size[2].toFixed(6)).toBe(6);
    expect(act(before, { type: 'glueFaces' }, names).error).toBe('There are no planks waiting for faces.');
  });

  it('a step whose second action cannot be done leaves the work as it was', () => {
    const before = sliced();
    const out = perform(before, [{ type: 'setAside' }, { type: 'rip', strips: [], thickness: 1 }, { type: 'glue' }], 'Start another panel', names);
    expect(out.error).toBe('The panel needs at least one strip.');
    expect(out.slices).toHaveLength(before.slices.length);
    expect(out.aside).toBeUndefined();
  });

  it('the instructions say where a size is set for good: the strips and the slices of an end-grain board, the strips\' thickness of an edge-grain one', () => {
    const brick = PRESETS.find((p) => p.key === 'brick')!.make();
    /** Which stages say each of the three sentences, by title. */
    const said = (design: Design) => {
      const stages = runStages(design, names);
      expect(stages.filter((s) => s.error)).toEqual([]);
      return [LAST_CHANCE_BLOCKS, LAST_CHANCE_SLICES, LAST_CHANCE_THICKNESS].map((text) => stages.filter((s) => s.summary.includes(text)).map((s) => s.title));
    };
    // End grain: the strips are the blocks, and the slices are the board's thickness.
    expect(said(brick)).toEqual([['Rip the strips'], ['Cross cut'], []]);
    // The same board with its slices lying flat: only the strips' thickness matters, and it says so once.
    expect(said(withGrain(brick, 'edge')!)).toEqual([[], [], ['Rip the strips']]);
    // There it also counts the flattenings and says what each takes off the thickness.
    expect(runStages(withGrain(brick, 'edge')!, names)[0].summary).toMatch(/It is made flat 2 times, allowing for up to 1\/8″ each time off the thickness, which leaves it 1 1\/2″ thick\.$/);
    const once = PRESETS.find((p) => p.key === 'single-edge-grain')!.make();
    expect(once.steps.filter((s) => s.type === 'flatten')).toHaveLength(1);
    expect(runStages(once, names)[0].summary).toMatch(/It is made flat once, allowing for up to \S+″ off the thickness, which leaves it [^.]+″ thick\.$/);
    // A board stood on end is not told this: its thickness is the width of its slices.
    expect(runStages(brick, names)[0].summary).not.toMatch(/It is made flat/);
    // The sentence ends the instruction it belongs to, after the sizes.
    expect(runStages(brick, names)[0].summary).toMatch(/^Mill 7 maple strips .* long\. Check both sizes before you go on/);
    // A 3D board's sizes follow from its diamonds: nothing is said.
    expect(said(PRESETS.find((p) => p.key === 'tumbling-blocks')!.make())).toEqual([[], [], []]);
  });

  it('the first step rips the strips and the second glues them: the blanks, then the panel', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const [strips, glued, flattened] = run(design, names);
    expect([strips.title, glued.title, flattened.title]).toEqual(['Rip the strips', 'Glue up', 'Make flat']);
    // 10 repeats of maple and purpleheart and a closing maple strip: 21 loose strips, in order across the width.
    expect(strips.kind).toBe('strips');
    expect(strips.slices).toHaveLength(21);
    expect(strips.slices.map((s) => s.pieces[0].species).slice(0, 3)).toEqual(['maple', 'purpleheart', 'maple']);
    const starts = strips.slices.map((s) => bbox(s.pieces).min[2]);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    // The stock is what the ripping needs; the glue-up needs none of its own.
    expect(strips.stock!.map((l) => [l.species, l.count, l.width])).toEqual([['maple', 11, 1], ['purpleheart', 10, 0.125]]);
    expect(glued.stock).toBeUndefined();
    // Each instruction says only what its own action does.
    // Each size to be milled is counted out: how many of which wood, at which width.
    // On this end-grain board it then says that both sizes are set for good here.
    expect(strips.summary).toBe(`Mill 21 strips in 2 sizes, all 1 1/8″ thick and 20 1/2″ long: 11 maple strips 1″ wide and 10 purpleheart strips 1/8″ wide. ${LAST_CHANCE_BLOCKS}`);
    // A board of one wood at one width is a single size, said in one plain sentence.
    const plain = run(PRESETS.find((p) => p.key === 'single-end-grain')!.make(), names)[0];
    expect(plain.summary).toMatch(/^Mill \d+ \S.* strips [^,]+ wide, [^,]+ thick and [^,]+ long\. Check both sizes/);
    // The order is said, since the strips are not all alike: once, with how often it repeats and what ends the row.
    expect(glued.summary).toBe('Glue them edge to edge in order into a panel 12 1/4″ wide. From edge A across to edge B the strips are maple 1″, purpleheart 1/8″, in that order 10 times over, and then maple 1″.');
    // Strips all alike have no order to say.
    expect(run(PRESETS.find((p) => p.key === 'single-end-grain')!.make(), names)[1].summary).toMatch(/^Glue them edge to edge in order into a panel [^.]+ wide\.$/);
    // Gluing changes nothing but that the strips are now one panel.
    expect(glued.kind).toBe('panel');
    expect(glued.slices).toHaveLength(1);
    expect(glued.size).toEqual(strips.size);
    expect(vol(glued)).toBeCloseTo(vol(strips), 9);
  });

  it('the order of operations has a line for each step, the ripping and the first glue-up among them', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const list = buildCutList(run(design, names), design);
    expect(list.operations.slice(0, 3).map((o) => o.title)).toEqual(['Rip the strips', 'Glue up', 'Make flat']);
    // The design's steps, measuring the board, four finishing touches and the sanding.
    expect(list.operations).toHaveLength(design.steps.length + 6);
  });

  it('with no strips the ripping says so and the glue-up waits for it', () => {
    const design = PRESETS.find((p) => p.key === 'brick')!.make();
    const [strips, glued] = run(withLayup(design, { strips: [] }), names);
    expect(strips.error).toBe('The layup has no strips.');
    expect(glued.error).toBe('Fix the earlier step first.');
  });

  it('each finishing touch is a step of its own, with its own instruction and its own cut', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const stages = run(design, names);
    const first = design.steps.length + 1; // after the step that measures the board
    const touches = stages.slice(first);
    expect(touches.map((s) => s.title)).toEqual(['Corner detail', 'Bottom edge detail', 'Top edge detail', 'Juice groove', 'Sand and oil']);
    expect(touches.map((s) => s.finish)).toEqual(['corners', 'chamfer', 'roundover', 'groove', 'sand']);
    expect(touches[0].summary).toMatch(/^Round the four corners to a 1\/2″ radius/);
    expect(touches[1].summary).toMatch(/^Chamfer the bottom edges 1\/4″ at 45°/);
    expect(touches[2].summary).toMatch(/^Round over the top edges all the way round with a 1\/8″ roundover bit\.$/);
    expect(touches[3].summary).toMatch(/^Rout a juice groove in the top/);
    // Sanding names its grits and when the grain is popped: after the last grit, before the oil.
    expect(touches[4].summary).toMatch(/^Sand both faces and the edges through the grits: 80, 120, 180, 220 and 320\. .* Then pop the grain: wipe the whole board with a damp cloth, let it dry, and sand off the fibres that stand up with 320, lightly\. .* Clean off the dust and oil\.$/);
    // Long grain stops a grit sooner.
    const edge = run(PRESETS.find((p) => p.key === 'edge-grain-stripes')!.make(), names).at(-1)!;
    expect(edge.summary).toMatch(/through the grits: 80, 120, 180 and 220\. .* stand up with 220, lightly\./);
    // No instruction mentions another touch.
    expect(touches[1].summary).not.toMatch(/corner|groove|Round over/);
    // Each cut takes wood off; sanding takes none.
    const volumes = [stages[first - 1], ...touches].map(vol);
    for (let i = 1; i <= 4; i++) expect(volumes[i], touches[i - 1].title).toBeLessThan(volumes[i - 1] - 1e-6);
    expect(volumes[5]).toBe(volumes[4]);
    // The board keeps its overall size through all of them.
    for (const t of touches) expect(t.size).toEqual(stages[first - 1].size);
  });

  it('turning a finishing touch off takes out its step and nothing else', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const finish = { ...design.finish!, ...{ chamfer: { on: false, size: 0.25 } } };
    const all = run(design, names), without = run({ ...design, finish: { groove: all ? { on: true, inset: 0.75, width: 0.5, depth: 0.25, cornerRadius: 0, align: true } : finish.groove, chamfer: { on: false, size: 0.25 }, corners: { on: true, radius: 0.5 }, roundover: { on: true, radius: 0.125 } } }, names);
    expect(without.map((s) => s.title).slice(-4)).toEqual(['Corner detail', 'Top edge detail', 'Juice groove', 'Sand and oil']);
    expect(without).toHaveLength(all.length - 1);
    // The corners are cut first either way, so that stage is the same board.
    const at = design.steps.length;
    expect(vol(without[at])).toBeCloseTo(vol(all[at]), 9);
    // With every touch off there are no finishing steps at all, not even the sanding.
    const none = run({ ...design, finish: { groove: { on: false, inset: 0.75, width: 0.5, depth: 0.25, cornerRadius: 0, align: true }, chamfer: { on: false, size: 0.25 }, corners: { on: false, radius: 0.5 }, roundover: { on: false, radius: 0.125 } } }, names);
    expect(none).toHaveLength(at);
  });

  it('the board is measured before the first finishing step, and a size typed for it is the board every later step is written for', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const plain = run(design, names), at = design.steps.length;
    const glued = plain[at - 1], measure = plain[at];
    // As designed: the step is there, it is the glued board, and it says the size and what to do if the board is not that.
    expect(measure.title).toBe(BUILT_TITLE);
    expect(measure.finish).toBe('built');
    expect(measure.size).toEqual(glued.size);
    // The step itself is the instruction and nothing else: measure, and come back to the app if the board is off by more than 1/32″.
    expect(measure.summary).toBe('Measure the board as it has come out, and come back to the app if it is off by more than 1/32″.');
    expect(measure.actions).toEqual([
      `Measure the length of the board, from end A to end B, along edge A and along edge B. It should be ${inches(glued.size[0])}, to within 1/32″.`,
      `Measure the width of the board, from edge A to edge B, at end A and at end B. It should be ${inches(glued.size[2])}, to within 1/32″.`,
      'If every measurement is within that, go on to the next step.',
      'If one is not, come back to the app: open the design and type what you measured into "Design meets reality", under Finishing. Save the design, which updates its .board file.',
      'Then print the instructions again from this step on, and export again any file for the Shaper Origin: they are made afresh for what you measured.',
    ]);
    // Apart from it, what the app was told, which is nothing yet, and what that means for the steps after.
    expect(measure.entered).toEqual({
      said: `You entered nothing for the board, so it is taken to be as the recipe makes it: ${inches(glued.size[0])} long and ${inches(glued.size[2])} wide.`,
      means: 'The steps from here on are written for that board: a juice groove, an inlay and every distance from an edge are worked out from it.',
    });
    expect(measure.exact).toBeUndefined();
    // The instructions carry both under the step.
    expect(buildCutList(plain, design).operations.find((o) => o.title === BUILT_TITLE)!.entered).toEqual(measure.entered);
    expect(measure.actions!.join(' ')).toContain('which updates its .board file');
    expect(builtDiffers(glued.size, undefined)).toBe(false);
    expect(builtDiffers(glued.size, { length: glued.size[0], width: glued.size[2] })).toBe(false);
    // A size that is the recipe's own changes nothing at all.
    expect(run({ ...design, built: { length: glued.size[0], width: glued.size[2] } }, names)).toEqual(plain);
    // With no finishing step there is nothing to measure for.
    const off = { on: false };
    const bareFinish: Design = { ...design, finish: { ...finishOf(design), feet: { ...finishOf(design).feet, on: true }, groove: { ...finishOf(design).groove, ...off }, chamfer: { ...finishOf(design).chamfer, ...off }, corners: { ...finishOf(design).corners, ...off }, roundover: { ...finishOf(design).roundover, ...off } } };
    const bare = run({ ...design, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, ...off }, chamfer: { ...finishOf(design).chamfer, ...off }, corners: { ...finishOf(design).corners, ...off }, roundover: { ...finishOf(design).roundover, ...off } } }, names);
    expect(bare.some((s) => s.finish === 'built')).toBe(false);

    // Measured 1 1/4″ longer and 7/8″ wider: the recipe's steps are as they were, and everything after is that board.
    const built = { length: glued.size[0] + 1.25, width: glued.size[2] + 0.875 };
    const real = run({ ...design, built }, names);
    expect(real.slice(0, at)).toEqual(plain.slice(0, at));
    expect(real).toHaveLength(plain.length);
    for (const s of real.slice(at)) expect([s.size[0], s.size[2]], s.title).toEqual([built.length, built.width]);
    // The instruction is as it was, with the sizes to measure against; what was typed is said back, and what it means.
    expect(real[at].summary).toBe(measure.summary);
    expect(real[at].actions![0]).toContain(`It should be ${inches(built.length)}, to within 1/32″.`);
    expect(real[at].actions![1]).toContain(`It should be ${inches(built.width)}, to within 1/32″.`);
    expect(real[at].entered!.said).toBe(`You entered a board ${inches(built.length)} long and ${inches(built.width)} wide.`);
    expect(real[at].entered!.means).toBe(`The steps from here on are written for the board as you measured it, not for the ${inches(glued.size[0])} × ${inches(glued.size[2])} the recipe makes: a juice groove, an inlay and every distance from an edge are worked out from it. The steps before this one are the recipe's, and are not changed.`);
    // It is the same wood, drawn to the measured size: every piece, stretched evenly, and as thick as it was.
    expect(vol(real[at])).toBeCloseTo(vol(glued) * (built.length / glued.size[0]) * (built.width / glued.size[2]), 6);
    const box = bbox(real[at].slices.flatMap((s) => s.pieces));
    expect(box.max[0] - box.min[0]).toBeCloseTo(built.length, 9);
    expect(box.max[2] - box.min[2]).toBeCloseTo(built.width, 9);
    // The juice groove keeps its distance from the real edges: its far sides move out with the board.
    const groove = (stages: Stage[]) => stages.find((s) => s.groovePath)!.groovePath!;
    const was = groove(run({ ...design, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, align: false } } }, names));
    const now = groove(run({ ...design, built, finish: { ...finishOf(design), groove: { ...finishOf(design).groove, align: false } } }, names));
    expect(now.x0).toBeCloseTo(was.x0, 9);
    expect(now.x1 - was.x1).toBeCloseTo(1.25, 9);
    expect(now.z1 - was.z1).toBeCloseTo(0.875, 9);
    // A size measured is written as it was measured: 18.9″ is not brought onto the design's eighths, in this step or the ones after.
    const odd = run({ ...design, built: { length: 18.9, width: 12.4 } }, names).slice(at);
    expect(odd.every((s) => s.exact)).toBe(true);
    expect(plain.some((s) => s.exact)).toBe(false);
    const eighths: Write = () => ({ imperial: true, metric: false, decimal: false, step: 0.125 });
    expect(showStep(odd[0].entered!.said, odd[0].job, eighths, odd[0].exact)).toBe('You entered a board 18.9″ long and 12.4″ wide.');
    expect(showStep(odd[0].actions![0], odd[0].job, eighths, odd[0].exact)).toContain('It should be 18.9″, to within 1/32″.');
    // Without that it would be written 18 7/8″, which is not what the rule said.
    expect(showStep(odd[0].entered!.said, odd[0].job, eighths)).toContain('18 7/8″ long and 12 3/8″ wide');
    expect(buildCutList(runStages({ ...design, built: { length: 18.9, width: 12.4 } }, names), design).operations.find((o) => o.title === BUILT_TITLE)!.exact).toBe(true);
    // In millimetres it is written to the tenth, not to the whole millimetre a size with no rounding step gets from 100 mm up.
    const tenths: Write = () => ({ imperial: false, metric: true, decimal: false, step: 0.1 / 25.4 });
    expect(showStep('a board 17.3″ long', undefined, tenths, true)).toBe(showStep('a board 17.3″ long', undefined, tenths));
    expect(showStep('a board 17.3″ long', undefined, tenths, true)).toContain('439.4 mm');
    // Only the side that was measured is kept: the other goes on being what the recipe makes.
    const wide = run({ ...design, built: { width: glued.size[2] + 0.5 } }, names).slice(at);
    expect([wide[0].size[0], wide[0].size[2]]).toEqual([glued.size[0], glued.size[2] + 0.5]);
    // With one side measured, only that side is said to have been entered: the other is said to be the recipe's.
    expect(wide[0].entered!.said).toBe(`You entered a width of ${inches(glued.size[2] + 0.5)} for the board. Its length is taken to be as the recipe makes it: ${inches(glued.size[0])}.`);
    const long = run({ ...design, built: { length: glued.size[0] + 0.25 } }, names).slice(at);
    expect(long[0].entered!.said).toBe(`You entered a length of ${inches(glued.size[0] + 0.25)} for the board. Its width is taken to be as the recipe makes it: ${inches(glued.size[2])}.`);
    expect(builtDiffers(glued.size, { width: glued.size[2] + 0.5 })).toBe(true);
    expect(builtDiffers(glued.size, {})).toBe(false);
    expect(validateDesign(JSON.parse(JSON.stringify({ ...design, built: { width: 12.4 } }))).built).toEqual({ width: 12.4 });
    // A board with feet and no other finishing step is measured too: the feet are set in from its real edges.
    const feet = run({ ...bareFinish, built }, names).slice(at).map((s) => s.finish);
    expect(feet).toEqual(['built', 'feet']);
    // The thickness is measured too, when it is typed: the board is drawn that thick, stretched up from its bottom face, and the step says so.
    const T = glued.size[1], thin = run({ ...design, built: { thickness: T - 0.0625 } }, names).slice(at);
    expect(builtDiffers(glued.size, { thickness: T - 0.0625 })).toBe(true);
    expect(builtDiffers(glued.size, { thickness: T })).toBe(false);
    for (const s of thin) expect(s.size, s.title).toEqual([glued.size[0], T - 0.0625, glued.size[2]]);
    expect(vol(thin[0])).toBeCloseTo(vol(glued) * ((T - 0.0625) / T), 6);
    const flat = bbox(thin[0].slices.flatMap((s) => s.pieces)), was0 = bbox(glued.slices.flatMap((s) => s.pieces));
    expect(flat.min[1]).toBeCloseTo(was0.min[1], 9);
    expect(flat.max[1] - flat.min[1]).toBeCloseTo(T - 0.0625, 9);
    expect(thin[0].exact).toBe(true);
    expect(thin[0].actions![2]).toBe(`Measure the thickness of the board with calipers, at the middle of each of its four sides. It should be ${inches(T - 0.0625)}, to within 1/32″.`);
    expect(thin[0].actions).toHaveLength(6);
    expect(thin[0].entered!.said).toBe(`You entered nothing for the length or the width of the board, so they are taken to be as the recipe makes them: ${inches(glued.size[0])} long and ${inches(glued.size[2])} wide. You entered a thickness of ${inches(T - 0.0625)} for the board.`);
    expect(thin[0].entered!.means).toBe('The steps from here on are written for that board: a juice groove, an inlay and every distance from an edge are worked out from it. '
      + `A handle or a space for a sheet pan in a side is measured across the board's thickness, and its file for the Shaper Origin is drawn as wide as the board is thick: ${inches(T - 0.0625)}, not the ${inches(T)} the recipe makes.`);
    // With a length typed as well, each is said.
    expect(run({ ...design, built: { length: 18.9, thickness: T - 0.0625 } }, names)[at].entered!.said)
      .toBe(`You entered a length of 18.9″ for the board. Its width is taken to be as the recipe makes it: ${inches(glued.size[2])}. You entered a thickness of ${inches(T - 0.0625)} for the board.`);
    // It is saved in the design, and a size no board could be is dropped.
    expect(validateDesign(JSON.parse(JSON.stringify({ ...design, built: { thickness: 1.4 } }))).built).toEqual({ thickness: 1.4 });
    expect(validateDesign(JSON.parse(JSON.stringify({ ...design, built: { thickness: 0.1 } }))).built).toBeUndefined();
    expect(validateDesign(JSON.parse(JSON.stringify({ ...design, built: { thickness: 40, width: 12.4 } }))).built).toEqual({ width: 12.4 });
    expect(validateDesign(JSON.parse(JSON.stringify({ ...design, built }))).built).toEqual(built);
    expect(validateDesign(JSON.parse(JSON.stringify({ ...design, built: { length: -3, width: 'wide' } }))).built).toBeUndefined();
  });

  it('a finishing touch that does not fit says so on its own step and leaves the board alone', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const stages = run({ ...design, finish: { groove: { on: true, inset: 0.75, width: 0.5, depth: 0.25, cornerRadius: 0, align: true }, chamfer: { on: true, size: 0.25 }, corners: { on: true, radius: 20 }, roundover: { on: true, radius: 0.125 } } }, names);
    const at = design.steps.length + 1; // after the step that measures the board
    expect(stages[at].title).toBe('Corner detail');
    expect(stages[at].warning).toMatch(/^Corners of 20″ radius do not fit/);
    expect(stages[at].summary).toBe('');
    expect(vol(stages[at])).toBeCloseTo(vol(stages[at - 1]), 9);
    // The touches after it are done as usual and carry no warning of their own.
    expect(stages[at + 1].warning).toBeUndefined();
    expect(vol(stages[at + 1])).toBeLessThan(vol(stages[at]) - 1e-6);
  });

  it('a roundover too big for the board says what is in the way and the largest bit that fits', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const finish = { groove: { on: false, inset: 0.75, width: 0.5, depth: 0.25, cornerRadius: 0, align: true }, chamfer: { on: true, size: 0.25 }, corners: { on: false, radius: 0.5 }, roundover: { on: true, radius: 1 } };
    const over = (f: typeof finish) => run({ ...design, finish: f }, names).find((s) => s.title === 'Top edge detail')!;
    // 1 1/8 thick less the 1/4 chamfer and a 1/16 land leaves 13/16 for the bit.
    expect(over(finish).warning).toBe('Not cut: a 1″ roundover does not fit a board 1 1/8″ thick with a 1/4″ chamfer underneath. The largest that fits is 13/16″.');
    expect(over({ ...finish, roundover: { on: true, radius: 0.8125 } }).warning).toBeUndefined();
    // With no chamfer the whole thickness less the land is there: 1 1/16, so 1 fits.
    expect(over({ ...finish, chamfer: { on: false, size: 0.25 } }).warning).toBeUndefined();
    expect(over({ ...finish, chamfer: { on: false, size: 0.25 }, roundover: { on: true, radius: 2 } }).warning).toBe('Not cut: a 2″ roundover does not fit a board 1 1/8″ thick. The largest that fits is 1 1/16″.');
  });

  it('an edge detail is a roundover or a chamfer, top or bottom, and the corner detail takes a jig, named as the jig is marked', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const base = { groove: { on: false, inset: 0.75, width: 0.5, depth: 0.25, cornerRadius: 0, align: true }, chamfer: { on: true, size: 0.25 }, corners: { on: true, radius: 15 / 25.4, by: 'jig' as const }, roundover: { on: true, radius: 0.25 } };
    const touches = (f: Finish) => run({ ...design, finish: f }, names).slice(design.steps.length + 1);
    const usual = touches(base);
    const [corner, bottom, top] = touches({ ...base, chamfer: { on: true, size: 0.25, profile: 'roundover' }, roundover: { on: true, radius: 0.25, profile: 'chamfer' } });
    // The steps are called the same whatever they cut; the instruction says which.
    expect([corner.title, bottom.title, top.title]).toEqual(['Corner detail', 'Bottom edge detail', 'Top edge detail']);
    expect(bottom.summary).toBe('Round over the bottom edges all the way round with a 1/4″ roundover bit.');
    expect(top.summary).toBe('Chamfer the top edges 1/4″ at 45° all the way round.');
    // A roundover leaves more wood than a chamfer of the same size, at the bottom as at the top.
    expect(vol(corner)).toBeCloseTo(vol(usual[0]), 9);
    expect(vol(bottom)).toBeGreaterThan(vol(usual[1]) + 1e-6);
    expect(vol(bottom) - vol(top)).toBeGreaterThan(vol(usual[1]) - vol(usual[2]) + 1e-6);
    // The jig's radius is written as the jig is marked; by hand it is a length like any other.
    expect(corner.summary).toMatch(/^Round the four corners with the R15 corner radius jig: /);
    expect(corner.summary).not.toMatch(/″/);
    const hand = touches({ ...base, corners: { on: true, radius: 15 / 25.4 } })[0];
    expect(hand.summary).toMatch(/^Round the four corners to a \S+″ radius: mark them/);
    // A chamfer cut at the table saw is the saw's job, says how, and runs straight along the sides: it takes less at rounded corners than a bit that follows them.
    const [, sawn, sawnTop] = touches({ ...base, chamfer: { on: true, size: 0.25, by: 'saw' }, roundover: { on: true, radius: 0.25, profile: 'chamfer', by: 'saw' } });
    expect(sawn.summary).toMatch(/^Chamfer the bottom edges 1\/4″ at the table saw, so fingers can get under the board: tilt the blade to 45° and set the thin rip jig/);
    expect(sawnTop.summary).toMatch(/^Chamfer the top edges 1\/4″ at the table saw: tilt the blade to 45°/);
    expect([sawn.job, sawnTop.job, usual[1].job, usual[2].job]).toEqual(['rip', 'rip', 'rout', 'rout']);
    expect(vol(sawn)).toBeGreaterThan(vol(usual[1]) + 1e-6);
    // A roundover is always the router's, whatever tool its card was left on.
    expect(touches({ ...base, roundover: { on: true, radius: 0.25, by: 'saw' } })[2].job).toBe('rout');
    // One that does not fit names what it is and what is under it.
    const big = touches({ ...base, chamfer: { on: true, size: 0.25, profile: 'roundover' }, roundover: { on: true, radius: 1, profile: 'chamfer' } })[2];
    expect(big.warning).toBe('Not cut: a 1″ chamfer does not fit a board 1 1/8″ thick with a 1/4″ roundover underneath. The largest that fits is 13/16″.');
  });

  it('the finishing steps are done in the order the design gives, the template with its groove and the corners before the edges; a groove cut first is put where the edge to come leaves it room', () => {
    // An order is made whole: each step once, the missing after the rest, the corners ahead of both edges.
    expect(orderOf(undefined)).toEqual(TOUCH_ORDER);
    // An order saved before there were side details or inlays has neither: the side detail goes first in it, the inlay after it.
    expect(orderOf(['groove'])).toEqual(['sides', 'inlay', 'groove', 'corners', 'chamfer', 'roundover']);
    expect(orderOf(['groove', 'inlay'])).toEqual(['sides', 'groove', 'inlay', 'corners', 'chamfer', 'roundover']);
    expect(orderOf(['roundover', 'groove', 'corners', 'chamfer', 'groove', 'feet'])).toEqual(['sides', 'inlay', 'corners', 'roundover', 'groove', 'chamfer']);
    // A step moves one place, unless that would put the corners after an edge.
    expect(moved(TOUCH_ORDER, 'groove', -1)).toEqual(['sides', 'inlay', 'corners', 'chamfer', 'groove', 'roundover']);
    expect(moved(TOUCH_ORDER, 'chamfer', 1)).toEqual(['sides', 'inlay', 'corners', 'roundover', 'chamfer', 'groove']);
    // The inlay and the side detail move among the rest like any of them.
    expect(moved(TOUCH_ORDER, 'inlay', 1)).toEqual(['sides', 'corners', 'inlay', 'chamfer', 'roundover', 'groove']);
    expect(moved(TOUCH_ORDER, 'inlay', -1)).toEqual(['inlay', 'sides', 'corners', 'chamfer', 'roundover', 'groove']);
    expect(moved(TOUCH_ORDER, 'sides', -1)).toBeNull();
    expect(moved(TOUCH_ORDER, 'corners', 1)).toBeNull();
    expect(moved(TOUCH_ORDER, 'chamfer', -1)).toBeNull();
    expect(moved(TOUCH_ORDER, 'groove', 1)).toBeNull();
    expect(moved(['sides', 'inlay', 'groove', 'corners', 'chamfer', 'roundover'], 'corners', -1)).toEqual(['sides', 'inlay', 'corners', 'groove', 'chamfer', 'roundover']);

    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const first = design.steps.length + 1; // after the step that measures the board
    const groove = { on: true, inset: 0.75, width: 0.5, depth: 0.25, cornerRadius: 0, align: false };
    const base = { groove, template: { on: true, stripWidth: 2, thickness: 0.5 }, chamfer: { on: true, size: 0.25 }, corners: { on: true, radius: 0.5 }, roundover: { on: true, radius: 0.125 } };
    const usual = run({ ...design, finish: base }, names);
    const early = run({ ...design, finish: { ...base, order: ['groove', 'corners', 'chamfer', 'roundover'] } }, names);
    expect(early.slice(first).map((s) => s.title)).toEqual(['Juice groove template', 'Juice groove', 'Corner detail', 'Bottom edge detail', 'Top edge detail', 'Sand and oil']);
    // The same board at the end, whichever way round, and each step says what it said.
    expect(vol(early.at(-1)!)).toBeCloseTo(vol(usual.at(-1)!), 9);
    for (const s of early.slice(first)) expect(s.summary, s.title).toBe(usual.find((u) => u.title === s.title)!.summary);
    expect(early.slice(first).every((s) => !s.warning)).toBe(true);
    // The groove is cut into a board that still has square corners and edges.
    expect(vol(early[first + 1])).toBeLessThan(vol(early[first - 1]) - 1e-6);
    expect(vol(early[first + 1])).toBeGreaterThan(vol(usual.at(-1)!) + 1e-6);

    // A groove too near the edge for the roundover still to come is refused at the groove, as it is when the roundover is cut first.
    const tight = { ...base, template: { on: false, stripWidth: 2, thickness: 0.5 }, groove: { ...groove, inset: 0.25 }, roundover: { on: true, radius: 0.5 } };
    const said = (order?: Finish['order']) => run({ ...design, finish: { ...tight, order } }, names).find((s) => s.title === 'Juice groove')!.warning;
    expect(said()).toMatch(/would cut into the 1\/2″ rounded edge/);
    expect(said(['groove', 'corners', 'chamfer', 'roundover'])).toBe(said());

    // A top edge that fits until the bottom edge is cut after it: the later step says the two do not fit.
    const thick = { ...base, groove: { ...groove, on: false }, chamfer: { on: true, size: 0.5 }, roundover: { on: true, radius: 0.75 }, order: ['corners', 'roundover', 'chamfer', 'groove'] as Finish['order'] };
    const [, top, bottom] = run({ ...design, finish: thick }, names).slice(first);
    expect([top.title, top.warning]).toEqual(['Top edge detail', undefined]);
    expect(bottom.warning).toMatch(/^This does not fit with a step before it\. Not cut: a 3\/4″ roundover does not fit a board 1 1\/8″ thick with a 1\/2″ chamfer underneath/);
  });

  it('a groove lined up with the pattern is set in eighths from the edge, never an odd decimal', () => {
    // Fitted to its size, this board's blocks are 0.941 wide, so the middle of a row is no round number.
    for (const key of ['maple-purpleheart', 'checkerboard', 'brick', 'edge-grain-stripes']) {
      const design = fitToTarget(PRESETS.find((p) => p.key === key)!.make());
      const groove = run(design, names).find((s) => s.title === 'Juice groove')!;
      expect(groove.warning, key).toBeUndefined();
      const said = /its outer edge (.*?)\. /.exec(groove.summary)![1];
      const lengths = [...said.matchAll(/(\d+ \d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)″/g)].map((m) => parseLength(m[1])!);
      expect(lengths.length, key).toBeGreaterThan(0);
      for (const v of lengths) expect(Math.abs(v * 8 - Math.round(v * 8)), `${key}: ${said}`).toBeLessThan(1e-9);
      // Each stays within 1/16 of the 3/4 asked for plus the nudge to the pattern, and off the edge.
      for (const v of lengths) expect(v, key).toBeGreaterThanOrEqual(0.375);
      expect(groove.summary, key).toMatch(/That distance is taken from the pattern, on the nearest 1\/8″\./);
    }
  });

  it('the juice groove template is a step before the groove: a frame on top of the board, its outside edge on the groove\'s inner edge', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const finish = { groove: { on: true, inset: 0.75, width: 0.5, depth: 0.25, cornerRadius: 0, align: false }, chamfer: { on: true, size: 0.25 }, corners: { on: true, radius: 0.5 }, roundover: { on: true, radius: 0.125 }, template: { on: true, stripWidth: 2, thickness: 0.5 } };
    const stages = run({ ...design, finish }, names);
    const titles = stages.slice(design.steps.length + 1).map((s) => s.title);
    expect(titles).toEqual(['Corner detail', 'Bottom edge detail', 'Top edge detail', 'Juice groove template', 'Juice groove', 'Sand and oil']);
    const at = stages.findIndex((s) => s.title === 'Juice groove template');
    const [X, T, Z] = stages[at].size;
    const frame = stages[at].slices[0].pieces.filter((p) => p.species === 'template');
    expect(frame).toHaveLength(4);
    // It lies on the top, 1/2 thick, and its outside is 3/4 + 1/2 in from every edge: the groove's inner edge.
    const b = bbox(frame);
    expect(b.min.map((v) => +v.toFixed(6))).toEqual([1.25, T, 1.25]);
    expect(b.max.map((v) => +v.toFixed(6))).toEqual([X - 1.25, T + 0.5, Z - 1.25]);
    expect(frame.reduce((v, p) => v + volume(p), 0)).toBeCloseTo(0.5 * ((X - 2.5) * (Z - 2.5) - (X - 6.5) * (Z - 6.5)), 6);
    // Nothing is cut: the board under it is the board the roundover left.
    const board = stages[at].slices[0].pieces.filter((p) => p.species !== 'template');
    expect(board.reduce((v, p) => v + volume(p), 0)).toBeCloseTo(vol(stages[at - 1]), 9);
    expect(stages[at].summary).toMatch(/^Make a template for the router to rest on and run round: a frame .* of strips 2″ wide and 1\/2″ thick, two .* long and two .* long between them, its outside corners left square\. Stick it to the top of the board with double-sided tape, its outside edge 1 1\/4″ in from the edge of the board all round\./);
    // The template is gone from the groove step, which is cut round it: the bearing rolls round the square corners.
    expect(stages[at + 1].slices[0].pieces.some((p) => p.species === 'template')).toBe(false);
    expect(stages[at + 1].summary).toMatch(/Keep the router flat on the template/);
    expect(stages[at + 1].summary).toMatch(/outside corners rounded to a 1\/2″ radius and the inside corners sharp/);
    // Rolling round the corners takes a little less wood than a path that turns them square.
    const square = run({ ...design, finish: { ...finish, template: { ...finish.template, on: false } } }, names);
    expect(square.map((s) => s.title)).not.toContain('Juice groove template');
    expect(vol(stages.at(-1)!)).toBeGreaterThan(vol(square.at(-1)!) + 1e-6);
    // With no groove there is nothing to make a template for.
    const none = run({ ...design, finish: { ...finish, groove: { ...finish.groove, on: false } } }, names);
    expect(none.map((s) => s.title)).not.toContain('Juice groove template');
    // Strips too wide to leave a hole make one solid board; a groove that does not fit makes no template.
    const solid = run({ ...design, finish: { ...finish, template: { ...finish.template, stripWidth: 6 } } }, names)[at];
    expect(solid.slices[0].pieces.filter((p) => p.species === 'template')).toHaveLength(1);
    expect(solid.summary).toMatch(/: a board .* and 1\/2″ thick/);
    const deep = run({ ...design, finish: { ...finish, groove: { ...finish.groove, depth: 1 } } }, names)[at];
    expect(deep.warning).toMatch(/^No template: the groove it guides does not fit\./);
    expect(deep.slices[0].pieces.some((p) => p.species === 'template')).toBe(false);
  });

  it('finishing comes last: nothing else can be done to a board once a touch is cut, and a touch needs a glued panel', () => {
    const design = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const finished = run(design, names).at(-1)!;
    expect(act(finished, { type: 'crosscut', width: 1, kerf: 0.125, angle: 0 }, names).error).toMatch(/^Finishing comes last/);
    expect(act(sliced(), { type: 'chamfer', size: 0.25 }, names).error).toBe('Finishing needs a glued panel.');
    // Another touch is fine, and is cut together with the ones already made.
    const again = act(finished, { type: 'roundCorners', radius: 1 }, names);
    expect(again.error).toBeUndefined();
    expect(vol(again)).toBeLessThan(vol(finished) - 1e-6);
  });

  it('ripping a glued panel saws it lengthways into strips that are then worked as slices', () => {
    const strips = act(EMPTY, { type: 'rip', strips: [{ id: 'a', species: 'maple', width: 2 }, { id: 'b', species: 'walnut', width: 2 }], thickness: 1, length: 12, repeat: 2 }, names);
    const panel = act(strips, { type: 'glue' }, names);
    // 8 wide: five strips of 1 1/2 with four 1/8 kerfs use all of it.
    const ripped = act(panel, { type: 'ripPanel', width: 1.5, kerf: 0.125 }, names);
    expect(ripped.error).toBeUndefined();
    expect(ripped.kind).toBe('slices');
    expect(ripped.slices).toHaveLength(5);
    expect(ripped.summary).toMatch(/^Rip the panel lengthways into 5 strips, each 1 1\/2″ wide \(kerf 1\/8″\)\. Turn them a quarter turn/);
    // Each strip is the panel's full length, now lying across the bench, with its fibres along it.
    const b = bbox(ripped.slices[0].pieces);
    expect(+(b.max[2] - b.min[2]).toFixed(6)).toBe(12);
    expect(+(b.max[0] - b.min[0]).toFixed(6)).toBe(1.5);
    expect(ripped.slices[0].pieces[0].grain.map((n) => Math.abs(Math.round(n)))).toEqual([0, 0, 1]);
    // Only the kerfs are lost.
    expect(vol(ripped)).toBeCloseTo(vol(panel) - 4 * 0.125 * 12 * 1, 9);
    // A narrower strip leaves an offcut, and the step is the same action.
    const step: Step = { id: 'r', type: 'rip', width: 3, kerf: 0.125 };
    expect(actionsOf(step)).toEqual([{ type: 'ripPanel', width: 3, kerf: 0.125 }]);
    const two = applyStep(panel, step, names);
    expect(two.title).toBe('Rip the panel');
    expect(two.slices).toHaveLength(2);
    // 8 wide less two strips of 3 and the kerf after each leaves 1 3/4.
    expect(two.summary).toMatch(/The last 1 3\/4″ is an offcut\./);
    // It needs a panel, and the strips can be glued back like any slices.
    expect(applyStep(sliced(), step, names).error).toMatch(/needs a glued panel/);
    expect(act(ripped, { type: 'glue' }, names).kind).toBe('panel');
  });

  it('a new step of each type starts from the values in the step table', () => {
    expect(newStep('crosscut')).toMatchObject({ type: 'crosscut', width: 1.25, kerf: 0.125, angle: 0 });
    expect(newStep('rip')).toMatchObject({ type: 'rip', width: 1.25, kerf: 0.125 });
    expect(newStep('flip')).toMatchObject({ type: 'flip', how: 'end', sel: { mode: 'every', n: 2, offset: 1 } });
    expect(newStep('glue').id).not.toBe(newStep('glue').id);
    const panel = newStep('panel') as Extract<Step, { type: 'panel' }>;
    expect(panel.strips.map((s) => s.species)).toEqual(['walnut', 'maple']);
  });

  it('the strips are a step like any other, and must come first', () => {
    const design = PRESETS.find((p) => p.key === 'brick')!.make();
    expect(design.version).toBe(2);
    expect(design).not.toHaveProperty('layup');
    expect(design.steps[0]).toMatchObject({ type: 'strips', thickness: 1.375, repeat: 7 });
    expect(layupOf(design).strips.map((s) => s.species)).toEqual(['maple']);
    // Changing the strips changes that step and nothing else.
    const wider = withLayup(design, { repeat: 9 });
    expect(wider.steps[0]).toMatchObject({ type: 'strips', repeat: 9 });
    expect(wider.steps.slice(1)).toEqual(design.steps.slice(1));
    // A second strips step later in the list is refused, and so is a design that starts with something else.
    const twice = run({ ...design, steps: [...design.steps, design.steps[0]] }, names);
    expect(twice[design.steps.length].error).toMatch(/^The strips are ripped first/);
    expect(run({ ...design, steps: design.steps.slice(1) }, names)[0].error).toBeDefined();
    expect(run({ ...design, steps: [] }, names)[0].error).toMatch(/no steps/);
  });

  it('no starter design carries an end or edge label; each is offered once', () => {
    for (const p of PRESETS) expect(Object.keys(p)).not.toContain('type');
    expect(new Set(PRESETS.map((p) => p.label)).size).toBe(PRESETS.length);
  });
});
