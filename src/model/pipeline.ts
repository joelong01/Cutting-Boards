import { Defaults } from './defaults';
import { BEVEL_TITLE, BOARDS_TITLE, DIVIDE_TITLE, EMPTY, PICK_TITLE, act, failed, type Action, type Names } from './actions';
import { AS_ASKED, DEFAULT_DIMENSIONS, dimensionsOf, layupOf, milledStrips, sizingOf, withAlong, type Sizing } from './design';
import { inches, roundTo } from './fractions';
import { BOARD_SIDES, finishOf } from './finish';
import { grooveBroken } from './groove';
import { newId } from './ids';
import { ATTACH_TITLE, INLAY_MILL_TITLE, INLAY_THROUGH, TAPE_TITLE, fileBase, filesForOrigin, grooveCrossesInlay, grooveFileFor, grooveName, grooveStages, inlayStages, pocketDepthWords, shaperFiles, sideStages, sidesFilesFor, type ShaperFile } from './shaper';
import { anchored, inlayAsBuilt, type Ground } from './inlay';
import { BEST_SHAPER, STAND_MOST, pilots, type OriginUse, type ShaperSetup } from './tools';
import type { AccentStrip, Design, Finish, FinishPart, Inlay, PatternStrip, Slice, Stage, Step, StripSpec } from './types';

export { describeSelector, expandStrips, matches } from './actions';

/**
 * What a step of a design is: its name in the list, whether it works on a glued panel or on
 * loose slices, and the primitive actions (see actions.ts) that carry it out, in order. Most
 * steps are one action. Several steps can be the same action with different settings, which is
 * the point: the engine only knows the actions.
 */
interface StepDef<K extends Step['type']> {
  title: string;
  /** What must be on the bench: a glued panel, loose slices, or nothing at all (the first step). */
  needs: Stage['kind'] | 'nothing';
  /** True when the step also takes ripped strips, as gluing up does. */
  orStrips?: boolean;
  /** The actions, with the sizes adjusted the way the design's fit says (see `Sizing`). */
  actions: (step: Extract<Step, { type: K }>, sizing: Sizing) => Action[];
  /** The values a new step of this type starts with, for the "Add a step" buttons. */
  start: () => Omit<Extract<Step, { type: K }>, 'id' | 'type'>;
}

const EVERY_OTHER = { mode: 'every', n: 2, offset: 1 } as const;

/**
 * Strips with each spacer no thinner than the saw kerf, when the design sets one. A spacer is
 * glued in to hold a place and is sawn out whole by a later cut. It can be wider than the blade,
 * which then takes it out in two passes (a thin-kerf blade and a 1/8 inch spacer, say, which is
 * easier to mill than a very thin strip); it cannot be narrower, or the cut would take wood from
 * its neighbours.
 */
const sawnOut = (strips: StripSpec[], kerf: number | undefined): StripSpec[] =>
  (kerf === undefined || !strips.some((s) => s.spacer && s.width < kerf) ? strips : strips.map((s) => (s.spacer ? { ...s, width: Math.max(s.width, kerf) } : s)));

/** Every step a design can have. To add one, add it to the `Step` type and describe it here. */
const STEPS: { [K in Step['type']]: StepDef<K> } = {
  strips: {
    title: 'Rip the strips', needs: 'nothing',
    actions: (s, z) => [{ type: 'rip', strips: sawnOut(milledStrips(s, z.grid), z.kerf), thickness: z.alongOn === 'thickness' ? withAlong(s.thickness, z) : s.thickness, length: s.length, repeat: s.repeat, closeWithFirst: s.closeWithFirst,
      // The face-grain 3D board starts from ordinary strips; only the end-grain one's first step is its own.
      blocks: s.blocks?.flat ? undefined : s.blocks,
      kerf: z.kerf,
    }],
    start: () => ({ strips: [{ id: newId(), species: 'maple', width: 1.5 }], thickness: 1.25, length: 18, repeat: 8, closeWithFirst: false }),
  },
  crosscut: {
    title: 'Cross cut', needs: 'panel',
    actions: (s, z) => {
      const blade = z.kerf ?? s.kerf;
      // A cut that saws out a spacer takes the spacer's whole width, which is never less than the blade's.
      const taken = s.spacer ? Math.max(s.spacer, blade) : blade;
      return [{ type: 'crosscut', width: z.alongOn === 'crosscut' && Math.abs(s.width - z.cut) < 1e-9 ? withAlong(s.width, z) : s.width, kerf: taken, angle: s.angle, ...(taken > blade ? { blade } : {}) }];
    },
    start: () => ({ width: 1.25, kerf: 0.125, angle: 0 }),
  },
  // Loose boards are ripped only on an end-grain 3D board, with the blade tilted; the action refuses any others.
  rip: { title: 'Rip the panel', needs: 'panel', orStrips: true, actions: (s, z) => [{ type: 'ripPanel', width: s.width, kerf: z.kerf ?? s.kerf, tilt: s.tilt }], start: () => ({ width: 1.25, kerf: 0.125 }) },
  // Standing the slices up is what makes a board end grain: a quarter turn about each one's length.
  turn: { title: 'Turn to end grain', needs: 'slices', actions: (s) => [{ type: 'rotate', axis: 'z', angle: s.angle ?? 90, sel: s.sel }], start: () => ({ sel: { mode: 'all' } }) },
  flip: { title: 'Flip', needs: 'slices', actions: (s) => [{ type: 'rotate', axis: s.how === 'end' ? 'y' : 'z', angle: 180, sel: s.sel }], start: () => ({ sel: EVERY_OTHER, how: 'end' }) },
  // A slide is measured across the strips, so it keeps its proportion to them when they are scaled.
  // One marked `half` is half a repeat of the strips as milled: locked lines do not scale, so the proportion alone would drift.
  shift: { title: 'Offset', needs: 'slices', actions: (s, z) => [{ type: 'shift', sel: s.sel, amount: s.half && z.period > 0 ? z.period / 2 : s.amount * z.scale }], start: () => ({ sel: EVERY_OTHER, amount: 0.5 }) },
  insert: { title: 'Insert accent strips', needs: 'slices', actions: (s) => [{ type: 'millAccents', spec: s }, { type: 'addStrips', spec: s }], start: () => ({ species: 'walnut', thickness: Defaults.ThinnestStrip, every: 1 }) },
  glue: { title: 'Glue up', needs: 'slices', orStrips: true, actions: () => [{ type: 'glue' }], start: () => ({}) },
  trim: { title: 'Trim', needs: 'panel', actions: (s) => [{ type: 'trim', auto: s.auto, x0: s.x0, x1: s.x1, z0: s.z0, z1: s.z1 }], start: () => ({ auto: true, x0: 0, x1: 0, z0: 0, z1: 0 }) },
  // The flattening that mills the board to its final thickness is told the thickness wanted.
  flatten: { title: 'Make flat', needs: 'panel', actions: (s, sizing) => [{ type: 'flatten', top: s.top, bottom: s.bottom, ...(sizing.millTo?.step === s.id ? { want: sizing.millTo.want } : {}) }], start: () => ({ top: 0.0625, bottom: 0.0625 }) },
  rotate: { title: 'Quarter-turn panel', needs: 'panel', actions: () => [{ type: 'rotate', axis: 'y', angle: 90 }], start: () => ({}) },
  frame: { title: 'Add a border', needs: 'panel', actions: (s) => [{ type: 'millBorder', spec: s.give ? { ...s, width: s.width + s.give } : s }, { type: 'borderPanels' }, { type: 'borderCut' }, { type: 'borderGlue' }, { type: 'borderMitre' }, { type: 'borderEnds' }, { type: 'borderSides' }], start: () => ({ species: 'walnut', width: 1.5, lineSpecies: 'maple', line: Defaults.ThinnestStrip, block: 3 }) },
  // A second panel is the first two steps over again, once the slices are out of the way.
  panel: {
    title: 'Start another panel', needs: 'slices',
    // Three operations at most: mill the pieces (the slices go aside), glue faces onto any planks that take them, glue the panel.
    actions: (s, z) => {
      const faced = s.strips.some((st) => st.faces && st.faces.thickness > 0 && 2 * st.faces.thickness < s.thickness);
      return [
        // The kerf goes with it: a panel that sizes itself has to be long enough for the cuts to come.
        { type: 'rip', strips: s.strips, thickness: s.thickness, extra: s.extra, repeat: s.repeat, length: s.length, second: true, loose: faced, kerf: z.kerf },
        ...(faced ? [{ type: 'glueFaces' } as const] : []),
        { type: 'glue' },
      ];
    },
    start: () => ({ strips: [{ id: newId(), species: 'walnut', width: 1 }, { id: newId(), species: 'maple', width: 1 }], thickness: 0.875, extra: 0 }),
  },
  combine: { title: 'Interleave the slices', needs: 'slices', actions: () => [{ type: 'interleave' }], start: () => ({}) },
};

