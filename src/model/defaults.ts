/**
 * The values the app starts from when nobody has said otherwise, in one place, in inches. Change
 * one here and everything that starts from it follows: the starter designs, the steps added from
 * the toolbar, the settings a new board opens with.
 *
 * It is an object, not a TypeScript `enum`, and is read the same way (`Defaults.ThinnestStrip`).
 * An enum's members are fixed when the code is compiled and can only be numbers or strings; an
 * object can hold any value and can later be filled from settings a person chooses.
 */
export const Defaults = {
  /**
   * The smallest single piece of wood the app asks anyone to create, on its thinnest side, unless
   * they say otherwise.
   *
   * It is a limit on a piece while it is still a piece on its own. Once a strip is glued to
   * another it is no longer a strip: a 1/4 inch strip glued to a 3 inch one is a 3 1/4 inch piece,
   * and ripping or planing that to 3 1/8 is ordinary work that leaves a 1/8 inch line. So wood
   * thinner than this may well be in a finished board; what may not be asked for is a loose piece
   * thinner than this to be milled.
   *
   * This is the size the thin lines, accent strips and glued-on faces of the starter designs and
   * of newly added steps are milled at, and what Thinnest strip under Dimensions begins at.
   *
   * It is 1/8 inch because some patterns need lines that fine. A planer stops at about 1/4 inch
   * (6 mm), so a 1/8 inch strip is planed to 1/4 and sanded the rest of the way, which costs
   * time and wood; someone who would sooner not raises Thinnest strip on their own board to 1/4.
   */
  ThinnestStrip: 1 / 8,
  /**
   * Under this, the cut list says to rip a strip straight to its size from a board already milled
   * to the other dimension, and adds no milling allowance to it: a strip that thin is not jointed
   * or planed down from rough stock. It is a different limit from ThinnestStrip, which is how thin
   * a piece may be at all.
   */
  RipThinBelow: 3 / 8,
  /** The saw kerf a new board's Dimensions start with: a full-kerf table saw blade. */
  SawKerf: 1 / 8,
  /**
   * The deepest cut the saw makes, which a board started from the wood on hand begins with: a
   * 10 inch table saw. Wood thicker than this is ripped in two passes, turning it over between
   * them; wood more than twice as thick cannot be ripped.
   */
  DeepestCut: 3,
  /**
   * How much thinner than asked a board started from the wood on hand may have its strips, when
   * that is what lets a thick plank be resawn into two: a 3 1/8 inch plank resawn down the
   * middle and planed flat gives two boards of 1 3/8, not the 1 1/2 asked for, and twice the wood.
   */
  ResawGive: 1 / 4,
  /** The step a new board's sizes are rounded to. */
  Rounding: 1 / 16,
} as const;
