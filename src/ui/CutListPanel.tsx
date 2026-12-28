import type { CutList } from '../model/cutlist';
import { HOLD, buyRows, buyWords, lumberSizes } from '../model/buylist';
import { Defaults } from '../model/defaults';
import { breakdownSteps, leftoverText, shortText, type Breakdown } from '../model/stock';
import { Len } from './inputs';
import { PieceTable } from './PieceTable';
import { OriginScreens } from './OriginScreens';
import { speciesById } from '../model/species';
import { Fragment } from 'react';
import type { Design, Species, Stage, StockLine } from '../model/types';
import { batchOf, spareStrips, splitOf } from '../model/pipeline';
import { exactly, showMilled, showStep, type Write } from '../model/tools';
import { sensible, showBoardFeet, showLength, showText } from '../model/units';

interface Props {
  design: Design;
  cutList: CutList;
  /** How the wood the board was started from is sawn into the stock below; absent or null for a board started from a size. */
  breakdown?: Breakdown | null;
  species: Species[];
  /** Present on screen, where the allowance can be edited; absent on the print sheet. */
  onChange?: (d: Design) => void;
  /** False leaves out the written order of operations, for a sheet that shows it with pictures instead. */
  steps?: boolean;
  /** False leaves out the buy list. */
  buy?: boolean;
  /** Given, puts under each instruction a table of the pieces that step cuts, one list for each of the cut list's operations (`operationPieces`), and at the head of a step cut with the Origin, before its words, the Origin's screens for its cuts: an option of the instructions, on screen and on paper. */
  tables?: StockLine[][];
  /**
   * The length, width and thickness the recipe makes, when the board was measured at another
   * size (`Design.built`): the sheet then says which size is which. Absent when they are the same.
   */
  recipe?: [number, number, number];
  /** Each step's hints, to show under it (`operationHints`): absent when hints are off. */
  hints?: string[][];
  /**
   * How every length is written: by the tool that makes it, as the Tools dialog says each is read
   * (`writeWith` in tools.ts). A size no tool makes, the finished board among them, is written
   * the preferred way, which unless it is changed is the design's own notation and rounding,
   * chosen in the Dimensions tile. The buy list and the note under it are written the way lumber
   * is (`write('lumber')`), which is the preferred way unless Tools sets it apart.
   */
  write: Write;
}

/**
 * Under the step that measures the board: what was typed into the app for it, and in colour what
 * that means for the steps after it. They are kept apart from the step's instruction, which is to measure.
 */
export function Entered({ entered, show }: { entered: NonNullable<Stage['entered']>; show: (text: string) => string }) {
  return (
    <>
      <p className="entered">{show(entered.said)}</p>
      <p className="entered-means">{show(entered.means)}</p>
    </>
  );
}

/**
 * Finished size against the target, then the lumber to buy as a table: for each wood at each
 * thickness of lumber a row that says the board to ask for, and under it a line for each size
 * of piece cut from it (for a board not started from wood on hand: buying comes before milling, so it comes
 * first), the stock to mill, and (unless `steps` is false) the numbered
 * order of operations (with `tables`, each instruction followed by a table of the pieces it cuts, and led by the Origin's screens where the Origin cuts it), every length written the way its tool is read (`write`) and the
 * buy list the way lumber is (`write('lumber')`). Under the step that measures the board is what was entered for it (`Entered`). A board started
 * from the wood on hand has a section before the stock: for each rough board, the cuts that break
 * it down into that stock, one operation a line, then what is left over. When the board as it
 * now stands needs more wood than was listed, a warning that says what is short is there
 * instead: a plan that makes only part of the board is not one to take to the saw. Used on
 * screen and in the print sheet.
 */
