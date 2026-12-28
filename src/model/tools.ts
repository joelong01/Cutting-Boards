import type { ActionType } from './actions';
import type { Notation } from './types';
import { formatLength } from './fractions';
import { IMPERIAL, showLength, showSize, showText, type Units } from './units';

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
  /**
   * The most a bit is taken down in one pass by hand, or null for no figure of the shop's own: each bit then goes as deep as it is wide
   * (`passFor`). A figure is used only where it is less than the bit's width.
   */
  pass: number | null;
  /** The offset of a roughing pass, which leaves this much wood for the last pass to take off clean. */
  rough: number;
  /** How much the offset of a pocket's wall is changed at a time to loosen a piece that is too tight. */
  fitStep: number;
  /** The most the bit is taken down in one pass of a juice groove cut by hand or with AutoPass, whose bit is far wider than an inlay's. BenchPilot goes by its own pass (`PilotSetup.pass`). */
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
  /** The BenchPilot the Origin is clipped into, if the shop has one, and what it is used for. */
  pilot: PilotSetup;
}

/** What a BenchPilot stands on: a Shaper Workstation, or the bench. It is the same choice as `ShaperSetup.workstation`. */
export type PilotMount = 'workstation' | 'bench';

/**
 * How far the middle of the bit can be taken on one BenchPilot as it is mounted, measured by its
 * owner from one fixed point of the mount: `left` and `right` are distances to the right of
 * that point, `rear` and `front` distances from it toward the person. The rear is the side
 * away from the person, where a Workstation has its tape.
 */
export interface PilotLimits { left: number; right: number; rear: number; front: number }

/**
 * Those four limits as the boxes of the Tools dialog hold them: each a length, or null while
 * nothing has been typed into its box. A 0 that was typed is a measurement, the bit reaching the
 * point the others are measured from. An empty box is not one, and is never taken for 0.
 */
export type TypedLimits = { [K in keyof PilotLimits]: number | null };

/**
 * One way of mounting a BenchPilot: its limits as they are typed, or none while the shop has not
 * said it has measured them, and where a board's rear left corner is put, from the same fixed
 * point (to the right, and toward the person), each distance null until it is typed. `last` is
 * what the limits were when measuring was switched off, so that switching it on again brings
 * them back: they took a rule and some time.
 */
export interface PilotPlace { limits: TypedLimits | null; last?: TypedLimits; board: [number | null, number | null] }

/** Limits with nothing typed into them yet: the four boxes empty. Nothing is checked against them. */
export const NO_LIMITS: TypedLimits = { left: null, right: null, rear: null, front: null };

/** The four limits as numbers, once every box has one: null while any is empty. */
export const allFour = (l: TypedLimits): PilotLimits | null =>
  (l.left !== null && l.right !== null && l.rear !== null && l.front !== null ? { left: l.left, right: l.right, rear: l.rear, front: l.front } : null);

/** Whether limits give the bit somewhere to go: all four typed, further to the right than to the left, and nearer than away. Limits that do not are being typed, or are a slip, and are not used. */
export const hasReach = (l: TypedLimits): boolean => {
  const four = allFour(l);
  return !!four && four.right > four.left && four.front > four.rear;
};

/**
 * How far the measuring of one mounting has got: `none` when it is not said to be measured,
 * `part` while a box of the four limits is empty, `slip` when all four are typed and give the
 * bit nowhere to go, `unplaced` when the limits are good and a box for where the board lies is
 * empty, and `whole` when there is nothing left to type. Only a whole one lets a cut in the
 * board be said to fit.
 */
export type Measuring = 'none' | 'part' | 'slip' | 'unplaced' | 'whole';

/** How far the measuring of a mounting has got (`Measuring`). */
export function measuring(place: PilotPlace): Measuring {
  if (!place.limits) return 'none';
  if (!allFour(place.limits)) return 'part';
  if (!hasReach(place.limits)) return 'slip';
  return place.board[0] === null || place.board[1] === null ? 'unplaced' : 'whole';
}

/**
 * A mounting with its limits said to be measured, or not. Said to be, the limits are the ones
 * typed before, or empty boxes: never Shaper's own figures, which nobody measured. Said not to
 * be, what was typed is put by and not thrown away.
 */
export function withMeasured(place: PilotPlace, on: boolean): PilotPlace {
  const { last, ...rest } = place;
  if (on) return { ...rest, limits: place.limits ?? last ?? NO_LIMITS };
  const kept = place.limits ?? last;
  return { ...rest, limits: null, ...(kept ? { last: kept } : {}) };
}

