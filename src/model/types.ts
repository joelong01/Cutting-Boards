// All lengths are inches. Axes: X = along the board (first grain direction), Y = up, Z = across.

export type Vec3 = [number, number, number];

/** The plane n.p = d, with n a unit normal. */
export interface Plane {
  n: Vec3;
  d: number;
  /** One of the six faces of the whole board, as opposed to a glue face inside it. */
  outer?: boolean;
}

/** One piece of wood: a convex solid, stored as outward-facing polygon loops. */
export interface Piece {
  species: string;
  /** Unit vector along the wood fibres. A face square to it shows end grain. */
  grain: Vec3;
  /** Lightness jitter carried from the original strip, so offcuts of one strip match. */
  tone: number;
  faces: Vec3[][];
  /**
   * Set on every piece of the Finish stage: the planes of the block before any finishing cut.
   * The view draws an edge only if it lies on two of them (an edge of the block) or on one that
   * is a glue face (a glue line, wherever the surface now is). Facet lines on rounded edges and
   * seams from splitting a block round the groove fail both tests and are not drawn. Only
   * meaningful in the stage that made it.
   */
  origin?: Plane[];
}

/** How a slice got here from the previous stage; used only to animate. */
export interface Motion {
  axis: 'y' | 'z' | null;
  angle: number;
  shift: number;
}

export interface Slice {
  pieces: Piece[];
  motion?: Motion;
}

export interface StockLine {
  species: string;
  count: number;
  thickness: number;
  width: number;
  length: number;
  use: string;
  /** True for a strip that only holds a place and is sawn out again (see `StripSpec.spacer`): any scrap will do for it. */
  spacer?: boolean;
  /**
   * The thickness of the wood the piece is ripped from, where the recipe says so: for the strips
   * of a glue-up (the first, whose thickness is the starting thickness, and a second panel's),
   * the thickness they are glued up at. The cut list
   * names a piece's smaller side its thickness, so without this a strip taller than it is wide
   * would be bought as thinner lumber stood on edge.
   */
  wood?: number;
}

/**
 * The line the centre of the bit follows to cut a juice groove: a rectangle from (x0, z0) to
 * (x1, z1) on the face of the board, its corners turned at radius `rc` (0 is square), cut with a
 * round-bottomed bit `width` across to `depth`. The face is the top unless `bottom` is set.
 *
 * With `gaps`, the groove is not cut all the way round: along a side it stops at each gap, its
 * end rounded by the bit and coming just to the gap, and starts again past it (`grooveRuns` in
 * `groove.ts`). A design's own gaps are over its spaces for a sheet pan.
 */
export interface GroovePath { x0: number; x1: number; z0: number; z1: number; rc: number; width: number; depth: number; bottom?: boolean; gaps?: GrooveGap[] }

/** A stretch of one side of the board with no juice groove along it: the side, and from where to where along it, measured from its A corner. The groove's round ends come to it and not into it. */
export interface GrooveGap { side: BoardSide; from: number; to: number }

/** The face of the board a juice groove is cut in. Absent is the top; the bottom makes a board with a plain face to turn up, or keeps the groove clear of an inlay. */
export type GrooveSide = 'top' | 'bottom';

/**
 * What a Shaper Origin's screen should read for one cut: the settings down its left side. The
 * lengths are text written as a step's words are, so they are shown through the same rewriting
 * into the tool's own units (`showStep`).
 */
export interface OriginScreen {
  /** Which cut this is, as the step calls it: "Rough cut, pass 1 of 2". */
  name: string;
  /** The cut type, as the Origin names it. */
  type: 'Outside' | 'Inside' | 'On-line' | 'Pocket';
  /** The offset, signed as it is typed, or "0". It is "none" for an "On-line" cut, which takes no offset. */
  offset: string;
  /** The depth of this cut. */
  depth: string;
  /** The bit's diameter. */
  bit: string;
  /** The bit itself, as the step that fits it names it: its size and what sort of bit it is, "1/8″ up-spiral". */
  kind: string;
  /** Set when AutoPass is on for this cut: the depth of each of its passes. */
  auto?: string;
  /**
   * Set on a cut that BenchPilot makes in Pilot Mode: what else the Origin is set to for the run.
   * "Roughing Passes" is off for every run, so it is not kept here.
   */
  pilot?: {
    /** The file the paths come from. */
    file: string;
    /** Which of its paths are selected, in words. */
    paths: string;
    /** How many passes the pass summary should count. */
    passes: number;
    /** "Pass Depth": the most any pass takes. */
    pass: string;
    /** Where the cut's depth comes from: the file, whose depth is cut in place of the Origin's own, or the screen. */
    depthFrom: 'file' | 'screen';
    /** Whether "Adaptive Speed" is on. */
    adaptive: boolean;
    /**
     * The feed the step starts the run at: `said` as the step's words have it, after "Feed:", and `shown` short, for the drawing of
     * the run's settings. A figure is the app's opinion to start from (`feedStart`); a run made at the feed a trial found says that instead.
     */
    feed: { said: string; shown: string };
  };
}