/** What a step type works on: a glued panel, loose slices, or (the first step only) a clear bench. */
export function stepNeeds(type: Step['type']): Stage['kind'] | 'nothing' {
  return STEPS[type].needs;
}

/** Whether a step of this type can follow a stage of this kind. */
export function stepFits(type: Step['type'], kind: Stage['kind']): boolean {
  const def = STEPS[type];
  return def.needs === kind || (!!def.orStrips && kind === 'strips');
}

/** The name of each step type, as the step list shows it. */
export const STEP_TITLES = Object.fromEntries(
  (Object.keys(STEPS) as Step['type'][]).map((type) => [type, STEPS[type].title]),
) as Record<Step['type'], string>;

/** A step of the given type with sensible starting values, for the "Add a step" buttons. */
export function newStep(type: Step['type']): Step {
  return { ...STEPS[type].start(), id: newId(), type } as Step;
}

/** What a step is called in the list and in the view: its type's name, except a rip with the blade tilted and the milling of a 3D board's boards. */
export const stepTitle = (step: Step): string => (
  step.type === 'rip' && step.tilt ? BEVEL_TITLE
    // An end-grain 3D board starts from three boards, not strips.
    : step.type === 'strips' && step.blocks && !step.blocks.flat ? BOARDS_TITLE
      : STEPS[step.type].title);

/** The primitive actions that carry out a step, in order, at the sizes the design's fit gives (as asked for, unless given). */
export function actionsOf(step: Step, sizing: Sizing = AS_ASKED): Action[] {
  return (STEPS[step.type] as StepDef<Step['type']>).actions(step, sizing).map((a) => rounded(a, sizing.grid));
}

/**
 * An action with every length in it rounded to `grid`, the design's rounding step, so that the
 * board is built from the sizes the instructions give and not from finer ones. Lengths smaller
 * than a step are kept (see `roundTo`). A trim is left alone: it is sawn to the size it leaves,
 * not by measuring what comes off. Angles and counts are not lengths.
 */
function rounded(a: Action, grid: number): Action {
  if (!(grid > 0)) return a;
  const r = (v: number) => roundTo(v, grid);
  /** A strip of a glue-up, with its faces. */
  const strip = <S extends StripSpec | PatternStrip>(st: S): S => ({ ...st, width: r(st.width), ...(st.faces ? { faces: { ...st.faces, thickness: r(st.faces.thickness) } } : {}) });
  /** One strip of an inserted stack, with the panel it is cut from when it has one. */
  const accent = <T extends AccentStrip>(t: T): T => ({
    ...t, thickness: r(t.thickness),
    ...(t.pattern ? { pattern: t.pattern.map(strip) } : {}),
    ...(t.offset !== undefined ? { offset: r(t.offset) } : {}),
  });
  switch (a.type) {
    case 'rip':
      return { ...a, strips: a.strips.map(strip), thickness: r(a.thickness), ...(a.length !== undefined ? { length: r(a.length) } : {}), ...(a.extra !== undefined ? { extra: r(a.extra) } : {}), ...(a.kerf !== undefined ? { kerf: r(a.kerf) } : {}) };
    case 'crosscut': return { ...a, width: r(a.width), kerf: r(a.kerf), ...(a.blade !== undefined ? { blade: r(a.blade) } : {}) };
    case 'ripPanel': return { ...a, width: r(a.width), kerf: r(a.kerf) };
    case 'shift': return { ...a, amount: r(a.amount) };
    case 'flatten': return { ...a, top: r(a.top), bottom: r(a.bottom), grid };
    case 'millAccents': case 'addStrips':
      return { ...a, spec: { ...accent(a.spec), ...(a.spec.more ? { more: a.spec.more.map(accent) } : {}), ...(a.spec.stagger !== undefined ? { stagger: r(a.spec.stagger) } : {}) } };
    // The border's own stock follows from the board's size, so the action is told the step to mill it on.
    case 'millBorder': return { ...a, grid, spec: { ...a.spec, width: r(a.spec.width), line: r(a.spec.line), block: r(a.spec.block) } };
    // A jig's radius is the jig's, in whole millimetres: it is not moved to the board's steps.
    case 'roundCorners': return a.by === 'jig' ? a : { ...a, radius: r(a.radius) };
    case 'roundOver': return { ...a, radius: r(a.radius) };
    case 'chamfer': return { ...a, size: r(a.size) };
    case 'addFeet': return { ...a, diameter: r(a.diameter), height: r(a.height), inset: r(a.inset) };
    case 'groove': return { ...a, inset: r(a.inset), width: r(a.width), depth: r(a.depth), cornerRadius: r(a.cornerRadius), ...(a.clear ? { clear: r(a.clear) } : {}), ...(a.pans ? { pans: { ...a.pans, depth: r(a.pans.depth), reach: r(a.pans.reach) } } : {}) };
    // A sheet pan's sizes are the pan's, as a jig's radius is the jig's: they are not moved to the board's steps. Nor is the height of the feet,
    // which are bought and not cut: feet 0.35″ tall taken as 3/8″ would leave the space that much too shallow, and the board resting on the pan.
    case 'sides': return { ...a, depth: r(a.depth), reach: r(a.reach) };
    case 'grooveTemplate':
      return { ...a, stripWidth: r(a.stripWidth), thickness: r(a.thickness), groove: { ...a.groove, inset: r(a.groove.inset), width: r(a.groove.width), depth: r(a.groove.depth), cornerRadius: r(a.groove.cornerRadius), ...(a.groove.clear ? { clear: r(a.groove.clear) } : {}), ...(a.groove.pans ? { pans: { ...a.groove.pans, depth: r(a.groove.pans.depth), reach: r(a.groove.pans.reach) } } : {}) } };
    default: return a;
  }
}

/**
 * Do a run of actions as one step and return a stage for each: one operation at the bench, one
 * picture, one instruction. A step that is a single action is one stage under the step's own
 * `title`; in a step of several, each stage is named for its action. If any action cannot be
 * done the step is not done at all: the one stage returned is the work as it was, with the error.
 * An action with nothing to do in this case (see `borderPanels`) adds no stage.
 */
export function performEach(prev: Stage, actions: Action[], title: string, names: Names): Stage[] {
  if (actions.length === 1) return [{ ...act(prev, actions[0], names), title }];
  const parts: Stage[] = [];
  let at = prev;
  for (const action of actions) {
    const next = act(at, action, names);
    // An action that hands back the very stage it was given had nothing to do: it adds no stage.
    if (next === at) continue;
    at = next;
    if (at.error) return [failed(prev, title, at.error)];
    parts.push(at);
  }
  return parts.length ? parts : [failed(prev, title, 'This step has nothing to do.')];
}

/**
 * The stages of one step as a single stage under `title`: the work as the last leaves it, with
 * every instruction in turn, all the stock, and any warnings. This is the step seen whole, which
 * is what a step's card in the list shows and what sizes are read from.
 *
 * Its sizes are written for the tool of the step's own last operation. The cross cut of one long
 * panel into its boards (`DIVIDE_TITLE`) is put after the last step's own and is not one of them:
 * a board made flat and then cut apart is still a card about making flat.
 */
function whole(parts: Stage[], title: string): Stage {
  if (parts.length === 1) return parts[0];
  const stock = parts.flatMap((p) => p.stock ?? []);
  const warning = parts.map((p) => p.warning).filter(Boolean).join(' ');
  const out: Stage = {
    ...parts[parts.length - 1], title,
    summary: parts.map((p) => p.summary).filter(Boolean).join(' '),
    stock: stock.length ? stock : undefined,
    warning: warning || undefined,
  };
  const own = [...parts].reverse().find((p) => p.title !== DIVIDE_TITLE);
  if (own && own !== parts[parts.length - 1]) {
    if (own.job) out.job = own.job;
    else delete out.job;
  }
  return out;
}

/** Do a run of actions as one step and return the one stage that shows it whole: see `performEach` and `whole`. */
export function perform(prev: Stage, actions: Action[], title: string, names: Names): Stage {
  return whole(performEach(prev, actions, title, names), title);
}

/** What a groove cut before the edge detail of its own face must stay clear of: that detail's size. Nothing when the edge is cut first, or not at all. */
const clearOf = (f: Required<Finish>): { clear?: number } => {
  const [part, size] = f.groove.side === 'bottom' ? ['chamfer' as const, f.chamfer.size] : ['roundover' as const, f.roundover.radius];
  return f[part].on && f.order.indexOf('groove') < f.order.indexOf(part) ? { clear: size } : {};
};

