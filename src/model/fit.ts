import { baseOf, withBase } from './base';
import { isBlocks, reblock } from './blocks';
import { fitFlatBlocks, inferBlocks } from './blocksFlat';
import { dimensionsOf, isLocked, layupOf, milledStrips, sizingOf, unfitted, withLayup, woodSetsThickness } from './design';
import { NO_FINISH } from './finish';
import { run } from './pipeline';
import type { Design, StripSpec } from './types';

/**
 * Finished size of a design, or null when any step in it has an error. The groove and chamfer are
 * left out: they do not change the size, and cutting them on every trial would only slow the search.
 */
const finalSize = (d: Design) => {
  const stages = run({ ...d, finish: NO_FINISH, batch: undefined });
  const last = stages[stages.length - 1];
  return stages.some((s) => s.error) ? null : last.size;
};

/** Whether a finished size covers the target: longer side against longer, shorter against shorter. */
function covers(size: readonly number[] | null, target: Design['target']): boolean {
  if (!size) return false;
  return Math.max(size[0], size[2]) >= Math.max(target.length, target.width) - 1e-9
    && Math.min(size[0], size[2]) >= Math.min(target.length, target.width) - 1e-9;
}

/**
 * The shortest stock, to the next 1/4 inch, that makes the board at least `goal` along `axis`.
 * The design comes back unchanged when no stock up to 12 feet reaches it.
 */
function shortestStock(d: Design, axis: 0 | 2, goal: number): Design {
  /** Whether stock of this length makes a board at least the goal in that direction. */
  const reaches = (length: number) => {
    const s = finalSize(withLayup(d, { length }));
    return !!s && s[axis] >= goal - 1e-9;
  };
  // Finished size steps up with stock length, so search for the shortest stock that reaches it.
  // The search runs over whole quarter inches, so it lands on the shortest quarter exactly; a
  // search over real lengths rounded up afterwards could overshoot by a quarter.
  let lo = 4, hi = 576; // quarters of an inch: 1″ to 144″
  if (!reaches(hi / 4)) return d;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (reaches(mid / 4)) hi = mid;
    else lo = mid + 1;
  }
  return withLayup(d, { length: hi / 4 });
}

/** How many slices a design's first cross cut makes, or 0 when it has none or cannot make it. */
function slicesIn(d: Design): number {
  // One board's slices: a batch of boards (`Design.batch`) cuts more, and is left out of every fit.
  const cut = run({ ...d, finish: NO_FINISH, batch: undefined }).find((s) => s.kind === 'slices');
  return !cut || cut.error ? 0 : cut.slices.length;
}

/**
 * The same design with the shortest stock, to the next 1/4 inch, that its first cross cut makes
 * `slices` slices from. The design comes back unchanged when it has no cross cut, or when no
 * stock up to 12 feet gives that many.
 */
function stockFor(d: Design, slices: number): Design {
  /** Whether stock of this length gives at least that many slices. */
  const gives = (length: number) => slicesIn(withLayup(d, { length })) >= slices;
  let lo = 4, hi = 576; // quarters of an inch: 1″ to 144″
  if (!(slices > 0) || !gives(hi / 4)) return d;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (gives(mid / 4)) hi = mid;
    else lo = mid + 1;
  }
  return withLayup(d, { length: hi / 4 });
}

/** How many times a design's strips are taken across the board: a pattern's repeats, or the places of a base. */
const repeatsOf = (d: Design): number => baseOf(layupOf(d))?.count ?? layupOf(d).repeat;
/** The design with its strips taken `r` times: a pattern repeated, or a base of that many places. */
const withRepeats = (d: Design, r: number): Design => (baseOf(layupOf(d)) ? withBase(d, { count: r }) : withLayup(d, { repeat: r }));

/** Which finished side the strip count moves, and which the stock length: a quarter-turn step can swap them. */
function axesOf(design: Design, base: readonly number[]): { repeatAxis: 0 | 2; lengthAxis: 0 | 2 } {
  const withRepeat = finalSize(withRepeats(design, repeatsOf(design) + 1));
  const repeatAxis = withRepeat && Math.abs(withRepeat[0] - base[0]) > Math.abs(withRepeat[2] - base[2]) ? 0 : 2;
  return { repeatAxis, lengthAxis: repeatAxis === 0 ? 2 : 0 };
}

/**
 * Make the finished board exactly the target length and width, and say how much wood that takes.
 *
 * First the counts: the fewest repeats of the strips and the shortest stock that make a board at
 * least the target, at the sizes asked for (`fitCounts`). That board is a little over, by up to
 * one block each way. Then the sizes give way so that it is not over at all (`exactly`): the
 * strips that are not locked are milled a little narrower, and the blocks are made a little
 * shorter along the board. What was asked for is kept; the adjustment is stored beside it on the
 * first step (`scale`, `along`), so fitting again starts from the same sizes and comes out the same
 * (for a chess board too: `squareTarget` sets the sizes asked for from the board unrounded, so a
 * second fit asks for the same).
 *
 * `orientation` is the design whose proportions decide which way the board lies: whether the
 * strips run along the target length or across it. Pass the design as it was before an edit, so
 * that an edit which makes the unfitted panel very wide does not turn the board round.
 *
 * With rounding on (`Design.dimensions`), every size is rounded to its step where it is used, so
 * each can be set on a machine, and the board finishes within a little of the target, not on it:
 * it has as many pieces as the exact board, each off by less than a rounding step.
 *
 * A 3D board is fitted its own way (`reblock`): its board is sawn out of a block of logs, so the
 * fit counts the logs and sets the trim, and no size gives way.
 *
 * A pattern that holds its counts (a chess board) has square squares, so it is fitted to the
 * nearest size that allows them, and its target is set to that size (`squareTarget`). Built from
 * rounded sizes, its squares are then made as long as they came out wide, as near as the rounding
 * step allows (`evened`).
 */