export interface Stage {
  /**
   * A panel is one glued-up slab (a single slice). Slices are loose pieces in order along X, as a
   * cross cut leaves them. Strips are the blanks ripped for a glue-up, one slice each, lying side
   * by side across Z in the order they will be glued.
   */
  kind: 'panel' | 'slices' | 'strips';
  slices: Slice[];
  size: Vec3;
  title: string;
  /** Plain-language instruction for the order of operations. */
  summary: string;
  /**
   * What the step is, as far as its sizes go: the job that makes them, or milling, which is three
   * jobs. The instructions write the step's sizes the way that job's tool is read (tools.ts).
   * Absent on a step that sets no size at a tool: gluing, turning, sliding, sanding.
   */
  job?: import('./tools').StepJob;
  /** From the stage that cuts a juice groove on: the line the centre of the bit follows. The Origin's steps are written from it, and the view leaves an inlay off where a groove in the top has cut it away. */
  groovePath?: GroovePath;
  /** On the stages of a side detail that is cut (`Finish.sides`): its cuts, in the order they are made. The Origin's steps and its files are written from them. */
  sides?: SidePlan[];
  error?: string;
  warning?: string;
  /** Z range fully covered by every slice at the last glue-up; drives auto trim. */
  trimHint?: { zLo: number; zHi: number };
  stock?: StockLine[];
  /**
   * Slices set aside while another panel is made: "Start another panel" puts the slices there,
   * every step after it carries them along untouched, and "Interleave the slices" brings them
   * back. They are drawn beside the work.
   */
  aside?: Slice[];
  /**
   * Pieces made at this stage for the next one to use, lying beside the work: accent strips just
   * milled, before they are placed between the slices. They belong to this stage only.
   */
  beside?: Slice[];
  /**
   * What is cut in the wood lying beside the work, one entry for each piece of `beside` in the
   * same order: outlines as path data in inches on its top face, x along it and y across it from
   * the corner its file is measured from. With `kerf` each outline is a piece cut free by a bit
   * that wide running round the outside of it: the pieces of an inlay on the wood they are routed
   * from. Without, each is a pocket: a trial cut in scrap. A pocket is empty unless `woods` names
   * the wood of the piece tried in each, one for each outline: that piece then stands in its
   * pocket, `stands` above the top, as a piece does that is started and not pushed home. The view
   * draws them on that wood.
   */
  besideCuts?: { outlines: string[]; kerf?: number; woods?: string[]; stands?: number }[];
  /**
   * How the board lies in front of the person for this step, when the step depends on it: as it
   * is drawn everywhere else, with end A on the left and edge B toward them, or turned end for
   * end. The picture of such a step is drawn that way round, with its edges and ends named.
   */
  lies?: 'drawn' | 'turned';
  /**
   * Carried from milling a border to gluing it on: the pieces for the two ends and the two
   * sides, placed where they go round the panel as it now lies, and the sentence for each
   * glue-up. Gluing the ends on uses up `ends`; gluing the sides on uses up the rest.
   */
  frame?: {
    ends: Piece[]; sides: Piece[]; endsText: string; sidesText: string;
    /**
     * Set while the pieces of an end-grain border are still being made, which takes two more
     * operations after milling strips: the two small panels the strips are glued into, then the
     * pieces cross cut from those, with the sentence for each. Gone once the pieces are cut.
     */
    making?: { panels: Slice[]; panelsText: string; pieces: Slice[]; piecesText: string };
    /**
     * Set on a border with a line, until each line is glued to its border piece: the pieces as
     * they lie in pairs, and the sentence for gluing them. Gone once they are glued.
     */
    lined?: { pieces: Slice[]; text: string };
    /**
     * Set on a border with mitred corners while its pieces are still square at the ends: the
     * pieces as they lie once a mitre is cut on both ends of each, and the sentence for cutting
     * them. Gone once they are cut.
     */
    mitre?: { pieces: Slice[]; text: string };
  };
  /**
   * Set on milled strips some of which are planks still waiting for a face of another wood on
   * both sides: the strips as they will be once the faces are glued on, and the sentence for
   * doing it. Until then the planks and their faces lie on the bench as separate pieces.
   */
  faced?: { slices: Slice[]; summary: string };
  /**
   * Which step of the design this stage belongs to, by its place in the list. A step made of
   * several operations has a stage for each, all with its number. Finishing stages have none.
   */
  step?: number;
  /**
   * Set on a step cut with a Shaper Origin: what its screen should read for each cut the step
   * makes, in the order they are made, for a picture of the screen beside the step.
   */
  screens?: OriginScreen[];
  /**
   * Set on every finishing stage of a board that was measured (`Design.built`): its sizes are
   * the real board's, or worked out from it, and are written as exactly as they are, never
   * brought onto the design's rounding. 18.9″ measured is 18.9″ in every step. Set also on the
   * stages of an inlay, and on those alone, when the inlay's wood was measured (`built.inlay`).
   */
  exact?: true;
  /** Set on the stage of a finishing step: which touch it is. An inlay is several stages, all marked 'inlay'. The first, 'built', is measuring the glued board before anything is cut into it. */
  finish?: FinishPart | 'inlay' | 'sand' | 'feet' | 'built';
  /**
   * What is done at this stage one action at a time, in order, where the step is one a person
   * may never have done: the instructions number them under the summary.
   */
  actions?: string[];
  /**
   * Set on the stage where the work becomes several boards alike, when there is more than one: the pick after the first cross cut of a
   * batch, and the cross cut of one long panel into its boards. How many boards. The work shown from there on is one of them, so what
   * is made of the wood bought is this many times the board at the end (`buildCutList`).
   */
  boards?: number;
  /**
   * Set on the stage that measures the board (`finish: 'built'`): what was typed into the app for
   * it, as sentences that start "You entered" (`said`), and what follows from that for the steps
   * after it (`means`). The instructions write both under the step's actions, the second in colour.
   */
  entered?: { said: string; means: string };
  /**
   * The inlay on the top of the board from the stage its pockets are cut: each outline as path
   * data in inches on the top face (x from end A, y from edge A), and the wood that fills it.
   * Until `filled` they are empty pockets. The pieces of the board are not cut for it: the view
   * draws these on the top face.
   */
  inlay?: { shapes: { d: string; wood: string }[]; filled: boolean };
  /**
   * Carried by the stages of a 3D board from its strips until its pieces are glued into the
   * block: the three woods, the thickness of the boards the strips were ripped from, and how many
   * pieces the block has along and across. Gluing up and cross cutting read it to know that the
   * strips make logs and the pieces make a honeycomb, not a flat panel. `thickness` is that of
   * the boards its strips are ripped from, which is the height of a diamond. Only the end-grain
   * board has one: the face-grain board is made by ordinary steps on ordinary strips.
   */
  block?: {
    woods: string[]; thickness: number; along: number; across: number;
    /** How many strips each board of an end-grain board is ripped into. */
    count?: number;
    /** True once those boards have been ripped into their diamond strips, which is when they can be glued into logs. */
    ripped?: boolean;
    /** True once the strips are glued into logs, which is when the logs can be glued side by side into a row. */
    logs?: boolean;
  };
  /**
   * Carried by a panel once finishing has started: the panel as it was before any finishing cut,
   * and the touches applied so far. Each further touch is cut from that panel together with the
   * ones before it, because they depend on each other: the roundover must clear the chamfer, the
   * groove must clear the roundover, and all three follow the rounded corners.
   */
  finishing?: { pieces: Piece[]; size: Vec3; applied: Finish; skipped?: Partial<Record<FinishPart, string>> };
}