/**
 * The side detail as its cut is told it: what the person picked, and two things that are not theirs. A space for a sheet pan is
 * shallower by what feet hold the board up, so the cut is told the height of the feet the design has. And it is told the bit that
 * empties the space, so that the space is drawn as that bit leaves it: the Origin's clearing bit, or the juice groove's, which is
 * round-bottomed. A bit's width is the bit's, and is not moved to the board's steps. A third is the shop's: the longest side a
 * Workstation takes stood up (`STAND_MOST`), past which a space is cut through the bottom face and a handle is not cut. A fourth
 * is the Origin's small bit, which a handle has to be wider than to be cut at all.
 */
const sidesGiven = (f: Required<Finish>, setup: ShaperSetup) => ({
  each: f.sides.each, depth: f.sides.depth, pan: f.sides.pan, reach: f.sides.reach, ...(f.feet.on ? { lift: f.feet.height } : {}),
  bit: f.sides.panBit === 'groove' ? { width: f.groove.width, round: true } : { width: setup.clearBit },
  ...(f.sides.panFace ? { panFace: true } : {}), ...(setup.workstation ? { stand: STAND_MOST } : {}), small: setup.detailBit,
});

/**
 * What a groove that is not to be cut over a space for a sheet pan (`Finish.groove.forPan`) is told: the side detail the design
 * has, as its own cut is told it, so that the groove leaves a gap over each space whichever of the two is cut first and is the
 * same wherever its step is in the order. Nothing when the groove goes all the way round, or no side has a space.
 */
const pansOf = (f: Required<Finish>, setup: ShaperSetup): { pans?: NonNullable<Finish['sides']> } =>
  (f.groove.forPan && f.sides.on && BOARD_SIDES.some((at) => f.sides.each[at] === 'pan') ? { pans: { on: true, ...sidesGiven(f, setup) } } : {});

/**
 * The finishing steps a design can have. They are not in its list of steps: each is on or off in
 * the design's `finish`, they always come last, and they are done in the order the design gives
 * (`Finish.order`), not the order of this list. One thing overrides that order: a juice groove the
 * Origin cuts in the face an inlay is cut in is done just ahead of the inlay (`together` in `run`).
 */
export const FINISH_STEPS: { part: FinishPart; title: string; action: (f: Required<Finish>, setup: ShaperSetup) => Action }[] = [
  { part: 'corners', title: 'Corner detail', action: (f) => ({ type: 'roundCorners', radius: f.corners.radius, ...(f.corners.by === 'jig' ? { by: 'jig' as const } : {}) }) },
  { part: 'chamfer', title: 'Bottom edge detail', action: (f) => ({ type: 'chamfer', size: f.chamfer.size, ...(f.chamfer.profile === 'roundover' ? { profile: 'roundover' as const } : f.chamfer.by === 'saw' ? { by: 'saw' as const } : {}) }) },
  { part: 'roundover', title: 'Top edge detail', action: (f) => ({ type: 'roundOver', radius: f.roundover.radius, ...(f.roundover.profile === 'chamfer' ? { profile: 'chamfer' as const, ...(f.roundover.by === 'saw' ? { by: 'saw' as const } : {}) } : {}) }) },
  {
    part: 'template', title: 'Juice groove template',
    action: (f, setup) => ({ type: 'grooveTemplate', stripWidth: f.template.stripWidth, thickness: f.template.thickness, groove: { inset: f.groove.inset, width: f.groove.width, depth: f.groove.depth, cornerRadius: f.groove.cornerRadius, align: f.groove.align, side: f.groove.side, ...clearOf(f), ...pansOf(f, setup) } }),
  },
  { part: 'groove', title: 'Juice groove', action: (f, setup) => ({ type: 'groove', inset: f.groove.inset, width: f.groove.width, depth: f.groove.depth, cornerRadius: f.groove.cornerRadius, align: f.groove.align, side: f.groove.side, ...clearOf(f), ...pansOf(f, setup) }) },
  { part: 'sides', title: 'Side detail', action: (f, setup) => ({ type: 'sides', ...sidesGiven(f, setup) }) },
];
export const SAND_TITLE = 'Sand and oil';
export const FEET_TITLE = 'Add the feet';

/**
 * The stage that shows the board itself finished: the last one, or the one before the feet go
 * on, since feet are drawn under the board and are not part of its size or its wood.
 */
export const finishedBoard = (stages: Stage[]): Stage => [...stages].reverse().find((s) => s.finish !== 'feet') ?? stages[stages.length - 1];

/**
 * Do `actions` as the step called `title`, a stage for each (see `performEach`), if the work is in a state to take it: an earlier step
 * that left nothing on the bench has to be fixed first, and the work must be of the kind the
 * step `needs` (or ripped strips, with `orStrips`). A step that needs nothing is the first one.
 */
function follow(prev: Stage, title: string, needs: Stage['kind'] | 'nothing', orStrips: boolean, actions: Action[], names: Names): Stage[] {
  if (needs === 'nothing') {
    return prev === EMPTY ? performEach(prev, actions, title, names)
      : [failed(prev, title, 'The strips are ripped first. For another panel, use "Start another panel".')];
  }
  if (prev === EMPTY) return [failed(prev, title, 'There is nothing on the bench yet. The first step has to rip the strips.')];
  if (prev.error && !prev.slices.some((s) => s.pieces.length)) return [failed(prev, title, 'Fix the earlier step first.')];
  if (prev.kind !== needs &&!(orStrips && prev.kind === 'strips')) {
    return [failed(prev, title, needs === 'panel'
      ? 'This needs a glued panel. Add a "Glue up" step before it.'
      : 'This works on loose slices. Add a "Cross cut" step before it.')];
  }
  return performEach(prev, actions, title, names);
}

/**
 * Run one step on the previous stage and return its stages, one for each operation in it. Never
 * throws: a step that cannot run returns one stage with an error. Slices set aside are carried
 * through every stage untouched, until "Interleave the slices" uses them up, and what marks the
 * work as a 3D board's (`block`) is carried the same way until its pieces are glued into the
 * block. The step's note goes on its last instruction.
 */
export function stepStages(prev: Stage, step: Step, names: Names, sizing: Sizing = AS_ASKED): Stage[] {
  const def = STEPS[step.type];
  const parts = follow(prev, stepTitle(step), def.needs, !!def.orStrips, actionsOf(step, sizing), names);
  let before = prev;
  for (const out of parts) {
    if (before.aside && !out.aside && (step.type !== 'combine' || out.error)) out.aside = before.aside;
    // A 3D board's pieces stay marked as such until they are glued into its block.
    if (before.block && !('block' in out)) out.block = before.block;
    before = out;
  }
  const last = parts[parts.length - 1];
  if (step.note && !last.error) last.summary = `${last.summary} ${step.note}`.trim();
  return parts;
}

/** Run one step on the previous stage and return it whole, as one stage: see `stepStages`. */
export function applyStep(prev: Stage, step: Step, names: Names, sizing: Sizing = AS_ASKED): Stage {
  return whole(stepStages(prev, step, names, sizing), stepTitle(step));
}

/**
 * What a design's `batch` comes to, or null when it asks for one board and no spares or its
 * recipe does not take one. `boards` and `spare` are whole numbers as asked for. `keep` is how
 * many slices one board takes: what the design's own stock, which is one board's, is cut into.
 * `length` is the stock length that gives the slices for every board and the spares, and
 * `extra` how many more slices than one board's that stock is cut into.
 *
 * Both counts are found by making the cut, not by sums, so they are right whatever is trimmed
 * off first and however the sizes round: the stock is one board's and a slice and a kerf for
 * each more, rounded up to the design's step, and made a little longer still if the cut then
 * comes up short. A batch that cannot be cut means no batch, and the recipe is one board's: when
 * the cut would make more slices than a cross cut is let make, or the strips would be longer than
 * `LONGEST_BATCH`. `batchProblem` says so in words, and the first step carries it as a warning.
 *
 * A recipe takes it when its first glue-up is cross cut square into slices and that is its only
 * panel (`canBatch`).
 */
export function batchOf(design: Design): { boards: number; spare: number; keep: number; extra: number; length: number } | null {
  if (!canBatch(design)) return null;
  const boards = Math.max(1, Math.min(MOST_BOARDS, Math.floor(design.batch?.boards ?? 1) || 1));
  const spare = Math.max(0, Math.min(MOST_SPARE, Math.floor(design.batch?.spare ?? 0) || 0));
  if (boards === 1 && spare === 0) return null;
  const sizing = sizingOf(design);
  const own = layupOf(design).length;
  const keep = slicesCut(design, own, sizing);
  if (!keep) return null;
  const cut = actionsOf(design.steps.find((s) => s.type === 'crosscut')!, sizing)[0] as Extract<Action, { type: 'crosscut' }>;
  const pitch = cut.width + Math.max(0, cut.kerf);
  const need = boards * keep + spare;
  /** A length rounded up to the design's step, which is what the strips are milled to. */
  const up = (v: number) => (sizing.grid > 0 ? Math.ceil(v / sizing.grid - 1e-9) * sizing.grid : v);
  let length = up(roundTo(own, sizing.grid) + (need - keep) * pitch);
  for (let i = 0; i < 8; i++) {
    const made = slicesCut(design, length, sizing);
    if (made >= need) return length > LONGEST_BATCH + 1e-9 ? null : { boards, spare, keep, extra: made - keep, length };
    length = up(length + Math.max(sizing.grid, pitch / 4));
  }
  return null;
}

