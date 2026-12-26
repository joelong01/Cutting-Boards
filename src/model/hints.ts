import { ATTACH_TITLE, TAPE_TITLE, TEST_INLAY } from './shaper';
import type { Stage } from './types';

/**
 * Hints: what someone who has made a few boards would say over a beginner's shoulder at each
 * step. A hint is not an instruction. The step says what to do and stands on its own; a hint
 * says what experience teaches about it: what to watch for, what it means when you see it, what
 * goes wrong and what that costs, and where a little care now saves work later. Anything a
 * person must do belongs in the step, not here. They are shown under a step when Hints is on in
 * the toolbar.
 *
 * They are ordinary practice, not the word of any tool's maker. Each stands alone, and its sizes
 * are written as the step's are (`showStep`).
 */

/** Whether the slices `stage` leaves are turned on end after it: their width is then the thickness of an end-grain board. */
const turnedAfter = (stage: Stage, stages: Stage[]) => stages.slice(stages.indexOf(stage) + 1).some((s) => s.title === 'Turn to end grain');
/** Whether anything after the first strips is cross cut into slices: the strips' thickness then shows in the pattern too. */
const crossCut = (stages: Stage[]) => stages.some((s) => s.kind === 'slices');

/** Milling the strips a board starts from. */
const STRIPS_EDGE = 'The width of a strip is the measurement that cannot be put right later: it is the stripe you see, and once the panel is glued it is fixed. The thickness matters less, as long as the strips match each other: if they all come out a little under, you just end up with a slightly thinner board.';
const STRIPS_END = 'Both the width and the thickness of a strip show in the finished pattern here, because the panel is cut into slices that are turned or moved. Neither can be put right once the strips are glued, so this is the step where care pays.';
const STRIPS_LONG = 'A little extra length on the strips costs nothing. Sanding and planing leave marks at the ends of a panel, and strips slide out of line in the clamps: with length to spare, all of that is simply cut off.';

/** Cross cutting a panel into slices that are turned on end. */
const SLICES_EVEN = 'Measure the slices after the cross cuts: you will be surprised how often there are small differences. Set the fence to the width of the narrowest slice you really have, and run them all through at that. Anything the table saw takes off now saves time making the end-grain board flat. This is a narrow cut between the blade and the fence, so it is one for a push block, and only for slices much longer than they are wide: a short piece there is how kickback happens.';

/** Gluing strips or slices into a panel. */
const GLUE_CLAMPS = 'Look at where the panel touches the clamps as you tighten them. Tighten too much, or with the clamps all on one side, and you will see a gap open up: the panel is bowing. Loosen the clamps and adjust until everything sits completely flat. If it is glued up bowed, the only way to get it flat is to make the board thinner.';
const GLUE_TRIANGLE = 'With glue on and the clock running it is easy to turn a strip end for end or put two in the wrong order. A big pencil triangle drawn across them all beforehand shows at a glance that every piece is where it belongs.';
const GLUE_SCRAPE = 'Squeezed-out glue is easiest to take off when it has turned rubbery, about half an hour on: it peels away in a strip. Wiped wet it can smear into the grain, and left to go hard it is rough on planer knives.';

/** Making a panel flat. */
const FLAT_PENCIL = 'Pencil scribbled across the face shows what the machine has reached: the low spots keep their pencil. When the last of it has gone the machine has reached the whole face, and every pass after that only costs you thickness.';
const FLAT_RUNNERS = 'A planer cuts a little deeper over the first and last couple of inches of a board (snipe), and a trim rarely takes that much off the ends, so snipe tends to stay in the board. Sacrificial runners take the snipe in the panel\'s place: strips the same thickness as the panel, a few inches longer at both ends, glued along each long edge with wood glue and sawn off afterward. A runner held by anything weaker than glue can come off inside the planer.';
const FLAT_END_GRAIN = 'End grain is dangerous in a planer: the knives can catch it, shatter the board and throw the pieces back at you, and people have been hurt this way. A drum sander, or a router on a sled, is the safe way. Some people do plane end grain, with sacrificial strips of long grain glued round the board and the lightest passes the planer will give, but getting away with it is not the same as it being safe.';

