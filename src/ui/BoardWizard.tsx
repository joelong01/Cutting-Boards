import { useEffect, useMemo, useRef, useState } from 'react';
import { Defaults } from '../model/defaults';
import { newId } from '../model/ids';
import { run } from '../model/pipeline';
import { BAND_WOODS, LEVELS, catalog, type BandChoice, type Offer } from '../model/presets';
import { BUILTIN_SPECIES } from '../model/species';
import { readSvg } from '../model/svg';
import { DEFAULT_ASK, STOCK_STRIPES, some, stockChoices, type StockAsk, type StockChoice, type StockResult } from '../model/stock';
import type { Design, Dimensions, RoughBoard, Species, Stage, Stock, StockUse } from '../model/types';
import { showText } from '../model/units';
import { Int, Len, SpeciesSelect } from './inputs';
import { useShow } from './show';

interface Props {
  /** Starting size, normally the current design's target. */
  initial: Design['target'];
  /** Open straight at the designs page; used by the smoke test. */
  startAtDesigns?: boolean;
  /** Open on the other way in, from the wood on hand; used by the smoke test. */
  startFromWood?: boolean;
  /** The wood the open board was started from, if it was: the wood page begins with it. */
  stock?: Stock;
  /** How the open board writes its sizes and how wide its saw cuts: a board started from wood keeps them, as one started from a size does. */
  dimensions?: Dimensions;
  /** Every wood the open board knows, its own among them; the built-in ones when not given. */
  species?: Species[];
  /** Render a stage to a PNG data URL, for the example thumbnails. */
  snapshot: (stage: Stage) => string;
  onCreate: (design: Design) => void;
  onClose: () => void;
}

const COMMON_SIZES: { label: string; size: Design['target'] }[] = [
  { label: 'Small bar board', size: { length: 12, width: 9, thickness: 0.75 } },
  { label: 'Everyday', size: { length: 16, width: 12, thickness: 1.25 } },
  { label: 'Large', size: { length: 18, width: 12, thickness: 1.5 } },
  { label: 'Butcher block', size: { length: 20, width: 16, thickness: 2 } },
];

/** One design the wizard offers on its last page, built and drawn. */
interface Example extends Offer {
  design: Design;
  final: Stage;
  image: string;
}

/** One design offered from the wood on hand, worked out and, when the wood can make it, drawn. */
interface Worked extends StockChoice {
  result: StockResult;
  image: string;
}

/** What each row of the wood on hand may be used for, as the list on its row says it. */
const USES: { use: StockUse; label: string }[] = [
  { use: 'auto', label: 'Auto' },
  { use: 'main', label: 'Main wood' },
  { use: 'accent', label: 'Accent' },
  { use: 'out', label: 'Leave out' },
];

/** A new row of wood on hand: an ordinary rough board of a wood not yet listed, if there is one. The first is thick stock, the kind a board's main wood is cut from; the rest are 1 inch. */
function newBoard(listed: RoughBoard[]): RoughBoard {
  const species = BUILTIN_SPECIES.find((s) => !listed.some((b) => b.species === s.id))?.id ?? 'maple';
  return { id: newId(), species, thickness: listed.length ? 1 : 1.75, width: listed.length ? 6 : 8, length: 48, count: 1 };
}

/** Whether two board sizes are the same, so the matching common-size button can be highlighted. */
const sameSize = (a: Design['target'], b: Design['target']) =>
  Math.abs(a.length - b.length) < 1e-6 && Math.abs(a.width - b.width) < 1e-6 && Math.abs(a.thickness - b.thickness) < 1e-6;

/**
 * Two-page dialog for starting a board. The first page asks for its size; the second offers every
 * design once, built to that size, drawn full face, named and described without a word about grain. The designs are a
 * list to pick from: a click picks one, and OK, Enter or a double click starts it. Picking one opens it for editing, where its woods, its sizes
 * and which grain is on top are changed like any other board's: end grain or edge grain is not a
 * kind of board here, only whether the recipe stands the slices up. The chess board is eight
 * squares each way, as wide as the board asked for; the double border board is a whole number of
 * blocks, the nearest to the size. The accent band board alone asks for something first: picked,
 * it shows its three woods and a drawing to inlay under the list, and its picture follows them.
 *
 * The first page has a second way in, "Start from the wood I have": a row for each rough board
 * on the rack, and the few things the wood cannot say (which grain, how thick, the biggest board
 * wanted, the thinnest strip to be asked for, the deepest cut the saw makes). The second page
 * then offers the boards that wood can make, each within the wood listed, saying how many it
 * makes, its size, and which rough board is resawn for it; a design the wood cannot make is
 * listed with the reason.
 */