/** The most boards one glue-up is asked to make, and the most spare slices or strips. */
export const MOST_BOARDS = 12, MOST_SPARE = 24;

/** The longest strips a batch's first glue-up is made from, in inches: 12 feet, the longest stock a fit looks for. */
export const LONGEST_BATCH = 144;

/**
 * What to tell the person when a design asks for several boards or spare slices from its first
 * glue-up (`Design.batch`) and the recipe takes a batch but this one cannot be cut (`batchOf`):
 * the recipe shown is then one board's, and this says why. Null when nothing is asked for, when
 * the recipe takes no batch, when the batch is made, and when even one board's slices cannot be
 * cut: that is the cross cut's own error, and it says so itself.
 *
 * The same for a board that is one glue-up, asked for several times over (`splitPlan`): its one
 * panel is cut into the boards, and this says so when that panel's strips would be too long to
 * buy (`splitOf`).
 */
export function batchProblem(design: Design): string | null {
  const boards = Math.floor(design.batch?.boards ?? 1) || 1, spare = Math.floor(design.batch?.spare ?? 0) || 0;
  // A board that is one glue-up, asked for several times over, whose one long panel would be too long.
  const plan = splitPlan(design);
  if (plan) return splitOf(design) ? null : `${plan.boards} boards cannot be cut from one glue-up: its strips would be over ${LONGEST_BATCH / 12} feet long. These steps and this wood are for one board. Ask for fewer boards.`;
  if (!(boards > 1 || spare > 0) || !canBatch(design) || batchOf(design)) return null;
  if (!slicesCut(design, layupOf(design).length, sizingOf(design))) return null;
  const spares = Math.min(MOST_SPARE, spare);
  const asked = [boards > 1 ? `${Math.min(MOST_BOARDS, boards)} boards` : '', spare > 0 ? `${spares} spare ${spares === 1 ? 'slice' : 'slices'}` : ''].filter(Boolean).join(' and ');
  return `${asked} cannot be cut from one glue-up: its strips would be over ${LONGEST_BATCH / 12} feet long, or it would be cut into too many slices. These steps and this wood are for one board and no spares. Ask for fewer boards or fewer spare slices.`;
}

/**
 * Whether a design's recipe can make several boards from its first glue-up (`batchOf`): its
 * first glue-up is cross cut square into slices along its length, with nothing before the cut
 * but gluing, flattening and trimming; that is its only panel; it is not a 3D board; and it is
 * not started from wood on hand, which counts its boards its own way (`Stock.copies`).
 */
export function canBatch(design: Pick<Design, 'steps' | 'stock'>): boolean {
  const first = design.steps[0];
  const at = design.steps.findIndex((s) => s.type === 'crosscut');
  const cut = design.steps[at];
  return !design.stock && first?.type === 'strips' && !first.blocks && cut?.type === 'crosscut' && cut.angle === 0
    && design.steps.slice(1, at).every((s) => s.type === 'glue' || s.type === 'flatten' || s.type === 'trim')
    && !design.steps.some((s) => s.type === 'panel' || s.type === 'combine' || s.type === 'rip');
}

/**
 * Whether a design's recipe can make several boards by gluing its one panel up longer and cross
 * cutting it into boards (`splitOf`): the board is its first glue-up as it lies, strips that are
 * glued, trimmed and made flat and nothing else; it is not a 3D board; and it is not started from
 * wood on hand, which counts its boards its own way (`Stock.copies`).
 */
export function canSplit(design: Pick<Design, 'steps' | 'stock'>): boolean {
  const first = design.steps[0];
  return !design.stock && first?.type === 'strips' && !first.blocks && design.steps.some((s) => s.type === 'glue')
    && design.steps.slice(1).every((s) => s.type === 'glue' || s.type === 'flatten' || s.type === 'trim');
}

/**
 * What asking for more than one board comes to on a board that is one glue-up (`canSplit`),
 * whatever its length: null when one board is asked for, the recipe does not take it, or one
 * board's own recipe does not end in a sound panel. `each` is one board's length as its own
 * recipe leaves it, found by running the recipe, so it is right whatever is trimmed off and
 * however the sizes round. `kerf` is the design's saw kerf. `length` is the stock length: one
 * board's stock, and a board and a kerf for each board more, rounded up to the design's step.
 */
function splitPlan(design: Design): { boards: number; each: number; kerf: number; length: number } | null {
  if (!canSplit(design)) return null;
  const boards = Math.max(1, Math.min(MOST_BOARDS, Math.floor(design.batch?.boards ?? 1) || 1));
  if (boards === 1) return null;
  const sizing = sizingOf(design);
  let at = EMPTY;
  for (const step of design.steps) {
    const made = stepStages(at, step, (id) => id, sizing);
    at = made[made.length - 1];
    if (at.error) return null;
  }
  if (at.kind !== 'panel') return null;
  const each = at.size[0], kerf = Math.max(0, sizing.kerf ?? DEFAULT_DIMENSIONS.kerf ?? 0);
  const long = roundTo(layupOf(design).length, sizing.grid) + (boards - 1) * (each + kerf);
  return { boards, each, kerf, length: sizing.grid > 0 ? Math.ceil(long / sizing.grid - 1e-9) * sizing.grid : long };
}

/**
 * The several boards a design makes from one long glue-up cross cut into boards (`splitPlan`),
 * or null when it makes one: when one is asked for, the recipe does not take it (`canSplit`), or
 * the strips would be longer than `LONGEST_BATCH`, which `batchProblem` says in words.
 */
export function splitOf(design: Design): { boards: number; each: number; kerf: number; length: number } | null {
  const plan = splitPlan(design);
  return plan && plan.length <= LONGEST_BATCH + 1e-9 ? plan : null;
}

/**
 * How many slices a design's first cross cut makes from stock of this length: the recipe is run
 * as far as that cut, with the strips that long. 0 when it has no cross cut or cannot get there.
 */
function slicesCut(design: Design, length: number, sizing: Sizing): number {
  let at = EMPTY;
  for (const [i, step] of design.steps.entries()) {
    const made = stepStages(at, i === 0 && step.type === 'strips' ? { ...step, length } : step, (id) => id, sizing);
    at = made[made.length - 1];
    if (at.error) return 0;
    if (step.type === 'crosscut') return at.kind === 'slices' ? at.slices.length : 0;
  }
  return 0;
}

/** Whether a design can rip spare strips for its first glue-up: see `spareStrips`. */
export function takesSpareStrips(design: Pick<Design, 'steps' | 'stock'>): boolean {
  const first = design.steps[0];
  return !design.stock && first?.type === 'strips' && !first.blocks;
}

/**
 * How many strips a design rips beyond what its first glue-up takes (`Design.batch.strips`), so
 * that the best can be picked: 0 when it asks for none, on a 3D board, whose strips are its
 * diamonds, and on a board started from wood on hand, which is cut to what the wood gives.
 */
export function spareStrips(design: Pick<Design, 'steps' | 'stock' | 'batch'>): number {
  if (!takesSpareStrips(design)) return 0;
  return Math.max(0, Math.min(MOST_SPARE, Math.floor(design.batch?.strips ?? 0) || 0));
}

/**
 * Add a design's spare strips to the stage that rips its strips: the wood for them, counted
 * with the strips of the same wood and width, and a sentence that says how many more to rip
 * and what they are for. The spares follow the pattern from its first strip, so two spares of
 * a two-wood pattern are one of each. Spacers and faced planks have no spares. The picture is
 * of the strips the panel takes.
 */