export function fitToTarget(asGiven: Design, orientation: Design = asGiven): Design {
  // Whether this is a 3D board, and which, follows from its steps. A chess board is fitted to a size its squares are square at.
  const design = squareTarget(inferBlocks(asGiven));
  if (isBlocks(design)) return layupOf(design).blocks?.flat ? fitFlatBlocks(design) : reblock(design);
  const grid = dimensionsOf(design).rounding;
  // A pattern of a fixed number of pieces keeps them: only its sizes are fitted.
  const slices = design.counts?.slices ?? 0;
  /** The repeats and stock for the target: the design's own counts when it holds them, else the fewest that cover it. */
  const counted = (d: Design, lie: Design): Design => (design.counts ? stockFor(withLayup(d, { repeat: design.counts.repeat }), slices) : fitCounts(d, lie));
  if (!(grid > 0)) return exactly(counted(unfitted(design), unfitted(orientation)), slices);
  // A design that rounds its sizes is fitted as if it did not, which finds the exact answer, and
  // is then built from that answer rounded: its stock is a whole number of steps long, and the
  // board finishes as near its target as sizes on that step allow.
  const plain = (d: Design): Design => ({ ...unfitted(d), dimensions: { ...dimensionsOf(d), rounding: 0 } });
  const fitted = exactly(counted(plain(design), plain(orientation)), slices);
  const built = withLayup({ ...fitted, dimensions: design.dimensions }, { length: Math.ceil(layupOf(fitted).length / grid - 1e-6) * grid });
  // Rounding can make every slice a little wider, and then the stock found for the exact slices
  // is one slice short and the board a whole block under its target. Lengthen the stock until the
  // board has as many pieces as the exact one: by whole rounding steps of about 1/16 inch, so a
  // fine step (a thousandth) does not mean thousands of trials, and by no more than 4 inches.
  const wanted = piecesIn(fitted);
  // A board that holds its counts has its stock found from the rounded sizes, and its border takes up what rounding did to its size.
  if (design.counts) return takeUp(evened(stockFor(built, slices), slices));
  if (!wanted || piecesIn(built) >= wanted) return built;
  const by = grid * Math.max(1, Math.round(0.0625 / grid));
  for (let more = by; more <= 4 + 1e-9; more += by) {
    const longer = withLayup(built, { length: layupOf(built).length + more });
    if (piecesIn(longer) >= wanted) return longer;
  }
  return built;
}

/**
 * A fitted chess board built from rounded sizes, with its squares as long as they are wide again.
 * The fit is exact before rounding; the strips' width and the size that sets the squares' length
 * then round each their own way, and can land a whole step apart (a millimetre, on metric steps,
 * where the flattening is not a whole number of steps). What the fit adds to that length
 * (`along`) is moved by the difference, and the stock found again for as many slices. The design
 * comes back as it is when its squares are square, when nothing in its recipe sets their length,
 * or when the move does not bring them nearer.
 */
function evened(d: Design, slices: number): Design {
  const sq = squareOf(d);
  if (!sq || Math.abs(sq.across - sq.along) < 1e-6 || !sizingOf(d).alongOn) return d;
  const out = stockFor(withLayup(d, { along: (layupOf(d).along ?? 0) + sq.across - sq.along }), slices);
  const after = squareOf(out);
  return after && Math.abs(after.across - after.along) < Math.abs(sq.across - sq.along) - 1e-9 ? out : d;
}

/**
 * A board that holds its size and its number of squares, built from rounded sizes, is over or
 * under its target by what rounding did to each square, times the squares: a quarter inch on a
 * chess board. Where it has a border, the border takes that up: its last border step is made
 * narrower or wider by half of it (`give`), so the squares stay sizes that can be cut and the
 * board comes out the size asked for, to within a rounding step. The design comes back as it is
 * when it has no border, when the two sides are off by different amounts, or when the border
 * would be left under 1/4 inch.
 */
function takeUp(d: Design): Design {
  const at = d.steps.map((s) => s.type).lastIndexOf('frame');
  const size = finalSize(d);
  const frame = d.steps[at];
  if (!size || frame?.type !== 'frame') return d;
  const long = Math.max(d.target.length, d.target.width), short = Math.min(d.target.length, d.target.width);
  const over0 = size[0] - (size[0] >= size[2] ? long : short), over2 = size[2] - (size[2] > size[0] ? long : short);
  const grid = dimensionsOf(d).rounding;
  if (Math.abs(over0 - over2) > 1e-6 || Math.abs(over0) < 1e-9) return d;
  const give = -over0 / 2;
  if (frame.width + give < 0.25) return d;
  const given: Design = { ...d, steps: d.steps.map((s, i) => (i === at ? { ...frame, give } : s)) };
  const after = finalSize(given);
  return after && Math.abs(after[0] - (size[0] - over0)) <= grid + 1e-9 ? given : d;
}

/** How many pieces of wood a design's finished board is made of, or 0 when the design cannot be built. */
function piecesIn(d: Design): number {
  const stages = run({ ...d, finish: NO_FINISH, batch: undefined });
  return stages.some((s) => s.error) ? 0 : stages[stages.length - 1].slices.reduce((n, sl) => n + sl.pieces.length, 0);
}

/** Whether a recipe's sizes can give way without breaking its pattern. */
function canGiveWay(design: Design): boolean {
  return !design.steps.some((s) =>
    // A second panel and a patterned strip are sized to match the first panel, piece for piece.
    s.type === 'panel' || s.type === 'combine' || s.type === 'rip'
    || (s.type === 'insert' && (!!s.pattern || !!s.more?.some((m) => m.pattern)))
    // On an angled cut the strip widths and the cut both move both sides of the board.
    || (s.type === 'crosscut' && s.angle !== 0));
}

/**
 * The fitted design with its sizes adjusted so the board is the target size and not just at
 * least that: see `fitToTarget`. Each adjustment is found by running the recipe, so it follows
 * whatever steps are in it. One that cannot be found is left off, and the board stays a little
 * over that way; so does a recipe whose pattern would not survive it (`canGiveWay`).
 *
 * `slices` is given for a design that holds its counts (`Design.counts`). Its sizes may have far
 * to go, a border taking inches off a board of the same size, so they are let give way further;
 * and its stock is whatever makes that many slices, not whatever reaches the target.
 */