/** Thin wood for an inlay. */
const INLAY_THIN = 'Many planers will not go thinner than 1/4″. Thinner wood than that is usually planed stuck to a flat carrier board with double-sided tape, or taken down in a drum sander. Whatever thickness you end up with is fine, as long as you measure it: the pockets are cut to suit what you type into "Inlay wood as built".';

/** Holding thin wood down to be cut into pieces. */
const PIECES_TAPE = 'Two things go wrong with painter\'s tape and CA glue. An overlap between two strips of tape is a ridge: the wood rocks on it and the cut comes out the wrong depth. And glue that runs past the edge of the tape sticks the wood to the scrap for good.';
const PIECES_SKIN = 'Thin parts such as a leg or a stem break in the last moments, as the piece comes free and starts to move. That is why the rough cuts stop a hair short of the full depth: the piece is still held by a skin of wood until the clean cut. The clean cut is the one to take slowly.';
const BIT_SIZE = 'Router bits have tolerances, and that affects the fit: a 1/8″ bit rarely cuts exactly 1/8″, and a sharpened one cuts smaller than it did. Calipers across the flutes of a spiral bit are unreliable, so the cut is the thing to measure: a shape cut from scrap and measured across its outside shows how far the bit is from its nominal size, more surely than a narrow slot does. Whatever is still off, the test pocket and the offset take up, as long as the board is cut with the same bit.';
const POWER = 'The Origin is meant to keep the scan and the placed drawing through a loss of power, and it can still come back with the drawing sitting somewhere else. Look at the outline on the screen against the wood before cutting again: a shifted drawing is much cheaper to find on the screen than in the wood.';

/** Fixing a board to the bench for the Origin. */
const BENCH_HOLD = 'A clamp on top of the board always ends up where the Origin needs to go, and moving a clamp moves the board. A board held from its sides or from below, between bench dogs, wedged against stops, or on painter\'s tape and CA glue, never has to be touched again.';
const BENCH_PUSH = 'Give the board a hard shove with the heel of your hand once it is fixed. If it is going to move, you want it to move now. A board that shifts after the scan, against any tape that is not on the board itself, cannot be put back where it was, and every cut after that lands in the wrong place.';
const BENCH_LEVEL = 'Near an edge of the board the Origin\'s base runs out of board to sit on and tips, and a tipped Origin cuts too deep on one side. Scrap of the board\'s own thickness set against that edge gives the base something to ride on.';
const TAPE_CLEAN = 'ShaperTape does not stick well to dusty wood, and a strip that lifts or moves after the scan spoils the scan. Pressing it back down does not put it where it was. A new scan is the sure cure, and it means placing the drawing again.';

/**
 * The trial cut before an inlay's board is cut. The step that scans the board names the file of
 * test pockets in its summary (`inlayStages`), and the hint names the same file: none is named
 * when the bit can cut no pocket, nor when the trial is already among the steps ("Cut Test
 * Pocket", `Inlay.test`), and then there is no such hint.
 */
const testFirst = (stage: Stage): string[] => {
  const file = /"([^"]* - test pockets(?: for BenchPilot)?\.svg)"/.exec(stage.summary)?.[1];
  return file ? [`Unless you are very comfortable with the Origin, cut a test pocket in scrap before you touch the board. Use "${file}" on the Origin: it is the same pockets alone. With a new inlay the test pocket is also how you zero in on the right pocket offset, which changes with the bit, the wood and the shape. A pocket that comes out wrong in scrap costs an offcut. The same pocket in the board has to be repaired.`] : [];
};

/** The scrap a trial of the pockets is cut in (`Inlay.test`), and what its small size does to the Origin sitting on it. */
const TEST_WOOD = 'The offset that fits changes with the wood: a pocket in soft scrap gives a little where a harder board will not. An offcut of the board itself, with its grain running the way the board\'s runs under the inlay, is the scrap that tells the truth.';
const TEST_LEVEL = 'The pockets are only 1″ in from the corner of the scrap, so the Origin\'s base hangs past its edges there, and a base that tips cuts too deep on one side. Offcuts of the same thickness set against those edges give the base something to ride on.';