/**
 * A BenchPilot, the frame that moves a Shaper Origin over the work by itself ("Pilot Mode"). It
 * has no units and no bits of its own: those are the Origin's. What is its own is which of the
 * Origin's jobs it does, the shelf of the Workstation under it, how deep a pass it takes, and
 * how far it reaches, kept for each way of mounting it.
 */
export interface PilotSetup {
  /** Whether the shop has one. Nothing else here counts unless it has, and unless it has the Origin too (`originFor`). */
  have: boolean;
  /** Whether an inlay's pieces and pockets are cut in Pilot Mode. */
  inlay: boolean;
  /** Whether a juice groove that is the Origin's job is cut in Pilot Mode. */
  groove: boolean;
  /** Whether a side detail, handles or a space for a sheet pan, is cut in Pilot Mode. Absent is yes, as it is in tools saved before there were side details: only a job taken back into the hand is saved. */
  sides?: boolean;
  /** The shelf of the Workstation: its own, or the larger one of the Shelf Upgrade Kit. It changes what holds the board up, not how far the bit travels. */
  shelf: 'standard' | 'upgrade';
  /**
   * The most a bit is taken down in one pass in Pilot Mode, "Pass Depth" on the Origin, or null for no figure of the shop's own: the
   * width of the bit, which is what the Origin itself starts it at. An inlay's runs and a juice groove's both go by it.
   */
  pass: number | null;
  /** Whether "Adaptive Speed" is switched on: the Origin slows the feed where a cut needs it. */
  adaptive: boolean;
  /** The limits and the board's place, for each way of mounting. */
  places: Record<PilotMount, PilotPlace>;
}

/**
 * No BenchPilot: what a shop has until it says otherwise, and what settings saved before there
 * was one open as. Its other values are those a BenchPilot starts with: every job of the Origin's
 * is suggested for it, the groove too, which counts only while the groove is the Origin's job
 * and not the router table's (`originFor`). It has no pass depth of its own: a pass is as deep
 * as its bit is wide, which is what the Origin's own "Pass Depth" starts at.
 */
export const NO_PILOT: PilotSetup = {
  have: false, inlay: true, groove: true, shelf: 'standard', pass: null, adaptive: true,
  places: { workstation: { limits: null, board: [null, null] }, bench: { limits: null, board: [null, null] } },
};

/**
 * How far Shaper says a BenchPilot reaches, side to side and front to back, in inches: on a
 * Workstation its "cutting range", on a bench its "overall mechanical range". Both are given as
 * approximate, so a cut that fits them is still to be checked on the tool.
 */
export const PILOT_RANGE: Record<PilotMount, [number, number]> = { workstation: [18, 11], bench: [18, 17.5] };

/** The shelf of Shaper's Shelf Upgrade Kit, side to side and front to back: 410 × 280 mm. Shaper gives no size for the Workstation's own shelf. */
export const UPGRADE_SHELF: [number, number] = [410 / 25.4, 280 / 25.4];

/**
 * The Origin as a design's steps are written for it: its setup, whether the juice groove is cut
 * with it, and which of its jobs are done in Pilot Mode on a BenchPilot (none when `byPilot` is absent).
 * `metric` is set for an Origin read in millimetres: a figure is then entered to a hundredth of
 * a millimetre, and what follows from the figures entered, the number of passes, is counted from those.
 */
export type OriginUse = ShaperSetup & { groove?: boolean; byPilot?: { inlay: boolean; groove: boolean; sides?: boolean }; metric?: boolean };

/** Whether one of the Origin's jobs is done in Pilot Mode, as the shop is set up. A side detail is, with a BenchPilot in use, unless it was taken back into the hand (`PilotSetup.sides`). */
export const pilots = (setup: OriginUse, job: 'inlay' | 'groove' | 'sides'): boolean => (job === 'sides' ? !!setup.byPilot && setup.byPilot.sides !== false : setup.byPilot?.[job] === true);

/**
 * The longest side of a board that can be cut stood up at a Shaper Workstation, in inches: 422 mm.
 * It is the owner's figure, from the bench, given on 2026-12-25. A side longer than that is not
 * stood up there: a space for a sheet pan under it is cut through the bottom face, the board
 * lying face down, and a handle in it is not cut at all.
 */
export const STAND_MOST = 422 / 25.4;

/** How the BenchPilot of a setup is mounted: on the Workstation when the Origin is used on one. */
export const mountOf = (setup: ShaperSetup): PilotMount => (setup.workstation ? 'workstation' : 'bench');

