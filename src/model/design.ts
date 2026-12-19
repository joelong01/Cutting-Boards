import { Defaults } from './defaults';
import { roundTo } from './fractions';
import { newId } from './ids';
import type { Design, Dimensions, Layup, Step, StripSpec } from './types';

/**
 * How many steps every starter design begins with: rip the strips, then glue them up. They are
 * ordinary entries in the step list. Only the first is required, and it stays first: there is
 * nothing to work on until the strips are made.
 */
export const OPENING_STEPS = 2;

const NO_STRIPS: Layup = { length: 0, thickness: 0, strips: [], repeat: 1, closeWithFirst: false };

/** The strips a design starts from: its first step. A design without one has no strips. */
export function layupOf(design: Pick<Design, 'steps'>): Layup {
  const first = design.steps[0];
  return first?.type === 'strips' ? first : NO_STRIPS;
}

/** The design with some of its first step's settings changed: the strips, their thickness, length or repeat. */
export function withLayup<D extends Pick<Design, 'steps'>>(design: D, patch: Partial<Layup>): D {
  const first = design.steps[0];
  if (first?.type !== 'strips') return design;
  return { ...design, steps: [{ ...first, ...patch }, ...design.steps.slice(1)] };
}

/**
 * A design written as its strips and then the steps that follow the first glue-up, which is how
 * the starter designs are easiest to read.
 */
export interface Parts extends Omit<Design, 'version' | 'steps'> {
  version?: number;
  layup: Layup;
  steps: Step[];
}

/** The design made of those parts: a step that rips the strips, one that glues them, then the rest. */
export function makeDesign(parts: Parts): Design {
  const design = {
    ...parts,
    version: 2,
    steps: [{ ...parts.layup, id: newId(), type: 'strips' }, { id: newId(), type: 'glue' }, ...parts.steps],
  } as Design & { layup?: Layup };
  delete design.layup;
  return design;
}

/** Whether a strip keeps the width asked for when the board is fitted: accent lines and spacers do, unless marked otherwise. */
export function isLocked(strip: StripSpec): boolean {
  return strip.locked ?? (!!strip.spacer || strip.width < 0.375);
}

/**
 * The strips at the widths they are milled to: those that are not locked take the fit's scale, and
 * all are rounded to `grid` when the design rounds its sizes.
 *
 * The strips of one place of a base (`StripSpec.place`) are milled to add up to what a single
 * strip as wide as the place is milled to. The strips that keep their widths among them, which
 * on a base are all those of another wood than the base (`stripsOf` in base.ts), keep them, and
 * the rest share what is left in proportion, the widest taking up what rounding leaves over; a place
 * of nothing but lines, or one whose lines leave no room, is milled strip by strip.
 */
export function milledStrips(layup: Pick<Layup, 'strips' | 'scale'>, grid = 0): StripSpec[] {
  const scale = layup.scale ?? 1;
  if (scale === 1 && !grid) return layup.strips;
  /** The width a strip is milled to when it stands alone. */
  const alone = (width: number, locked: boolean) => roundTo(locked ? width : width * scale, grid);
  const out: StripSpec[] = [];
  for (let i = 0; i < layup.strips.length;) {
    let j = i + 1;
    while (layup.strips[i].place !== undefined && j < layup.strips.length && layup.strips[j].place === layup.strips[i].place) j++;
    const group = layup.strips.slice(i, j);
    i = j;
    const whole = group.reduce((w, s) => w + s.width, 0);
    const free = group.filter((s) => !isLocked(s));
    const lines = group.filter(isLocked).reduce((w, s) => w + alone(s.width, true), 0);
    // What is left of the place for the strips that give way, once the lines have theirs.
    const room = alone(whole, isLocked({ id: '', species: '', width: whole })) - lines;
    if (group.length === 1 || !free.length || !(room > 0)) {
      out.push(...group.map((s) => ({ ...s, width: alone(s.width, isLocked(s)) })));
      continue;
    }
    const asked = free.reduce((w, s) => w + s.width, 0);
    const milled = group.map((s) => ({ ...s, width: isLocked(s) ? alone(s.width, true) : roundTo((s.width * room) / asked, grid) }));
    const widest = milled.reduce((k, s, n) => (!isLocked(group[n]) && (k < 0 || s.width > milled[k].width) ? n : k), -1);
    milled[widest].width += room + lines - milled.reduce((w, s) => w + s.width, 0);
    out.push(...milled);
  }
  return out;
}

