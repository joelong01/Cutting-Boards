import type { ActionType } from './actions';
import type { Notation } from './types';
import { showLength, showSize, showText, type Units } from './units';

/**
 * The tools in the shop, and how each one is read. A shop is rarely in one unit: a table saw's
 * fence may read in fractions of an inch while the planer reads in millimetres. The tools say
 * which is which, and the instructions then write each size the way the tool that makes it is
 * read. The board itself is still built on one grid (the rounding under Dimensions): a size is
 * converted for a tool, never rounded again to suit it, because on a chess board the planer's
 * thickness and the saw's rip are the two sides of one square.
 *
 * The tools belong to the app and not to a design: they are set once, cover every design, and are
 * kept on the machine (`loadTools` and `saveTools` in storage.ts). A design file does not carry
 * them, so a board sent to a friend is written for the friend's tools.
 */

/** A tool the dialog lists. */
export type ToolId = 'tableSaw' | 'trackSaw' | 'mitreSaw' | 'bandSaw' | 'jointer' | 'planer' | 'drumSander' | 'routerTable';

/** A job that sets a size, and so is done at a tool that is read in some measurement. */
export type Job = 'rip' | 'crosscut' | 'thickness' | 'flatten' | 'flattenAcross' | 'rout';

/** What a step of the recipe is, as far as its sizes go: one job, or milling, which is three (thickness, rip and cross cut). */
export type StepJob = Job | 'mill';

/** How a tool is read: as the board is written (its Dimensions), or in fractions of an inch, decimal inches or millimetres whatever the board says. */
export type Measure = 'board' | Notation;

/** One tool as the dialog shows it: whether it is in the shop, and how it is read. */
export interface ToolSetting {
  have: boolean;
  measure: Measure;
}

/** Everything the Tools dialog sets. */
export interface Tools {
  tools: Record<ToolId, ToolSetting>;
  /** The tool each job is done at. A job whose tool is not in the shop falls to the first tool that is (`toolFor`). */
  jobs: Record<Job, ToolId>;
  /** How a size no tool makes is written: the buy list, the finished board, a glue-up's width. */
  preferred: Measure;
}

/** The tools offered, in the order the dialog lists them, each with the jobs it can do, the likeliest tool for a job first among them. */
export const TOOL_LIST: { id: ToolId; name: string; jobs: Job[] }[] = [
  { id: 'tableSaw', name: 'Table saw', jobs: ['rip', 'crosscut'] },
  { id: 'trackSaw', name: 'Track saw', jobs: ['rip', 'crosscut'] },
  { id: 'mitreSaw', name: 'Mitre saw', jobs: ['crosscut'] },
  { id: 'bandSaw', name: 'Band saw', jobs: ['rip'] },
  { id: 'jointer', name: 'Jointer', jobs: [] },
  { id: 'planer', name: 'Planer', jobs: ['thickness', 'flatten', 'flattenAcross'] },
  { id: 'drumSander', name: 'Drum sander', jobs: ['flattenAcross', 'flatten', 'thickness'] },
  { id: 'routerTable', name: 'Router table', jobs: ['rout'] },
];

/** The jobs, in the order the dialog lists them, each with what it is called there. */
export const JOB_LIST: { job: Job; name: string }[] = [
  { job: 'thickness', name: 'Bringing strips to thickness' },
  { job: 'rip', name: 'Ripping to width' },
  { job: 'crosscut', name: 'Cross cutting to length' },
  { job: 'flatten', name: 'Making a glue-up flat: long grain' },
  { job: 'flattenAcross', name: 'Making a glue-up flat: end grain or mixed grain' },
  { job: 'rout', name: 'Edges and the juice groove' },
];

/** The ways a tool can be read, in the order the dialog offers them. */
export const MEASURES: { measure: Measure; name: string }[] = [
  { measure: 'board', name: 'As the board is written' },
  { measure: 'fraction', name: 'Fractions of an inch' },
  { measure: 'decimal', name: 'Decimal inches' },
  { measure: 'metric', name: 'Millimetres' },
];

/**
 * The tools a shop starts with: the usual four, each read as the board is written, so nothing reads
 * differently until a tool is set. A glue-up of end grain or mixed grain is the drum sander's when
 * there is one; until it is ticked that job falls to the planer (`toolFor`).
 */
export const DEFAULT_TOOLS: Tools = {
  tools: {
    tableSaw: { have: true, measure: 'board' },
    trackSaw: { have: false, measure: 'board' },
    mitreSaw: { have: false, measure: 'board' },
    bandSaw: { have: false, measure: 'board' },
    jointer: { have: true, measure: 'board' },
    planer: { have: true, measure: 'board' },
    drumSander: { have: false, measure: 'board' },
    routerTable: { have: true, measure: 'board' },
  },
  jobs: { rip: 'tableSaw', crosscut: 'tableSaw', thickness: 'planer', flatten: 'planer', flattenAcross: 'drumSander', rout: 'routerTable' },
  preferred: 'board',
};

/** The tools that can do a job, in the order they are listed. */
export const toolsFor = (job: Job): ToolId[] => TOOL_LIST.filter((t) => t.jobs.includes(job)).map((t) => t.id);

/**
 * Saved tools made whole: anything missing or not understood is the default, so a file from an
 * older version, or one damaged by hand, still gives a full set. A job is kept at the tool it
 * names only when that tool can do it.
 */