/**
 * What Shaper's own guides say to start from in hardwood, with the two bits every Origin comes
 * with: the 1/4″ bit to clear and the 1/8″ bit for detail, the speed dial at 4, a roughing pass
 * 0.02″ off the line and then one on it. A tight fit is loosened 0.001″ at a time, which is finer
 * than the 0.003″ first used here: three of those leave a gap that shows. No pass depth is
 * given (`pass` null): each bit goes as deep as it is wide (`passFor`), which is what its guides
 * allow and where the Origin itself starts. A juice groove's wide bit goes down 2 mm at a time in
 * the hand, which is the owner's practice and not from a guide; BenchPilot does not go by it.
 * The Origin's own bits are up-spiral, and no wider bit is assumed.
 */
export const BEST_SHAPER: ShaperSetup = { clearBit: 0.25, detailBit: 0.125, speed: 4, pass: null, rough: 0.02, fitStep: 0.001, groovePass: 2 / 25.4, autoPass: false, workstation: false, wideBit: 0, clearFlute: 'up', detailFlute: 'up', pilot: NO_PILOT };

/**
 * A saved BenchPilot made whole: anything missing or not understood is as `NO_PILOT` has it, so
 * settings saved before there was a BenchPilot open with none. What was measured is kept one
 * figure at a time: a limit, or a distance of the board's place, that is a length the dialog
 * would take is kept, and one that is not is an empty box, never a 0 that nobody typed. So a
 * damaged file keeps every measurement it still has, and nothing is said to fit until the boxes
 * it lost are typed again (`measuring`). Limits that give the bit nowhere to go are what was
 * typed, and are not used until they are put right (`hasReach`), but they are not lost.
 */
export function validPilot(raw: unknown): PilotSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof PilotSetup, unknown>>;
  /** A length the dialog's boxes take: a number from 0 to as far as a bench is big. */
  const length = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
  /** One figure as saved: itself when it is such a length, and otherwise an empty box. */
  const one = (v: unknown): number | null => (length(v) ? v : null);
  /** One way of mounting, as saved. */
  const place = (mount: PilotMount): PilotPlace => {
    const p = ((r.places as Record<string, unknown> | undefined)?.[mount] ?? {}) as { limits?: unknown; last?: unknown; board?: unknown };
    /** Four limits as saved, each kept or left empty, or null when none were saved at all. */
    const four = (raw4: unknown): TypedLimits | null => {
      if (!raw4 || typeof raw4 !== 'object') return null;
      const l = raw4 as Partial<Record<keyof PilotLimits, unknown>>;
      return { left: one(l.left), right: one(l.right), rear: one(l.rear), front: one(l.front) };
    };
    /** Whether any of four limits is a figure: ones put by with none in them are not worth keeping. */
    const any = (l: TypedLimits | null): l is TypedLimits => !!l && Object.values(l).some((v) => v !== null);
    const limits = four(p.limits), last = limits ? null : four(p.last);
    const b = Array.isArray(p.board) ? p.board : [];
    return { limits, ...(any(last) ? { last } : {}), board: [one(b[0]), one(b[1])] };
  };
  return {
    have: r.have === true,
    inlay: typeof r.inlay === 'boolean' ? r.inlay : NO_PILOT.inlay,
    groove: typeof r.groove === 'boolean' ? r.groove : NO_PILOT.groove,
    ...(r.sides === false ? { sides: false } : {}),
    shelf: r.shelf === 'upgrade' ? 'upgrade' : 'standard',
    // A figure saved is the shop's own and is kept; none, or one no bit could cut, is none.
    pass: typeof r.pass === 'number' && Number.isFinite(r.pass) && r.pass >= 0.01 && r.pass <= 1 ? r.pass : NO_PILOT.pass,
    adaptive: typeof r.adaptive === 'boolean' ? r.adaptive : NO_PILOT.adaptive,
    places: { workstation: place('workstation'), bench: place('bench') },
  };
}

/**
 * The most a bit `bit` wide is taken down in one pass, given the shop's own figure `most` or none (null). With none it is the bit's
 * width: what the Origin itself starts "Pass Depth" at, and what Shaper's guide gives for a 1/4″ bit in hardwood. A figure of the
 * shop's own is never taken past the bit's width, so one set for a wide bit is not cut with a narrow one.
 */
export const passFor = (most: number | null, bit: number): number => (most === null ? bit : Math.min(most, bit));