/**
 * A cut BenchPilot makes. Its steps are written from Shaper's guides and nothing else: this says
 * so, and what a first run in scrap is for. It is the one hint here that is not experience.
 */
const PILOT_FIRST = 'The steps for BenchPilot are written from Shaper\'s guides and have not been tried at a bench. A first run in scrap, with the same file and the same settings, shows what the tool really does where the guides say nothing: how a run under way is stopped, what it does with a part narrower than the bit, and what the screen shows when a run ends.';

/** Setting the grid from edges that are already shaped: the order of the finishing steps is the design's, and its cards move it. */
const GRID_SQUARE = 'A probe finds a square edge more surely than a shaped one, and the grid is only as true as its touches. The ↑ on this cut\'s card, "Do this earlier", moves the cut ahead of the edge details, and the grid is then set from edges that are still square.';
/** Whether a stage that sets the grid has the probe lowered past an edge detail (`gridFrom` in shaper.ts). */
const gridShaped = (stage: Stage) => (stage.actions ?? []).some((a) => a.includes('The edges of the board are already shaped'));

/** Placing a file. */
const PLACE_TRIAL = 'The last moment a wrong placing costs nothing is before the first cut. The Origin run right round the drawing with the spindle off and the bit up shows where it will really cut, and whether it can see enough tape all the way.';

/** Emptying a pocket. */
const POCKET_FLOOR = 'A small ridge left on the floor of a pocket holds the piece up out of it, and you usually find it when the glue is already on. A fingertip run over the floor after each pass finds it while it is still easy to cut away.';

/** Fitting and gluing an inlay's pieces. */
/**
 * The hint for a fit step coarser than a thousandth of an inch, which is a setting of the shop's
 * tools and not of the design: what it costs, and where it is changed. The step is read from the
 * stage's own words, the first offset or the first step wider that they name. Nothing at a thousandth.
 */
const fitCoarse = (stage: Stage): string[] => {
  // On an Origin read in millimetres the step is written as it is entered there, 0.03 mm for a thousandth of an inch: it is the thousandths that are counted.
  const step = Math.round(Number(/(?:set "Offset" to −|cut wider by )(\d*\.?\d+) inch/.exec([stage.summary, ...(stage.actions ?? [])].join(' '))?.[1] ?? 0) * 1e3) / 1e3;
  if (!(step > 0.001 + 1e-9)) return [];
  const wider = Math.round(6 * step * 1000) / 1000;
  return [`A pocket cut wider ${step} inch at a time is easy to take past the fit: by the third cut it is ${wider} inch wider across than its piece, a gap that shows as a glue line. At 0.001 inch a cut the fit is found and not passed. The size of the step is the shop's setting, not this board's: in Tools, under the Shaper Origin, "Fit step" set to 1 makes these steps count by 0.001 inch.`];
};
// A trial whose pieces do not fit (`Inlay.test`): the cut that widens a tight pocket is in the step itself, with the Origin's screen. These say the rest.
const FIT_HALF = 'The test pocket is half as deep as the board\'s, on purpose. A piece that starts in it fits, and lifts out again more easily than from a pocket of the whole depth. The trial says nothing of the depth: that is the board\'s own cut.';
const FIT_OTHER = 'If anything else is wrong with the fit, adjust what needs it and cut again, in a fresh piece of scrap if this one is used up. The trial is done when the pieces fit in scrap.';
const FIT_BETWEEN = 'Too tight at one offset and a little loose at the next is common, and the answer is a figure between the two: the Origin takes one. The file of test pockets lets you find that figure in scrap, where a loose pocket costs nothing.';
const FIT_EDGE = 'A piece that will not start often only needs its bottom edge eased: a stroke or two of fine paper there helps it in and changes nothing at the top, which is the edge that shows.';
const POCKET_PATCH = 'A pocket that has gone wrong is not the end of the board. The usual repair is an insert: a rectangle with rounded corners is routed over the mistake, a piece of wood milled to fit it is glued in and made flush, and the inlay\'s pocket is cut again in the insert. In a wood chosen for it, the insert can frame the inlay, and a mistake becomes a chance to make something unique.';
const GLUE_DUST = 'A hairline gap round a piece is not the end of it. Fine sanding dust of the board\'s own wood, worked in with a little glue while the glue is wet, makes it hard to find afterward. A filled gap can come up a shade darker under the oil, so the less glue in the mix the better.';
const FLUSH_THIN = 'This is where a thin leg or stem gets broken: it stands above the board with nothing beside it to hold it. Worked along its length it survives. Caught across it, it snaps.';