/** What a new board starts with: fractions, and the rounding, thinnest strip and saw kerf in `Defaults`. */
export const DEFAULT_DIMENSIONS: Dimensions = { notation: 'fraction', rounding: Defaults.Rounding, minWidth: Defaults.ThinnestStrip, kerf: Defaults.SawKerf };

/** A design's dimension settings; one saved before there were any writes fractions, rounds nothing and has no minimum. */
export const dimensionsOf = (design: Pick<Design, 'dimensions'>): Dimensions =>
  design.dimensions ?? { notation: 'fraction', rounding: 0, minWidth: 0 };

/** The design with its sizes as asked for: without what a fit added to land on the target. */
export function unfitted<D extends Pick<Design, 'steps'>>(design: D): D {
  const layup = layupOf(design);
  const plain = layup.scale === undefined && layup.along === undefined ? design : withLayup(design, { scale: undefined, along: undefined });
  // What a border was given to take up the rounding (`give`) goes too.
  if (!plain.steps.some((s) => s.type === 'frame' && s.give !== undefined)) return plain;
  return { ...plain, steps: plain.steps.map((s) => (s.type === 'frame' && s.give !== undefined ? { ...s, give: undefined } : s)) };
}

/**
 * How a design's sizes are adjusted when it is run, from what the fit stored on its first step.
 * `alongOn` says which size `along` is added to: the strips' thickness when any step stands the
 * slices up, else the width of the cross cuts as wide as the first one, else nothing.
 */
export interface Sizing {
  scale: number;
  along: number;
  alongOn: 'thickness' | 'crosscut' | null;
  /** The width of the first cross cut, which marks the cross cuts `along` applies to. */
  cut: number;
  /** The step every size is rounded to where it is used, or 0 for none: the design's rounding. */
  grid: number;
  /** One repeat of the first step's strips as they are milled, side by side: what a slide marked `half` is half of. */
  period: number;
  /** The saw kerf every cut uses, when the design sets one; otherwise each cutting step's own. */
  kerf?: number;
  /**
   * The flattening that mills the board to its final thickness, and the thickness wanted: the
   * last one of a board whose wood sets its thickness (see `woodSetsThickness`). Absent on a
   * board stood on end, whose thickness is the width of its slices, and on a 3D board.
   */
  millTo?: { step: string; want: number };
}

/**
 * Whether the wood's own thickness sets the board's: its slices lie flat, so the strips' thickness,
 * less the flattening, is the board's. Not so on a board stood on end, nor on a 3D board, whose
 * sizes follow from its diamonds.
 */
export const woodSetsThickness = (design: Pick<Design, 'steps'>): boolean =>
  !layupOf(design).blocks && !design.steps.some((s) => s.type === 'turn');

/** Sizes used exactly as asked for. */
export const AS_ASKED: Sizing = { scale: 1, along: 0, alongOn: null, cut: 0, grid: 0, period: 0 };

/** A size with the fit's `along` added, rounded to the design's step: what the strips' thickness or the cross cut becomes. */
export const withAlong = (size: number, sizing: Sizing): number => roundTo(size + sizing.along, sizing.grid);

/** The sizing of a design: see `Sizing`. */
export function sizingOf(design: Pick<Design, 'steps' | 'dimensions'> & Partial<Pick<Design, 'target'>>): Sizing {
  const layup = layupOf(design);
  const cut = design.steps.find((s) => s.type === 'crosscut') as Extract<Step, { type: 'crosscut' }> | undefined;
  const stood = design.steps.some((s) => s.type === 'turn');
  const lastFlat = [...design.steps].reverse().find((s) => s.type === 'flatten');
  // A face-grain 3D board's sizes are fixed by the 60° of its diamonds and are not rounded: see blocksFlat.ts.
  const grid = layup.blocks?.flat ? 0 : dimensionsOf(design).rounding;
  return {
    scale: layup.scale ?? 1, along: layup.along ?? 0, alongOn: stood ? 'thickness' : cut ? 'crosscut' : null, cut: cut?.width ?? 0,
    grid,
    period: milledStrips(layup, grid).reduce((sum, s) => sum + s.width, 0),
    kerf: dimensionsOf(design).kerf,
    ...(lastFlat && design.target && woodSetsThickness(design) ? { millTo: { step: lastFlat.id, want: design.target.thickness } } : {}),
  };
}