function exactly(d: Design, slices = 0): Design {
  const base = finalSize(d);
  if (!base || !canGiveWay(d)) return d;
  const long = Math.max(d.target.length, d.target.width), short = Math.min(d.target.length, d.target.width);
  // A base with some of it replaced has its strips the long way of the board, however near square it is.
  const along = baseOf(layupOf(d)) ? axesOf(d, base).lengthAxis : null;
  /** The target for a finished side: the longer target side for whichever side is longer now, or on a base for the side the strips run along. */
  const goalFor = (axis: 0 | 2) => ((along !== null ? axis === along : axis === 0 ? base[0] >= base[2] : base[2] > base[0]) ? long : short);
  /**
   * Find the value of one adjustment that puts the side it moves exactly on its target, starting
   * from `start` and staying between `lo` and `hi`. The side moves in a straight line with the
   * adjustment, so a few steps of the secant method land on it.
   */
  const solve = (start: number, lo: number, hi: number, set: (v: number) => Design): Design | null => {
    const s0 = finalSize(set(start)), s1 = finalSize(set(start - 1e-5));
    if (!s0 || !s1) return null;
    const axis = Math.abs(s1[0] - s0[0]) > Math.abs(s1[2] - s0[2]) ? 0 : 2;
    const goal = goalFor(axis);
    if (Math.abs(s0[axis] - goal) < 1e-10) return set(start);
    let a = start, fa = s0[axis], b = start - 1e-5, fb = s1[axis];
    for (let i = 0; i < 12; i++) {
      if (Math.abs(fb - fa) < 1e-13) return null;
      const c = Math.min(hi, Math.max(lo, b + ((goal - fb) * (b - a)) / (fb - fa)));
      const sc = finalSize(set(c));
      if (!sc) return null;
      if (Math.abs(sc[axis] - goal) < 1e-10) return set(c);
      a = b; fa = fb; b = c; fb = sc[axis];
    }
    return null;
  };

  let out = d;
  // Across the board: the strips that are not locked share the change evenly.
  if (layupOf(out).strips.some((s) => !isLocked(s))) {
    const from = out;
    out = solve(1, slices ? 0.1 : 0.5, slices ? 4 : 1.5, (scale) => withLayup(from, { scale })) ?? out;
  }
  // Along the board: the length of a block, or with no cross cut the length of the stock itself.
  const from = out;
  const { alongOn, cut } = sizingOf(from);
  if (alongOn === 'thickness') {
    out = solve(0, 0.25 - layupOf(from).thickness, slices ? 12 : 2, (along) => withLayup(from, { along })) ?? out;
  } else if (alongOn === 'crosscut' && slices) {
    // The same number of slices, each wider or narrower, from stock found again each time.
    out = solve(0, 0.25 - cut, 12, (along) => stockFor(withLayup(from, { along }), slices)) ?? out;
  } else if (alongOn === 'crosscut') {
    // A narrower cut makes more slices from the same stock, so the stock is found again each time.
    const { lengthAxis } = axesOf(from, base);
    const goal = goalFor(lengthAxis);
    out = solve(0, -1, 1, (along) => shortestStock(withLayup(from, { along }), lengthAxis, goal)) ?? out;
  } else {
    out = solve(layupOf(from).length, 1, 144, (length) => withLayup(from, { length })) ?? out;
  }
  return out;
}

/**
 * Adjust the strip repeat count and the stock length so the finished board is at least the target
 * length and width, with as little extra as possible, at the sizes asked for. Works by running the whole recipe, so it
 * follows whatever steps are in it. On most boards each knob moves one finished side; on an
 * angled-cut board both move both, so if the first pass falls short it keeps adding a repeat and
 * re-finding the stock length. Returns the closest design found when the target cannot be reached.
 * A base with some of it replaced (`Layup.base`) has no repeat: its number of places is what is found.
 * A design that cannot be built only because its stock is too short is fitted from longer stock;
 * one that cannot be built for any other reason comes back as it is.
 * `orientation` is as for `fitToTarget`.
 */
function fitCounts(asGiven: Design, orientation: Design): Design {
  // The stock length is this fit's to find, so one too short to build from (typed into the
  // field, say: shorter than a single slice) is no reason to give up and leave the board broken.
  // Start again from the shortest of a few generous lengths that can be built.
  const design = finalSize(asGiven) ? asGiven
    : [12, 24, 48, 96].map((length) => withLayup(asGiven, { length })).find((d) => finalSize(d)) ?? asGiven;
  const base = finalSize(design);
  if (!base) return design;
  const { repeatAxis, lengthAxis } = axesOf(design, base);
  // The longer target side goes with whichever finished side is longer in the orientation design.
  const lie = finalSize(orientation);
  const long = Math.max(design.target.length, design.target.width);
  const short = Math.min(design.target.length, design.target.width);
  // With nothing to say how the board lay (it could not be built, and neither could the design
  // it is to lie like), the stock runs the long way of the board, as it does in every starter.
  // A base with some of it replaced is always strips the long way of the board.
  const across = baseOf(layupOf(design)) ? false : lie ? lie[repeatAxis] >= lie[lengthAxis] : design === asGiven && base[repeatAxis] >= base[lengthAxis];
  const repeatTarget = across ? long : short;
  const lengthTarget = across ? short : long;

  /** The same design with the shortest stock that reaches the length target. */
  const withLength = (d: Design): Design => shortestStock(d, lengthAxis, lengthTarget);

  let best = design;
  for (let r = 1; r <= 80; r++) {
    const d = withRepeats(design, r);
    const s = finalSize(d);
    if (s && s[repeatAxis] >= repeatTarget - 1e-9) {
      best = d;
      break;
    }
  }
  best = withLength(best);
  for (let round = 0; round < 30 && repeatsOf(best) < 80 && !covers(finalSize(best), design.target); round++) {
    best = withLength(withRepeats(best, repeatsOf(best) + 1));
  }
  return best;
}