/** Routing an edge. */
const EDGE_ORDER = 'The bit tears a little wood out of the corner as it leaves the end grain of an end. When the ends are routed before the long sides, the pass along the long side cuts that torn corner clean away.';

/** A juice groove. */
const GROOVE_SCRAP = 'A groove is the one cut on the board that cannot be planed or sanded away if it goes wrong. A trial in scrap with the same set-up costs a few minutes and an offcut.';
const GROOVE_BURN = 'Burn marks in a groove come from the bit standing still, even for a moment, and it happens mostly at the corners. They are hard to sand out of the bottom of a groove. A last pass that takes off almost nothing cleans them up better than sandpaper does.';
/**
 * A groove cut by BenchPilot: what to change when the trial in scrap comes out scorched. Shaper gives no figures for a wide round-nosed
 * bit. Its table of materials says of hardwood that a lower spindle speed chars less, and its page of questions on BenchPilot that the
 * feed rate is set on the Origin's display or with the feedrate knob on the side of BenchPilot. That a faster feed scorches less is
 * ordinary practice with a router, not Shaper's word.
 */
const GROOVE_SCORCH = 'Wood scorches where the bit rubs more than it cuts. If the trial comes out scorched, turn the spindle speed down a step, which is what Shaper advises for hardwood, or turn the feed up at the knob on the side of BenchPilot, and cut the trial again. If the Origin labours, tap the blue pill and add a pass with "+": each pass is then shallower.';

/**
 * A cut in a side of the board, the deepest the Origin makes: why it says a depth is too large, and what cures it. That a depth it
 * cannot reach is replaced with the most it can, and that another Z Touch is the first thing to try, are Shaper's ("Cut Depth"); that
 * a short bit is what leaves it short is how the tool is built, the bit being found by the spindle coming down to the wood.
 */
const DEPTH_REACH = 'The Origin\'s spindle travels only so far down, and a short bit uses up much of that travel before it touches the wood. What is left is the deepest the Origin can cut, and it says "Cut depth is too large" when a cut asks for more. Shaper says to try another Z Touch first. If it says the same again, the cure is a longer bit: one that stands further out of the collet, with cutting edges as long as the cut is deep. A space for a sheet pan cut face down is the deepest cut there is in a board, as deep as the space is high. Cut on edge it is only as deep as it goes into the side, and feet under the board make the space lower by their own height.';

/** Sanding. */
const SAND_PENCIL = 'It is easy to miss a patch at one grit and only see its scratches when the oil goes on. Light pencil over the face before each grit shows when that grit has been everywhere.';

/**
 * The hints for one stage of a board's stages (`run`), in the order they are worth reading, or
 * none. Which hints a stage has goes by what the stage is: its kind, its job, the finishing step
 * it belongs to and, for the steps of an inlay, its title. Some depend on the board: whether its
 * strips are cross cut, whether its slices are turned on end, and whether a face being made flat is end grain.
 */