export function validTools(raw: unknown): Tools {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Tools>;
  const measure = (m: unknown, or: Measure): Measure => (MEASURES.some((x) => x.measure === m) ? (m as Measure) : or);
  const tools = Object.fromEntries(TOOL_LIST.map(({ id }) => {
    const saved = (r.tools as Record<string, Partial<ToolSetting>> | undefined)?.[id];
    const usual = DEFAULT_TOOLS.tools[id];
    return [id, { have: typeof saved?.have === 'boolean' ? saved.have : usual.have, measure: measure(saved?.measure, usual.measure) }];
  })) as Record<ToolId, ToolSetting>;
  const jobs = Object.fromEntries(JOB_LIST.map(({ job }) => {
    const saved = (r.jobs as Record<string, unknown> | undefined)?.[job];
    return [job, toolsFor(job).includes(saved as ToolId) ? (saved as ToolId) : DEFAULT_TOOLS.jobs[job]];
  })) as Record<Job, ToolId>;
  return { tools, jobs, preferred: measure(r.preferred, DEFAULT_TOOLS.preferred) };
}

/**
 * The tool a job is done at: the one chosen for it when that is in the shop, else the first tool
 * in the shop that can do it, else none (and the job's sizes are written the preferred way).
 */
export function toolFor(tools: Tools, job: Job): ToolId | null {
  const chosen = tools.jobs[job];
  if (tools.tools[chosen]?.have && toolsFor(job).includes(chosen)) return chosen;
  return toolsFor(job).find((id) => tools.tools[id].have) ?? null;
}

/**
 * The units a measure writes in. `board` is the design's own notation and rounding. The others
 * are that notation with no rounding of its own: the size is already on the board's grid, and is
 * written as exactly as the notation allows (a 64th of an inch, a thousandth, a tenth of a millimetre).
 */
export function unitsFor(measure: Measure, board: Units): Units {
  if (measure === 'board') return board;
  return { imperial: measure !== 'metric', metric: measure === 'metric', decimal: measure === 'decimal' };
}

/** The units to write a size in, given the job that makes it; no job is a size no tool makes. */
export type Write = (job?: Job) => Units;

/** How the tools write each job's sizes for a design written in `board` units. */
export function writeWith(tools: Tools, board: Units): Write {
  return (job) => {
    const tool = job ? toolFor(tools, job) : null;
    return unitsFor(tool ? tools.tools[tool].measure : tools.preferred, board);
  };
}

/** True when the tools write every size the one way, so nothing needs writing a dimension at a time. */
export const oneMeasure = (write: Write): boolean => {
  const all = [write(), ...JOB_LIST.map(({ job }) => write(job))].map((u) => JSON.stringify(u));
  return all.every((u) => u === all[0]);
};

/** What each action of a recipe is, as far as its sizes go. An action not here sets no size at a tool: gluing, turning, sliding, sanding. */
const JOB_OF: Partial<Record<ActionType, StepJob>> = {
  rip: 'mill', millAccents: 'mill', millBorder: 'mill',
  crosscut: 'crosscut', borderCut: 'crosscut', borderMitre: 'crosscut',
  ripPanel: 'rip', trim: 'rip',
  flatten: 'flatten',
  roundCorners: 'rout', chamfer: 'rout', roundOver: 'rout', grooveTemplate: 'rout', groove: 'rout',
};

/** The job an action is, or undefined when it sets no size at a tool. */
export const jobOf = (action: ActionType): StepJob | undefined => JOB_OF[action];

/** A size written thickness × width × length, each by the tool that makes it; in one row of numbers when they all read alike. */
export function showMilled(size: [number, number, number], write: Write): string {
  const by = [write('thickness'), write('rip'), write('crosscut')];
  if (by.every((u) => JSON.stringify(u) === JSON.stringify(by[0]))) return showSize(size, by[0]);
  return size.map((v, i) => showLength(v, by[i])).join(' × ');
}

/** A length as the recipe writes it, in inches: the same pattern units.ts rewrites. */
const LENGTH = String.raw`(?:\d+ \d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)″`;
/** Three lengths multiplied together (a size, thickness × width × length), or one length and the word after it. */
const MILLED = new RegExp(`(${LENGTH}) × (${LENGTH}) × (${LENGTH})|(${LENGTH})(?=( thick| wide| long)?)`, 'g');

/**
 * An instruction rewritten for the tools. A step that is one job is written whole the way that
 * job's tool is read, so every number needed at the saw is in the saw's units; a step that is no
 * tool's is written the preferred way. Milling is three jobs in one sentence, so each length in
 * it goes by what it is: a size written `a × b × c` is thickness, width and length; a length
 * followed by "thick", "wide" or "long" is the planer's, the rip's or the cross cut's; any other
 * is written the preferred way.
 */
export function showStep(text: string, job: StepJob | undefined, write: Write): string {
  if (job !== 'mill') return showText(text, write(job));
  const cue: Record<string, Job> = { ' thick': 'thickness', ' wide': 'rip', ' long': 'crosscut' };
  return text.replace(MILLED, (_all, t?: string, w?: string, l?: string, one?: string, word?: string) => {
    if (t && w && l) return [showText(t, write('thickness')), showText(w, write('rip')), showText(l, write('crosscut'))].join(' × ');
    return showText(one ?? '', write(word ? cue[word] : undefined));
  });
}