/** A saved Shaper setup made whole: any number missing or out of what the tool can do is the usual one, a wider bit that is no bit is none, and a flute that is not one of those offered is the Origin's own, up-spiral. */
export function validShaper(raw: unknown): ShaperSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ShaperSetup, unknown>>;
  /** A number within a range, or the usual one. */
  const within = (key: Exclude<keyof ShaperSetup, 'workstation' | 'autoPass' | 'clearFlute' | 'detailFlute' | 'pilot' | 'pass'>, lo: number, hi: number) => {
    const v = r[key];
    return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : BEST_SHAPER[key];
  };
  /** A flute that is one of those offered, or the Origin's own. */
  const flute = (v: unknown): Flute => FLUTES.find((f) => f.flute === v)?.flute ?? 'up';
  return {
    // The Origin takes cutters up to an inch across.
    clearBit: within('clearBit', 0.03, 1), detailBit: within('detailBit', 0.03, 1),
    speed: Math.round(within('speed', 1, 6)),
    // A pass depth saved is the shop's own and is kept; none, or one no bit could cut, is none.
    pass: typeof r.pass === 'number' && Number.isFinite(r.pass) && r.pass >= 0.01 && r.pass <= 1 ? r.pass : BEST_SHAPER.pass,
    rough: within('rough', 0, 0.25), fitStep: within('fitStep', 0.001, 0.05), groovePass: within('groovePass', 0.01, 1),
    autoPass: r.autoPass === true, workstation: r.workstation === true,
    // No wider bit is 0, and so is anything too small to be a bit.
    wideBit: typeof r.wideBit === 'number' && r.wideBit >= 0.03 && r.wideBit <= 1 ? r.wideBit : 0,
    clearFlute: flute(r.clearFlute), detailFlute: flute(r.detailFlute),
    pilot: validPilot(r.pilot),
  };
}

/** How lumber is written (`Tools.lumber`): one of the measurements, or whatever the preferred measurement is. */
export type LumberMeasure = Measure | 'preferred';

/** Everything the Tools dialog sets. */
export interface Tools {
  tools: Record<ToolId, ToolSetting>;
  /** The tool each job is done at. A job whose tool is not in the shop falls to the first tool that is (`toolFor`). */
  jobs: Record<Job, ToolId>;
  /** How a size no tool makes is written: the finished board, a glue-up's width, and the buy list unless lumber has a way of its own (`lumber`). */
  preferred: Measure;
  /**
   * How the lumber on the buy list is written: the preferred way, or a way of its own. A yard that sells by the board foot measures its
   * boards in inches, whatever the shop's tools are read in. The volume of lumber is in board feet either way (`showBoardFeet`).
   */
  lumber: LumberMeasure;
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
  lumber: 'preferred',
  shaper: BEST_SHAPER,
};

/** The tools that can do a job, in the order they are listed. */
export const toolsFor = (job: Job): ToolId[] => TOOL_LIST.filter((t) => t.jobs.includes(job)).map((t) => t.id);

/** What the two pass depths were before either could be left unsaid: 1/8″ by hand and 0.1″ in Pilot Mode, saved with every shop's tools whether or not anyone had typed them. */
const OLD_PASS = 0.125, OLD_PILOT_PASS = 0.1;

/**
 * A Shaper setup saved before a pass depth could be left unsaid, with the two old defaults taken as unsaid: such a shop then gets a pass as
 * deep as its bit is wide, as a new one does. Any other figure was typed by somebody and is kept. `validTools` does this only for tools
 * saved before lumber had a measurement of its own, which came in with the same release: tools saved since hold what their shop chose,
 * and a 0.1″ typed there on purpose stays.
 */
const unsaidPasses = (shaper: ShaperSetup): ShaperSetup => ({
  ...shaper,
  pass: shaper.pass !== null && Math.abs(shaper.pass - OLD_PASS) < 1e-9 ? null : shaper.pass,
  pilot: { ...shaper.pilot, pass: shaper.pilot.pass !== null && Math.abs(shaper.pilot.pass - OLD_PILOT_PASS) < 1e-9 ? null : shaper.pilot.pass },
});