export function BoardWizard({ initial, startAtDesigns, startFromWood, stock, dimensions, species = BUILTIN_SPECIES, snapshot, onCreate, onClose }: Props) {
  const [target, setTarget] = useState(initial);
  // Which way in: from a size, or from the wood on hand.
  const [from, setFrom] = useState<'size' | 'wood'>(startFromWood ? 'wood' : 'size');
  const [boards, setBoards] = useState<RoughBoard[]>(() => stock?.boards ?? [newBoard([])]);
  const [ask, setAsk] = useState<StockAsk>(() => ({ ...DEFAULT_ASK, thickness: initial.thickness, deepestCut: stock?.deepestCut ?? Defaults.DeepestCut }));
  const [worked, setWorked] = useState<Worked[]>([]);
  // The open board's dimensions and the woods there are to choose from are fixed while the wizard is up, so neither is among what the choices wait on.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const choices = useMemo(() => stockChoices(boards, { ...ask, dimensions }, species), [boards, ask]);
  /** Change one row of the wood on hand. */
  const setBoard = (id: string, patch: Partial<RoughBoard>) => setBoards((list) => list.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const [page, setPage] = useState<1 | 2>(startAtDesigns ? 2 : 1);
  const [examples, setExamples] = useState<Example[]>([]);
  // The design picked in the list, by key: one click picks it, and OK or a double click starts it.
  const [picked, setPicked] = useState<string | null>(null);
  const chosenBySize = examples.find((ex) => ex.key === picked && !ex.final.error);
  const chosenByWood = worked.find((w) => w.key === picked && w.result.design);
  /** The design that OK starts: the one picked, on whichever way in is showing. */
  const chosen = from === 'size' ? (chosenBySize && { label: chosenBySize.label, design: chosenBySize.design }) : (chosenByWood && { label: chosenByWood.label, design: chosenByWood.result.design! });

  const { len: inches, units } = useShow();
  /** A finished stage's size as length x width x thickness, longer side first. */
  const sizeText = (st: Stage) =>
    `${inches(Math.max(st.size[0], st.size[2]))} × ${inches(Math.min(st.size[0], st.size[2]))} × ${inches(st.size[1])}`;
  const candidates = useMemo(() => catalog(target), [target]);
  // The woods of an accent band board and the drawing inlaid in it: asked for when that design is picked.
  const [band, setBand] = useState<BandChoice>(BAND_WOODS);
  // What was read from the drawing's file, or why it could not be read.
  const [bandNote, setBandNote] = useState('');
  // The choices as they stand, for the examples to be drawn from when the page is opened again.
  const bandNow = useRef(band);
  bandNow.current = band;
  /** One design on offer, built and drawn. */
  const example = (candidate: Offer): Example => {
    const design = candidate.make();
    const stages = run(design);
    const final = stages[stages.length - 1];
    return { ...candidate, design, final, image: final.error ? '' : snapshot(final) };
  };
  /** The designs on offer with the accent band board made of what has been chosen for it. */
  const offered = (choice: BandChoice): Offer[] => catalog(target, choice);
  /** Change what the accent band board is made of, and draw its picture again. */
  const chooseBand = (next: BandChoice) => {
    setBand(next);
    const made = offered(next).find((o) => o.asks === 'band');
    if (made) setExamples((list) => list.map((ex) => (ex.key === made.key ? example(made) : ex)));
  };
  /** Read a drawing to inlay from an SVG file, and say what came in or why it could not be read. */
  const takeDrawing = async (file: File) => {
    try {
      const drawing = readSvg(await file.text());
      const n = drawing.shapes.length;
      chooseBand({ ...band, drawing: { name: file.name, drawing } });
      setBandNote(`${n} ${n === 1 ? 'outline' : 'outlines'} from ${file.name}.`);
    } catch (e) {
      setBandNote(`${file.name} could not be read: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // Sizing and drawing an example takes a moment, so add them one per tick: the page paints
  // first and each card appears as it is ready, instead of the dialog freezing until all are done.
  useEffect(() => {
    if (page !== 2 || from !== 'size') return;
    setExamples([]);
    setPicked(null);
    let timer = 0;
    /** Build example i, show it, and schedule the next one. */
    const all = offered(bandNow.current);
    const next = (i: number) => {
      if (i >= all.length) return;
      const one = example(all[i]);
      setExamples((list) => [...list, one]);
      timer = window.setTimeout(() => next(i + 1), 0);
    };
    timer = window.setTimeout(() => next(0), 30);
    return () => clearTimeout(timer);
    // snapshot is a new function each render; the examples depend only on the choices made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, candidates, from]);

  // The boards the wood on hand can make are worked out one per tick too: each takes a moment,
  // since the biggest size the wood allows has to be found, and the page should not freeze.
  useEffect(() => {
    if (page !== 2 || from !== 'wood') return;
    setWorked([]);
    setPicked(null);
    let timer = 0;
    /** Work choice i out, draw it if the wood can make it, show it, and schedule the next. */
    const next = (i: number) => {
      if (i >= choices.length) return;
      // A design that cannot be worked out at all is listed as one the wood cannot make, and the rest still follow.
      let result: StockResult;
      try {
        result = choices[i].make();
      } catch {
        result = { reason: 'This design could not be worked out from this wood.', copies: 0, resawn: [], leftover: '', unused: [] };
      }
      const one = { ...choices[i], result, image: result.final ? snapshot(result.final) : '' };
      setWorked((list) => [...list, one]);
      timer = window.setTimeout(() => next(i + 1), 0);
    };
    timer = window.setTimeout(() => next(0), 30);
    return () => clearTimeout(timer);
    // snapshot is a new function each render; the choices depend only on the wood and the answers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, choices, from]);

  useEffect(() => {
    /** Close the wizard on Escape, and start the picked design on Enter. */
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'Enter' && page === 2 && chosen) onCreate(chosen.design);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onCreate, page, chosen]);

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>New board</h2>
          <ol className="crumbs">
            <li className={page === 1 ? 'on' : ''} onClick={() => setPage(1)}>{from === 'size' ? '1. Size' : '1. Wood'}</li>
            <li className={page === 2 ? 'on' : ''} onClick={() => setPage(2)}>{from === 'size' ? '2. Design' : '2. Boards'}</li>
          </ol>
          <button onClick={onClose} title="Close (Esc)">✕</button>
        </header>

        {page === 1 && (
          <div className="wizard-start" role="radiogroup" aria-label="Start from">
            <button role="radio" aria-checked={from === 'size'} className={from === 'size' ? 'on' : ''} onClick={() => setFrom('size')}>
              <strong>Start from a size</strong><small>Say how big the board is to be; the cut list says what wood to get.</small>
            </button>
            <button role="radio" aria-checked={from === 'wood'} className={from === 'wood' ? 'on' : ''} onClick={() => setFrom('wood')}>
              <strong>Start from the wood I have</strong><small>List the rough boards on the rack; see what they can make.</small>
            </button>
          </div>
        )}

        {page === 1 && from === 'wood' && (
          <section className="wizard-wood">
            <p>What rough boards do you have? Sizes are as they come off the rack, before any milling.</p>
            <table>
              <thead><tr><th>Wood</th><th>Thickness</th><th>Width</th><th>Length</th><th>How many</th><th>Use as</th><th><span className="sr-only">Take off the list</span></th></tr></thead>
              <tbody>
                {boards.map((b, i) => (
                  <tr key={b.id}>
                    <td><SpeciesSelect name={`Wood of board ${i + 1}`} value={b.species} species={species} onChange={(id) => setBoard(b.id, { species: id })} /></td>
                    <td><Len name={`Thickness of board ${i + 1}`} value={b.thickness} min={0.25} onChange={(thickness) => setBoard(b.id, { thickness })} /></td>
                    <td><Len name={`Width of board ${i + 1}`} value={b.width} min={0.5} onChange={(width) => setBoard(b.id, { width })} /></td>
                    <td><Len name={`Length of board ${i + 1}`} value={b.length} min={4} onChange={(length) => setBoard(b.id, { length })} /></td>
                    <td><Int name={`How many of board ${i + 1}`} value={b.count} max={99} onChange={(count) => setBoard(b.id, { count })} /></td>
                    <td>
                      <select
                        value={b.use ?? 'auto'}
                        aria-label={`Use of board ${i + 1}`}
                        title="Auto gives the wood there is most of the biggest part in the pattern. Leave out keeps this board whole."
                        onChange={(e) => setBoard(b.id, { use: e.target.value as StockUse })}
                      >
                        {USES.map((u) => <option key={u.use} value={u.use}>{u.label}</option>)}
                      </select>
                    </td>
                    <td><button title="Take this board off the list" aria-label={`Take board ${i + 1} off the list`} disabled={boards.length < 2} onClick={() => setBoards((list) => list.filter((x) => x.id !== b.id))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="wizard-add" onClick={() => setBoards((list) => [...list, newBoard(list)])}>+ Add a board</button>
            <div className="row">
              <label className="field">
                <span>Grain on top</span>
                <select value={ask.grain} onChange={(e) => setAsk({ ...ask, grain: e.target.value as StockAsk['grain'] })}>
                  <option value="end">End grain</option>
                  <option value="edge">Edge grain</option>
                </select>
              </label>
              <Len label="Board thickness" value={ask.thickness} min={0.375} onChange={(thickness) => setAsk({ ...ask, thickness })} />
              <label className="field">
                <span>Largest board</span>
                <select
                  value={ask.largest ? `${ask.largest.length}x${ask.largest.width}` : ''}
                  onChange={(e) => {
                    const size = COMMON_SIZES.find((c) => `${c.size.length}x${c.size.width}` === e.target.value)?.size;
                    setAsk({ ...ask, largest: size ? { length: size.length, width: size.width } : null });
                  }}
                >
                  <option value="">As big as the wood allows</option>
                  {COMMON_SIZES.map((c) => <option key={c.label} value={`${c.size.length}x${c.size.width}`}>{c.label}: {inches(c.size.length)} × {inches(c.size.width)}</option>)}
                </select>
              </label>
            </div>
            <div className="row">
              <Len
                label="Min strip thickness" value={ask.minStrip} min={0.03125}
                title="The thinnest single piece of wood you are willing to make. A planer stops at about 1/4 inch; thinner strips are sanded down from there."
                onChange={(minStrip) => setAsk({ ...ask, minStrip })}
              />
              <Len
                label="Deepest cut of the saw" value={ask.deepestCut} min={0.5}
                title="How deep your saw cuts. Wood thicker than this is ripped in two passes, turning it over between them; wood more than twice as thick cannot be ripped."
                onChange={(deepestCut) => setAsk({ ...ask, deepestCut })}
              />
            </div>
            <footer>
              <button className="primary" onClick={() => setPage(2)}>Next: boards ▶</button>
            </footer>
          </section>
        )}

        {page === 2 && from === 'wood' && (
          <section>
            <p>
              These are the boards your wood can make, each as big as the wood allows{ask.largest ? ` up to ${inches(ask.largest.length)} × ${inches(ask.largest.width)}` : ''},{' '}
              {inches(ask.thickness)} thick with {ask.grain === 'end' ? 'end' : 'edge'} grain on top. None needs more wood than you listed. Pick one and press OK, or double-click it.
            </p>
            {worked.length < choices.length && <p className="note">Working out what the wood can make… {worked.length} of {choices.length}</p>}
            <div className="wizard-examples wizard-from-wood" role="listbox" aria-label="Boards from your wood">
              {worked.filter((w) => w.result.design).map((w) => (
                <button
                  key={w.key}
                  role="option"
                  aria-selected={picked === w.key}
                  className={picked === w.key ? 'on' : ''}
                  onClick={() => setPicked(w.key)}
                  onDoubleClick={() => onCreate(w.result.design!)}
                >
                  {w.image && <img src={w.image} alt="" />}
                  <strong>{w.label}</strong>
                  {/* A starter's own description names the woods it starts with, which are not these: the board's name says what it is here. */}
                  <span>{w.key === STOCK_STRIPES ? w.blurb : `${w.result.design!.name}.`}</span>
                  <small>Makes {some(w.result.copies, 'board')}, {sizeText(w.result.final!)}.</small>
                  {w.result.resawn.length + w.result.unused.length > 0 && <small>{[...w.result.resawn.map((r) => showText(r, units)), ...w.result.unused].join(' ')}</small>}
                </button>
              ))}
            </div>
            {worked.some((w) => !w.result.design) && (
              <div className="wizard-cannot">
                <h3>Not from this wood</h3>
                <ul>
                  {worked.filter((w) => !w.result.design).map((w) => <li key={w.key}><strong>{w.label}.</strong> {showText(w.result.reason ?? '', units)}</li>)}
                </ul>
              </div>
            )}
            <footer className="wizard-pick">
              <button onClick={() => setPage(1)}>◀ Wood</button>
              <span className="note">{chosen ? chosen.label : 'Click a board to pick it, or double-click to start it.'}</span>
              <button className="primary" disabled={!chosen} onClick={() => chosen && onCreate(chosen.design)}>OK</button>
            </footer>
          </section>
        )}

        {page === 1 && from === 'size' && (
          <section>
            <p>How big should the finished board be?</p>
            <div className="row">
              <Len label="Length" value={target.length} min={4} onChange={(length) => setTarget({ ...target, length })} />
              <Len label="Width" value={target.width} min={3} onChange={(width) => setTarget({ ...target, width })} />
              <Len label="Thickness" value={target.thickness} min={0.375} onChange={(thickness) => setTarget({ ...target, thickness })} />
            </div>
            <div className="wizard-sizes" role="radiogroup" aria-label="Common sizes">
              {COMMON_SIZES.map((c) => (
                <button
                  key={c.label}
                  role="radio"
                  aria-checked={sameSize(c.size, target)}
                  className={sameSize(c.size, target) ? 'on' : ''}
                  onClick={() => setTarget(c.size)}
                >
                  <strong>{c.label}</strong>
                  <small>{inches(c.size.length)} × {inches(c.size.width)} × {inches(c.size.thickness)}</small>
                </button>
              ))}
            </div>
            <footer>
              <button className="primary" onClick={() => setPage(2)}>Next: design ▶</button>
            </footer>
          </section>
        )}

        {page === 2 && from === 'size' && (
          <section>
            <p>
              Pick a design and press OK, or double-click one. They run from the easiest to make to the hardest, and each is drawn at{' '}
              {inches(target.length)} × {inches(target.width)} × {inches(target.thickness)}, or as close as its pattern allows.
              End grain or edge grain is chosen afterwards, on the board, along with its woods and sizes.
            </p>
            {examples.length < candidates.length && <p className="note">Drawing examples… {examples.length} of {candidates.length}</p>}
            {LEVELS.filter((l) => examples.some((ex) => ex.level === l.level)).map((l) => (
              <div key={l.level} className="wizard-level">
                <h3>{l.label}</h3>
                <div className="wizard-examples" role="listbox" aria-label={`${l.label} designs`}>
                  {examples.filter((ex) => ex.level === l.level).map((ex) => (
                    <button
                      key={ex.key}
                      role="option"
                      aria-selected={picked === ex.key}
                      className={picked === ex.key ? 'on' : ''}
                      disabled={!!ex.final.error}
                      onClick={() => setPicked(ex.key)}
                      onDoubleClick={() => onCreate(ex.design)}
                    >
                      {ex.image && <img src={ex.image} alt="" />}
                      <strong>{ex.label}</strong>
                      <span>{ex.blurb}</span>
                      <small>{ex.final.error ? ex.final.error : `Finishes at ${sizeText(ex.final)}`}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {chosenBySize?.asks === 'band' && (
              <div className="wizard-asks">
                <label className="field"><span>Main wood</span><SpeciesSelect name="Main wood" value={band.main} species={BUILTIN_SPECIES} onChange={(main) => chooseBand({ ...band, main })} /></label>
                <label className="field"><span>Big accent</span><SpeciesSelect name="Big accent" value={band.big} species={BUILTIN_SPECIES} onChange={(big) => chooseBand({ ...band, big })} /></label>
                <label className="field"><span>Small accent</span><SpeciesSelect name="Small accent" value={band.small} species={BUILTIN_SPECIES} onChange={(small) => chooseBand({ ...band, small })} /></label>
                <label className="field wizard-drawing" title="An SVG drawing to inlay in the big accent's wood, low in the corner away from the band. It can be moved, sized and given other woods once the board is open.">
                  <span>Drawing to inlay (SVG)</span>
                  <input
                    type="file" accept=".svg,image/svg+xml" aria-label="Drawing to inlay"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void takeDrawing(file);
                      e.target.value = '';
                    }}
                  />
                </label>
                {band.drawing && <button onClick={() => { chooseBand({ main: band.main, big: band.big, small: band.small }); setBandNote(''); }}>No drawing</button>}
                {bandNote && <p className="note">{bandNote}</p>}
              </div>
            )}
            <footer className="wizard-pick">
              <button onClick={() => setPage(1)}>◀ Size</button>
              <span className="note">{chosen ? chosen.label : 'Click a design to pick it, or double-click to start it.'}</span>
              <button className="primary" disabled={!chosen} onClick={() => chosen && onCreate(chosen.design)}>OK</button>
            </footer>
          </section>
        )}
      </div>
    </div>
  );
}