/**
 * The design with every flattening set to its allowance: one rounding step off the thickness
 * (1/16 inch when nothing is rounded), half off each face. It is for a board whose slices lie
 * flat (`woodSetsThickness`). There the wood has a starting thickness, which is what the person
 * has, and nobody knows how much a glue-up needs to come flat until it is out of the clamps; so
 * the recipe allows the same small amount each time, and neither the wood nor the flattening is
 * bent to land on the thickness wanted. The board that leaves may be over or under what was
 * wanted. That is not an error: the last flattening's instruction and the window say where it
 * ends up, and the person takes it from there.
 */
function withAllowances(design: Design): Design {
  const grid = dimensionsOf(design).rounding;
  const face = (grid > 0 ? grid : 0.0625) / 2;
  if (design.steps.every((s) => s.type !== 'flatten' || (Math.abs(s.top - face) < 1e-9 && Math.abs(s.bottom - face) < 1e-9))) return design;
  const candidate = { ...design, steps: design.steps.map((s) => (s.type === 'flatten' ? { ...s, top: face, bottom: face } : s)) };
  return finalSize(candidate) ? candidate : design;
}

/**
 * Adjust the design so the finished board is the target thickness. On an end-grain board the
 * thickness comes from the width of the last cross cut; otherwise it comes from the strip
 * thickness. Which one applies is found by trying it, so it follows whatever steps are in the
 * recipe, and the board stays lying the way it was. With rounding on, reaching the target means
 * landing within half a rounding step of it. Returns the design unchanged when neither knob
 * reaches the target.
 */
export function fitThickness(design: Design): Design {
  const base = finalSize(design);
  if (!base) return design;
  const delta = design.target.thickness - base[1];
  // A board built from rounded sizes can only land within half a rounding step of a target that
  // is not on a step (43 mm, with sixteenths): that is as near as it gets, and it counts. A board
  // already that near is left alone: trying a knob that does not move the thickness would
  // otherwise look like success and keep the change.
  const near = dimensionsOf(design).rounding / 2 + 1e-6;
  if (Math.abs(delta) < near) return design;
  /** Whether a candidate design runs cleanly and lands on the target thickness. */
  const hits = (d: Design) => {
    const s = finalSize(d);
    return !!s && Math.abs(s[1] - design.target.thickness) < near;
  };
  for (let i = design.steps.length - 1; i >= 0; i--) {
    const step = design.steps[i];
    if (step.type !== 'crosscut') continue;
    const width = step.width + delta;
    if (width <= 0) break;
    // A board made from two panels cross cuts both to the same width; they change together.
    const candidate = { ...design, steps: design.steps.map((s) => (s.type === 'crosscut' && Math.abs(s.width - step.width) < 1e-9 ? { ...s, width } : s)) };
    // The cut got wider or narrower, so the stock length has to be found again. The board keeps
    // lying the way it did: a much wider cut must not turn it round.
    // A board that does not hold its size keeps its strips and its slices: only its stock is found again.
    if (hits(candidate)) return design.autoFit === false ? stockFor(candidate, slicesIn(design)) : fitToTarget(candidate, design);
    break;
  }
  const thickness = layupOf(design).thickness + delta;
  if (thickness <= 0) return design;
  const candidate = withLayup(design, { thickness });
  return hits(candidate) ? candidate : design;
}

/**
 * A pattern that holds its counts and not its board size, with its target length and width set
 * to the size it finishes at: its squares make its size, so the size it says is the size it is.
 * The thickness wanted is left alone. Any other design, one that cannot be built and one whose
 * target already says so come back as they are.
 */
function atItsSize(design: Design): Design {
  if (!design.counts || design.autoFit !== false || isBlocks(design)) return design;
  const size = finalSize(design);
  if (!size) return design;
  const long = Math.max(size[0], size[2]), short = Math.min(size[0], size[2]);
  const { length, width } = design.target;
  const sides = length >= width ? { length: long, width: short } : { length: short, width: long };
  return Math.abs(sides.length - length) < 1e-9 && Math.abs(sides.width - width) < 1e-9 ? design : { ...design, target: { ...design.target, ...sides } };
}

/**
 * A design that holds its counts (`Design.counts`), a chess board, put right in every way a chess
 * board has to be: as many squares wide as it is long whatever repeat it was given (`asManyWide`),
 * with stock that its first cross cut makes exactly that many slices from (`stocked`), and, where
 * it does not hold its board size, with squares as long as they are wide, the strips' width
 * deciding (`withSquare`), and a target that says the size it finishes at. Squares within half a
 * rounding step of square are as square as that step makes them and are left alone, so doing this
 * twice changes nothing more. This is what a design is given when it is opened and when its grain
 * is turned. Any other design comes back as it is.
 */
export function withCounts(asGiven: Design): Design {
  if (!asGiven.counts || isBlocks(asGiven)) return asGiven;
  const design = stocked(asGiven);
  if (design.autoFit !== false) return design;
  const sq = squareOf(design);
  return sq && Math.abs(sq.across - sq.along) > dimensionsOf(design).rounding / 2 + 1e-6 ? withSquare(design, sq.across) : design;
}

/**
 * A design that holds its counts, as many squares wide as it is long (`asManyWide`) and with the
 * shortest stock its first cross cut makes exactly as many slices from as it counts: a cut that
 * rounds up would otherwise come out a slice short, and stock left long by an earlier size a
 * slice or two over. One that does not hold its board size has its target length and width set
 * to the size it finishes at (`atItsSize`). Its squares are left the shape they are: see
 * `withCounts`. Any other design comes back as it is.
 */
function stocked(asGiven: Design): Design {
  if (!asGiven.counts || isBlocks(asGiven)) return asGiven;
  const design = asManyWide(asGiven);
  return atItsSize(slicesIn(design) !== design.counts!.slices ? stockFor(design, design.counts!.slices) : design);
}