/**
 * The tool a chamfer is cut with: a chamfer bit at the router (absent), or the table saw with its
 * blade at 45° and a thin rip jig. A saw cuts straight, so its chamfer runs along the four sides
 * and does not follow rounded corners. A roundover is always a router bit.
 */
export type EdgeTool = 'router' | 'saw';
/** A finishing step whose place among the others can be changed. */
export type FinishTouch = 'sides' | 'inlay' | 'corners' | 'chamfer' | 'roundover' | 'groove';
/** A side of the board: one of its two ends, or one of its two edges. */
export type BoardSide = 'endA' | 'endB' | 'edgeA' | 'edgeB';
/** The bit a sheet pan's space is emptied with: the Origin's clearing bit, or the round-bottomed bit the juice groove is cut with. */
export type PanBit = 'clear' | 'groove';
/** What a side detail cuts in one side of the board: nothing, a handle, or a space under it for a sheet pan to slide into. */
export type SideCut = 'none' | 'handle' | 'pan';

/**
 * One cut of a side detail as it is made (`finishPanel`): the side it is in, and where it is and
 * how big, worked out from the board. The steps that cut it with the Shaper Origin and the files
 * they place are written from it.
 */
export interface SidePlan {
  /** The side of the board it is cut in. */
  at: BoardSide;
  cut: 'handle' | 'pan';
  /** How long that side of the board is, and how thick the board is. */
  side: number;
  thick: number;
  /** How long the cut is along the side, and how far along the side it starts: it is centred, so the same from either corner. */
  long: number;
  from: number;
  /** A handle: how wide the slot is across the thickness of the board, in the middle of it. A sheet pan's space: how far into the side it goes, which is how deep it is cut. */
  wide: number;
  /** A handle: how deep the slot goes into the side. A sheet pan's space: how high it is, up from the bottom face. */
  deep: number;
  /**
   * A sheet pan's space: the pan's side that lies along the board, how much of the board is left over the pan, how high feet hold the board, and the pan's own longer side, shorter side and height.
   * `bit` is how wide the bit that cuts it is, and `round` whether that bit is round-bottomed. `face` is how it is cut. Not set, the board is stood up and the bit comes in through the side:
   * it rounds the two upper corners seen there to half its width, and a round-bottomed one rounds the back of the space into the wood round it as well. Set, the board lies face down and the bit
   * comes in through the bottom face: it rounds the two inside corners seen from below, and a round-bottomed one rounds the walls into the wood over the pan.
   */
  pan?: { along: number; lip: number; lift: number; big: number; small: number; tall: number; bit: number; round: boolean; face?: true };
}
/** The shape an edge detail cuts. */
export type EdgeProfile = 'roundover' | 'chamfer';
/** How the corners are rounded: at the router table with a corner radius jig, or by hand to a marked line. */
export type CornerTool = 'jig' | 'hand';
/** The finishing touches. The order they are done in is the design's (`Finish.order`). */
export type FinishPart = 'corners' | 'chamfer' | 'roundover' | 'template' | 'groove' | 'sides';