function ripSpares(design: Design, stage: Stage, names: Names) {
  const spare = spareStrips(design);
  const first = design.steps[0];
  if (!spare || first.type !== 'strips' || stage.error || stage.kind !== 'strips' || !stage.stock) return;
  const lines = stage.stock.map((l) => ({ ...l }));
  const plain = lines.filter((l) => !l.spacer && l.use.endsWith('runs the length of the panel'));
  const pattern = first.strips.filter((s) => !s.spacer && !s.faces);
  if (!plain.length || !pattern.length) return;
  const more = new Map<string, number>();
  for (let k = 0; k < spare; k++) {
    const strip = pattern[k % pattern.length];
    // The line for this strip: its wood, at the width nearest the one asked for (the fit and the rounding may have moved it).
    const of = plain.filter((l) => l.species === strip.species);
    if (!of.length) continue;
    const line = of.reduce((a, b) => (Math.abs(b.width - strip.width) < Math.abs(a.width - strip.width) ? b : a));
    line.count++;
    more.set(strip.species, (more.get(strip.species) ?? 0) + 1);
  }
  const added = [...more.values()].reduce((n, v) => n + v, 0);
  if (!added) return;
  const woods = [...more].map(([species, n]) => `${n} ${names(species)}`);
  const list = woods.length > 1 ? `${woods.slice(0, -1).join(', ')} and ${woods[woods.length - 1]}` : woods[0];
  // What the panel takes of the strips that have spares: not its spacers or faced planks.
  const used = plain.reduce((n, l) => n + l.count, 0) - added;
  stage.stock = lines;
  stage.summary += ` Rip ${added} more than the panel needs, ${list}: pick the best ${used} to use and keep the rest as spares.`;
}

/**
 * Run a design from a clear bench. `parts[i]` are the stages of steps[i], one for each
 * operation, and `steps[i]` is that step whole. When the recipe ends in a sound panel,
 * `finishing` has a stage for each finishing touch the design has turned on, in the order
 * the design gives (`Finish.order`), first of all one that measures the board, after the milling of an inlay's wood if there is an inlay (`measureStage`; with `Design.built`
 * the rest are made from the board as measured, `asBuilt`, and marked `exact`), the stages of an inlay among them if it has one
 * (`inlayStages`, written for the Shaper Origin as `shaper` sets it up; a juice groove is too when `shaper.groove` says the Origin cuts it, see `grooveStages`), and one for sanding and oiling. Warnings are added to both views of a step, and
 * the instructions say where a size is set for good (`sayLastChances`).
 *
 * Several boards from a board that is one glue-up (`splitOf`): the strips are longer, and the cross cut of the panel into its boards
 * (a `divide` stage) is put after the last step's own operations in `parts`, so the last step ends in one board and is seen whole as
 * one. Every finishing stage is then one board's, and the wood it asks for is counted once for each board.
 */