/**
 * A pattern that holds its counts is a chess board, as many squares wide as it is long: its
 * strips repeat as often as makes one strip for each slice, whatever repeat was typed or saved.
 * (Strips to spare are `Design.batch.strips`, not a bigger repeat.) A design whose strips do not
 * go into its slices a whole number of times is left as it is, and so is any other design.
 */
function asManyWide(design: Design): Design {
  const counts = design.counts;
  if (!counts || isBlocks(design)) return design;
  const layup = layupOf(design);
  // An accent strip or a spacer among the strips is not a square: only the square strips are counted.
  const squares = layup.strips.filter(isSquare);
  const repeat = (counts.slices - (layup.closeWithFirst && isSquare(layup.strips[0]) ? 1 : 0)) / squares.length;
  if (!Number.isInteger(repeat) || repeat < 1 || (layup.repeat === repeat && counts.repeat === repeat)) return design;
  return { ...withLayup(design, { repeat }), counts: { ...counts, repeat } };
}

/**
 * A board whose slices lie flat, with the wood it starts from made as thick as finishes at the
 * thickness wanted once every flattening has taken its allowance. This is what typing a new
 * thickness wanted does: the board is not made yet, so the wood to buy follows what is asked for.
 * A board started from wood on hand (`Design.stock`) keeps its wood, which is what the person
 * has; there only the flattenings are set to their allowances, and the window says where that
 * leaves the board.
 */
function woodFor(design: Design): Design {
  const allowed = withAllowances(design);
  const size = finalSize(allowed);
  if (design.stock || !size) return allowed;
  // Wood is a size like any other: it is rounded to the design's step.
  const grid = dimensionsOf(design).rounding;
  const exact = layupOf(allowed).thickness + design.target.thickness - size[1];
  const thickness = grid > 0 ? Math.round(exact / grid) * grid : exact;
  if (!(thickness > 0) || Math.abs(thickness - layupOf(allowed).thickness) < 1e-9) return allowed;
  const candidate = withLayup(allowed, { thickness });
  const after = finalSize(candidate);
  return after && Math.abs(after[1] - design.target.thickness) < dimensionsOf(design).rounding / 2 + 1e-6 ? candidate : allowed;
}

/**
 * A board stood on end, with its last cross cut made wider or narrower so that the board finishes
 * at the thickness wanted, and its stock made longer or shorter so that the cut still makes as
 * many slices. Its strips, its counts and its length and width are left as they are: this is for
 * a board that does not hold its size (`fitThickness` is for one that does). The design comes
 * back unchanged when it has no cross cut or when that does not reach the thickness.
 */
function thicknessOnly(design: Design): Design {
  const base = finalSize(design);
  const at = design.steps.map((s) => s.type).lastIndexOf('crosscut');
  const step = design.steps[at];
  if (!base || step?.type !== 'crosscut') return design;
  const width = step.width + design.target.thickness - base[1];
  if (!(width > 0)) return design;
  // A board made from two panels cross cuts both to the same width; they change together.
  const wider: Design = { ...design, steps: design.steps.map((s) => (s.type === 'crosscut' && Math.abs(s.width - step.width) < 1e-9 ? { ...s, width } : s)) };
  const candidate = stockFor(wider, slicesIn(design));
  const size = finalSize(candidate);
  const near = dimensionsOf(design).rounding / 2 + 1e-6;
  return size && Math.abs(size[1] - design.target.thickness) < near && piecesIn(candidate) === piecesIn(design) ? candidate : design;
}

/** The narrowest a chess board's square is asked for: a strip narrower than this is an accent line, which keeps its width (`isLocked`). */
const SMALLEST_SQUARE = 0.375;

/** Whether a strip of a chess board makes squares: not a spacer, which is sawn out, nor a locked strip, which is an accent of its own width. */
const isSquare = (s: StripSpec): boolean => !s.spacer && !isLocked(s);

/** The design without its borders and without accent strips put between its slices: the field of squares alone. */
const bare = (d: Design): Design => (d.steps.some((s) => s.type === 'frame' || s.type === 'insert') ? { ...d, steps: d.steps.filter((s) => s.type !== 'frame' && s.type !== 'insert') } : d);

/**
 * The squares of a pattern that holds its counts (`Design.counts`, a chess board), measured on
 * the board as it is built, without its borders or accent strips: how wide each is across the
 * strips (the width its first square strip is milled to: an accent strip or a spacer among the
 * strips is not a square, and is not counted) and along them, how many there are each way, and
 * which side of the board the strips repeat along (`axis`). Null for any other design, for one
 * that cannot be built and for one with no square strip.
 */
export function squareOf(design: Design): { across: number; along: number; columns: number; rows: number; axis: 0 | 2 } | null {
  if (!design.counts || isBlocks(design)) return null;
  const field = bare(design);
  const stages = run({ ...field, finish: NO_FINISH, batch: undefined });
  if (stages.some((s) => s.error)) return null;
  const size = stages[stages.length - 1].size;
  const rows = stages.find((s) => s.kind === 'slices')?.slices.length ?? 0;
  const layup = layupOf(field);
  const at = layup.strips.findIndex(isSquare);
  const columns = layup.strips.filter(isSquare).length * layup.repeat + (layup.closeWithFirst && at === 0 ? 1 : 0);
  if (!rows || !columns || at < 0) return null;
  const { repeatAxis, lengthAxis } = axesOf(field, size);
  return { across: milledStrips(layup, sizingOf(field).grid)[at].width, along: size[lengthAxis] / rows, columns, rows, axis: repeatAxis };
}

/** A chess board's field of squares and what the rest of the board adds to each side of it: see `fieldOf`. */
interface Field { across: number; along: number; columns: number; rows: number; overAcross: number; overAlong: number }

/**
 * A chess board's squares at the sizes asked for (`squareOf`, without what a fit added), and how
 * much longer than its squares the board is each way: its borders on both sides, and any accent
 * strips between its slices. That much stays the same whatever size the squares are, so a board
 * of squares `s` is `s` times the squares and this, each way. It is measured with stock for as
 * many slices as the design counts, and with every square strip as wide as the first: one strip
 * typed another width would otherwise be counted as part of what the board adds. Null when the
 * design cannot be built.
 */