export interface StripSpec {
  id: string;
  species: string;
  /** The width asked for. A strip that is not locked is milled a little under this when the board is held to its target size. */
  width: number;
  /**
   * True for a strip that keeps exactly the width asked for when the board is fitted to its
   * target; false for one that gives way. Absent, a strip under 3/8 inch (an accent line) and a
   * spacer are locked and the rest are not.
   */
  locked?: boolean;
  /**
   * True for a strip that only holds a place: a later cut saws it out, so none of it is in the
   * finished board and any cheap wood will do. It is milled and glued like the rest, but its
   * wood is left out of the board's name.
   */
  spacer?: boolean;
  /**
   * A layer of another wood glued to both faces of this strip before it goes into the panel, each
   * `thickness` thick as glued on. The strip and its two faces together are as thick as the panel.
   */
  faces?: { species: string; thickness: number };
  /**
   * On a board that starts as one wood (`Layup.base`), the place this strip is in, counted from
   * the first edge from 0. It is written with the strips, never typed. The strips of one place
   * are milled together when the board is fitted to its size (`milledStrips`): the place as a
   * whole takes the fit's scale, its strips of other woods keep their widths, and its base wood
   * takes what is left. So a place with stripes let into it is still as wide as its neighbours.
   */
  place?: number;
}

export interface Layup {
  length: number;
  thickness: number;
  strips: StripSpec[];
  repeat: number;
  /** Add the first strip once more at the end so the panel is symmetric. */
  closeWithFirst: boolean;
  /**
   * Set on a board that starts as one wood, the base, with some of it replaced (see base.ts).
   * The base is `count` strips of `species` side by side, each `width` wide as asked for: the
   * places. A place listed in `places`, by its number from the first edge counting from 0, has
   * the strips given there in its stead, at the widths they were typed: they need not add up to
   * the place, and a board not held at its size is wider or narrower by the difference. With `symmetric` the places in the far half of the
   * board are those of the near half in a mirror, and only the near half's are read. The layup's
   * `strips` are then worked out from all this, the whole panel in order, taken once (`repeat` is
   * 1), and are never edited themselves. A fit to the board's size sets `count`, as it sets
   * `repeat` for a pattern.
   */
  base?: { species: string; width: number; count: number; symmetric: boolean; places: { at: number; strips: StripSpec[] }[] };
  /**
   * Set by fitting the board to its target, never typed. `scale` multiplies the width of every
   * strip that is not locked, so the board comes out exactly the target width. `along` is added,
   * in inches, to whichever size sets the length of a block along the board, so it comes out
   * exactly the target length: the strips' thickness when the slices are stood on end, the cross
   * cut's width when they are not. Absent means the sizes are used as asked for.
   */
  scale?: number;
  along?: number;
  /**
   * Set on a 3D board (tumbling blocks; see blocks.ts). Its first three `strips` are then its
   * three woods, one for each face of the blocks, and each strip is ripped with the blade tilted
   * to a diamond cross-section. `thickness` is that of the boards they are ripped from, which
   * sets the size of the blocks; `repeat` is how many strips of each wood there are, which is how
   * many hexagonal logs they make; `length` is how long they are. The block the cut-up logs are
   * glued into has `along` pieces in each of `across` rows. The strips' widths are not used.
   */
  blocks?: {
    along: number;
    across: number;
    /**
     * True for the board with face grain on top, which is made from flat strips by ordinary
     * steps (see blocksFlat.ts). Its `strips` are then four, the pattern that repeats across its
     * first panel: left face, top, right face, top. `along` and `across` count its slices and
     * its rows, and it is only the fit that reads any of this.
     */
    flat?: boolean;
  };
}

export type Selector =
  | { mode: 'all' }
  | { mode: 'every'; n: number; offset: number }
  | { mode: 'pick'; indices: number[] };

/**
 * One strip of the stack an "Insert accent strips" step puts between slices. With the step's
 * `ends` on, the same stack also goes on the outside of the first and last slice.
 *
 * A strip is one wood, `species`, unless it has a `pattern`. Then it is a slice cut from another
 * glue-up: a panel whose strips, `pattern`, repeat across its width the way the first glue-up's
 * do, and it lies between the slices with those strips showing along its length. `offset` is how
 * far in from the board's edge A the pattern starts. `species` is then its main wood, for naming.
 */
export interface AccentStrip {
  species: string;
  thickness: number;
  pattern?: PatternStrip[];
  offset?: number;
}

/**
 * One strip of a patterned accent strip's panel. With `faces` it is a plank that has a layer of
 * another wood glued to both faces before it goes into the panel: the plank and its two faces
 * together are as thick as the panel, and `faces.thickness` is one face.
 */
