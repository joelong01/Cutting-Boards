import type { ActionType } from './actions';
import type { Notation } from './types';
import { formatLength } from './fractions';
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
export type ToolId = 'tableSaw' | 'trackSaw' | 'mitreSaw' | 'bandSaw' | 'jointer' | 'planer' | 'drumSander' | 'routerTable' | 'shaperOrigin';

/** A job that sets a size, and so is done at a tool that is read in some measurement. */
export type Job = 'rip' | 'crosscut' | 'thickness' | 'flatten' | 'flattenAcross' | 'rout' | 'groove' | 'inlay';

/** What a step of the recipe is, as far as its sizes go: one job, or milling, which is three (thickness, rip and cross cut). */
export type StepJob = Job | 'mill';

/** How a tool is read: as the board is written (its Dimensions), or in fractions of an inch, decimal inches or millimetres whatever the board says. */
export type Measure = 'board' | Notation;

/** One tool as the dialog shows it: whether it is in the shop, and how it is read. */
export interface ToolSetting {
  have: boolean;
  measure: Measure;
}

/**
 * How a router bit's cutting edges are wound. An up-spiral bit lifts its dust out of the cut and
 * lifts the wood's fibres at the top edge with it. A down-spiral bit presses both down: the top
 * edge is left clean and the dust stays in the cut. A compression bit is up-spiral at its tip and
 * down-spiral above, which in a cut as shallow as a pocket is an up-spiral bit. A straight bit does neither.
 */
export type Flute = 'up' | 'down' | 'compression' | 'straight';

/** The flutes offered, in the order the dialog lists them, each with its name as the steps write it before "bit". */
export const FLUTES: { flute: Flute; name: string }[] = [
  { flute: 'up', name: 'up-spiral' }, { flute: 'down', name: 'down-spiral' }, { flute: 'compression', name: 'compression' }, { flute: 'straight', name: 'straight' },
];

/**
 * How a Shaper Origin is set up for inlays: the bits used and the numbers typed into the tool.
 * The instructions for an inlay name every one of them.
 */
export interface ShaperSetup {
  /** The diameter of the bit that clears the large pockets. */
  clearBit: number;
  /** The diameter of the bit that cuts the small pockets, the walls of every pocket, and the pieces. Nothing narrower than it can be cut. */
  detailBit: number;
  /** The spindle speed dial, 1 to 6. */
  speed: number;
  /** The most a bit is taken down in one pass. */
  pass: number;
  /** The offset of a roughing pass, which leaves this much wood for the last pass to take off clean. */
  rough: number;
  /** How much the offset of a pocket's wall is changed at a time to loosen a piece that is too tight. */
  fitStep: number;
  /** The most the bit is taken down in one pass of a juice groove, whose bit is far wider than an inlay's. */
  groovePass: number;
  /** Whether the Origin has the AutoPass extension, which takes a cut down a pass at a time by itself. */
  autoPass: boolean;
  /** Whether the work is held on a Shaper Workstation, which has its own ShaperTape: none is then laid on the work. */
  workstation: boolean;
  /**
   * The diameter of a third, wider bit that clears only the pockets it can reach most of (see
   * `clearingBit`), or 0 for none. It is a bottom-cleaning bit, whose flutes are straight.
   */
  wideBit: number;
  /** How the clearing bit's flutes are wound. */
  clearFlute: Flute;
  /** How the detail bit's flutes are wound: it cuts the wall of every pocket, so it decides how clean the edge that shows is. */
  detailFlute: Flute;
}

/** The Origin as a design's steps are written for it: its setup, and whether the juice groove is cut with it. */
export type OriginUse = ShaperSetup & { groove?: boolean };

/**
 * What Shaper's own guides say to start from in hardwood, with the two bits every Origin comes
 * with: the 1/4″ bit to clear and the 1/8″ bit for detail, the speed dial at 4, a roughing pass
 * 0.02″ off the line and then one on it. A tight fit is loosened 0.001″ at a time, which is finer
 * than the 0.003″ first used here: three of those leave a gap that shows. Its guides allow a
 * pass as deep as the bit is wide; half that for the larger bit is kinder to a first try. A juice
 * groove's wide bit goes down 2 mm at a time, which is the owner's practice and not from a guide.
 * The Origin's own bits are up-spiral, and no wider bit is assumed.
 */
export const BEST_SHAPER: ShaperSetup = { clearBit: 0.25, detailBit: 0.125, speed: 4, pass: 0.125, rough: 0.02, fitStep: 0.001, groovePass: 2 / 25.4, autoPass: false, workstation: false, wideBit: 0, clearFlute: 'up', detailFlute: 'up' };

