import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { boardFrame, grooveFrame, inlayWoods, offBoard, outlinesBox, placedShapes, snappedMove, withArt, withArtReplaced, withArtSet, withoutArt, withoutShapes, withWood, type Placed } from '../model/inlay';
import { speciesById } from '../model/species';
import { turnAdvice } from '../model/shaper';
import { fieldLength, fieldMark } from '../model/units';
import type { GroovePath, Inlay, Species, Stage } from '../model/types';
import { drawingFromFile } from './inlayFile';
import { Len } from './inputs';
import { useShow } from './show';

interface Props {
  inlay: Inlay;
  /** The board the inlay goes on: the glued panel before any finishing cut, at the size it was measured when that has been typed in. */
  board: Stage;
  species: Species[];
  /** The size of the bit the outlines are cut with: they are drawn as it will cut them. */
  bit: number;
  /** The drawing to open on, when one has just been added: otherwise the first. */
  first?: string | null;
  /** The board's juice groove, when it has one: it is drawn on the plan, and one in the top can be what a drawing is measured from. */
  groove?: GroovePath;
  onChange: (inlay: Inlay) => void;
  onClose: () => void;
}

/** A point on the top of the board, in inches. */
type Point = { x: number; y: number };

/** What a press on the plan has turned into: a drawing being moved, or a box being dragged out to pick what is in it. */
type Drag =
  | { kind: 'move'; art: string; from: Point; by: Point; moved: boolean }
  | { kind: 'box'; from: Point; to: Point; add: boolean };

/**
 * A button that asks for an SVG file: a label round a file field that is not shown, so that the
 * system's own box opens on a click, and a file can be handed to the field without one.
 */