export interface PatternStrip {
  species: string;
  width: number;
  faces?: { species: string; thickness: number };
}

// On an insert step, `pattern` and `offset` belong to its first strip (see AccentStrip), and
// `stagger` slides the patterned strips of every other gap that far along, so two rows of a
// pattern can alternate.
export type Step = StepKind & {
  /** Something to add to this step's instruction that its sizes do not say: what to line a cut up with, say. */
  note?: string;
};

/** A step by what it does; see `Step`. */
export type StepKind =
  /** Rip and mill the strips the board starts from. Always the first step. */
  | ({ id: string; type: 'strips' } & Layup)
  /**
   * Saw a panel across into slices `width` wide. `spacer`, when set, says each cut saws out a
   * spacer that wide (see `StripSpec.spacer`): the cut takes that much, in as many passes of the
   * blade as it needs, and never less than the blade's own kerf.
   */
  | { id: string; type: 'crosscut'; width: number; kerf: number; angle: number; spacer?: number }
  /**
   * Saw a glued panel lengthways into strips `width` wide. They are then worked as slices. With
   * `tilt` the blade leans that many degrees and the work is the loose boards of an end-grain 3D
   * board: each is ripped into strips with a diamond cross-section, whose size follows from the
   * boards' thickness, so `width` only records it.
   */
  | { id: string; type: 'rip'; width: number; kerf: number; tilt?: number }
  /** Stand the chosen slices up on end: a turn of `angle` degrees about each one's length, a quarter turn (90) unless given. */
  | { id: string; type: 'turn'; sel: Selector; angle?: number }
  | { id: string; type: 'flip'; sel: Selector; how: 'end' | 'face' }
  /**
   * Slide the chosen slices along their length by `amount`. With `half` the slide is worked out
   * instead: half of one repeat of the first step's strips as they are milled (a brick and the
   * line beside it), so that it stays half a brick when a strip's width is changed or fitted.
   */
  | { id: string; type: 'shift'; sel: Selector; amount: number; half?: boolean }
  | { id: string; type: 'insert'; species: string; thickness: number; every: number; more?: AccentStrip[]; ends?: boolean; pattern?: AccentStrip['pattern']; offset?: number; stagger?: number }
  | { id: string; type: 'glue' }
  | { id: string; type: 'trim'; auto: boolean; x0: number; x1: number; z0: number; z1: number }
  | { id: string; type: 'flatten'; top: number; bottom: number }
  | { id: string; type: 'rotate' }
  /**
   * Set the loose slices aside and start another panel, glued up from `strips` like the first.
   * Unless `repeat` and `length` are given it sizes itself to the slices set aside: as wide as
   * they are long plus `extra` (room to slide slices along later), and long enough to cross cut
   * one slice for each gap between them.
   */
  | { id: string; type: 'panel'; strips: StripSpec[]; thickness: number; extra: number; repeat?: number; length?: number }
  /** Bring back the slices set aside and put one of the new slices after each, ends lined up at edge A. */
  | { id: string; type: 'combine' }
  /**
   * A border glued round the panel: an optional thin line of `lineSpecies`, `line` thick, then
   * `species`, `width` wide, made up of blocks about `block` long. The two ends go on first and
   * the two long sides cover them.
   */
  | { id: string; type: 'frame'; species: string; width: number; lineSpecies: string; line: number; block: number; mitre?: boolean;
    /**
     * Worked out by the fit, not typed: what is added to `width` (less than a rounding step or
     * two, either way) on a board that holds both its size and its number of squares, so that
     * what rounding the squares puts on or takes off the board is taken up by the border.
     */
    give?: number };

export type StepType = Step['type'];

export interface Species {
  id: string;
  name: string;
  color: string;
  custom?: boolean;
  /**
   * Why this wood is not one to make a cutting board from, in a word or two: "open pores", "too soft", "allergen". A wood with a
   * reason is still one that can be chosen: it is listed apart from the others, with "NO:" and the reason after its name.
   */
  avoid?: string;
}