function build(design: Design, names: Names, shaper: OriginUse = BEST_SHAPER): { parts: Stage[][]; steps: Stage[]; finishing: Stage[] } {
  const parts: Stage[][] = [];
  const sizing = sizingOf(design);
  // More than one board from the first glue-up, or slices to spare: longer stock, then a pick after the first cross cut.
  const batch = batchOf(design);
  // Or more than one board from a board that is one glue-up: longer stock, cross cut into boards once the panel is made.
  const split = batch ? null : splitOf(design);
  const longer = batch?.length ?? split?.length;
  let at = EMPTY;
  /** How many slices one board takes, once the first cross cut has been made and picked from: 0 until then. */
  let picked = 0;
  let shared = false;
  design.steps.forEach((step, i) => {
    const made = stepStages(at, longer !== undefined && i === 0 && step.type === 'strips' ? { ...step, length: longer } : step, names, sizing);
    const last = made[made.length - 1];
    if (i === 0) ripSpares(design, made[0], names);
    // A batch asked for that cannot be cut: the recipe is one board's, and the first step says so.
    const problem = i === 0 && !batch && !split ? batchProblem(design) : null;
    if (problem && !made[0].error) made[0].warning = [made[0].warning, problem].filter(Boolean).join(' ');
    if (batch && !picked && step.type === 'crosscut' && !last.error) {
      picked = batch.keep;
      const chosen = act(last, { type: 'pick', keep: picked, boards: batch.boards }, names);
      // A stock too short to cut them all is an error on the step, like any other.
      made.push(chosen.error ? failed(last, stepTitle(step), chosen.error) : chosen);
    } else if (batch && picked && batch.boards > 1) {
      for (const p of made) {
        // Every later step is done once for each board, so its wood is needed that many times over.
        if (p.stock) p.stock = p.stock.map((l) => ({ ...l, count: l.count * batch.boards }));
        // The first glue-up of the slices can hold every board at once.
        if (!shared && step.type === 'glue' && !p.error && p.kind === 'panel') {
          shared = true;
          p.summary += ` All ${batch.boards} boards can go in the clamps at once: put waxed paper between one board's slices and the next board's, so the boards come apart.`;
        }
      }
    }
    parts.push(made);
    at = made[made.length - 1];
  });
  // The one long panel is cut into its boards when it is made: the cut is the last operation of the last step, and what leaves is one board.
  if (split && parts.length && !at.error && at.kind === 'panel') parts[parts.length - 1].push(act(at, { type: 'divide', boards: split.boards, length: split.each, kerf: split.kerf }, names));
  // A design always has something to show, even one with no steps at all.
  if (!parts.length) parts.push([failed(EMPTY, STEPS.strips.title, 'This design has no steps. Start a new board.')]);
  sayLastChances(design, parts);
  const steps = parts.map((made, i) => whole(made, design.steps[i] ? stepTitle(design.steps[i]) : made[0].title));
  parts.forEach((made, i) => {
    for (const p of [...made, steps[i]]) p.step = i;
  });
  warnUnflattened(design, steps);
  // What that found about a step seen whole belongs on its last operation too.
  parts.forEach((made, i) => {
    const last = made[made.length - 1];
    if (last !== steps[i] && steps[i].warning && !last.warning) last.warning = steps[i].warning;
  });
  warnTooThin(design, [...new Set([...parts.flat(), ...steps])], names);
  const finishing: Stage[] = [];
  const glued = steps[steps.length - 1];
  // The finishing steps are done to the board as it was measured, when that has been typed in.
  const last = glued.kind === 'panel' && !glued.error ? asBuilt(glued, design.built) : glued;
  if (last.kind === 'panel' && !last.error) {
    const asked = finishOf(design);
    // The inlay as it is cut: for the wood as it was measured, when that has been typed in.
    const inlay = inlayAsBuilt(asked.inlay, design.built?.inlay);
    // A face of the board is attached for the Origin once, for everything cut in it. An inlay and a juice groove that the Origin cuts in the
    // top face are cut in the one attaching, the groove and then the pockets, so that the board comes off once, to have the pieces glued in.
    // The groove is then done where the inlay is, just ahead of it, whatever place the design's order gives it: the order the work is done in
    // is the one every step is written for, so a groove cut ahead of its face's edge detail stays clear of it (`clearOf`).
    // An inlay with no outline the bit can cut has a stage that says so and none that fixes the board down: its groove is then fixed down for itself.
    const together = asked.groove.on && !!shaper.groove && asked.groove.side !== 'bottom'
      && inlayStages(last, inlay, shaper, names, fileBase(design.name)).some((s) => s.title === ATTACH_TITLE || s.title === TAPE_TITLE);
    const finish: Required<Finish> = together ? { ...asked, order: asked.order.flatMap((p) => (p === 'groove' ? [] : p === 'inlay' ? ['groove' as const, p] : [p])) } : asked;
    // The template is for the groove: without a groove there is nothing to make one for.
    // In the design's order, the template just before its groove.
    const inOrder = finish.order.flatMap((p) => (p === 'groove' ? ['template' as const, p] : [p]));
    // The inlay once it is in the board: each later cut makes its stage afresh from the board, so it is put back on every one for the view to draw.
    let inlaid: Stage['inlay'];
    // The groove once it is cut, kept on every later stage too: the view leaves an inlay off where a groove in the same face has cut it away.
    let grooved: Stage['groovePath'];
    /** Add a finishing stage, with the inlay on it if the board has one by now, and the groove's line if it is cut. */
    const add = (stage: Stage) => {
      grooved = stage.groovePath ?? grooved;
      finishing.push({ ...stage, ...(inlaid ? { inlay: inlaid } : {}), ...(grooved ? { groovePath: grooved } : {}) });
    };
    for (const p of inOrder) {
      const before = finishing[finishing.length - 1] ?? last;
      // Cut in the attaching of the inlay, the groove has its stage among the inlay's.
      if (together && (p === 'groove' || p === 'template')) continue;
      if (p === 'inlay' && together) {
        const base = fileBase(design.name), t = FINISH_STEPS.find((s) => s.part === 'groove')!;
        const cut = perform(before, [rounded(t.action(finish, shaper), sizing.grid)], t.title, names);
        if (cut.groovePath) {
          // The inlay's stages up to the one that attaches the board, the groove's cut in the board as it then lies, and the rest of the
          // inlay's, made afresh from the board with the groove in it so that every stage after them starts from that board.
          const first = inlayStages(before, inlay, shaper, names, base, cut.groovePath);
          const attached = first.findIndex((s) => s.title === ATTACH_TITLE || s.title === TAPE_TITLE);
          finishing.push(...first.slice(0, attached + 1));
          const lying = inlay.turned ? { near: 'A' as const, left: 'B' as const } : { near: 'B' as const, left: 'A' as const };
          for (const s of grooveStages(before, cut, shaper, finish.groove.align || pilots(shaper, 'groove') || grooveBroken(cut.groovePath) ? grooveName(base) : undefined, lying)) add(s);
          const rest = inlayStages(finishing[finishing.length - 1], inlay, shaper, names, base, cut.groovePath).slice(attached + 1);
          finishing.push(...rest.map((s) => (grooved ? { ...s, groovePath: grooved } : s)));
          inlaid = rest[rest.length - 1]?.inlay ?? inlaid;
          continue;
        }
        // A groove that cannot be cut says so in its own stage, after the inlay's, which are then the inlay's alone.
        const made = inlayStages(before, inlay, shaper, names, base);
        finishing.push(...made);
        inlaid = made[made.length - 1]?.inlay ?? inlaid;
        add(cut);
        continue;
      }
      if (p === 'inlay') {
        // An inlay is many stages, written for the Shaper Origin as the shop has it set up.
        const made = inlayStages(before, inlay, shaper, names, fileBase(design.name));
        finishing.push(...made.map((s) => (grooved ? { ...s, groovePath: grooved } : s)));
        inlaid = made[made.length - 1]?.inlay ?? inlaid;
        continue;
      }
      const t = FINISH_STEPS.find((s) => s.part === p)!;
      if (p === 'sides') {
        // A side detail is the Origin's work whatever the shop has: two stages for each handle, and two each time the board is laid down for its spaces for a sheet pan (`sideStages`). Ticked with nothing picked for any side, it is no step.
        if (!finish.sides.on || BOARD_SIDES.every((at) => finish.sides.each[at] === 'none')) continue;
        const action = rounded(t.action(finish, shaper), sizing.grid) as Extract<Action, { type: 'sides' }>;
        const cut = perform(before, [action], t.title, names);
        // The board between the cuts: the first of them made, and the rest not yet.
        for (const s of sideStages(before, cut, shaper, fileBase(design.name), (upTo) => perform(before, [{ ...action, upTo }], t.title, names))) add(s);
        continue;
      }
      // A groove cut with the Origin follows a rectangle drawn on the tool, or the line in a file of its own when it is
      // lined up with the pattern, BenchPilot cuts it, or it does not go all the way round, not a template: no template is made, and the cut is the Origin's steps.
      if (shaper.groove && p === 'template') continue;
      if (shaper.groove && p === 'groove' && finish.groove.on) {
        const cut = perform(before, [rounded(t.action(finish, shaper), sizing.grid)], t.title, names);
        for (const s of cut.groovePath ? grooveStages(before, cut, shaper, finish.groove.align || pilots(shaper, 'groove') || grooveBroken(cut.groovePath) ? grooveName(fileBase(design.name)) : undefined) : [cut]) add(s);
        continue;
      }
      if (finish[t.part].on && (t.part !== 'template' || finish.groove.on)) add(perform(before, [rounded(t.action(finish, shaper), sizing.grid)], t.title, names));
    }
    // A groove through an inlay in the same face cuts the inlay away: said on the step that cuts the groove.
    const crossed = finish.inlay.on && finish.groove.on ? finishing.find((s) => s.finish === 'groove' && s.groovePath && grooveCrossesInlay(s.groovePath, finish.inlay, [last.size[0], last.size[2]])) : undefined;
    const cutting = crossed && [...finishing].reverse().find((s) => s.finish === 'groove');
    if (cutting) cutting.warning = [cutting.warning, 'The juice groove runs through the inlay and would cut it away. Move the inlay inside the groove, or cut the groove in the other face.'].filter(Boolean).join(' ');
    if (finishing.length) add(perform(finishing[finishing.length - 1], [{ type: 'sand' }], SAND_TITLE, names));
    // Feet go on last of all, once the board is sanded and oiled, and with or without any other touch.
    if (finish.feet.on) {
      add(perform(finishing[finishing.length - 1] ?? last, [rounded({ type: 'addFeet', diameter: finish.feet.diameter, height: finish.feet.height, inset: finish.feet.inset }, sizing.grid)], FEET_TITLE, names));
    }
    // Before the first of them, the feet alone included, the board is measured: every one of them is written for a size.
    // The inlay's wood is asked about only when there is an inlay to cut: one that is ticked and has an outline the bit can cut,
    // so that there is wood milled for its pieces.
    const milled = finishing.findIndex((s) => s.finish === 'inlay' && s.title === INLAY_MILL_TITLE);
    const hasInlay = milled >= 0;
    // A measured thickness is what it is too: the inlay's own steps write the depths cut for it without rounding. The rest of the finishing keeps the design's.
    if (hasInlay && inlay !== finish.inlay) for (const s of finishing) if (s.finish === 'inlay') s.exact = true;
    // A measured board's sizes are what they are: its steps write them without rounding.
    if (last !== glued) for (const s of finishing) s.exact = true;
    if (finishing.length) {
      const first: Stage[] = [];
      // The wood milled for the inlay's pieces, as it is: it lies beside the board in the step that measures them both.
      let wood: Slice[] | undefined;
      if (hasInlay) {
        // The wood for an inlay's pieces is milled before anything is measured, wherever the inlay comes in the finishing: it cannot be
        // measured until it is milled, and the board and that wood are then measured, and typed into the app, in one go. That step is
        // the recipe's, like every step before the measuring: it is written for the wood as designed. The board in it is the one every
        // finishing step starts from, with nothing cut into it yet, at the size the app has for it, so that whatever reads the size of the
        // board from an inlay's step reads the board the inlay is cut into. What it says is wrong with the inlay is kept as it was
        // found for the wood as measured: the inlay's card shows it.
        const [mill] = finishing.splice(milled, 1);
        wood = mill.beside;
        const { inlay: _inlaid, groovePath: _grooved, exact: _exact, warning: _warning, ...asDesigned } = inlay === finish.inlay ? mill : inlayStages(last, finish.inlay, shaper, names, fileBase(design.name))[0];
        first.push({ ...asDesigned, slices: last.slices, size: last.size, finishing: last.finishing, ...(mill.warning ? { warning: mill.warning } : {}) });
      }
      // A side detail with a side picked is cut across the board's thickness, so that is measured too.
      const across = finish.sides.on && Object.values(finish.sides.each).some((c) => c !== 'none');
      finishing.unshift(...first, measureStage(glued, last, hasInlay ? { designed: finish.inlay, cut: inlay, deep: pocketDepthWords(inlay.depth, shaper), wood } : undefined, across));
    }
  }
  // Each of the boards cut from one long panel is finished, so the wood a finishing step takes is needed once for each board: the
  // step's wood is counted that many times, and the step says so.
  if (split) {
    for (const stage of finishing) {
      if (!stage.stock?.length || stage.error) continue;
      stage.stock = stage.stock.map((l) => ({ ...l, count: l.count * split.boards }));
      stage.summary += ` This is the wood for one board: mill it ${split.boards} times over, once for each board.`;
    }
  }
  return { parts, steps, finishing };
}

/** What the card and the step that measure the glued board are called. */
export const BUILT_TITLE = 'Design meets reality';

/** Whether a board measured as `built` is a different size from the one the recipe makes, `size`: longer, wider or thicker by more than a hair. */
export const builtDiffers = (size: [number, number, number], built: Design['built']): boolean =>
  !!built && (Math.abs((built.length ?? size[0]) - size[0]) > 1e-4 || Math.abs((built.width ?? size[2]) - size[2]) > 1e-4 || Math.abs((built.thickness ?? size[1]) - size[1]) > 1e-4);

/**
 * The glued board as it was measured (`Design.built`): the same board drawn to the measured
 * length, width and thickness (a size not measured is the recipe's), every piece stretched evenly from end A, edge A and the bottom face, so the pattern's lines
 * stay in proportion. How a real board came to be a different size is not known, and an even
 * stretch is the fairest guess. With nothing measured, or the size the recipe gives, it is the board as it is.
 */
function asBuilt(glued: Stage, built: Design['built']): Stage {
  if (!builtDiffers(glued.size, built)) return glued;
  const length = built!.length ?? glued.size[0], width = built!.width ?? glued.size[2], thickness = built!.thickness ?? glued.size[1];
  const all = glued.slices.flatMap((s) => s.pieces.flatMap((p) => p.faces.flat()));
  const x0 = Math.min(...all.map((v) => v[0])), y0 = Math.min(...all.map((v) => v[1])), z0 = Math.min(...all.map((v) => v[2]));
  const sx = length / glued.size[0], sy = thickness / glued.size[1], sz = width / glued.size[2];
  return {
    ...glued, size: [length, thickness, width],
    slices: glued.slices.map((s) => ({ ...s, pieces: s.pieces.map((p) => ({ ...p, faces: p.faces.map((f) => f.map((v): [number, number, number] => [x0 + (v[0] - x0) * sx, y0 + (v[1] - y0) * sy, z0 + (v[2] - z0) * sz])) })) })),
  };
}