function FileButton({ label, name, title, className, onFile }: { label: string; name: string; title?: string; className?: string; onFile: (file: File) => void }) {
  return (
    <label className={`file-button${className ? ` ${className}` : ''}`} title={title}>
      {label}
      <input
        type="file" accept=".svg,image/svg+xml" aria-label={name}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

/**
 * The editor of an inlay: the board seen from above, with every outline of its drawings on it. A
 * drawing is placed by dragging any of its outlines, or exactly by typing how far it is from any
 * edge of the board, and sized and turned as one thing from the fields beside the plan. Lines
 * from the drawing to the four edges show those distances, written as the fields write them, and
 * follow it while it is dragged. A drag lands on the design's rounding step, measured from the
 * edges the drawing is nearer (`snappedMove`). Outlines are picked by a click (with Shift or Ctrl, more than one), by
 * dragging a box round them, or all of one wood, one group or one size at once, and the wood
 * chosen is given to all that are picked. A right click on an outline opens a menu for what is
 * picked: delete it, or give it a wood; the Delete key deletes what is picked too. Nothing is
 * drawn here: the outlines come from SVG files, which are added, replaced by a newer file and
 * removed from the list beside the plan or from the menu of a right click. Closes on Escape, on
 * its ✕, or on Done.
 */
export function InlayEditor({ inlay, board, species, bit, first, groove, onChange, onClose }: Props) {
  const size: [number, number] = [board.size[0], board.size[2]];
  // The inside of a groove in the top is the boundary the eye sees: distances start out measured from it.
  const inside = grooveFrame(groove);
  const [fromGroove, setFromGroove] = useState(true);
  const frame = inside && fromGroove ? inside : boardFrame(size);
  /** What the distances are measured from, in words for a title. */
  const edgeOf = (side: string) => (inside && fromGroove ? `the inside of the juice groove along ${side}` : `${side} of the board`);
  const svg = useRef<SVGSVGElement>(null);
  const show = useShow();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [art, setArt] = useState<string | null>(first ?? inlay.art[0]?.id ?? null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** Where the menu of a right click is open, in the window, or null when it is shut. */
  const [menu, setMenu] = useState<{ x: number; y: number; art: string | null } | null>(null);
  /** What the last file read had to say: what came in and what was left out, or why it could not be read. */
  const [note, setNote] = useState<string | null>(null);
  const shapes = useMemo(() => placedShapes(inlay, size, bit), [inlay, size[0], size[1], bit]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = inlay.art.find((a) => a.id === art) ?? inlay.art[0];

  /** Take the picked outlines off the board, and shut the menu. */
  const removePicked = () => {
    setMenu(null);
    if (!pickedShapes.length) return;
    onChange(withoutShapes(inlay, picked));
    setPicked(new Set());
  };
  /** Give the picked outlines a wood, and shut the menu. */
  const woodPicked = (wood: string) => {
    setMenu(null);
    // Nothing picked that is still on the board, or all of it that wood already: no change, and no step for Undo to take back.
    if (!pickedShapes.length || pickedShapes.every((s) => s.wood === wood)) return;
    onChange(withWood(inlay, picked, wood));
  };

  useEffect(() => {
    /** Escape shuts the menu, or the editor when no menu is open; Delete deletes what is picked, unless a field is being typed in. */
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (menu) setMenu(null);
        else onClose();
      } else if (e.key === 'Delete' && pickedShapes.length && !(e.target instanceof Element && e.target.closest('input, select, textarea'))) {
        e.preventDefault();
        removePicked();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // The top of the board as it is glued up: the top face of each of its pieces.
  const top = useMemo(() => {
    const T = board.size[1];
    return (board.slices[0]?.pieces ?? []).flatMap((p) => p.faces
      .filter((f) => f.every((v) => Math.abs(v[1] - T) < 1e-6))
      .map((f) => ({ wood: p.species, points: f.map((v) => `${v[0]},${v[2]}`).join(' ') })));
  }, [board]);

  /** Where a pointer is on the top of the board. */
  const at = (e: { clientX: number; clientY: number }): Point => {
    const m = svg.current?.getScreenCTM()?.inverse();
    if (!m) return { x: 0, y: 0 };
    return { x: m.a * e.clientX + m.c * e.clientY + m.e, y: m.b * e.clientX + m.d * e.clientY + m.f };
  };

  /** Keep getting a pointer's moves while its button is down, wherever it goes. A pointer that cannot be held (one a test made up) is let go. */
  const hold = (e: ReactPointerEvent) => {
    try {
      svg.current?.setPointerCapture(e.pointerId);
    } catch { /* not a pointer the browser knows */ }
  };
  /** A press on an outline picks it, and starts moving its drawing. */
  const pressShape = (e: ReactPointerEvent, shape: Placed) => {
    e.stopPropagation();
    // Only the main button picks and drags: the other one opens the menu (`openMenu`).
    if (e.button !== 0) return;
    hold(e);
    setArt(shape.art);
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      const next = new Set(picked);
      if (next.has(shape.key)) next.delete(shape.key);
      else next.add(shape.key);
      setPicked(next);
    } else if (!picked.has(shape.key)) setPicked(new Set([shape.key]));
    setDrag({ kind: 'move', art: shape.art, from: at(e), by: { x: 0, y: 0 }, moved: false });
  };
  /** A press on the board, off every outline, starts a box to pick with. */
  const pressBoard = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    hold(e);
    const p = at(e);
    setDrag({ kind: 'box', from: p, to: p, add: e.shiftKey || e.ctrlKey || e.metaKey });
  };
  /** The pointer moved with a button down: the drawing follows it, or the box grows. */
  const move = (e: ReactPointerEvent) => {
    if (!drag) return;
    const p = at(e);
    if (drag.kind === 'move') {
      const by = { x: p.x - drag.from.x, y: p.y - drag.from.y };
      // A press that barely moves is a click, not a move: less than a few pixels, or than half the step a move lands
      // on, so that a click with a shaky hand does not bring a drawing typed into place onto the step.
      setDrag({ ...drag, by, moved: drag.moved || Math.hypot(by.x, by.y) > Math.max(size[0] / 300, step / 2) });
    } else setDrag({ ...drag, to: p });
  };
  // What a drag lands on: the design's rounding step, or a sixteenth of an inch, or a millimetre, when it rounds nothing.
  const step = show.units.step || (show.units.imperial ? 0.0625 : 1 / 25.4);
  /** How far a drawing dragged `by` is moved: onto the step, measured from the edges it is nearer. */
  const snap = (id: string, by: Point): Point => {
    const from = outlinesBox(shapes, id);
    return from ? snappedMove(from, by, size, step, frame) : by;
  };
  /** The button came up: the drawing stays where it was dragged to, or what the box covers is picked. */
  const release = () => {
    if (!drag) return;
    setDrag(null);
    if (drag.kind === 'move') {
      const a = inlay.art.find((x) => x.id === drag.art);
      const by = snap(drag.art, drag.by);
      if (a && drag.moved) onChange(withArtSet(inlay, a.id, { x: a.x + by.x, y: a.y + by.y }));
      return;
    }
    const x0 = Math.min(drag.from.x, drag.to.x), x1 = Math.max(drag.from.x, drag.to.x), y0 = Math.min(drag.from.y, drag.to.y), y1 = Math.max(drag.from.y, drag.to.y);
    // A press on the bare board that goes nowhere is a click on nothing: it picks nothing, even inside the box round an outline.
    if (Math.hypot(x1 - x0, y1 - y0) <= size[0] / 300) {
      if (!drag.add) setPicked(new Set());
      return;
    }
    const inBox = shapes.filter((s) => s.box.x < x1 && s.box.x + s.box.width > x0 && s.box.y < y1 && s.box.y + s.box.height > y0).map((s) => s.key);
    setPicked(new Set(drag.add ? [...picked, ...inBox] : inBox));
  };

  /** A right click on an outline opens the menu for what is picked: for that outline alone, unless it is one of those already picked. */
  const openMenu = (e: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number }, shape: Placed) => {
    e.preventDefault();
    e.stopPropagation();
    setDrag(null);
    setArt(shape.art);
    if (!picked.has(shape.key)) setPicked(new Set([shape.key]));
    setMenu({ x: e.clientX, y: e.clientY, art: shape.art });
  };
  /**
   * Read a drawing from an SVG file: a new one for the board, or in place of one that is on it
   * (`replace`, its id), which stays where it is. What the file had that cannot be inlaid is
   * said, and so is a file that cannot be read at all.
   */
  const takeFile = async (file: File, replace: string | null) => {
    setMenu(null);
    try {
      const read = await drawingFromFile(file, board, species, inlay);
      const old = replace ? inlay.art.find((a) => a.id === replace) : undefined;
      if (old) {
        onChange(withArtReplaced(inlay, old.id, read.art));
        setArt(old.id);
        setNote(read.note(`Replaced ${old.name} with`, false));
      } else {
        onChange(withArt(inlay, read.art));
        setArt(read.art.id);
        setNote(read.note('Added'));
      }
      setPicked(new Set());
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  };
  /** Take a drawing off the board. */
  const removeArt = (id: string) => {
    setMenu(null);
    setNote(null);
    setPicked(new Set());
    onChange(withoutArt(inlay, id));
  };

  /** Pick every outline a test passes, in place of what is picked. */
  const pickWhere = (test: (s: Placed) => boolean) => setPicked(new Set(shapes.filter(test).map((s) => s.key)));
  const pickedShapes = shapes.filter((s) => picked.has(s.key));
  const pickedWoods = [...new Set(pickedShapes.map((s) => s.wood))];
  const roles = [...new Set(shapes.flatMap((s) => (s.role ? [s.role] : [])))];
  const off = new Set(offBoard(shapes, size).map((s) => s.key));
  // The box round the chosen drawing's outlines as they will be cut: what is measured from the board's edges.
  const box = chosen ? outlinesBox(shapes, chosen.id) : null;
  /** Change where or how big the chosen drawing is. */
  const setChosen = (patch: Parameters<typeof withArtSet>[2]) => chosen && onChange(withArtSet(inlay, chosen.id, patch));
  const margin = Math.max(size[0], size[1]) * 0.06;
  const hair = size[0] / 700;
  // How many places the bit cannot follow an outline as drawn: each is ringed on the plan.
  const marked = shapes.reduce((sum, s) => sum + (s.marks?.length ?? 0), 0);
  // A drawing part way through a drag is drawn where it would land.
  const moving = drag?.kind === 'move' && drag.moved ? { art: drag.art, by: snap(drag.art, drag.by) } : null;
  // The chosen drawing's box where it is now, part way through a drag included, and the four lines from it to the board's edges.
  const live = box && { ...box, x: box.x + (moving && moving.art === chosen?.id ? moving.by.x : 0), y: box.y + (moving && moving.art === chosen?.id ? moving.by.y : 0) };
  const guides = live ? [
    { name: 'end A', x1: frame.x0, y1: live.y + live.height / 2, x2: live.x, y2: live.y + live.height / 2, far: live.x - frame.x0 },
    { name: 'end B', x1: live.x + live.width, y1: live.y + live.height / 2, x2: frame.x1, y2: live.y + live.height / 2, far: frame.x1 - live.x - live.width },
    { name: 'edge A', x1: live.x + live.width / 2, y1: frame.y0, x2: live.x + live.width / 2, y2: live.y, far: live.y - frame.y0 },
    { name: 'edge B', x1: live.x + live.width / 2, y1: live.y + live.height, x2: live.x + live.width / 2, y2: frame.y1, far: frame.y1 - live.y - live.height },
  ].filter((g) => g.far > 1e-6) : [];

  // Drawn over the whole window, outside the card that opened it, so a click in it is not a click on the card.
  return createPortal(
    // A click or a double click in this window is not one on the card it was opened from, which React would otherwise pass it up to.
    <div className="modal-back" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <div className="modal inlay-editor" role="dialog" aria-label="Place the inlay">
        <header>
          <h2>Place the inlay and set its woods</h2>
          <button onClick={onClose} title="Close (Esc)">✕</button>
        </header>
        <div className="inlay-body">
          <svg
            ref={svg} className="inlay-plan" viewBox={`${-margin} ${-margin} ${size[0] + 2 * margin} ${size[1] + 2 * margin}`}
            onPointerDown={pressBoard} onPointerMove={move} onPointerUp={release} onPointerCancel={() => setDrag(null)}
            onContextMenu={(e) => {
              // A right click off every outline: the menu for the board, which adds a drawing.
              e.preventDefault();
              setMenu({ x: e.clientX, y: e.clientY, art: null });
            }}
          >
            <rect x={0} y={0} width={size[0]} height={size[1]} fill="#d9c8a6" />
            {top.map((f, i) => <polygon key={i} points={f.points} fill={speciesById(species, f.wood).color} stroke="rgba(40,30,20,0.25)" strokeWidth={hair / 2} />)}
            {groove && <rect className={`plan-groove${groove.bottom ? ' under' : ''}`} x={groove.x0} y={groove.z0} width={groove.x1 - groove.x0} height={groove.z1 - groove.z0} rx={groove.rc} strokeWidth={groove.width} strokeDasharray={groove.bottom ? `${hair * 6} ${hair * 5}` : undefined}><title>{groove.bottom ? 'The juice groove, in the bottom face' : 'The juice groove'}</title></rect>}
            <g className="plan-names" fontSize={margin * 0.42} textAnchor="middle">
              <text x={size[0] / 2} y={-margin * 0.3}>Edge A{inlay.turned ? ' · you stand here at the Origin' : ''}</text>
              <text x={size[0] / 2} y={size[1] + margin * 0.7}>Edge B{inlay.turned ? '' : ' · you stand here at the Origin'}</text>
              <text x={-margin * 0.45} y={size[1] / 2} transform={`rotate(-90 ${-margin * 0.45} ${size[1] / 2})`}>End A</text>
              <text x={size[0] + margin * 0.55} y={size[1] / 2} transform={`rotate(90 ${size[0] + margin * 0.55} ${size[1] / 2})`}>End B</text>
            </g>
            {inlay.art.map((a) => (
              <g key={a.id} transform={moving?.art === a.id ? `translate(${moving.by.x} ${moving.by.y})` : undefined}>
                {shapes.filter((s) => s.art === a.id).map((s) => (
                  <path
                    key={s.key} d={s.d} data-key={s.key} className={`plan-shape${picked.has(s.key) ? ' picked' : ''}${off.has(s.key) ? ' off' : ''}`}
                    fill={speciesById(species, s.wood).color} strokeWidth={picked.has(s.key) ? hair * 2.5 : hair}
                    onPointerDown={(e) => pressShape(e, s)} onContextMenu={(e) => openMenu(e, s)}
                  >
                    <title>{`${speciesById(species, s.wood).name}${s.role ? ` · ${s.role}` : ''}`}</title>
                  </path>
                ))}
                {/* Each place the bit cannot follow an outline as drawn: where fitting changes it, or where its piece binds when it is cut as drawn. */}
                {shapes.filter((s) => s.art === a.id).flatMap((s) => (s.marks ?? []).map((k, i) => (
                  // A ring big enough to see and no bigger than a quarter of an inch, so that a long thin part taken away does not hide the drawing.
                  // It takes no click, so an outline under it can still be picked: what it means is said beside the plan, not in a tip that could never show.
                  <circle key={`${s.key}/${i}`} className={`plan-mark ${k.kind}`} cx={k.x} cy={k.y} r={Math.min(Math.max(hair * 5, k.by), 0.25)} strokeWidth={hair * 1.6} />
                )))}
                {box && chosen?.id === a.id && <rect className="plan-art" x={box.x} y={box.y} width={box.width} height={box.height} strokeWidth={hair} strokeDasharray={`${hair * 5} ${hair * 4}`} />}
              </g>
            ))}
            <g className="plan-guides" fontSize={margin * 0.36} strokeWidth={hair}>
              {guides.map((g) => (
                <g key={g.name} data-guide={g.name}>
                  <line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} strokeDasharray={`${hair * 3} ${hair * 3}`} />
                  <text x={(g.x1 + g.x2) / 2} y={(g.y1 + g.y2) / 2} dx={g.x1 === g.x2 ? margin * 0.12 : 0} dy={g.x1 === g.x2 ? 0 : -margin * 0.12} textAnchor={g.x1 === g.x2 ? 'start' : 'middle'}>{`${fieldLength(g.far, show.units)}${fieldMark(show.units)}`}</text>
                </g>
              ))}
            </g>
            {drag?.kind === 'box' && (
              <rect
                className="plan-box" x={Math.min(drag.from.x, drag.to.x)} y={Math.min(drag.from.y, drag.to.y)}
                width={Math.abs(drag.to.x - drag.from.x)} height={Math.abs(drag.to.y - drag.from.y)} strokeWidth={hair}
              />
            )}
          </svg>
          <div className="inlay-side">
            <section className="side-card drawings">
              <h3>Drawings</h3>
              {inlay.art.length === 0 && <p className="note">No drawing yet. Add an SVG file: every closed shape in it becomes an outline to inlay.</p>}
              {inlay.art.length > 0 && (
                <ul className="art-list">
                  {inlay.art.map((a) => (
                    <li key={a.id} className={`art-row${chosen?.id === a.id ? ' on' : ''}`}>
                      <button className="art-name" aria-pressed={chosen?.id === a.id} onClick={() => setArt(a.id)} title="Work on this drawing: its place and size are below">
                        <b>{a.name}</b>
                        <small>{a.shapes.length} {a.shapes.length === 1 ? 'outline' : 'outlines'}</small>
                      </button>
                      <FileButton
                        className="art-act" label="Replace…" name={`Replace ${a.name} with an SVG file`}
                        title="Read this drawing again from its file, or from another. It stays where it is, at its size, and the outlines it already had keep their woods."
                        onFile={(file) => void takeFile(file, a.id)}
                      />
                      <button className="art-act" aria-label={`Remove ${a.name}`} title="Take this drawing off the board" onClick={() => removeArt(a.id)}>✕</button>
                    </li>
                  ))}
                </ul>
              )}
              <FileButton
                className="add-svg" label="＋ Add SVG…" name="Add an SVG drawing to the board"
                title="Bring in a drawing from an SVG file: one made for this board, or any downloaded. Only its closed shapes can be inlaid."
                onFile={(file) => void takeFile(file, null)}
              />
              {note && <p className="note said">{note}</p>}
              {marked > 0 && (
                <p className="note marks-key">
                  {marked === 1 ? '1 place is' : `${marked} places are`} ringed on the plan, where the bit cannot follow an outline as it is drawn.{' '}
                  {inlay.round === false
                    ? 'Cut as drawn, a piece and its pocket do not match there, and the piece will bind.'
                    : <>Fitting to the bit changes the outline there: <i className="key-off" /> it takes a point or a thin part away, <i className="key-in" /> it fills a corner in.</>}
                </p>
              )}
            </section>

            {chosen && box && (
              <>
                <section className="side-card">
                  <h3>Position{inlay.art.length > 1 && <small>{chosen.name}</small>}</h3>
                  {inside && (
                    <label className="field measured-from" title="What the four distances, the lines on the plan and a drag are measured from: the inside edge of the juice groove, which is the boundary the eye sees, or the edges of the board."><span>Measured from</span>
                      <select aria-label="Distances are measured from" value={fromGroove ? 'groove' : 'edges'} onChange={(e) => setFromGroove(e.target.value === 'groove')}>
                        <option value="groove">The juice groove</option>
                        <option value="edges">The board's edges</option>
                      </select>
                    </label>
                  )}
                  <div className="place-cross">
                    <div className="at-left"><Len label="From end A" value={box.x - frame.x0} min={-999} title={`How far the drawing is from ${edgeOf('end A')}. Type a distance to put it exactly there.`} onChange={(v) => setChosen({ x: chosen.x + frame.x0 + v - box.x })} /></div>
                    <div className="at-right"><Len label="From end B" value={frame.x1 - box.x - box.width} min={-999} title={`How far the drawing is from ${edgeOf('end B')}. Type a distance to put it exactly there.`} onChange={(v) => setChosen({ x: chosen.x + (frame.x1 - v - box.width) - box.x })} /></div>
                    <div className="at-top"><Len label="From edge A" value={box.y - frame.y0} min={-999} title={`How far the drawing is from ${edgeOf('edge A')}. Type a distance to put it exactly there.`} onChange={(v) => setChosen({ y: chosen.y + frame.y0 + v - box.y })} /></div>
                    <div className="at-bottom"><Len label="From edge B" value={frame.y1 - box.y - box.height} min={-999} title={`How far the drawing is from ${edgeOf('edge B')}. Type a distance to put it exactly there.`} onChange={(v) => setChosen({ y: chosen.y + (frame.y1 - v - box.height) - box.y })} /></div>
                    <button className="at-middle" onClick={() => setChosen({ x: chosen.x + (frame.x0 + frame.x1) / 2 - (box.x + box.width / 2), y: chosen.y + (frame.y0 + frame.y1) / 2 - (box.y + box.height / 2) })} title={inside && fromGroove ? 'Put the middle of the drawing on the middle of what the juice groove encloses' : 'Put the middle of the drawing on the middle of the board'}>Centre</button>
                  </div>
                  <p className="note">{inside && fromGroove
                    ? 'Each distance is from the inside edge of the juice groove to the nearest outline of the drawing, as it will be cut: 0 touches the groove. Type one, or drag the drawing.'
                    : 'Type a distance from any edge of the board, or drag the drawing. The distances are to its outlines as they will be cut.'}</p>
                </section>
                <section className="side-card">
                  <h3>Size</h3>
                  <div className="row">
                    <Len label="Width" value={box.width} min={0.0625} title="How wide the whole drawing is on the board. Its height follows." onChange={(v) => setChosen({ scale: (chosen.scale * v) / box.width })} />
                    <Len label="Height" value={box.height} min={0.0625} title="How tall the whole drawing is on the board. Its width follows." onChange={(v) => setChosen({ scale: (chosen.scale * v) / box.height })} />
                    <label className="field" title="100 is the size the file says."><span>Size %</span>
                      <input
                        className="int" type="number" aria-label="Size, percent" min={1} step={1} value={Math.round(chosen.scale * 1000) / 10}
                        onChange={(e) => Number(e.target.value) > 0 && setChosen({ scale: Number(e.target.value) / 100 })}
                      />
                    </label>
                  </div>
                  <div className="row">
                    <button onClick={() => setChosen({ turn: (chosen.turn ?? 0) + 1 })} title="Turn the drawing a quarter turn">Turn ⟳</button>
                    <button onClick={() => setChosen({ scale: 1 })} disabled={chosen.scale === 1} title="Back to the size the file says">True size</button>
                  </div>
                </section>
              </>
            )}

            {shapes.length > 0 && (
              <section className="side-card at-origin">
                <h3>At the Origin</h3>
                <label className="field" title="How the board lies on the bench when its pockets are cut: which edge is away from you, at the top as you look at it. The design does not change and the inlay ends up where it is drawn here. The steps, the corner the grid is set from, the distances checked before placing and the pockets file all follow.">
                  <span>Edge at the top, away from you</span>
                  <select
                    aria-label="Edge at the top at the Origin" value={inlay.turned ? 'B' : 'A'}
                    onChange={(e) => { const { turned: _, ...rest } = inlay; onChange(e.target.value === 'B' ? { ...rest, turned: true } : rest); }}
                  >
                    <option value="A">Edge A: end A on your left</option>
                    <option value="B">Edge B: end B on your left</option>
                  </select>
                </label>
                <small className="hint turn-note">
                  {inlay.turned ? 'The board is turned end for end to be cut. You stand at edge A, and the grid is set from the corner where end B meets edge A.' : 'You stand at edge B, and the grid is set from the corner where end A meets edge B.'}
                  {turnAdvice(inlay, size) && ' The inlay is in the corner farthest from you: with the other edge at the top it would be in the nearest one.'}
                </small>
              </section>
            )}

            {shapes.length > 0 && (
              <section className="side-card">
                <h3>Outlines and woods</h3>
                <div className="row picked-wood">
                  <span className="count">{pickedShapes.length ? `${pickedShapes.length} picked` : 'None picked'}</span>
                  {pickedShapes.length > 0 && (
                    <label className="field"><span>Their wood</span>
                      <select aria-label="Wood of the picked outlines" value={pickedWoods.length === 1 ? pickedWoods[0] : ''} onChange={(e) => e.target.value && onChange(withWood(inlay, picked, e.target.value))}>
                        {pickedWoods.length !== 1 && <option value="">Several woods</option>}
                        {species.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}
                      </select>
                    </label>
                  )}
                  {pickedShapes.length > 0 && <button onClick={removePicked} title="Take the picked outlines off the board (Del). A right click on an outline offers the same.">Delete</button>}
                </div>
                <h4>Pick</h4>
                <div className="chips">
                  <button className="pick-chip plain" onClick={() => pickWhere(() => true)}>All</button>
                  <button className="pick-chip plain" onClick={() => setPicked(new Set())} disabled={!pickedShapes.length}>None</button>
                  <button
                    className="pick-chip plain" disabled={pickedShapes.length === 0}
                    title="Pick every outline the same size as one that is picked"
                    onClick={() => pickWhere((sh) => pickedShapes.some((p) => Math.abs(p.box.width - sh.box.width) < 0.002 && Math.abs(p.box.height - sh.box.height) < 0.002))}
                  >Same size</button>
                  {inlayWoods(inlay).map(({ wood, count }) => (
                    <button key={wood} className="pick-chip" onClick={() => pickWhere((sh) => sh.wood === wood)} title={`Pick every ${speciesById(species, wood).name} outline`}>
                      <i style={{ background: speciesById(species, wood).color }} />{speciesById(species, wood).name} ({count})
                    </button>
                  ))}
                  {roles.map((role) => (
                    <button key={role} className="pick-chip" onClick={() => pickWhere((sh) => sh.role === role)} title={`Pick every outline the file calls "${role}"`}>
                      {role} ({shapes.filter((sh) => sh.role === role).length})
                    </button>
                  ))}
                </div>
                <p className="note">Click an outline to pick it, Shift or Ctrl click for more, or drag a box on the board. Right-click an outline to delete it or give it a wood.</p>
                {off.size > 0 && <p className="warning">{off.size} {off.size === 1 ? 'outline is' : 'outlines are'} not wholly on the board.</p>}
              </section>
            )}
          </div>
        </div>
        <footer>
          <button className="primary" onClick={onClose}>Done</button>
        </footer>
      </div>
      {menu && (
        <>
          <div className="plan-menu-back" onPointerDown={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div
            className="plan-menu" role="menu" aria-label={menu.art ? `${pickedShapes.length} picked` : 'The board'}
            style={{ left: Math.max(4, Math.min(menu.x, window.innerWidth - 230)), top: Math.max(4, Math.min(menu.y, window.innerHeight - (menu.art ? 520 : 50))) }}
            onContextMenu={(e) => e.preventDefault()}
          >
            {menu.art && (
              <>
                <button role="menuitem" className="plan-menu-delete" onClick={removePicked}>
                  <span>{pickedShapes.length > 1 ? `Delete ${pickedShapes.length} outlines` : 'Delete'}</span><kbd>Del</kbd>
                </button>
                <h4>{pickedShapes.length > 1 ? 'Their wood' : 'Its wood'}</h4>
                <div className="plan-menu-woods">
                  {species.map((sp) => (
                    <button key={sp.id} role="menuitemradio" aria-checked={pickedWoods.length === 1 && pickedWoods[0] === sp.id} onClick={() => woodPicked(sp.id)}>
                      <i style={{ background: sp.color }} /><span>{sp.name}</span>{pickedWoods.length === 1 && pickedWoods[0] === sp.id && <b>✓</b>}
                    </button>
                  ))}
                </div>
                <h4>{inlay.art.find((a) => a.id === menu.art)?.name ?? 'This drawing'}</h4>
                <FileButton label="Replace with an SVG…" name="Replace this drawing with an SVG file, from the menu" title="Read this drawing again from its file, or from another. It stays where it is." onFile={(file) => void takeFile(file, menu.art)} />
                <button role="menuitem" className="plan-menu-remove" onClick={() => menu.art && removeArt(menu.art)}><span>Remove this drawing</span></button>
                <h4>The board</h4>
              </>
            )}
            <FileButton className="plan-menu-add" label="Add SVG…" name="Add an SVG drawing, from the menu" title="Bring in another drawing from an SVG file" onFile={(file) => void takeFile(file, null)} />
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