export interface Finish {
  /**
   * Juice groove around the top. `inset` is from the board's edge to the groove's outer edge.
   * `cornerRadius` is the radius of the path the centre of the bit follows at each corner. Zero is
   * a router guided by straight rails: the path turns a square corner, which leaves the outside of
   * the groove rounded to the bit's own radius and the inside sharp. With `align` on, `inset` is
   * only where to aim: the groove moves to the nearest place that sits evenly on the pattern,
   * centred in a row of blocks or on an accent line. It is the same distance in on all four sides
   * either way: with `align` every side takes the distance of one side, which of those the board has room for all round is the one that sits evenly on the pattern on the most sides, and then the one that leaves the groove clearest of the pattern's lines (`finishPanel`). `clear` is not the person's: it is the
   * size of the edge detail on the groove's own face (the top's, or the bottom's for a groove with `side` bottom) that the groove must stay clear of, given to a groove cut before that
   * edge is, so that it is put where it will still fit once the edge is cut.
   *
   * `forPan` is the person's: no groove over a space for a sheet pan (`sides`), so that what
   * runs off the board there falls into the pan. The groove still comes round the corner and
   * along that side, and stops where the space begins. `pans` is not the person's: it is the
   * side detail the design has, as its own cut is told it, given to the groove so that it knows
   * where those spaces are whichever of the two is cut first (`GroovePath.gaps`).
   */
  groove: { on: boolean; inset: number; width: number; depth: number; cornerRadius: number; align: boolean; clear?: number; side?: GrooveSide; forPan?: boolean; pans?: NonNullable<Finish['sides']> };
  /**
   * The order the finishing steps are done in. Absent is side detail, inlay, corners, bottom edge, top edge, groove.
   * The groove's template goes with the groove. The corners always come before the edge details,
   * which follow them round (`orderOf` in finish.ts).
   */
  order?: FinishTouch[];
  /**
   * The bottom edge detail, all the way round: a 45-degree chamfer `size` wide, or with
   * `profile` 'roundover' a roundover of that radius. It is called `chamfer` because that was
   * all it could be, and saved designs say so.
   */
  chamfer: { on: boolean; size: number; profile?: EdgeProfile; by?: EdgeTool };
  /**
   * The corner detail: the four corners rounded, seen from above. `by` is how: sawn and sanded
   * to a marked line (absent), or routed with a corner radius jig, whose radius is one of the
   * jig's own, in whole millimetres, and is written as the jig marks it (R15).
   */
  corners: { on: boolean; radius: number; by?: CornerTool };
  /**
   * The top edge detail, all the way round: a roundover of `radius`, or with `profile` 'chamfer'
   * a 45-degree chamfer that wide. It is called `roundover` because that was all it could be,
   * and saved designs say so.
   */
  roundover: { on: boolean; radius: number; profile?: EdgeProfile; by?: EdgeTool };
  /**
   * A template stuck to the top for the router to rest on and run round while it cuts the juice
   * groove: a frame of strips `stripWidth` wide and `thickness` thick, inside the groove, whose
   * outside edge the bit's bearing follows. It is a step only when the groove is on. Absent in
   * designs saved before there was one, which is the same as off.
   */
  template?: { on: boolean; stripWidth: number; thickness: number };
  /**
   * A foot screwed under each corner of the board, the last thing done: round, `diameter` across
   * and `height` tall, its centre `inset` in from both edges of its corner. Absent in designs
   * saved before there were feet, which is the same as off.
   */
  feet?: { on: boolean; diameter: number; height: number; inset: number };
  /**
   * The side detail, cut with the Shaper Origin: for each of the four sides of the board (`each`)
   * nothing, a handle, or a space under it for a sheet pan. A handle is a slot with rounded ends
   * in the middle of its side: a third of the side long, a third of the board's thickness wide,
   * and `depth` into the wood. A sheet pan's space is cut into its side at the bottom, open to
   * the bottom face, in the middle of the side: as long as the side of the pan that goes in and a
   * little more, `reach` deep into the wood, and as high as the pan (`pan`: its length, width
   * and height) is tall and a little more, less what feet hold the board up. A space under each of two opposite
   * sides is also what the board is lifted by. `lift` is not the person's: it is the height of
   * those feet, given to the cut by the design that has them. Nor is `upTo`: it is set for the
   * pictures between the cuts, and is how many of them are made so far, in the order they are made.
   * `panBit` is the person's: which bit empties a sheet pan's space, the Origin's clearing bit
   * (absent) or the bit the juice groove is cut with, which is round-bottomed. `bit` is not: it is
   * that bit's width and whether it is round-bottomed, given to the cut from the shop's tools and
   * the design's groove, so that the space is drawn as the bit leaves it.
   * `panFace` is the person's: set, a sheet pan's space is cut through the bottom face, the board
   * lying face down, where it would otherwise be cut through its side with the board stood up,
   * which is the easier of the two. `stand` is not theirs: it is the longest side the shop can
   * stand up (a Workstation's, `STAND_MOST`), and a space under a longer side is cut through the
   * bottom face whatever was picked. Nor is `small`: it is the width of the Origin's small bit,
   * and a handle that bit is too wide for is not cut.
   * Absent in designs saved before there was one, which is the same as off.
   */
  sides?: {
    on: boolean; each: Record<BoardSide, SideCut>; depth: number; pan: { length: number; width: number; height: number }; reach: number; lift?: number; upTo?: number;
    panBit?: PanBit; bit?: { width: number; round?: boolean }; panFace?: boolean; stand?: number; small?: number;
  };
  /** See `Inlay`. */
  inlay?: Inlay;
}

/** One outline of an inlay: see `InlayArt`. */
export interface InlayShape {
  /** Its name in the drawing it came from, unique within that drawing. */
  id: string;
  /** The outline as path data (M, L, C and Z, absolute), in inches from the top left corner of its drawing, y down. */
  d: string;
  /** The wood it is cut from. */
  wood: string;
  /** What the drawing said it is part of (a border, a word), when it said: shapes can be picked together by it. */
  role?: string;
  /**
   * A line of another wood round the outside of the piece, `width` across in inches on the board, whatever size the drawing is cut at.
   * The piece stays the size it was drawn: the line is added outside it, so the pocket is bigger by the line's width all round and
   * takes two pieces, the piece itself and a band of `wood` round it (`outlined` in bitfit.ts). An opening in the outline is not
   * lined, and the board shows through it as before, unless `inside` is set: then each opening is lined too, with a band of the same
   * wood and width inside it, and the board shows through what is left. An opening with nothing left is filled with that wood. Absent is none.
   */
  outline?: { wood: string; width: number; inside?: true };
}