/**
 * The stage that measures the glued board, before anything is cut into it: the board as it will
 * be finished (`board`), which is the one the recipe makes (`glued`) unless another size was
 * typed in. Its sizes are a rule's, so they are written the preferred way. A board with an inlay
 * (`inlay`: as designed, as it is cut, how deep its pockets are in the words of the steps
 * that cut them, and the wood milled for its pieces) has that wood measured too, since the depth
 * of every cut in it and in the pockets follows from its thickness. The wood lies beside the
 * board in the step's picture, as it is and not as designed: it is what is measured.
 *
 * The board's own thickness is measured where something is cut across it (`across`: a handle
 * or a space for a sheet pan in a side, whose file is as wide as the board is thick), and where
 * a thickness was typed. A board with neither is measured for its length and width alone, as
 * it was before there was a thickness to type.
 *
 * The step is three things, kept apart. Its summary and actions are the instruction: measure,
 * and come back to the app if a measurement is off. `entered.said` is what the app was told,
 * and `entered.means` what follows from that for the steps after it.
 *
 * A board may be off by 1/32″. The inlay's wood may be off by half of what the cut that frees
 * the pieces goes past it (`INLAY_THROUGH`): thicker than that and the pieces are not cut free.
 */
function measureStage(glued: Stage, board: Stage, inlay?: { designed: Inlay; cut: Inlay; deep: string; wood?: Slice[] }, across = false): Stage {
  const [L, T, W] = board.size;
  const changed = board !== glued;
  // Whether the board was typed thicker or thinner than the recipe makes it, and whether its thickness is spoken of at all.
  const thicker = Math.abs(T - glued.size[1]) > 1e-9, thick = across || thicker;
  // Which of the two sides differs from the recipe's: only a side that does was typed, or it was typed as the recipe has it, which comes to the same.
  const longer = Math.abs(L - glued.size[0]) > 1e-9, wider = Math.abs(W - glued.size[2]) > 1e-9;
  // The inlay's wood, when a thickness other than the design's was typed for it.
  const wood = !!inlay && inlay.cut !== inlay.designed;
  const said = [
    longer || wider
      ? (longer && wider
        ? `You entered a board ${inches(L)} long and ${inches(W)} wide.`
        : `You entered a ${longer ? 'length' : 'width'} of ${inches(longer ? L : W)} for the board. Its ${longer ? 'width' : 'length'} is taken to be as the recipe makes it: ${inches(longer ? W : L)}.`)
      : `You entered nothing for the ${thicker ? 'length or the width of the board, so they are' : 'board, so it is'} taken to be as the recipe makes ${thicker ? 'them' : 'it'}: ${inches(L)} long and ${inches(W)} wide.`,
    ...(thick ? [thicker
      ? `You entered a thickness of ${inches(T)} for the board.`
      : `You entered nothing for its thickness, so that is taken to be as the recipe makes it: ${inches(T)}.`] : []),
    ...(inlay ? [wood
      ? `You entered inlay wood ${inches(inlay.cut.stock)} thick.`
      : `You entered nothing for the inlay's wood, so it is taken to be as designed: ${inches(inlay.cut.stock)} thick.`] : []),
  ];
  const means = [
    longer || wider
      ? `The steps from here on are written for the board as you measured it, not for the ${inches(glued.size[0])} × ${inches(glued.size[2])} the recipe makes: a juice groove, an inlay and every distance from an edge are worked out from it. The steps before this one are the recipe's, and are not changed.`
      : 'The steps from here on are written for that board: a juice groove, an inlay and every distance from an edge are worked out from it.',
    ...(thick ? [`A handle or a space for a sheet pan in a side is measured across the board's thickness, and its file for the Shaper Origin is drawn as wide as the board is thick: ${inches(T)}${thicker ? `, not the ${inches(glued.size[1])} the recipe makes` : ''}.`] : []),
    ...(inlay ? [`The inlay's pieces are cut through ${inches(inlay.cut.stock)}${wood ? `, not the ${inches(inlay.designed.stock)} of the design` : ''}, and the pockets ${inlay.deep} deep, so the pieces stand ${inches(inlay.cut.stock - inlay.cut.depth)} above the board until they are made flush.`] : []),
  ];
  return {
    kind: 'panel', slices: board.slices, size: board.size, title: BUILT_TITLE, finish: 'built',
    // The wood milled for the inlay's pieces is measured here with the board, and lies beside it in the picture as it did when it was milled.
    ...(inlay?.wood ? { beside: inlay.wood } : {}),
    // A size that was measured is written as it was measured, the inlay's wood as much as the board.
    ...(changed || wood ? { exact: true as const } : {}),
    summary: `Measure the board as it has come out${inlay ? ' and the wood milled for the inlay\'s pieces' : ''}, and come back to the app if ${inlay ? `the board is off by more than 1/32″ or the wood by more than ${INLAY_THROUGH / 2} inch` : 'it is off by more than 1/32″'}.`,
    actions: [
      `Measure the length of the board, from end A to end B, along edge A and along edge B. It should be ${inches(L)}, to within 1/32″.`,
      `Measure the width of the board, from edge A to edge B, at end A and at end B. It should be ${inches(W)}, to within 1/32″.`,
      ...(thick ? [`Measure the thickness of the board with calipers, at the middle of each of its four sides. It should be ${inches(T)}, to within 1/32″${across ? ': a handle or a space for a sheet pan is placed across it' : ''}.`] : []),
      ...(inlay ? [`Measure the thickness of the wood milled for the inlay's pieces, with calipers. It should be ${inches(inlay.cut.stock)}, to within ${INLAY_THROUGH / 2} inch: the cut that frees the pieces goes only ${INLAY_THROUGH} inch past that thickness.`] : []),
      'If every measurement is within that, go on to the next step.',
      `If one is not, come back to the app: open the design and type what you measured into "${BUILT_TITLE}", under Finishing. Save the design, which updates its .board file.`,
      'Then print the instructions again from this step on, and export again any file for the Shaper Origin: they are made afresh for what you measured.',
    ],
    entered: { said: said.join(' '), means: means.join(' ') },
  };
}

/**
 * Every stage of a design, in order: one for each operation at the bench, which is what is
 * drawn, played and written out as instructions. Each says which step it belongs to (`step`).
 * A step that is one operation has one stage; "Start another panel" has several.
 */
export function run(design: Design, names: Names = (id) => id, shaper?: OriginUse): Stage[] {
  const built = build(design, names, shaper);
  return [...built.parts.flat(), ...built.finishing];
}

/**
 * Every file a design's steps give the Shaper Origin, called after the design as the steps call
 * them: an inlay's (`shaperFiles`), made for the board as it was measured, and the juice groove's
 * when the groove is cut from a file (`grooveFileFor`). `stages` are the design's own, from `run`
 * with the same `setup`. They are what Save writes beside the design. The inlay's and the groove's
 * cards offer the same files one at a time, and make them the same way, from `shaperFiles` and
 * `grooveFileFor`. A side detail's files, the handles' and the sheet pan spaces', are with them (`sidesFilesFor`).
 */
export function originFilesOf(design: Design, stages: Stage[], setup: OriginUse, names: Names): { inlay: ShaperFile[]; groove: ShaperFile | undefined; sides: ShaperFile[]; all: ShaperFile[] } {
  // The board the inlay is cut into is the one measured: the last of the inlay's steps has it, where the first, milling the wood, comes before the measuring.
  const at = [...stages].reverse().find((s) => s.finish === 'inlay');
  const inlay = at ? shaperFiles(inlayAsBuilt(finishOf(design).inlay, design.built?.inlay), [at.size[0], at.size[2]], setup, names, fileBase(design.name)) : [];
  const groove = grooveFileFor(stages, finishOf(design).groove.align, setup, fileBase(design.name));
  const sides = sidesFilesFor(stages, setup, fileBase(design.name));
  return { inlay, groove, sides, all: filesForOrigin(inlay, groove, sides) };
}

/**
 * The board a design's inlay is on, seen from above: the size the recipe ends in, as measured
 * when that was typed in, and the juice groove where one is cut. It is what the window that
 * places an inlay draws. Null when the recipe does not end in a board.
 */
export function groundOf(design: Design): Ground | null {
  const stages = run(design);
  const at = stages.find((s) => s.finish === 'built') ?? stages[stages.length - 1];
  if (!at || at.kind !== 'panel' || at.error) return null;
  const groove = finishOf(design).groove.on ? stages.find((s) => s.finish !== undefined && s.groovePath)?.groovePath : undefined;
  return { size: [at.size[0], at.size[2]], ...(groove ? { groove } : {}) };
}

