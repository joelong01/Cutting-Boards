import { offsetPath } from './bitfit';
import { grooveBroken, grooveChains } from './groove';
import { boxOf, movedPath, type Matrix } from './svg';
import { allFour, hasReach, measuring, mountOf, PILOT_RANGE, UPGRADE_SHELF, type PilotLimits, type PilotMount, type ShaperSetup } from './tools';
import type { GroovePath } from './types';

/**
 * Whether a cut is within reach of a BenchPilot. A BenchPilot carries the Origin over a fixed
 * area, and the middle of the bit cannot leave it: a cut that falls outside is not made, however
 * the board is clamped. This file says, for one cut, whether it fits, and by how much; the steps
 * (shaper.ts) and the picture on a card are made from what it says. Nothing here moves, clips or
 * resizes a cut: one that does not fit is reported, with what would bring it in.
 *
 * Everything is in the frame of the person at the tool: side to side, from their left, and near
 * to far, measured from the far side, which is the side away from them, where a Workstation has
 * its tape. The words written for a person never say "front" or "rear", which mean nothing at a
 * bench: they say "toward you" and "away from you". Lengths are inches.
 */

/** A box in that frame: `x0` to `x1` from the left, `y0` to `y1` from the far side toward the person. */
export interface Span { x0: number; x1: number; y0: number; y1: number }

/** A side of the reach, as the person sees it: `rear` is the side away from them and `front` the side toward them. */
export type Side = 'left' | 'right' | 'rear' | 'front';

/** A side as a sentence names it. */
export const SIDE_WORDS: Record<Side, string> = { left: 'your left', right: 'your right', rear: 'the side away from you', front: 'the side toward you' };

/** What is said of a cut: it lies inside the limits measured on this BenchPilot, it has to be checked on the tool (it fits the range Shaper gives and nothing is measured, or it is within reach only with the work turned), or it cannot be reached. */
export type Rating = 'fits' | 'check' | 'out';

/** The three ratings as a card and a step head them. */
export const RATING_WORDS: Record<Rating, string> = { fits: 'Fits measured limits', check: 'Check on tool', out: 'Out of reach' };

/** A cut to be made in Pilot Mode, as far as reach goes. */
export interface PilotCut {
  /** What it is, as a sentence calls it: "the pockets", "the groove". */
  what: string;
  /**
   * Where the middle of the bit goes, at its farthest each way. For a cut in the board that is
   * measured from the board's far left corner as it lies. For work that can be put anywhere
   * (`free`), only its size counts.
   */
  path: Span;
  /** Set for work that is not the board: a blank for the pieces, or scrap for a trial cut, which is put where the bit can reach it. */
  free?: boolean;
  /**
   * How much further out than `path` a later cut of the same job takes the middle of the bit: the
   * first cut that widens a tight pocket, which is made with the board where it lies. The reach
   * is checked with it counted in, so a pocket that fits can be fitted too.
   */
  fit?: number;
}

/** Whether a cut can be reached, and what to say of it. */
export interface PilotReach {
  rating: Rating;
  /** The whole of it in sentences, lengths written as a step writes them (see `showStep`). */
  text: string;
  /** How far the middle of the bit travels: side to side, and near to far. */
  size: [number, number];
  /** The reach measured on this BenchPilot, from the board's far left corner, or null when it has not been measured (or what is typed for it gives the bit nowhere to go) or the work can be put anywhere. */
  limits: Span | null;
  /** The range Shaper gives for this mounting: side to side, and near to far. */
  range: [number, number];
  /** The side with the least room and how much, when the cut fits: with measured limits a side of the reach, without them the way the range is tighter. */
  tight?: { side: Side; by: number };
  /** Each side the cut passes, and how far, when measured limits say it is out of reach. */
  misses?: { side: Side; by: number }[];
  /** How far the board would have to be moved, to the right and toward the person, to bring the cut inside the measured limits; absent when no move would. */
  move?: [number, number];
  /** Set for work that is put where it suits and is within reach only when it is laid a quarter turn round from the way its file draws it. */
  turn?: boolean;
  /** For a cut that is widened afterward (`PilotCut.fit`) and fits measured limits: the furthest offset a widening cut can have before the bit meets a limit, to a thousandth below. */
  widen?: number;
}

/** A distance that matters to a hundredth of a millimetre: written in decimal inches to a ten-thousandth and marked, so that `showStep` gives it in the Origin's units unrounded. */
export const exact = (v: number) => `${Math.round(Math.abs(v) * 1e4) / 1e4} inch`;
/**
 * How far a fit step takes the bit out once it is entered on the Origin: the step as a sentence
 * writes it, to a thousandth of an inch, and for an Origin read in millimetres (`metric`) that
 * figure as it is written there, to a hundredth of a millimetre. A thousandth of an inch is
 * entered there as 0.03 mm, which is a little more, and the reach is checked for the cut that is
 * really made.
 */