function fieldOf(design: Design): Field | null {
  const first = layupOf(design).strips.find(isSquare);
  const asked = first ? stripsAt(unfitted(design), first.width) : unfitted(design);
  // Measured with stock for the slices it counts: stock left from another size or grain would give more or fewer rows.
  const plain = design.counts && slicesIn(asked) !== design.counts.slices ? stockFor(asked, design.counts.slices) : asked;
  const sq = squareOf(plain), full = finalSize(plain);
  if (!sq || !full) return null;
  return { ...sq, overAcross: full[sq.axis] - sq.columns * sq.across, overAlong: full[sq.axis === 0 ? 2 : 0] - sq.rows * sq.along };
}

/** The two sides of a chess board whose squares are `square`: the longer, then the shorter. */
function sidesFor(f: Field, square: number): { long: number; short: number } {
  const a = square * f.columns + f.overAcross, b = square * f.rows + f.overAlong;
  return { long: Math.max(a, b), short: Math.min(a, b) };
}

/** The largest square a chess board can have and stay within a longer and a shorter side, whichever way round it lies. */
function squareWithin(f: Field, long: number, short: number): number {
  return Math.max(
    Math.min((long - f.overAcross) / f.columns, (short - f.overAlong) / f.rows),
    Math.min((short - f.overAcross) / f.columns, (long - f.overAlong) / f.rows),
  );
}

/** A design's target with its length and width set to a longer and a shorter side, the longer staying the one it was; the same design when nothing changes. */
function withSides(design: Design, sides: { long: number; short: number }): Design {
  const { length, width } = design.target;
  const next = length >= width ? { length: sides.long, width: sides.short } : { length: sides.short, width: sides.long };
  return Math.abs(next.length - length) < 1e-9 && Math.abs(next.width - width) < 1e-9 ? design : { ...design, target: { ...design.target, ...next } };
}

/** The same design with every square strip (`isSquare`) asked for at `size` wide. */
function stripsAt(design: Design, size: number): Design {
  const strips = layupOf(design).strips;
  if (strips.every((s) => !isSquare(s) || Math.abs(s.width - size) < 1e-9)) return design;
  return withLayup(design, { strips: strips.map((s) => (isSquare(s) ? { ...s, width: size } : s)) });
}

/**
 * The same design with what sets its squares' length made longer by `delta`: the wood's thickness
 * where the slices are stood on end, else the width of its first cross cuts. Null when it has
 * neither or the size would not be one.
 */
function longerSquares(d: Design, delta: number): Design | null {
  const z = sizingOf(d);
  const thickness = layupOf(d).thickness + delta;
  if (z.alongOn === 'thickness') return thickness > 0 ? withLayup(d, { thickness }) : null;
  if (z.alongOn !== 'crosscut' || !(z.cut + delta > 0)) return null;
  return { ...d, steps: d.steps.map((s) => (s.type === 'crosscut' && Math.abs(s.width - z.cut) < 1e-9 ? { ...s, width: s.width + delta } : s)) };
}

/**
 * A pattern that holds its counts, made ready to be fitted with square squares. Its target is
 * set to the nearest size square squares allow: the largest square that fits both sides once
 * the borders and accent strips are taken off, so a chess board asked for 14 by 12 is fitted
 * as 12 by 12 and its target says so. Its square strips are asked for at that width
 * (`stripsAt`) and its squares at that length (`longerSquares`), so the sizes asked for are
 * already in proportion and the fit, which gives the longer target to the longer side, takes
 * each side to its own. The squares' length is measured on the board unrounded, so the size
 * asked for is the one that makes it and a second fit asks for the same. Any other design comes
 * back as it is, and so does one that cannot be built or whose borders leave no room for squares
 * of at least `SMALLEST_SQUARE`.
 */
function squareTarget(asGiven: Design): Design {
  if (!asGiven.counts || isBlocks(asGiven)) return asGiven;
  const design = asManyWide(asGiven);
  const f = fieldOf(design);
  if (!f) return design;
  const { length, width } = design.target;
  const square = squareWithin(f, Math.max(length, width), Math.min(length, width));
  if (!(square >= SMALLEST_SQUARE)) return design;
  const set = stripsAt(withSides(design, sidesFor(f, square)), square);
  const asked = squareOf({ ...unfitted(set), dimensions: { ...dimensionsOf(set), rounding: 0 } });
  if (!asked || Math.abs(asked.along - square) < 1e-9) return set;
  return longerSquares(set, square - asked.along) ?? set;
}

/**
 * A board that does not hold its size, with its squares made `size` long along the strips
 * (`longerSquares`), with stock for as many slices as it counts. The size that sets that length
 * is rounded where it is used, and can land a step to either side of what was meant, so a step
 * more and a step less are tried too and the nearest kept. Null when the board cannot be built
 * or no try comes within half a rounding step of the size.
 */
function alongTo(d: Design, size: number): Design | null {
  const now = squareOf(d);
  if (!now || !d.counts) return null;
  const delta = size - now.along;
  if (Math.abs(delta) < 1e-9) return stocked(d);
  const grid = dimensionsOf(d).rounding;
  let best: { out: Design; off: number } | null = null;
  for (const more of grid > 0 ? [0, grid, -grid] : [0]) {
    const candidate = longerSquares(d, delta + more);
    const out = candidate && stocked(candidate);
    const after = out && squareOf(out);
    if (out && after && (!best || Math.abs(after.along - size) < best.off - 1e-9)) best = { out, off: Math.abs(after.along - size) };
  }
  return best && best.off < grid / 2 + 1e-6 ? best.out : null;
}

/**
 * A chess board (a pattern that holds its counts) with squares `size` on a side, both ways.
 * One that holds its board size has that size changed to the squares and what its borders and
 * accent strips add, and is fitted to it. One that does not has every square strip made that
 * wide and the squares made as long (`alongTo`), so the board grows or shrinks with them. A
 * size under `SMALLEST_SQUARE` is taken as that. Squares that cannot be made that long leave the
 * board as it was, strips and all, with only its stock seen to. Any other design comes back as
 * it is.
 */