/** A saved Shaper setup made whole: any number missing or out of what the tool can do is the usual one, a wider bit that is no bit is none, and a flute that is not one of those offered is the Origin's own, up-spiral. */
export function validShaper(raw: unknown): ShaperSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ShaperSetup, unknown>>;
  /** A number within a range, or the usual one. */
  const within = (key: Exclude<keyof ShaperSetup, 'workstation' | 'autoPass' | 'clearFlute' | 'detailFlute'>, lo: number, hi: number) => {
    const v = r[key];
    return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : BEST_SHAPER[key];
  };
  /** A flute that is one of those offered, or the Origin's own. */
  const flute = (v: unknown): Flute => FLUTES.find((f) => f.flute === v)?.flute ?? 'up';
  return {
    // The Origin takes cutters up to an inch across.
    clearBit: within('clearBit', 0.03, 1), detailBit: within('detailBit', 0.03, 1),
    speed: Math.round(within('speed', 1, 6)), pass: within('pass', 0.01, 1), rough: within('rough', 0, 0.25), fitStep: within('fitStep', 0.001, 0.05), groovePass: within('groovePass', 0.01, 1),
    autoPass: r.autoPass === true, workstation: r.workstation === true,
    // No wider bit is 0, and so is anything too small to be a bit.
    wideBit: typeof r.wideBit === 'number' && r.wideBit >= 0.03 && r.wideBit <= 1 ? r.wideBit : 0,
    clearFlute: flute(r.clearFlute), detailFlute: flute(r.detailFlute),
  };
}

/** Everything the Tools dialog sets. */
export interface Tools {
  tools: Record<ToolId, ToolSetting>;
  /** The tool each job is done at. A job whose tool is not in the shop falls to the first tool that is (`toolFor`). */
  jobs: Record<Job, ToolId>;
  /** How a size no tool makes is written: the buy list, the finished board, a glue-up's width. */
  preferred: Measure;
  /** The Shaper Origin's bits and settings, for inlays. */
  shaper: ShaperSetup;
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
  { id: 'routerTable', name: 'Router table', jobs: ['rout', 'groove'] },
  // The Origin is set to inches or millimetres on its own screen: the sizes of an inlay's steps, and of a groove cut with it, are written as it reads.
  { id: 'shaperOrigin', name: 'Shaper Origin', jobs: ['inlay', 'groove'] },
];

/** The jobs, in the order the dialog lists them, each with what it is called there. */
export const JOB_LIST: { job: Job; name: string }[] = [
  { job: 'thickness', name: 'Bringing strips to thickness' },
  { job: 'rip', name: 'Ripping to width' },
  { job: 'crosscut', name: 'Cross cutting to length' },
  { job: 'flatten', name: 'Making a glue-up flat: long grain' },
  { job: 'flattenAcross', name: 'Making a glue-up flat: end grain or mixed grain' },
  { job: 'rout', name: 'Corners and edges' },
  { job: 'groove', name: 'Juice groove' },
  { job: 'inlay', name: 'Inlays' },
];

/** The ways a tool can be read, in the order the dialog offers them. */
export const MEASURES: { measure: Measure; name: string }[] = [
  { measure: 'board', name: 'As the board is written' },
  { measure: 'fraction', name: 'Fractions of an inch' },
  { measure: 'decimal', name: 'Decimal inches' },
  { measure: 'metric', name: 'Millimetres' },
];

/**
 * The tools a shop starts with: the usual four (a Shaper Origin is ticked by those who have one), each read as the board is written, so nothing reads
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
    shaperOrigin: { have: false, measure: 'board' },
  },
  jobs: { rip: 'tableSaw', crosscut: 'tableSaw', thickness: 'planer', flatten: 'planer', flattenAcross: 'drumSander', rout: 'routerTable', groove: 'routerTable', inlay: 'shaperOrigin' },
  preferred: 'board',
  shaper: BEST_SHAPER,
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
  return { tools, jobs, preferred: measure(r.preferred, DEFAULT_TOOLS.preferred), shaper: validShaper(r.shaper) };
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

/** The Origin as the shop uses it: its setup, and whether the juice groove is its job. */
export const originFor = (tools: Tools): OriginUse => ({ ...tools.shaper, groove: toolFor(tools, 'groove') === 'shaperOrigin' });

/**
 * The tools with the juice groove given to the Origin, which is then in the shop, or given back
 * to the router table, which is then in the shop. It is what the tick on the groove's own card sets: the same choice as the
 * groove's tool in the Tools dialog.
 */
export function withGrooveBy(tools: Tools, origin: boolean): Tools {
  return origin
    ? { ...tools, tools: { ...tools.tools, shaperOrigin: { ...tools.tools.shaperOrigin, have: true } }, jobs: { ...tools.jobs, groove: 'shaperOrigin' } }
    // The router table is put in the shop too: without it the job would fall back to the Origin, the only tool left that cuts a groove.
    : { ...tools, tools: { ...tools.tools, routerTable: { ...tools.tools.routerTable, have: true } }, jobs: { ...tools.jobs, groove: 'routerTable' } };
}