export const fitOut = (step: number, metric = false) => {
  const written = Math.round(step * 1e3) / 1e3;
  return metric ? Math.round(written * 2540) / 100 / 25.4 : written;
};

/** A size nobody sets a tool to: marked to be rounded for a rule, to 1/32″ or half a millimetre. */
export const about = (v: number) => `≈${Math.round(v * 1e4) / 1e4} inch`;

/**
 * The limits measured for the way a setup's BenchPilot is mounted, when there are any to go by:
 * null when none are measured, null while a box of the four is empty, and null when what is
 * typed gives the bit nowhere to go (`hasReach`), which is a slip and not a measurement.
 */
export const limitsOf = (setup: ShaperSetup): PilotLimits | null => {
  const typed = setup.pilot.places[mountOf(setup)].limits;
  return typed && hasReach(typed) ? allFour(typed) : null;
};

/** Where Tools has the board's far left corner, from the point the limits were measured from: null while either distance is still to be typed. */
export const boardAt = (setup: ShaperSetup): [number, number] | null => {
  const [x, y] = setup.pilot.places[mountOf(setup)].board;
  return x === null || y === null ? null : [x, y];
};

/** What a mounting is called in a sentence. */
const MOUNT_WORDS: Record<PilotMount, string> = { workstation: 'on a Workstation', bench: 'on a bench' };

/** What to do with a cut BenchPilot cannot reach: the same words wherever it is said. */
const BY_HAND = 'cut it by hand with the Origin, by setting this job to "Handheld" under Tools. Nothing in the design is changed.';

/** What to do with work that is within reach only when it is laid a quarter turn round from the way its file draws it. */
const TURN = 'turn the wood a quarter turn on the bench, and place the file turned the same way. Shaper\'s guides were not read for how a file is turned as it is placed: go by the Origin\'s screen, and push the Origin by hand right round the cut, docked and with the spindle off, before the cut is started: that shows whether the bit can get to every path where the work lies.';

/**
 * A place for the board's corner, along one way, that can be typed under Tools and brings the
 * cut inside the limits: the nearest to where the corner is `now` of the places from `lo` to
 * `hi`, none of them past the point the limits were measured from. It is on the ten-thousandth of
 * an inch a sentence writes (`exact`), and it is inside both as that reads in inches and as
 * `showStep` writes it for a tool read in millimetres, to a hundredth: rounded to the nearest, a
 * place on the very limit can be written a hair past it, and typed in it is out of reach again.
 * Null when no such place can be written.
 */
function settable(now: number, lo: number, hi: number): number | null {
  const from = Math.max(lo, 0), TINY = 1e-9;
  if (from > hi + TINY) return null;
  /** Whether a figure lies inside, both ways it is read. */
  const inside = (v: number) => [v, Math.round(v * 2540) / 100 / 25.4].every((read) => read >= from - TINY && read <= hi + TINY);
  const nearest = Math.round(Math.min(Math.max(now, from), hi) * 1e4);
  for (let k = 0; k <= 12; k++) {
    for (const way of k ? [1, -1] : [1]) {
      const v = (nearest + way * k) / 1e4;
      if (v >= 0 && inside(v)) return v;
    }
  }
  return null;
}

/** A move of the board as a sentence gives it: each way it has to go, or nothing for no move. */
function moveWords([dx, dy]: [number, number]): string {
  const parts = [
    ...(Math.abs(dx) > 1e-6 ? [`${exact(dx)} to ${dx > 0 ? 'your right' : 'your left'}`] : []),
    ...(Math.abs(dy) > 1e-6 ? [`${exact(dy)} ${dy > 0 ? 'toward you' : 'away from you'}`] : []),
  ];
  return parts.join(' and ');
}

/**
 * Whether BenchPilot, mounted as `setup` has it, can reach a cut.
 *
 * With limits measured on this BenchPilot the cut is set against all four of them where the
 * board lies: inside, it fits, and the side with least room is named; outside, each side it
 * passes is named with how far, and if the cut is small enough to fit, how far to move the board
 * and what to type under Tools for where it then lies, which is a place that fits when it is
 * typed (`settable`). A move that would put the board past the point the limits were measured
 * from is said to be one, since Tools has no box for it. A cut that is widened afterward
 * (`PilotCut.fit`) is set against the limits with the first such cut counted in.
 *
 * Without measured limits there is only the range Shaper gives, which is approximate and says
 * nothing of where it lies over the board: a cut bigger than it cannot be reached, and one that
 * is smaller is to be checked on the tool, never taken as fitting. Limits with a box still empty
 * are not measured limits. With the limits measured and no place typed for the board, the cut is
 * set against their size alone, and is to be checked on the tool too.
 *
 * Work that can be put anywhere is only measured against the size of the reach, and both ways
 * round: a blank that is too long side to side may be within reach laid a quarter turn round.
 * Then it is to be checked on the tool, whatever was measured, because the file has to be turned
 * with it and nothing here knows how that is done.
 */