export function withSquare(design: Design, asked: number): Design {
  if (!design.counts || isBlocks(design) || !(asked > 0)) return design;
  const size = Math.max(asked, SMALLEST_SQUARE);
  if (design.autoFit !== false) {
    const f = fieldOf(design);
    return f ? fitToTarget(withSides(design, sidesFor(f, size))) : design;
  }
  const set = stripsAt(unfitted(design), size);
  // The strips are milled to the design's step, so the squares are made as long as they came out wide.
  return alongTo(set, squareOf(set)?.across ?? size) ?? stocked(design);
}

/**
 * A chess board that does not hold its size, after an edit, with its squares square again. A
 * strip width typed is the square: the other strips and the squares' length follow it. A length
 * typed (the wood's thickness on a board stood on end, the cross cut on one lying flat) is the
 * square too, and the strips follow. Anything else that changed the squares' length (a
 * flattening, a trim) is not a size typed for them: the strips keep their width and the wood or
 * the cut makes up for it. A square strip typed narrower than `SMALLEST_SQUARE` is taken as that
 * wide, so it stays a square and does not turn into an accent line. A strip is known by its id,
 * so one moved up or down the list is not taken for one typed. A width typed that no board can
 * be made with (squares too long for any stock) is not taken: the board stays as it was. Squares
 * that are already square are left alone.
 */
function squared(prev: Design, d: Design): Design {
  const before = layupOf(prev).strips, after = layupOf(d).strips;
  /** The strip as it was before the edit, when it was a square then and is another width now. */
  const retyped = (s: StripSpec) => before.some((b) => b.id === s.id && b.width !== s.width && isSquare(b));
  const at = after.length === before.length ? after.findIndex(retyped) : -1;
  if (at >= 0) {
    const size = Math.max(after[at].width, SMALLEST_SQUARE);
    const out = withSquare(size === after[at].width ? d : withLayup(d, { strips: after.map((s, i) => (i === at ? { ...s, width: size } : s)) }), size);
    const sq = squareOf(out);
    return sq && Math.abs(sq.across - sq.along) < dimensionsOf(d).rounding / 2 + 1e-6 ? out : stocked(prev);
  }
  const was = squareOf(prev), is = squareOf(d);
  if (!is || Math.abs(is.across - is.along) < 1e-6) return d;
  /** The size typed that sets the squares' length: the wood's thickness on a board stood on end, else its first cross cut. */
  const knob = (x: Design) => (sizingOf(x).alongOn === 'thickness' ? layupOf(x).thickness : sizingOf(x).cut);
  const along = !!was && Math.abs(is.across - was.across) < 1e-6 && knob(prev) !== knob(d);
  return withSquare(d, along ? is.along : is.across);
}

/**
 * A chess board that does not hold its size, after a Length or Width was typed: its squares are
 * made the size that puts that side where it was asked for, borders and all, and the other side
 * follows. A side too short for its borders leaves the board as it was.
 */
function resized(prev: Design, next: Design): Design {
  const back = { ...next, target: { ...next.target, length: prev.target.length, width: prev.target.width } };
  const f = fieldOf(back);
  if (!f) return atItsSize(back);
  const isLength = prev.target.length !== next.target.length;
  const side = isLength ? next.target.length : next.target.width;
  // Whether the side typed is the longer one, and whether the longer one is the side the strips repeat along.
  const longer = isLength === (prev.target.length >= prev.target.width);
  const acrossIsLonger = f.across * f.columns + f.overAcross >= f.along * f.rows + f.overAlong;
  const square = longer === acrossIsLonger ? (side - f.overAcross) / f.columns : (side - f.overAlong) / f.rows;
  return square > 0 ? withSquare(back, square) : atItsSize(back);
}

/**
 * A chess board that holds its size, as many squares wide as long, after an edit to one side of
 * its target: the other side is made the same, since square squares make a square board (the fit
 * then sets both to what its borders and accent strips allow, `squareTarget`). A side typed too
 * short for the borders to leave any squares is not taken: the target stays as it was. The
 * squares are counted as `squareOf` counts them, so an accent strip among the strips does not
 * untie the sides. Any other design, and an edit that left the sides alone, comes back as it is.
 */
function tied(prev: Design, next: Design): Design {
  const counts = next.counts;
  if (!counts || next.autoFit === false || prev.target === next.target || isBlocks(next)) return next;
  const { length, width } = next.target;
  if (length === prev.target.length && width === prev.target.width) return next;
  const layup = layupOf(next);
  const even = layup.strips.filter(isSquare).length * counts.repeat + (layup.closeWithFirst && isSquare(layup.strips[0]) ? 1 : 0) === counts.slices;
  const side = length !== prev.target.length ? length : width;
  const asked = even ? { ...next, target: { ...next.target, length: side, width: side } } : next;
  const f = fieldOf(asked);
  const room = !f || squareWithin(f, Math.max(asked.target.length, asked.target.width), Math.min(asked.target.length, asked.target.width)) > 0;
  return room ? asked : { ...next, target: { ...next.target, length: prev.target.length, width: prev.target.width } };
}

/**
 * A chess board after an edit, with its squares still squares and its accent strips still
 * accents. Which a strip is follows from its width where nothing says otherwise (`isLocked`:
 * narrower than `SMALLEST_SQUARE` is an accent), so a width typed could turn one into the other:
 * an accent typed wider would become a ninth column of squares, and a square typed too narrow an
 * accent that the fit no longer sizes. So an accent typed wider is marked as locked and keeps
 * the width typed, and a square typed narrower than a square can be is taken as the smallest
 * square. A strip is known by its id, so one moved up or down the list is not taken for one
 * typed. Any other design, and an edit that did neither, comes back as it is.
 */