/**
 * One drawing brought in to be inlaid: its outlines, copied into the design so the design stands
 * on its own, and where the whole drawing sits. It is placed, sized and turned as one thing.
 */
export interface InlayArt {
  id: string;
  /** What it is called in the list: the file it came from. */
  name: string;
  /** The size of the box round its outlines as drawn, before `scale`. */
  width: number;
  height: number;
  /** Where the middle of that box is on the top of the board, from the board's middle: `x` toward end B, `y` toward edge B. */
  x: number;
  y: number;
  /** How much bigger than drawn it is cut: 1 is the size the file says. */
  scale: number;
  /** Quarter turns clockwise seen from above, 0 to 3. Absent is none. */
  turn?: number;
  /**
   * What the drawing keeps its distance from when the board or its juice groove changes: the
   * inside of a groove in the top of the board, or the board's edges (see `anchored`). `x` and
   * `y` are still where it is: they are moved when what it is anchored to moves. Absent is
   * nothing: it stays where it is from the board's middle.
   */
  anchor?: Anchor;
  /**
   * How an anchored drawing is held by what it is anchored to, along the board and across it:
   * written when it is anchored or moved, and what puts it back when the board or the groove
   * changes. Absent while there is nothing to measure it from, a groove not in the top.
   */
  held?: { along: Hold; across: Hold };
  shapes: InlayShape[];
}

/** What a drawing of an inlay is anchored to: see `InlayArt.anchor`. */
export type Anchor = 'groove' | 'edges';

/**
 * How an anchored drawing is held in one direction (`InlayArt.held`): its outlines `by` from the
 * side of what it is anchored to that it was nearer, `low` being end A or edge A and `high` end B
 * or edge B, or in the middle between the two, where `by` says nothing.
 */
export interface Hold { from: 'low' | 'high' | 'middle'; by: number }

/**
 * Inlays cut with a Shaper Origin: pockets routed `depth` deep in the top of the board and a
 * piece of another wood glued into each, cut from wood `stock` thick. What the wood is thicker
 * than the pocket is deep stands above the board until it is made flush. A finishing step like
 * the others, with its place in their order (`Finish.order`): first unless moved, while the
 * board's edges are still square to set the Origin's grid from. Absent in designs saved before
 * there were inlays, which is the same as off.
 */
export interface Inlay {
  on: boolean;
  depth: number;
  stock: number;
  art: InlayArt[];
  /**
   * Whether every outline is fitted to the Origin's small bit before it is cut (see `fitToBit`):
   * corners rounded to the bit's radius, and anything thinner than the bit left out. Absent is
   * yes; `false` keeps the outlines as drawn, for corners to be squared by hand.
   */
  round?: boolean;
  /**
   * Whether the board is turned end for end at the Origin to have its pockets cut: edge A toward
   * the person and end B on their left, in place of edge B and end A. The design is not changed
   * and the inlay sits on the finished board where it was drawn; only the bench is. It is for an
   * inlay drawn in the corner that would otherwise be farthest from the person and from the tape
   * the Origin's camera looks at. Absent is no.
   */
  turned?: boolean;
  /**
   * Whether the pockets are cut in a piece of scrap first, and the pieces tried in them, before
   * the board is fixed down ("Cut Test Pocket" on the inlay's card): the steps then have a trial
   * of their own, "Test Inlay", ahead of the step that scans the board. Absent is no, and the step
   * that scans the board only says that the fit can be tried.
   */
  test?: boolean;
}

export interface Allowance {
  thickness: number;
  width: number;
  length: number;
}

/** How lengths are written: fractions of an inch, decimal inches, or millimetres. */
export type Notation = 'fraction' | 'decimal' | 'metric';

/** See `Design.dimensions`. */
export interface Dimensions {
  notation: Notation;
  rounding: number;
  minWidth: number;
  /**
   * How much wood the saw blade turns to dust at each cut. With it set, every cut in the recipe
   * uses it, whatever kerf its own step carries, and the stock is sized to allow for it. Absent
   * means each cutting step's own kerf is used, which is how designs were before this.
   */
  kerf?: number;
  /**
   * The lumber the person buys and what each thickness of it mills to in their shop, from the
   * Starting wood tile: see `LumberSize`. Absent means every thickness sold, each milling to its
   * rough thickness less the allowance for planing.
   */
  lumber?: LumberSize[];
}

/**
 * One thickness of rough lumber: `quarters` of an inch as it is sold (8 for 8/4), whether the
 * person buys it (`use`), and the thickness it comes to once jointed and planed (`milled`),
 * which is theirs to say: it depends on the yard and on how much their boards need to come flat.
 */