export function pilotReach(cut: PilotCut, setup: ShaperSetup): PilotReach {
  const mount = mountOf(setup), range = PILOT_RANGE[mount], place = setup.pilot.places[mount];
  const { path } = cut, fit = cut.fit ?? 0;
  const size: [number, number] = [path.x1 - path.x0, path.y1 - path.y0];
  // What has to be within reach: the cut, and the first cut that widens it, which goes that much further out all round.
  const need: [number, number] = [size[0] + 2 * fit, size[1] + 2 * fit];
  const EPS = 1e-6;
  const l = limitsOf(setup);
  // How far the bit can go, side to side and near to far: as measured, or as Shaper gives it.
  const travel: [number, number] = l ? [l.right - l.left, l.front - l.rear] : range;
  /** Whether a cut `w` side to side and `h` near to far is no bigger than that. */
  const within = (w: number, h: number) => w <= travel[0] + EPS && h <= travel[1] + EPS;
  // Work that is put where it suits can be laid a quarter turn round, when only that way is it within reach.
  const turned = !!cut.free && !within(need[0], need[1]) && within(need[1], need[0]);
  /** What is to spare each way, the work turned when it has to be. */
  const spare: [number, number] = turned ? [travel[0] - need[1], travel[1] - need[0]] : [travel[0] - need[0], travel[1] - need[1]];
  /** The way with less to spare, for a cut that is only measured against the size of the reach. */
  const tighter: PilotReach['tight'] = spare[1] <= spare[0] ? { side: 'front', by: spare[1] } : { side: 'right', by: spare[0] };
  if (!l) {
    // Limits that are not yet a measurement are said to be so, and Shaper's range is used: a box left empty, or four that give the bit nowhere to go.
    const state = measuring(place);
    const first = state === 'part'
      ? 'Not all four limits of this BenchPilot are typed under Tools yet, so none of them is used: an empty box is not a limit of 0.'
      : state === 'slip'
        ? 'The limits typed under Tools for this BenchPilot give the bit nowhere to go, so they are not used: it has to go further to your right than to your left, and nearer to you than away.'
        : 'The limits of this BenchPilot have not been measured.';
    const given = `Shaper gives ${mount === 'bench' ? 'an overall range of ' : ''}about ${about(range[0])} by ${about(range[1])} for BenchPilot ${MOUNT_WORDS[mount]}`;
    if (turned) {
      return {
        rating: 'check', size, limits: null, range, tight: tighter, turn: true,
        text: `${first} As its file lays it out, ${cut.what} cannot be reached: the middle of the bit would travel ${about(size[0])} side to side and ${about(size[1])} near to far, and ${given}. Laid a quarter turn round it is within that: ${TURN}`,
      };
    }
    if (spare[0] < -EPS || spare[1] < -EPS) {
      const ways = [
        ...(spare[0] < -EPS ? [`${about(size[0])} side to side, where Shaper gives about ${about(range[0])}`] : []),
        ...(spare[1] < -EPS ? [`${about(size[1])} near to far, where Shaper gives about ${about(range[1])}`] : []),
      ];
      const bench = mount === 'workstation' && size[0] <= PILOT_RANGE.bench[0] + EPS && size[1] <= PILOT_RANGE.bench[1] + EPS
        ? ` Mounted on a bench with no Workstation, BenchPilot's range is about ${about(PILOT_RANGE.bench[0])} by ${about(PILOT_RANGE.bench[1])}.` : '';
      return {
        rating: 'out', size, limits: null, range,
        text: `BenchPilot ${MOUNT_WORDS[mount]} cannot reach ${cut.what}: the middle of the bit has to travel ${ways.join(' and ')}.${bench} So ${BY_HAND}`,
      };
    }
    return {
      rating: 'check', size, limits: null, range, tight: tighter,
      text: `${first} To cut ${cut.what} the middle of the bit travels ${about(size[0])} side to side and ${about(size[1])} near to far. `
        + `${given}, which leaves about ${about(spare[0])} side to side and ${about(spare[1])} near to far`
        + `${cut.free ? '' : ', if the board lies in the right place under it'}. The Origin pushed by hand right round the cut, docked and with the spindle off, shows whether the bit can get to every path where the work lies: the step that makes the cut has it done before the cut is started.`,
    };
  }
  if (cut.free) {
    if (turned) {
      return {
        rating: 'check', size, limits: null, range, tight: tighter, turn: true,
        text: `As its file lays it out, ${cut.what} cannot be reached: the middle of the bit would travel ${exact(size[0])} side to side and ${exact(size[1])} near to far, and the limits measured on this BenchPilot allow ${exact(travel[0])} by ${exact(travel[1])}. `
          + `Laid a quarter turn round it is inside them, with ${exact(spare[0])} to spare side to side and ${exact(spare[1])} near to far: ${TURN}`,
      };
    }
    if (spare[0] < -EPS || spare[1] < -EPS) {
      const ways = [
        ...(spare[0] < -EPS ? [`${exact(-spare[0])} too far side to side`] : []),
        ...(spare[1] < -EPS ? [`${exact(-spare[1])} too far near to far`] : []),
      ];
      return { rating: 'out', size, limits: null, range, text: `BenchPilot cannot reach ${cut.what}: the middle of the bit has to travel ${ways.join(' and ')} for the limits measured on it. So ${BY_HAND}` };
    }
    return {
      rating: 'fits', size, limits: null, range, tight: tighter,
      text: `There is ${exact(spare[0])} to spare side to side and ${exact(spare[1])} near to far: put the work where the whole cut lies inside the limits.`,
    };
  }
  // A cut bigger than the reach is out of it wherever the board lies.
  const too = [
    ...(spare[0] < -EPS ? [`${exact(-spare[0])} longer side to side than the reach`] : []),
    ...(spare[1] < -EPS ? [`${exact(-spare[1])} longer near to far than the reach`] : []),
  ];
  // What is said of the first cut that widens a pocket, where it is what the reach was set against.
  const counted = fit > 0 ? ` The first cut that widens a pocket is counted in: it takes the bit ${exact(fit)} further out than the pockets themselves.` : '';
  const at = boardAt(setup);
  if (!at) {
    // The limits are measured and nothing says where the board lies under them: only the size of the cut can be set against them.
    if (too.length) return { rating: 'out', size, limits: null, range, text: `BenchPilot cannot reach ${cut.what}: the cut is ${too.join(' and ')} measured on it, so no place for the board brings it in: ${BY_HAND}` };
    return {
      rating: 'check', size, limits: null, range, tight: tighter,
      text: `The limits of this BenchPilot are measured, and Tools does not say where the board lies from the point they were measured from, so the cut is not set against them where it lies. `
        + `It is small enough to lie inside them, with ${exact(spare[0])} to spare side to side and ${exact(spare[1])} near to far. Under Tools, type how far the corner of the board that is away from you on your left is from that point, to the right and toward you: 0 for a corner on the point itself.`,
    };
  }
  // The reach as the board sees it: measured from the board's far left corner.
  const [bx, by0] = at;
  const limits: Span = { x0: l.left - bx, x1: l.right - bx, y0: l.rear - by0, y1: l.front - by0 };
  // Where the bit goes at its farthest, the first cut that widens a pocket counted in.
  const far: Span = { x0: path.x0 - fit, x1: path.x1 + fit, y0: path.y0 - fit, y1: path.y1 + fit };
  const room: Record<Side, number> = { left: far.x0 - limits.x0, right: limits.x1 - far.x1, rear: far.y0 - limits.y0, front: limits.y1 - far.y1 };
  const sides: Side[] = ['left', 'right', 'rear', 'front'];
  const misses = sides.filter((s) => room[s] < -EPS).map((side) => ({ side, by: -room[side] }));
  if (!misses.length) {
    const side = sides.reduce((a, b) => (room[b] < room[a] ? b : a));
    // How far a widening cut's offset can go before the bit meets the nearest limit: to the thousandth of an inch below, and a thousandth less again
    // where an Origin read in millimetres would write that figure a hair further, so that it is never said to go further than it can.
    const most = room[side] + fit, below = Math.floor(most * 1e3 + 1e-6);
    const widen = fit > 0 ? (Math.round(below * 2.54) / 100 / 25.4 > most + 1e-9 ? below - 1 : below) / 1e3 : undefined;
    return {
      rating: 'fits', size, limits, range, tight: { side, by: room[side] }, ...(widen !== undefined ? { widen } : {}),
      text: `With the board where Tools has it, the least room is on ${SIDE_WORDS[side]}: ${exact(room[side])}.`
        + (widen !== undefined ? ` That is what is left once a pocket has been cut wider by the first fit run: in all, a wall can be cut wider by an offset as far as −${widen} inch before the bit meets that limit.` : ''),
    };
  }
  const passed = misses.map((m) => `on ${SIDE_WORDS[m.side]} by ${exact(m.by)}`).join(', and ');
  const start = `BenchPilot cannot reach ${cut.what} where the board lies now: the cut passes the limits measured on it ${passed}.${counted} `;
  if (too.length) return { rating: 'out', size, limits, range, misses, text: `${start}The cut is ${too.join(' and ')}, so no place for the board brings it in: ${BY_HAND}` };
  // Each way, the places for the board's corner that bring the cut inside the limits, from the point they were measured from.
  const places: [[number, number], [number, number]] = [[l.left - far.x0, l.right - far.x1], [l.rear - far.y0, l.front - far.y1]];
  // Tools holds the board's place as distances to the right and toward the person: a place past that point, the other way, it cannot hold.
  const past = [...(places[0][1] < -EPS ? ['to your left'] : []), ...(places[1][1] < -EPS ? ['away from you'] : [])];
  if (past.length) {
    /** The nearest of those places to where the corner is now, along one way. */
    const nearest = (now: number, [lo, hi]: [number, number]) => Math.min(Math.max(now, lo), hi);
    const move: [number, number] = [nearest(bx, places[0]) - bx, nearest(by0, places[1]) - by0];
    return {
      rating: 'out', size, limits, range, misses, move,
      text: `${start}The cut is small enough to fit, with the board moved ${moveWords(move)}. That takes the board's corner past the point the limits were measured from, ${past.join(' and ')}, and Tools has no box for that: if the board can go there, measure the limits again from a point further ${past.join(' and further ')}, and say where the board lies from it. Or ${BY_HAND}`,
    };
  }
  // Where the board's corner goes, as figures that can be typed and that fit when they are.
  const to = [settable(bx, places[0][0], places[0][1]), settable(by0, places[1][0], places[1][1])];
  if (to[0] === null || to[1] === null) {
    return { rating: 'out', size, limits, range, misses, text: `${start}The cut is small enough to fit, with so little to spare that no place for the board that can be typed under Tools brings it in: ${BY_HAND}` };
  }
  /** How far the corner moves along one way: nothing for a difference too small to be written. */
  const moved = (now: number, then: number) => (Math.abs(then - now) < 5e-5 ? 0 : then - now);
  const move: [number, number] = [moved(bx, to[0]), moved(by0, to[1])];
  return {
    rating: 'out', size, limits, range, misses, move,
    text: `${start}The cut is small enough to fit: with the board moved ${moveWords(move)} it lies inside them. Put it there, and under Tools set "Board, from the left" to ${exact(to[0])} and "Board, toward you" to ${exact(to[1])}. Or ${BY_HAND}`,
  };
}