function accentsKept(prev: Design, next: Design): Design {
  if (!next.counts || !prev.counts || isBlocks(next) || isBlocks(prev) || prev.steps[0] === next.steps[0]) return next;
  const before = layupOf(prev).strips, after = layupOf(next).strips;
  /** Whether a strip takes its kind from its width alone: not a spacer, and not marked either way. */
  const byWidth = (s: StripSpec) => !s.spacer && s.locked === undefined;
  /** The strip as it was before the edit, when it took its kind from its width then and still does. */
  const was = (s: StripSpec) => (byWidth(s) ? before.find((b) => b.id === s.id && byWidth(b)) : undefined);
  /** Whether a strip was an accent and has been typed as wide as a square. */
  const widened = (s: StripSpec) => !isLocked(s) && !!was(s) && isLocked(was(s)!);
  /** Whether a strip was a square and has been typed too narrow to be one. */
  const narrowed = (s: StripSpec) => isLocked(s) && !!was(s) && !isLocked(was(s)!);
  if (!after.some((s) => widened(s) || narrowed(s))) return next;
  return withLayup(next, { strips: after.map((s) => (widened(s) ? { ...s, locked: true } : narrowed(s) ? { ...s, width: SMALLEST_SQUARE } : s)) });
}

/**
 * The design to keep after an edit. While the design holds its board size (autoFit not false),
 * an edit to the strips, the steps or the target is followed by a fresh fit, so that changing the
 * size of the wood changes how many strips and how much stock are needed and not how big the
 * board is. On a board stood on end an edit to the target thickness is followed by a fit of the
 * thickness too, by the width of the cross cut. On one whose slices lie flat the wood is what
 * the board is made from: an edit to the thickness wanted sets the wood's starting thickness to
 * what finishes there (`woodFor`), unless the wood is on hand; an edit to the thickness of the
 * wood or to the rounding sets every flattening to its allowance (`withAllowances`) and changes
 * nothing else.
 * Edits that cannot change the size (the name, a custom wood) are passed through. A design that
 * does not hold its size is passed through too, but for an edit to the thickness wanted, which
 * changes the cross cut of a board stood on end (`thicknessOnly`), or the wood of one whose
 * slices lie flat and with it the flattenings, set to their allowances (`woodFor`); and but for
 * a pattern that holds its counts, which stays as many squares wide as it is long whatever repeat
 * is typed and keeps stock for exactly its slices (`stocked`), also when the rounding or the kerf
 * changes and when it has just stopped holding its size (`withCounts`).
 * A pattern that holds its counts is a chess board, and its squares are square: not holding its
 * size, a strip width or a square's length typed sets the other (`squared`), a Length or Width
 * typed sets the squares (`resized`), and the target says the size it finishes at; holding it, one
 * side of the target typed sets the other (`tied`) and the fit keeps the squares square. Either
 * way an accent strip typed wider stays an accent and a square typed too narrow stays a square (`accentsKept`).
 */
export function withAutoFit(prev: Design, edited: Design): Design {
  // What the first step makes follows from the steps, whether or not the size is held.
  const next = accentsKept(prev, tied(prev, inferBlocks(edited)));
  if (next.autoFit === false) {
    // A board that does not hold its length and width still takes the thickness asked for: by
    // its cross cut when it is stood on end, by its wood when its slices lie flat. Its length
    // and width are not refitted.
    const asked = prev.autoFit === false && prev.steps === next.steps && prev.target.thickness !== next.target.thickness;
    if (asked && !isBlocks(next)) return woodSetsThickness(next) ? woodFor(next) : thicknessOnly(next);
    // A chess board's size is its squares and its border: a Length or Width typed is a square size asked for.
    if (next.counts && prev.steps === next.steps && !isBlocks(next) && (prev.target.length !== next.target.length || prev.target.width !== next.target.width)) return resized(prev, next);
    // A pattern of a fixed number of pieces keeps them: a repeat typed is put back (`asManyWide`),
    // and its stock is kept long enough for its slices.
    if (!next.counts) return next;
    // The rounding or the saw kerf changed: the cut makes more or fewer slices from the same stock, and the sizes move.
    const sized = dimensionsOf(prev).rounding !== dimensionsOf(next).rounding || dimensionsOf(prev).kerf !== dimensionsOf(next).kerf;
    // Or the board has just stopped holding its size: its target is set to the size it finishes at, and its squares squared.
    if (prev.steps === next.steps) return sized || prev.autoFit !== false ? withCounts(next) : next;
    return squared(prev, stocked(next));
  }
  // Which steps are the very same objects as before: all of them, or all but the strips.
  const alike = (from: number) => prev.steps.length === next.steps.length && prev.steps.every((s, i) => i < from || s === next.steps[i]);
  const same = alike(0) && prev.target === next.target && prev.autoFit !== false && dimensionsOf(prev).rounding === dimensionsOf(next).rounding && dimensionsOf(prev).kerf === dimensionsOf(next).kerf;
  // The board keeps lying the way it did before the edit; only a change to the steps after the
  // strips can turn it.
  const fitted = same ? next : fitToTarget(next, alike(1) ? prev : next);
  const asked = prev.target.thickness !== next.target.thickness;
  // Where the wood sets the board's thickness, neither it nor the flattening gives way to the
  // thickness wanted: the flattenings are set to their allowances and the instructions say where
  // that leaves the board.
  if (woodSetsThickness(fitted)) {
    // The wood's thickness typed, and not changed along with the steps: turning the board to the
    // other grain swaps it with the cross cut, and that is not the person's wood changing.
    const wood = alike(1) && layupOf(prev).thickness !== layupOf(next).thickness;
    const touched = asked || wood || dimensionsOf(prev).rounding !== dimensionsOf(next).rounding;
    // The thickness wanted, typed: the wood to start from follows it, unless the wood is on hand.
    if (asked) return woodFor(fitted);
    return touched ? withAllowances(fitted) : fitted;
  }
  // On a board stood on end the thickness is the width of the slices, which is free to change.
  return asked ? fitThickness(fitted) : fitted;
}