export function CutListPanel({ design, cutList, breakdown, species, onChange, steps = true, buy = true, tables, hints, recipe, write }: Props) {
  // What no tool makes is written the preferred way.
  const u = sensible(write());
  /** A length in the chosen units. */
  const len = (v: number) => showLength(v, u);
  // Lumber is written the way it is bought, which Tools can set apart from the preferred way: a yard measures in inches whatever the shop does.
  const yard = sensible(write('lumber'));
  /** A wood's name. */
  const named = (id: string) => speciesById(species, id).name;
  const copies = design.stock?.copies ?? 1;
  // Several boards from the first glue-up, or slices to spare: the counts below are for all of them.
  const batch = batchOf(design);
  // Or several boards from one long glue-up that is cross cut into boards.
  const split = splitOf(design);
  const [fx, fy, fz] = cutList.finished;
  // Whether the board's thickness was typed in as measured: the sheet then gives it as it was measured, beside the recipe's.
  const thicker = !!recipe && design.built?.thickness !== undefined;
  const long = Math.max(fx, fz), short = Math.min(fx, fz);
  const tLong = Math.max(design.target.length, design.target.width), tShort = Math.min(design.target.length, design.target.width);
  /** How far a finished dimension is from its target, in words. */
  const delta = (a: number, b: number) => {
    const d = a - b;
    return Math.abs(d) < 1 / 128 ? 'on target' : `${len(Math.abs(d))} ${d > 0 ? 'over' : 'under'}`;
  };
  return (
    <div className="cutlist">
      <h3>Finished board</h3>
      <table>
        <tbody>
          <tr><th>Length</th><td>{recipe ? showLength(long, exactly(u)) : len(long)}</td><td className="dim">{delta(long, tLong)}</td></tr>
          <tr><th>Width</th><td>{recipe ? showLength(short, exactly(u)) : len(short)}</td><td className="dim">{delta(short, tShort)}</td></tr>
          <tr><th>Thickness</th><td>{thicker ? showLength(fy, exactly(u)) : len(fy)}</td><td className="dim">{delta(fy, design.target.thickness)}</td></tr>
        </tbody>
      </table>
      {recipe && (
        <p className="note as-built">
          This is the board as it was measured, {showLength(Math.max(fx, fz), exactly(u))} × {showLength(Math.min(fx, fz), exactly(u))}{thicker ? ` and ${showLength(fy, exactly(u))} thick` : ''}. The recipe makes one{' '}
          {len(Math.max(recipe[0], recipe[1]))} × {len(Math.min(recipe[0], recipe[1]))}{thicker ? ` and ${len(recipe[2])} thick` : ''}: the cut list and the steps up to "Design meets reality" are for that board and are not changed.
          The steps after it, and the files for the Shaper Origin, are worked out for the board as measured.
        </p>
      )}

      {buy && !design.stock && cutList.lines.length > 0 && (
        <div className="buy-list">
          <h3>Buy list</h3>
          <table>
            <thead>
              <tr><th>Wood</th><th>Lumber</th><th>Width, or wider</th><th>Length</th><th>Board feet</th></tr>
            </thead>
            <tbody>
              {buyRows(cutList, design.dimensions?.kerf ?? Defaults.SawKerf, lumberSizes(design.dimensions, cutList.allowance.thickness)).map((row, i) => {
                const words = buyWords(row);
                // The board to ask for, then a line for each size of piece cut from it, which needs the whole width to read.
                return (
                  <Fragment key={i}>
                    <tr className="buy">
                      <td><b className="swatch" style={{ background: speciesById(species, row.species).color }} />{named(row.species)}</td>
                      <td>{words.lumber}</td>
                      <td>{showLength(row.width, yard)}</td>
                      <td>{showLength(row.length, yard)}</td>
                      <td>{showBoardFeet(row.boardFeet)}</td>
                    </tr>
                    {words.parts.map((part, k) => (
                      <tr key={k} className="cut"><td colSpan={5}>For "{part.use}": {showText(part.text, yard)}</td></tr>
                    ))}
                    {words.more && <tr className="cut more"><td colSpan={5} className="dim">{showText(words.more, yard)}</td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          <p className="note">
            What to ask for at the lumber yard: one board for each wood at each thickness of lumber, with every size of piece in "Stock to mill" below
            that comes from it cut one after another along it. The width is a whole number of strips side by side, with a saw kerf between each
            and {showLength(cutList.allowance.width, yard)} to straighten the first edge; a wider board helps only when it takes a row fewer.
            A board that thin lines are ripped from has {showLength(HOLD, yard)} more to hold while the last is ripped.
            Lumber is named by its rough thickness in quarters of an inch: 8/4 is {showLength(2, yard)} before milling.
            It allows nothing for knots, sapwood or checked ends, and spacer strips, which any scrap makes, are not on it.
          </p>
        </div>
      )}

      {breakdown && design.stock && (
        <div className="from-wood">
          <h3>From your wood</h3>
          {!breakdown.ok && (
            <p className="warning">
              Check: as it stands this needs more wood than you listed. {breakdown.short.map((s) => showText(shortText(s, named), u)).join(' ')}
            </p>
          )}
          {breakdown.ok && copies > 1 && <p className="note">This is the wood for {copies} boards like this one: every count here is {copies} times the stock below.</p>}
          {breakdown.ok && breakdownSteps(breakdown, design.stock.boards, named).map((plan, i) => (
            <div key={i}>
              <h4>{showText(plan.board, u)}</h4>
              <ol>{plan.steps.map((step, k) => <li key={k}>{showText(step, u)}</li>)}</ol>
            </div>
          ))}
          {breakdown.ok && <p className="note">{showText(leftoverText(breakdown, named), u)} Sizes here are rough sizes, as in "Rough cut" below; the first step of the recipe mills them.</p>}
        </div>
      )}

      <h3>Stock to mill</h3>
      {/* Extra slices are length, not pieces: say how many slices the longer strips are cut into, so the Qty column is not read as missing them. */}
      {split && (
        <p className="note batch">
          {`This is the wood for ${split.boards} boards: the strips of the glue-up are no more in number but longer, long enough to cross cut into ${split.boards} boards. Every piece made after that cut is counted ${split.boards} times.`}
        </p>
      )}
      {batch && (
        <p className="note batch">
          {batch.boards > 1 ? `This is the wood for ${batch.boards} boards` : 'This is the wood for one board'}
          {`: the strips of the first glue-up are no more in number but longer, long enough to cross cut ${batch.keep + batch.extra} slices, ${batch.keep} for ${batch.boards > 1 ? 'each board' : 'the board'}`}
          {batch.keep + batch.extra - batch.boards * batch.keep > 0 ? ` and ${batch.keep + batch.extra - batch.boards * batch.keep} to spare` : ''}
          {batch.boards > 1 ? `. Every piece made after the cross cut is counted ${batch.boards} times.` : '.'}
        </p>
      )}
      {spareStrips(design) > 0 && <p className="note spare-strips">The strips of the first glue-up include {spareStrips(design)} more than the panel takes, to pick the best from.</p>}
      <table>
        <thead>
          <tr><th>Wood</th><th>Qty</th><th>Rough cut</th><th>Mill to</th><th>For</th></tr>
        </thead>
        <tbody>
          {cutList.lines.map((l, i) => (
            <tr key={i}>
              <td><b className="swatch" style={{ background: speciesById(species, l.species).color }} />{speciesById(species, l.species).name}</td>
              <td>{l.count}</td>
              <td>
                {showMilled([l.rough.thickness, l.rough.width, l.rough.length], write)}
                {l.ripped && <span className="dim"> (rip thin)</span>}
              </td>
              <td>{showMilled([l.thickness, l.width, l.length], write)}</td>
              <td className="dim">{l.use}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {onChange && (
        <div className="row" title="Entered in inches, like every size in the design.">
          <Len label="Rough extra: thickness" value={cutList.allowance.thickness} onChange={(thickness) => onChange({ ...design, allowance: { ...cutList.allowance, thickness } })} />
          <Len label="Width" value={cutList.allowance.width} onChange={(width) => onChange({ ...design, allowance: { ...cutList.allowance, width } })} />
          <Len label="Length" value={cutList.allowance.length} onChange={(length) => onChange({ ...design, allowance: { ...cutList.allowance, length } })} />
        </div>
      )}
      <p className="note">
        Every size is thickness × width × length, thinnest dimension first. "Mill to" is the size each strip must be when it goes into the glue-up. "Rough cut" adds{' '}
        {len(cutList.allowance.thickness)} of thickness, {len(cutList.allowance.width)} of width and{' '}
        {len(cutList.allowance.length)} of length for jointing, planing and snipe.
        Strips marked "rip thin" are too thin to joint or plane: mill a wider board to the other dimension, then
        rip them off it at their finished thickness, so they get no extra there.
        Making flat and trimming after each glue-up are steps in the recipe, so the "Mill to" sizes already
        allow for them; sanding comes out of the last Make flat step.
        Rough stock totals {showBoardFeet(cutList.totalBf)}{' '}
        ({cutList.boardFeet.map((b) => `${speciesById(species, b.species).name} ${b.bf.toFixed(2)}`).join(', ')}).
        {' '}{Math.round(cutList.yield * 100)}% of that ends up in the {cutList.boards > 1 ? `${cutList.boards} boards` : 'board'}.
      </p>

      {steps && <h3>Order of operations</h3>}
      {steps && (
      <ol>
        {cutList.operations.map((o, i) => (
          <li key={i}>
            <strong>{o.title}.</strong>
            {/* What the Origin is set to comes at the head of the step, before its words. */}
            {tables && o.screens && <OriginScreens screens={o.screens} show={(text) => showStep(text, o.job, write, o.exact)} />}
            {' '}{showStep(o.text, o.job, write, o.exact)}
            {o.actions && <ol className="actions">{o.actions.map((a, n) => <li key={n}>{showStep(a, o.job, write, o.exact)}</li>)}</ol>}
            {o.entered && <Entered entered={o.entered} show={(text) => showStep(text, o.job, write, o.exact)} />}
            {o.warning && <span className="warning"> Check: {showStep(o.warning, o.job, write, o.exact)}</span>}
            {hints?.[i]?.map((h, n) => <p key={n} className="tip"><b>Hint:</b> {showStep(h, o.job, write, o.exact)}</p>)}
            {tables?.[i] && <PieceTable pieces={tables[i]} species={species} write={write} />}
          </li>
        ))}
      </ol>
      )}
    </div>
  );
}