/** What holds a board up on the shelf of a Workstation, and how much of the board hangs past it. */
export interface PilotSupport {
  /** The shelf, side to side and near to far, when its size is known: only the Shelf Upgrade Kit's is. */
  shelf: [number, number] | null;
  /** How much longer the board is than the shelf, side to side and near to far: 0 where it is not. */
  over: [number, number];
  /** What to do about it, as a sentence, or nothing when the board lies wholly on a shelf of known size. */
  text?: string;
}

/**
 * What is under a board `size` (side to side, near to far as it lies) when BenchPilot is on a
 * Workstation. The shelf does not change how far the bit travels: a board may hang past it and
 * the cut still fit. What hangs past has to be held level, because the Origin rides on the work:
 * it is said from 1/32″ up, and written for a rule, which is what it is measured with.
 * Nothing for a BenchPilot on a bench, where the bench is under all of it.
 */
export function pilotSupport(size: [number, number], setup: ShaperSetup): PilotSupport | undefined {
  if (mountOf(setup) !== 'workstation') return undefined;
  if (setup.pilot.shelf !== 'upgrade') {
    return { shelf: null, over: [0, 0], text: `Shaper gives no size for the Workstation's own Shelf, and a board is bigger than it: prop up whatever hangs past the Shelf, level with it, so that the board cannot tip under the Origin.` };
  }
  const over: [number, number] = [Math.max(0, size[0] - UPGRADE_SHELF[0]), Math.max(0, size[1] - UPGRADE_SHELF[1])];
  const ways = [
    ...(over[0] >= 1 / 32 ? [`about ${about(over[0])} side to side`] : []),
    ...(over[1] >= 1 / 32 ? [`about ${about(over[1])} near to far`] : []),
  ];
  return {
    shelf: UPGRADE_SHELF, over,
    ...(ways.length ? { text: `The board is bigger than the Shelf of the Shelf Upgrade Kit by ${ways.join(' and ')}: prop up what hangs past the Shelf, level with it, so that the board cannot tip under the Origin.` } : {}),
  };
}

