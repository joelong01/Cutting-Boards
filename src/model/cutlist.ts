import { Defaults } from './defaults';
import { bbox, boxSize, volume } from './geometry';
import { hintsFor } from './hints';
import type { Allowance, Design, OriginScreen, Stage, StockLine } from './types';

/** What to leave on rough stock when the design does not say: enough to joint and plane clean. */
export const DEFAULT_ALLOWANCE: Allowance = { thickness: 0.125, width: 0.125, length: 1 };

/** Below this, a strip is too thin to joint or plane: it is ripped straight to size. Set in `Defaults`. */
export const THIN = Defaults.RipThinBelow;

/**
 * What one stage has the person cut, as rows for a table under its instruction: the pieces it
 * mills (its stock lines, at the sizes they are milled to), and for a cross cut of a panel the
 * slices it makes, which are of several woods and so name none. `before` is the stage it
 * follows. Empty for a stage that cuts nothing, and for one that could not be done.
 */
export function piecesOf(stage: Stage, before?: Stage): StockLine[] {
  if (stage.error) return [];
  const rows = [...(stage.stock ?? [])];
  if (stage.kind === 'slices' && before?.kind === 'panel' && stage.slices.length) {
    // A slice as it leaves the saw: as wide as the cut and as thick as the panel. Its length is its long edge: cut square that is
    // the panel's width; cut at an angle it is longer, and the box round it longer still, so it is worked out from its volume.
    const pieces = stage.slices[0].pieces;
    const [width, thickness] = boxSize(bbox(pieces));
    const length = pieces.reduce((v, p) => v + volume(p), 0) / (width * thickness);
    rows.push({ species: '', count: stage.slices.length, thickness, width, length, use: 'Slices' });
  }
  return rows;
}

/** The pieces each of a cut list's `operations` cuts (`piecesOf`), in the same order: one list for each stage that has something to say. */
export const operationPieces = (stages: Stage[]): StockLine[][] =>
  stages.flatMap((s, i) => (s.summary || s.error || s.warning ? [piecesOf(s, stages[i - 1])] : []));

/** The hints for each of a cut list's `operations` (`hintsFor`), in the same order: one list, which may be empty, for each stage that has something to say. */
export const operationHints = (stages: Stage[]): string[][] =>
  stages.flatMap((s) => (s.summary || s.error || s.warning ? [hintsFor(s, stages)] : []));

export interface CutLine extends StockLine {
  /**
   * Size to cut from rough lumber: the glue-up size plus the milling allowance. A dimension under
   * THIN gets no allowance, because a strip that thin is ripped to its final size from a board
   * already milled to the other dimension, not planed down to it.
   */
  rough: { thickness: number; width: number; length: number };
  /** True when one dimension is under THIN, so the strip is ripped to size and not milled. */
  ripped: boolean;
}

export interface CutList {
  lines: CutLine[];
  /** Board feet of rough stock, by wood. */
  boardFeet: { species: string; bf: number }[];
  totalBf: number;
  finished: [number, number, number];
  /** Finished volume over rough stock volume. */
  yield: number;
  /** How many boards alike the wood makes: 1 unless the design asks for more from one glue-up (`Stage.boards`). */
  boards: number;
  /** One for each stage that has something to say. `actions` is what the stage does one action at a time, where it says (`Stage.actions`). `warning` is the stage's warning or error, if it has one; `job` is the stage's (`Stage.job`), which says whose units its sizes are written in. `entered` is what the step that measures the board says was typed into the app, and what that means (`Stage.entered`). */
  operations: { title: string; text: string; warning?: string; job?: Stage['job']; actions?: string[]; exact?: true; screens?: OriginScreen[]; entered?: Stage['entered'] }[];
  allowance: Allowance;
}

/**
 * A stock line with its cross-section named the way lumber is: thickness is the smaller of the
 * two, width the larger. The recipe names them by how the strip lies in the glue-up, so a thin
 * accent strip standing on edge comes out as "1 thick, 1/8 wide" from one step and "1/8 thick,
 * 1 1/4 wide" from another. Every line in the cut list reads thickness x width x length this way.
 */
function asBoard(l: StockLine): StockLine {
  return l.thickness <= l.width ? l : { ...l, thickness: l.width, width: l.thickness };
}

/**
 * Gather the stock lines, board feet, yield, finished size and instructions from a finished run
 * of the recipe. Each stock line carries two sizes: the one the glue-up needs, which the recipe
 * produced, and the rough size to cut first, which adds the design's milling allowance (except on
 * a dimension too thin to mill; see CutLine). Board
 * feet and yield are worked from the rough sizes, since that is the wood that has to be bought.
 * Where the wood is for several boards alike (`Stage.boards`) the run ends in one of them, and the
 * yield counts them all.
 */
export function buildCutList(stages: Stage[], design?: Pick<Design, 'allowance'>): CutList {
  const allowance = design?.allowance ?? DEFAULT_ALLOWANCE;
  const lines: CutLine[] = stages.flatMap((s) => s.stock ?? []).map(asBoard).map((l) => ({
    ...l,
    rough: {
      thickness: l.thickness < THIN ? l.thickness : l.thickness + allowance.thickness,
      width: l.width < THIN ? l.width : l.width + allowance.width,
      length: l.length + allowance.length,
    },
    ripped: l.thickness < THIN || l.width < THIN,
  }));
  const bySpecies = new Map<string, number>();
  let stockVolume = 0;
  for (const l of lines) {
    const v = l.count * l.rough.thickness * l.rough.width * l.rough.length;
    stockVolume += v;
    bySpecies.set(l.species, (bySpecies.get(l.species) ?? 0) + v / 144);
  }
  // Feet, when the board has them, are drawn under it: they are not its wood or its size.
  const last = [...stages].reverse().find((s) => s.finish !== 'feet') ?? stages[stages.length - 1];
  const finishedVolume = last.slices.reduce((v, s) => v + s.pieces.reduce((a, p) => a + volume(p), 0), 0);
  // The wood of several boards alike makes that many of the board the run ends in.
  const boards = Math.max(1, ...stages.map((s) => s.boards ?? 1));
  return {
    lines,
    boardFeet: [...bySpecies].map(([species, bf]) => ({ species, bf })),
    totalBf: stockVolume / 144,
    finished: last.size,
    yield: stockVolume > 0 ? (finishedVolume * boards) / stockVolume : 0,
    boards,
    operations: stages.filter((s) => s.summary || s.error || s.warning)
      .map((s) => ({ title: s.title, text: s.summary, warning: s.error ?? s.warning, ...(s.job ? { job: s.job } : {}), ...(s.exact ? { exact: s.exact } : {}), ...(s.actions?.length ? { actions: s.actions } : {}), ...(s.screens?.length ? { screens: s.screens } : {}), ...(s.entered ? { entered: s.entered } : {}) })),
    allowance,
  };
}