/**
 * Units that write a length as exactly as it is, not brought onto the design's rounding: for the
 * sizes of a board that was measured. In inches that is no step at all. In millimetres alone it
 * is a tenth of a millimetre, since with no step a length of 100 mm or more is written to the
 * whole millimetre, which is coarser than the design's own.
 */
export const exactly = (units: Units): Units => ({ ...units, step: units.metric && !units.imperial ? 0.1 / 25.4 : 0 });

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
  roundCorners: 'rout', chamfer: 'rout', roundOver: 'rout', grooveTemplate: 'groove', groove: 'groove',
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

/** A number typed into a tool in decimal inches, marked "inch" (see `typed` in shaper.ts): an offset, or a depth too fine for a rule. */
const TYPED = /([+−]?)(\d+(?:\.\d+)?) inch\b/g;

/**
 * The diameter of a bit as it is typed into a tool, marked ⌀ (see `across` in shaper.ts). It is
 * never rounded: a 1/8″ bit is 3.175 mm, and one typed in as 3.2 mm cuts every piece a little big
 * and every pocket a little small.
 */
const DIAMETER = /⌀(\d+(?:\.\d+)?) inch\b/g;

/** A size to be checked with a rule, marked ≈ (see `ruled` in shaper.ts): it is rounded here, for the rule, and not before. */
const RULED = /≈(\d+(?:\.\d+)?) inch\b/g;

/**
 * Such numbers written for a tool read in millimetres: a diameter to a thousandth, a size for a
 * rule to half a millimetre, anything else to a hundredth. For a tool read in inches they stay
 * as they are, in decimal inches, but a size for a rule, which is written to 1/32″.
 */
const typedFor = (text: string, units: Units): string => {
  const metric = units.metric && !units.imperial;
  return text
    .replace(RULED, (_all, n: string) => (metric ? `${Math.round(Number(n) * 50.8) / 2} mm` : `${formatLength(Math.round(Number(n) * 32) / 32)}″`))
    .replace(DIAMETER, (_all, n: string) => (metric ? `${Math.round(Number(n) * 25400) / 1000} mm` : `${n} inch`))
    .replace(TYPED, (_all, sign: string, n: string) => (metric ? `${sign}${Math.round(Number(n) * 2540) / 100} mm` : `${sign}${n} inch`));
};

/**
 * A router bit called by its size, "the 1/8″ up-spiral bit": a fraction of an inch, then the word
 * "bit", with what kind of bit it is between them or nothing. That is the bit's name, as it is
 * sold and as it is marked, and it stays in inches on a tool read in millimetres: the number
 * typed into the tool is another thing, and is written exactly (`DIAMETER`). A bit sized in
 * millimetres is written as a decimal of an inch, and is converted like any length.
 */
const BIT_NAME = /(\d+ \d+\/\d+|\d+\/\d+)″(?= (?:(?:up-spiral|down-spiral|compression|straight|juice groove \(round-bottomed\)) )?bit\b)/g;

/**
 * An instruction rewritten for the tools. A step of the Shaper Origin keeps the names of its bits
 * (`BIT_NAME`). A step that is one job is written whole the way that
 * job's tool is read, so every number needed at the saw is in the saw's units; a step that is no
 * tool's is written the preferred way. Milling is three jobs in one sentence, so each length in
 * it goes by what it is: a size written `a × b × c` is thickness, width and length; a length
 * followed by "thick", "wide" or "long" is the planer's, the rip's or the cross cut's; any other
 * is written the preferred way. With `exact` (a step of a board that was measured, `Stage.exact`)
 * no length is brought onto a rounding step: it is written as it is.
 */
export function showStep(text: string, job: StepJob | undefined, by: Write, exact = false): string {
  const write: Write = exact ? (j) => exactly(by(j)) : by;
  if (job === 'inlay' || job === 'groove') {
    // The name is kept from the conversion behind a mark no length carries, and given its inch mark back afterward.
    const named = typedFor(text, write(job)).replace(BIT_NAME, '$1\uE000');
    return showText(named, write(job)).replace(/\uE000/g, '″');
  }
  if (job !== 'mill') return showText(typedFor(text, write(job)), write(job));
  const cue: Record<string, Job> = { ' thick': 'thickness', ' wide': 'rip', ' long': 'crosscut' };
  return text.replace(MILLED, (_all, t?: string, w?: string, l?: string, one?: string, word?: string) => {
    if (t && w && l) return [showText(t, write('thickness')), showText(w, write('rip')), showText(l, write('crosscut'))].join(' × ');
    return showText(one ?? '', write(word ? cue[word] : undefined));
  });
}