/**
 * A cut in the board planned for Pilot Mode: how the board lies, what is cut, where the middle of
 * the bit goes to cut it, and whether that is within reach. The words of the step and the picture
 * on the card are both made from one of these, so neither can say what the other does not.
 */
export interface PilotPlan {
  mount: PilotMount;
  /** The face of the board that is up. */
  face: 'top' | 'bottom';
  /** The edge of the board toward the person, and the end on their left. The grid's zero is the corner where they meet. */
  near: 'A' | 'B';
  left: 'A' | 'B';
  /** The board as it lies: side to side, and near to far. */
  board: [number, number];
  /** What is cut, as path data in inches from the board's far left corner as it lies: the walls of the pockets, or the two edges of the groove. */
  cuts: string[];
  /** Where the middle of the bit goes at its farthest, the same way: this is what has to be within reach. */
  paths: string[];
  /** The box round those paths. */
  span: Span;
  reach: PilotReach;
  /** What holds the board up, on a Workstation. */
  support?: PilotSupport;
}

/** The box round several paths, or null for none. */
function spanOf(paths: string[]): Span | null {
  const boxes = paths.filter(Boolean).map(boxOf);
  if (!boxes.length) return null;
  return {
    x0: Math.min(...boxes.map((b) => b.x)), x1: Math.max(...boxes.map((b) => b.x + b.width)),
    y0: Math.min(...boxes.map((b) => b.y)), y1: Math.max(...boxes.map((b) => b.y + b.height)),
  };
}