export function hintsFor(stage: Stage, stages: Stage[]): string[] {
  // Attaching the board is the same step whatever is cut in it afterward (`attachBoard`): how it is held, and a grid set from shaped edges.
  // An inlay's says first that the fit can be tried in scrap. Fixed to a Workstation, the board has no tape or clamps of its own to say anything of.
  if (stage.title === ATTACH_TITLE || stage.title === TAPE_TITLE) {
    return [...(stage.finish === 'inlay' ? testFirst(stage) : []), ...(stage.title === ATTACH_TITLE ? [BENCH_PUSH] : [BENCH_HOLD, BENCH_PUSH, BENCH_LEVEL, TAPE_CLEAN]), ...(gridShaped(stage) ? [GRID_SQUARE] : [])];
  }
  if (stage.finish === 'inlay') {
    // A trial in scrap (`Inlay.test`) has steps of its own: what is said of holding and finding a board is not for a piece of scrap.
    if (stage.title.startsWith(`${TEST_INLAY}: `)) {
      const trial = stage.title.slice(TEST_INLAY.length + 2);
      // Building the pocket is the scrap fixed, the file placed and the cut made: its hints are those of all three, and the cut's go by who makes it.
      if (/^build the test pockets?$/.test(trial)) return [TEST_WOOD, TEST_LEVEL, PLACE_TRIAL, ...((stage.screens ?? []).some((s) => s.pilot) ? [PILOT_FIRST, POWER] : [POCKET_FLOOR])];
      if (trial === 'verify the inlay fits') return [FIT_HALF, FIT_OTHER, ...fitCoarse(stage), FIT_BETWEEN, FIT_EDGE];
      return [];
    }
    const what = stage.title.replace(/^Inlay: /, '');
    if (/^mill the wood/.test(what)) return [INLAY_THIN];
    if (/^rout the .* pieces$/.test(what)) return [BIT_SIZE, PIECES_TAPE, PIECES_SKIN, POWER];
    // BenchPilot feeds the cut itself: what is said of taking the clean cut slowly is not for it.
    if (/^rout the .* pieces with BenchPilot$/.test(what)) return [PILOT_FIRST, BIT_SIZE, PIECES_TAPE, POWER];
    // The first step that cuts the pockets starts by placing their file (`inlayStages`): it has the hint of that as well, ahead of its own.
    const places = (stage.actions ?? []).some((a) => a === 'Press the green button to place it.');
    const led = places ? [PLACE_TRIAL] : [];
    if (what === 'cut the pockets with BenchPilot') return [...led, PILOT_FIRST, POWER];
    if (/^clear the large pockets/.test(what) || /^rout the (small )?pockets/.test(what)) return [...led, POCKET_FLOOR, ...(places ? [POWER] : [])];
    if (what === 'insert the inlay') return [...fitCoarse(stage), FIT_BETWEEN, FIT_EDGE, POCKET_PATCH, GLUE_DUST];
    if (what === 'make the pieces flush') return [FLUSH_THIN];
    return [];
  }
  if (stage.finish === 'groove') {
    // Cut with the Origin the groove has a stage that cuts, with screens, and one that attaches the board, answered above; cut with a router it is one stage.
    if (!stages.some((s) => s.finish === 'groove' && s.screens)) return [GROOVE_SCRAP, GROOVE_BURN];
    if (stage.screens) return stage.screens.some((s) => s.pilot) ? [PILOT_FIRST, GROOVE_SCRAP, GROOVE_SCORCH, POWER] : [GROOVE_SCRAP, POWER];
    return [];
  }
  // A side detail's step that cuts has the Origin's screens: it is the deep cut, and the one the Origin can fall short of.
  if (stage.finish === 'sides') return stage.screens ? [DEPTH_REACH] : [];
  if (stage.finish === 'chamfer' || stage.finish === 'roundover') return [EDGE_ORDER];
  if (stage.finish === 'sand') return [SAND_PENCIL];
  if (stage.finish) return [];
  if (stage.kind === 'strips' && stage.job === 'mill') return [crossCut(stages) ? STRIPS_END : STRIPS_EDGE, STRIPS_LONG];
  if (stage.title === 'Glue up') return [GLUE_CLAMPS, GLUE_TRIANGLE, GLUE_SCRAPE];
  if (stage.job === 'crosscut' && stage.kind === 'slices' && turnedAfter(stage, stages)) return [SLICES_EVEN];
  // Across the grain is a face of end grain; along it, the planer's snipe is the thing to know of.
  if (stage.job === 'flattenAcross') return [FLAT_PENCIL, FLAT_END_GRAIN];
  if (stage.job === 'flatten') return [FLAT_PENCIL, FLAT_RUNNERS];
  return [];
}