/**
 * Saved tools made whole: anything missing or not understood is the default, so a file from an
 * older version, or one damaged by hand, still gives a full set. A job is kept at the tool it
 * names only when that tool can do it. Tools saved before a pass depth could be left unsaid have
 * the two old default depths taken as unsaid (`unsaidPasses`).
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
  // Tools saved before lumber had a measurement of its own have none: it follows the preferred one, as it did.
  const lumber: LumberMeasure = MEASURES.some((x) => x.measure === r.lumber) ? (r.lumber as Measure) : DEFAULT_TOOLS.lumber;
  return { tools, jobs, preferred: measure(r.preferred, DEFAULT_TOOLS.preferred), lumber, shaper: r.lumber === undefined ? unsaidPasses(validShaper(r.shaper)) : validShaper(r.shaper) };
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

/**
 * The Origin as the shop uses it: its setup, whether the juice groove is its job, and which of
 * its jobs BenchPilot does. A BenchPilot does nothing without the Origin it carries: with the
 * Origin out of the shop no job is a Pilot job, whatever is saved. A groove that is the router
 * table's stays the router table's. `board` is how the design is written, which is how an Origin
 * set to be read "as the board is written" is read: it says whether the Origin is in millimetres.
 */
export function originFor(tools: Tools, board: Units = IMPERIAL): OriginUse {
  const groove = toolFor(tools, 'groove') === 'shaperOrigin';
  const pilot = tools.shaper.pilot;
  const read = unitsFor(tools.tools.shaperOrigin.measure, board);
  return {
    ...tools.shaper, groove,
    ...(pilotInUse(tools) ? { byPilot: { inlay: pilot.inlay, groove: pilot.groove && groove, ...(pilot.sides === false ? { sides: false } : {}) } } : {}),
    ...(read.metric && !read.imperial ? { metric: true } : {}),
  };
}

/**
 * The tools with a BenchPilot put in the shop or taken out. The first time it is put in, every
 * job that is the Origin's is its to begin with (`NO_PILOT`): inlays, and the juice groove when
 * that is the Origin's and not the router table's. Nothing else is touched either way, so a job
 * taken back into the hand is still in the hand when BenchPilot is taken out and put back. It
 * does nothing without the Origin it carries (`originFor`), and that is not put in the shop
 * behind the owner's back: the dialog offers to, and `origin` is the offer taken up.
 */
export function withPilot(tools: Tools, have: boolean, origin = false): Tools {
  const shop: Tools = have && origin ? { ...tools, tools: { ...tools.tools, shaperOrigin: { ...tools.tools.shaperOrigin, have: true } } } : tools;
  return { ...shop, shaper: { ...shop.shaper, pilot: { ...shop.shaper.pilot, have } } };
}

/** Whether a BenchPilot is in use: it is in the shop, and so is the Origin it carries. */
export const pilotInUse = (tools: Tools): boolean => tools.shaper.pilot.have && tools.tools.shaperOrigin.have;

/**
 * The tools with one of the Origin's jobs given to BenchPilot or taken back to be cut by hand.
 * Nothing else is changed: the settings for cutting by hand are kept for when it is switched back.
 * A side detail is BenchPilot's unless it is taken back, so giving it back leaves nothing saved for it.
 */
export function withPilotJob(tools: Tools, job: 'inlay' | 'groove' | 'sides', pilot: boolean): Tools {
  if (job !== 'sides') return { ...tools, shaper: { ...tools.shaper, pilot: { ...tools.shaper.pilot, [job]: pilot } } };
  const { sides: _was, ...rest } = tools.shaper.pilot;
  return { ...tools, shaper: { ...tools.shaper, pilot: pilot ? rest : { ...rest, sides: false } } };
}

/**
 * The tools as Reset leaves them: the defaults, but for what was measured on the shop's own
 * BenchPilot. How far it reaches and where a board is put under it are not preferences, and
 * measuring them again is an afternoon's work.
 */
export const resetTools = (tools: Tools): Tools =>
  ({ ...DEFAULT_TOOLS, shaper: { ...DEFAULT_TOOLS.shaper, pilot: { ...NO_PILOT, places: tools.shaper.pilot.places } } });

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

/** The units to write a size in, given the job that makes it; no job is a size no tool makes, and 'lumber' is a board on the buy list. */
export type Write = (job?: Job | 'lumber') => Units;

/** How the tools write each job's sizes for a design written in `board` units. */
export function writeWith(tools: Tools, board: Units): Write {
  return (job) => {
    // Lumber is written its own way when it has one, and the preferred way when it has not.
    if (job === 'lumber') return unitsFor(tools.lumber === 'preferred' ? tools.preferred : tools.lumber, board);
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
  crosscut: 'crosscut', divide: 'crosscut', borderCut: 'crosscut', borderMitre: 'crosscut',
  ripPanel: 'rip', trim: 'rip',
  flatten: 'flatten',
  roundCorners: 'rout', chamfer: 'rout', roundOver: 'rout', grooveTemplate: 'groove', groove: 'groove',
  // A side detail is cut with the Shaper Origin, and its sizes are read as an inlay's are: on the Origin.
  sides: 'inlay',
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