/**
 * What takes a place on the board's face (x from end A, y from edge A) to where it is as the
 * board lies before the person, from its far left corner: nothing when edge B is toward them and
 * end A on their left, a half turn when the board is turned end for end, and a turn over on its
 * length when the bottom face is up.
 */
const lying = (near: 'A' | 'B', left: 'A' | 'B', [X, Z]: [number, number]): Matrix => [left === 'A' ? 1 : -1, 0, 0, near === 'B' ? 1 : -1, left === 'A' ? 0 : X, near === 'B' ? 0 : Z];

/**
 * The pockets of an inlay planned for Pilot Mode. `outlines` are the pockets as they are cut, in
 * inches on the top of a board `size` (x from end A, y from edge A), and `bit` the bit that cuts
 * them, which the Origin keeps inside each outline: the middle of it goes no nearer the wall than
 * half its width. `turned` is whether the board is turned end for end at the Origin (`Inlay.turned`).
 * A tight pocket is cut wider with the board where it lies, so the reach is checked with the
 * first such cut counted in: the setup's fit step further out all round, as it is entered on an
 * Origin read as the setup says (`fitOut`).
 */
export function pocketPlan(outlines: string[], size: [number, number], turned: boolean, bit: number, setup: ShaperSetup & { metric?: boolean }): PilotPlan {
  const near = turned ? 'A' : 'B', left = turned ? 'B' : 'A';
  const m = lying(near, left, size);
  const cuts = outlines.map((d) => movedPath(d, m));
  const paths = cuts.map((d) => offsetPath(d, -bit / 2)).filter(Boolean);
  const span = spanOf(paths) ?? spanOf(cuts) ?? { x0: 0, x1: 0, y0: 0, y1: 0 };
  return {
    mount: mountOf(setup), face: 'top', near, left, board: size, cuts, paths, span,
    reach: pilotReach({ what: 'the pockets', path: span, fit: fitOut(setup.fitStep, !!setup.metric) }, setup), support: pilotSupport(size, setup),
  };
}

/** A rectangle from (x0, y0) to (x1, y1) with its corners turned at radius `r`, as path data; nothing when it has no size. */
export function roundRect(x0: number, y0: number, x1: number, y1: number, r: number): string {
  if (!(x1 > x0) || !(y1 > y0)) return '';
  const q = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2)), k = q * 0.5522847498;
  /** A number of the path, to a ten-millionth of an inch: finer than anything it is written at once it is moved, so that it is rounded once. */
  const n = (v: number) => String(Math.round(v * 1e7) / 1e7);
  /** A point of the path. */
  const p = (x: number, y: number) => `${n(x)} ${n(y)}`;
  if (q < 1e-9) return `M${p(x0, y0)}L${p(x1, y0)}L${p(x1, y1)}L${p(x0, y1)}Z`;
  return `M${p(x0 + q, y0)}L${p(x1 - q, y0)}C${p(x1 - q + k, y0)} ${p(x1, y0 + q - k)} ${p(x1, y0 + q)}L${p(x1, y1 - q)}C${p(x1, y1 - q + k)} ${p(x1 - q + k, y1)} ${p(x1 - q, y1)}`
    + `L${p(x0 + q, y1)}C${p(x0 + q - k, y1)} ${p(x0, y1 - q + k)} ${p(x0, y1 - q)}L${p(x0, y0 + q)}C${p(x0, y0 + q - k)} ${p(x0 + q - k, y0)} ${p(x0 + q, y0)}Z`;
}

/** How far along a quarter circle's two tangents its curve's handles go, as a part of its radius. */
const QUARTER = 0.5522847498;

/** A number of a path, to a ten-millionth of an inch: finer than anything it is written at once it is moved, so that it is rounded once. */
const fine = (v: number) => String(Math.round(v * 1e7) / 1e7);
/** A point of a path. */
const spot = ([x, y]: [number, number]) => `${fine(x)} ${fine(y)}`;

/**
 * A line through `points` as path data without its first point: straight from each to the next,
 * every corner between two of them turned at radius `r`, or as much of it as the lines either
 * side have room for. The first and last points are ends, and are not turned. A line that would
 * have no length, from a point to itself, is not written.
 */