/**
 * A design after an edit, with the anchored drawings of its inlay (`InlayArt.anchor`) kept as
 * far as they are held from what they are anchored to: `prev` is the design before the edit and
 * `next` the design after it. A wider bit for the juice groove moves the groove in, and a board
 * measured longer than its recipe moves its edges out; a drawing anchored to either goes with it
 * (`anchored`), where one that is not would be left to be cut through or to sit off its place. A
 * drawing the edit itself moved is held where it was put. `bit` is the bit the outlines are cut
 * with, to which the distances are measured.
 *
 * A design with no anchored drawing is passed through. One with an anchored drawing has its recipe
 * run once for every edit, whatever the edit: that is what says where the board and its groove are.
 */
export function withAnchors(prev: Design, next: Design, bit = 0): Design {
  if (!next.finish?.inlay?.art?.some((a) => a.anchor)) return next;
  const ground = groundOf(next);
  if (!ground) return next;
  const inlay = finishOf(next).inlay;
  const kept = anchored(inlay, finishOf(prev).inlay, ground, bit);
  return kept === inlay ? next : { ...next, finish: { ...next.finish, inlay: kept } };
}

/**
 * Stages gathered step by step, without running the design again: each step whole (see
 * `whole`), then the finishing stages as they are. For the stages of `run` that is what
 * `runSteps` gives; operations put before the recipe that belong to its first step (the wood on
 * hand being resawn and planed, see `withPrep`) are gathered into that step with the rest.
 */
export function wholeSteps(design: Design, stages: Stage[]): Stage[] {
  const out: Stage[] = [];
  for (let i = 0; i < stages.length;) {
    const step = stages[i].step;
    if (step === undefined) {
      out.push(stages[i++]);
      continue;
    }
    let j = i;
    while (j < stages.length && stages[j].step === step) j++;
    out.push(whole(stages.slice(i, j), design.steps[step] ? stepTitle(design.steps[step]) : stages[i].title));
    i = j;
  }
  return out;
}

/**
 * A design's stages with each step seen whole: stages[i] is the result of steps[i], with the
 * instructions and stock of every operation in it, and the finishing stages follow. This is the
 * view for a step's card in the list and for anything that asks what a step leaves.
 */
export function runSteps(design: Design, names: Names = (id) => id, shaper?: OriginUse): Stage[] {
  const built = build(design, names, shaper);
  return [...built.steps, ...built.finishing];
}

/** Said where end-grain strips are milled: both their sizes are fixed in the pattern from here. */
export const LAST_CHANCE_BLOCKS = 'Check both sizes before you go on: once the slices are stood on end, the width and thickness of these strips are the two sides of every block on the face of the board, and they cannot be changed.';
/** Said where end-grain slices are cut: their width is the board's thickness. */
export const LAST_CHANCE_SLICES = 'The width of these slices is the thickness of the board, so cut them all the same; from here it can only be made thinner.';
/** Said where the strips of a board whose slices lie flat are milled: their thickness is the board's. */
export const LAST_CHANCE_THICKNESS = 'The thickness of these strips is the thickness of the board, less what making it flat takes off, so mill them all the same.';

/**
 * What stands between the wood and the board, in a sentence for the step that mills the wood of
 * a board whose slices lie flat: how many times it is flattened and what each takes off its
 * thickness in all, and how thick that leaves it. Each flattening is an allowance, taken only as
 * far as the glue-up needs. Nothing when it is never flattened.
 */
function flatteningPlan(design: Design): string {
  const grid = dimensionsOf(design).rounding;
  const off = design.steps.flatMap((s) => (s.type === 'flatten' ? [roundTo(s.top, grid) + roundTo(s.bottom, grid)] : []));
  if (!off.length) return '';
  const left = roundTo(layupOf(design).thickness, grid) - off.reduce((sum, v) => sum + v, 0);
  // When every flattening allows the same, say it once; otherwise each in turn.
  const each = off.every((v) => Math.abs(v - off[0]) < 1e-9) ? `${inches(off[0])}${off.length > 1 ? ' each time' : ''}` : off.map((v) => inches(v)).join(', then ');
  return `It is made flat ${off.length === 1 ? 'once' : `${off.length} times`}, allowing for up to ${each} off the thickness, which leaves it ${inches(left)} thick.`;
}

/**
 * Add to the instructions the points after which a size can no longer be changed, at the step
 * where it is set. Which sizes those are depends on whether the slices are stood on end, which
 * only the recipe as a whole says, so it is done here and not by the actions. On an end-grain
 * board the strips' width and thickness become the face of every block, and the cross cut before
 * the turn sets the board's thickness; on a board whose slices lie flat the strips' thickness is
 * the board's, and the same step says how many flattenings come off it and how much each allows
 * for (`flatteningPlan`). A 3D board's sizes follow from its diamonds and are left alone.
 */
function sayLastChances(design: Design, parts: Stage[][]) {
  const first = design.steps[0];
  if (first?.type !== 'strips' || first.blocks) return;
  /** Add a sentence to the last operation of a step, if it could be done: the cut itself, where slices are then picked from it. */
  const add = (i: number, sentence: string) => {
    const last = [...(parts[i] ?? [])].reverse().find((p) => p.title !== PICK_TITLE);
    if (last && !last.error) last.summary = `${last.summary} ${sentence}`.trim();
  };
  const turnAt = design.steps.findIndex((s) => s.type === 'turn');
  if (turnAt < 0) {
    add(0, `${LAST_CHANCE_THICKNESS} ${flatteningPlan(design)}`.trim());
    return;
  }
  add(0, LAST_CHANCE_BLOCKS);
  // The cross cut the turn stands up: the last one before it.
  for (let i = turnAt - 1; i > 0; i--) {
    if (design.steps[i].type !== 'crosscut') continue;
    add(i, LAST_CHANCE_SLICES);
    break;
  }
}

/**
 * Add a warning wherever a glue-up is used without being flattened first: cross cut straight
 * from the clamps, or left as the finished board. A glued panel is never flat, so the recipe
 * needs a Make flat step, and thickness to lose in it, before that point. Existing warnings and
 * errors are kept.
 */
function warnUnflattened(design: Design, stages: Stage[]) {
  // flat[i]: has stage i been flattened since it was last glued?
  let flat = false;
  design.steps.forEach((step, i) => {
    const stage = stages[i];
    if (stage.error) return;
    if (step.type === 'flatten') flat = true;
    // A border is a glue-up too: it never goes on perfectly level with the faces.
    else if (step.type === 'glue' || step.type === 'frame' || step.type === 'panel') flat = false;
    // The logs of a 3D board are cut into pieces as they are: there is no face to flatten on them.
    else if ((step.type === 'crosscut' || step.type === 'rip') && !flat && !stage.warning && !stage.block) {
      stage.warning = 'This panel is cut straight from the glue-up. Add a Make flat step before it and mill the strips thicker to allow for it.';
    }
    if (step.type === 'crosscut' || step.type === 'rip') flat = false;
  });
  const last = stages[stages.length - 1];
  if (!flat && !last.error && !last.warning && last.kind === 'panel') {
    last.warning = 'The finished board is never made flat. Add a Make flat step at the end and allow thickness for it.';
  }
}

/**
 * Add a warning to each step that mills a piece thinner than the design's minimum: the thinnest
 * single piece the planer or sander can make. It reads the stock each stage asks for, so it covers
 * the strips, a second panel and inserted accent strips alike, and only those: wood that a later
 * trim, rip or flattening leaves thinner is part of a bigger piece by then, and is not flagged.
 * Existing warnings are kept, and a step with an error is left alone.
 */
function warnTooThin(design: Design, stages: Stage[], names: Names) {
  const min = dimensionsOf(design).minWidth;
  if (!(min > 0)) return;
  for (const stage of stages) {
    if (stage.error) continue;
    const thin = (stage.stock ?? []).filter((l) => Math.min(l.thickness, l.width) < min - 1e-9);
    if (!thin.length) continue;
    const what = [...new Set(thin.map((l) => `${names(l.species)} at ${inches(Math.min(l.thickness, l.width))}`))];
    const text = `Thinner than the ${inches(min)} minimum: ${what.join(', ')}. Make ${what.length > 1 ? 'them' : 'it'} at least that, or lower the minimum under Dimensions.`;
    stage.warning = stage.warning ? `${stage.warning} ${text}` : text;
  }
}

/** Number of separate pieces of wood in a stage. */
export function pieceCount(stage: Stage): number {
  return stage.slices.reduce((n, s) => n + s.pieces.length, 0);
}