export interface LumberSize {
  quarters: number;
  use: boolean;
  milled: number;
}

/** What a rough board on hand is to be used for: left to the app, the board's main wood, its accent, or left out. */
export type StockUse = 'auto' | 'main' | 'accent' | 'out';

/** One row of the wood on hand: `count` rough boards of one wood, all the same size, as they come off the rack. */
export interface RoughBoard {
  id: string;
  species: string;
  thickness: number;
  width: number;
  length: number;
  count: number;
  /** Absent means left to the app. */
  use?: StockUse;
}

/** See `Design.stock`. */
export interface Stock {
  boards: RoughBoard[];
  /** The deepest cut the saw makes; see `Defaults.DeepestCut`. */
  deepestCut: number;
  /** How many boards like this one the wood is to make. */
  copies: number;
}

export interface Design {
  version: 2;
  name: string;
  /** The pattern, in the words used in the name: "grid", "checkered squares", "brick". */
  style?: string;
  /**
   * True while the app owns the name and keeps it in step with the woods. False once the user
   * types a name or saves the design under it. Absent on designs from before this existed.
   */
  autoName?: boolean;
  target: { length: number; width: number; thickness: number };
  /**
   * Keep the finished board at the target length and width: after any change to the strips or
   * steps, the repeat count and stock length are found again. Absent means on.
   */
  autoFit?: boolean;
  /**
   * Set on a pattern that is a fixed number of pieces whatever its size: a chess board is eight
   * squares by eight. `repeat` is how many times the strips repeat and `slices` how many slices
   * the first cross cut makes. A fit to the target then leaves both alone and changes only the
   * sizes: add a border and the squares get smaller, never fewer. Such a pattern's squares are
   * square: a fit and an edit keep them as long as they are wide (`squareTarget`, `squared` in fit.ts).
   */
  counts?: { repeat: number; slices: number };
  /**
   * More than one board from the first glue-up, and slices to spare. The first panel is glued
   * up long enough to cross cut the slices for `boards` boards and `spare` more; after the cut
   * the best are picked, the rest kept as spares, and every later step is done once for each
   * board. `strips` is how many strips to rip beyond what the first glue-up takes, so the best
   * can be picked for it (`spareStrips` in pipeline.ts). None of these changes the size of a
   * board: only the wood and the first glue-up. Absent means one board and no spares. See
   * `batchOf` in pipeline.ts for the recipes that take more boards and spare slices.
   *
   * On a board that is one glue-up, with no cross cut in its recipe, `boards` is how many boards the one panel is glued up long enough
   * to be cross cut into once it is made, and `spare` means nothing: there are no slices. See `splitOf` in pipeline.ts.
   */
  batch?: { boards: number; spare: number; strips?: number };
  /**
   * Extra to leave on each strip when breaking down rough lumber, before it is jointed and planed
   * to the size the glue-up needs. Thickness and width are totals, not per face. Absent means the
   * defaults in cutlist.ts.
   */
  allowance?: Allowance;
  /**
   * How the board's sizes are written and how fine they are worked. `notation` is fractions of an
   * inch, decimal inches or millimetres, like the modes of a caliper. `rounding` is a step in
   * inches (0 for none): every length shown is rounded to it, and the board is built from the
   * rounded sizes, so what is read is what is cut and the board drawn is the one that results.
   * `minWidth` is the thinnest single piece the planer or sander can make; a step that mills one
   * thinner is flagged. It says nothing of wood left thinner after it is glued on and cut down.
   * Absent means fractions, no rounding and no minimum, which is how designs were before this.
   */
  dimensions?: Dimensions;
  /**
   * The rough wood this board was started from, when it was started from the wood on hand: the
   * cut list then says how each rough board is broken down into the pieces the recipe mills, and
   * what is left over. Absent on a board started from a size, which is how designs were before this.
   */
  stock?: Stock;
  /**
   * The length, width and thickness the board really came out at, measured once it is glued and
   * flattened and typed in before the finishing steps are done. The finishing steps, the juice groove, the
   * inlay's files and every distance from an edge are then worked out for that board, not for the
   * one the recipe makes on paper. The recipe's steps and the wood in the cut list are not
   * changed; the finished size the cut list gives is the measured board's. A side that was not
   * measured is absent, and is whatever the recipe makes it, so it follows the recipe when that
   * changes. Absent altogether means the board is taken to be as designed.
   *
   * `thickness` is the board's own, which the owner asked for once the sides were cut from files:
   * a handle and a space for a sheet pan are measured across it, and their files are drawn as
   * wide as the board is thick.
   *
   * `inlay` is the thickness the inlay's wood really came out at. The pieces are then cut through
   * that thickness, and the pockets are deeper or shallower by the difference, so the pieces
   * stand as far above the board as the design has them (`inlayAsBuilt`).
   */
  built?: { length?: number; width?: number; thickness?: number; inlay?: number };
  /** Juice groove, chamfer, rounded corners and rounded top edge. Absent means the defaults in finish.ts: all on. */
  finish?: Finish;
  /** Everything done to the wood, in order, starting with ripping the strips. */
  steps: Step[];
  customSpecies: Species[];
}