function cornered(points: [number, number][], r: number): string {
  let d = '', here = points[0];
  /** A straight line on to a point, unless the line is there already. */
  const lineTo = (to: [number, number]) => {
    if (Math.hypot(to[0] - here[0], to[1] - here[1]) > 1e-9) d += `L${spot(to)}`;
    here = to;
  };
  for (let i = 1; i < points.length; i++) {
    const at = points[i], next = points[i + 1];
    if (!next) { lineTo(at); continue; }
    const before = points[i - 1];
    const lenIn = Math.hypot(at[0] - before[0], at[1] - before[1]), lenOut = Math.hypot(next[0] - at[0], next[1] - at[1]);
    const q = Math.max(0, Math.min(r, lenIn, lenOut)), k = q * QUARTER;
    if (q < 1e-9 || lenIn < 1e-9 || lenOut < 1e-9) { lineTo(at); continue; }
    const u = [(at[0] - before[0]) / lenIn, (at[1] - before[1]) / lenIn], v = [(next[0] - at[0]) / lenOut, (next[1] - at[1]) / lenOut];
    const from: [number, number] = [at[0] - u[0] * q, at[1] - u[1] * q], to: [number, number] = [at[0] + v[0] * q, at[1] + v[1] * q];
    lineTo(from);
    d += `C${spot([from[0] + u[0] * k, from[1] + u[1] * k])} ${spot([to[0] - v[0] * k, to[1] - v[1] * k])} ${spot(to)}`;
    here = to;
  }
  return d;
}

/**
 * The points of a groove's line (`grooveChains`) moved `by` to the outside of the rectangle the
 * groove is part of, or to the inside when it is negative: each end straight out from its run,
 * and each corner out from both runs that meet at it. The line goes round the board with its
 * outside on the left of the way it travels.
 */
function aside(points: [number, number][], by: number): [number, number][] {
  /** The way out from the run that leaves point `i`. */
  const out = (i: number): [number, number] => {
    const [p, q] = [points[i], points[i + 1]], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[1] - p[1]) / len, -(q[0] - p[0]) / len];
  };
  return points.map((p, i) => {
    const into = i > 0 ? out(i - 1) : [0, 0], from = i < points.length - 1 ? out(i) : [0, 0];
    return [p[0] + (into[0] + from[0]) * by, p[1] + (into[1] + from[1]) * by];
  });
}

/** Half a circle as path data without its first point: from `from` round the far side of `centre`, the way `on` points, to the point across the centre from where it began. */
function halfRound(from: [number, number], centre: [number, number], on: [number, number]): string {
  const arm: [number, number] = [from[0] - centre[0], from[1] - centre[1]], r = Math.hypot(arm[0], arm[1]), k = QUARTER;
  const tip: [number, number] = [centre[0] + on[0] * r, centre[1] + on[1] * r], to: [number, number] = [centre[0] - arm[0], centre[1] - arm[1]];
  return `C${spot([from[0] + on[0] * r * k, from[1] + on[1] * r * k])} ${spot([tip[0] + arm[0] * k, tip[1] + arm[1] * k])} ${spot(tip)}`
    + `C${spot([tip[0] - arm[0] * k, tip[1] - arm[1] * k])} ${spot([to[0] + on[0] * r * k, to[1] + on[1] * r * k])} ${spot(to)}`;
}

/**
 * The line the middle of the bit follows to cut a juice groove, on the face of the board in its
 * own places (across from end A, down from edge A), as path data: one closed rectangle for a
 * groove that goes all the way round, its corners turned at the groove's radius, and for a groove
 * with a gap in it (`GroovePath.gaps`) one open line for each stretch that is in one
 * piece, from the end it starts at to the end it stops at.
 */
export function grooveTrack(path: GroovePath): string[] {
  if (!grooveBroken(path)) return [roundRect(path.x0, path.z0, path.x1, path.z1, path.rc)].filter(Boolean);
  return grooveChains(path).map((points) => `M${spot(points[0])}${cornered(points, path.rc)}`);
}

/**
 * The edges of a juice groove the same way: what the bit clears, drawn round. A groove all the
 * way round has two, its outer edge and its inner one. Each stretch of a groove that stops has
 * one, a closed outline along its outer edge, round the end the bit leaves, back along its inner
 * edge and round the other end.
 */
export function grooveBanks(path: GroovePath): string[] {
  const a = path.width / 2;
  if (!grooveBroken(path)) {
    return [
      roundRect(path.x0 - a, path.z0 - a, path.x1 + a, path.z1 + a, path.rc + a),
      roundRect(path.x0 + a, path.z0 + a, path.x1 - a, path.z1 - a, Math.max(0, path.rc - a)),
    ].filter(Boolean);
  }
  return grooveChains(path).map((points) => {
    const outer = aside(points, a), inner = aside(points, -a).reverse(), n = points.length - 1;
    /** The way from one point to another, as a length of one. */
    const going = (p: [number, number], q: [number, number]): [number, number] => {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    };
    return `M${spot(outer[0])}${cornered(outer, path.rc + a)}${halfRound(outer[n], points[n], going(points[n - 1], points[n]))}`
      + `${cornered(inner, Math.max(0, path.rc - a))}${halfRound(inner[n], points[0], going(points[1], points[0]))}Z`;
  });
}

/** How a board lies before the person to be cut: the edge toward them, and the end on their left. */
export interface Lies { near: 'A' | 'B'; left: 'A' | 'B' }

/**
 * How the board lies to have its juice groove cut. Top face up it lies as it is drawn, edge B
 * toward the person and end A on their left; for a groove in the bottom it is turned over on its
 * length, so edge A is toward them. With `turned` it lies turned end for end from that: a groove
 * cut in a board attached that way round for its inlay, end B on the left and edge A toward them.
 */
export const grooveLies = (path: GroovePath, turned = false): Lies => ({ near: !!path.bottom !== turned ? 'A' : 'B', left: turned ? 'B' : 'A' });

/**
 * The line the middle of the bit follows round a juice groove, as path data, drawn as the board
 * lies (`lies`): across from the end on the person's left and down from the edge away from them,
 * in inches, or in `scale` times that. It is made in the board's own places and every point of it
 * is then moved to where the board lies, so a groove of any shape, one nearer one end than the
 * other or with one corner unlike the rest, comes out the way round the board is. BenchPilot's
 * plan, the picture of it and the groove's file (`grooveSvg` in `shaper.ts`) are all this one
 * line: none of them works out for itself which way round the board is. The steps of a groove
 * drawn on the tool (`grooveStages`) give their distances from the same `Lies`.
 *
 * A groove with a gap in it (`GroovePath.gaps`) is more than one line, or one that is
 * not closed: `grooveLines` gives each, and this is then all of them written one after another.
 */
export function grooveLine(path: GroovePath, size: [number, number], lies: Lies, scale = 1): string {
  return grooveLines(path, size, lies, scale).join('');
}

/** The lines the middle of the bit follows to cut a juice groove, each as `grooveLine` gives the one line of a groove that goes all the way round: one for such a groove, and one for each stretch of a groove that stops (`grooveTrack`). */
export function grooveLines(path: GroovePath, size: [number, number], lies: Lies, scale = 1): string[] {
  const m = lying(lies.near, lies.left, size).map((v) => v * scale) as Matrix;
  if (!grooveBroken(path)) return grooveTrack(path).map((d) => movedPath(d, m));
  // A line that is not closed is moved point by point and its corners turned afterwards: the board is only ever turned by half turns and
  // turned over, so its corners stay square and their radius is the groove's, at the scale asked for.
  /** A point of the board's face, moved to where the board lies. */
  const at = ([x, y]: [number, number]): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  return grooveChains(path).map((points) => {
    const moved = points.map(at);
    return `M${spot(moved[0])}${cornered(moved, path.rc * Math.abs(scale))}`;
  });
}

/**
 * A juice groove planned for Pilot Mode: the bit follows the middle of the groove (`path`), so
 * that line is what has to be within reach, as the board lies for the cut (`grooveLies`): as it
 * is drawn, turned over for a groove in the bottom, or with `turned` turned end for end.
 */
export function groovePlan(path: GroovePath, size: [number, number], setup: ShaperSetup, turned = false): PilotPlan {
  const { near, left } = grooveLies(path, turned);
  const m = lying(near, left, size);
  const lines = grooveLines(path, size, { near, left });
  const edges = grooveBanks(path).map((d) => movedPath(d, m));
  const span = spanOf(lines) ?? { x0: 0, x1: 0, y0: 0, y1: 0 };
  return {
    mount: mountOf(setup), face: path.bottom ? 'bottom' : 'top', near, left, board: size, cuts: edges, paths: lines, span,
    reach: pilotReach({ what: 'the groove', path: span }, setup), support: pilotSupport(size, setup),
  };
}

/**
 * Whether BenchPilot can reach a cut in work that is put where it suits: the pieces on their
 * blank, or the pockets of a trial cut in scrap. `outlines` are what is cut, anywhere, and `by`
 * how far outside each outline the middle of the bit runs (inside it, when negative).
 */
export function freeReach(what: string, outlines: string[], by: number, setup: ShaperSetup): PilotReach {
  const paths = outlines.map((d) => offsetPath(d, by)).filter(Boolean);
  const span = spanOf(paths) ?? spanOf(outlines) ?? { x0: 0, x1: 0, y0: 0, y1: 0 };
  return pilotReach({ what, path: span, free: true }, setup);
}
