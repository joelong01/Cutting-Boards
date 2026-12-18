import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { artBox, inlayWoods, offBoard, placedShapes, withArtSet, withoutArt, withWood, type Placed } from '../model/inlay';
import { speciesById } from '../model/species';
import type { Inlay, Species, Stage } from '../model/types';
import { Len } from './inputs';

interface Props {
  inlay: Inlay;
  /** The board the inlay goes on: the glued panel as the recipe leaves it, before any finishing cut. */
  board: Stage;
  species: Species[];
  /** The size of the bit the outlines are cut with: they are drawn as it will cut them. */
  bit: number;
  /** The drawing to open on, when one has just been added: otherwise the first. */
  first?: string | null;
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
 * The editor of an inlay: the board seen from above, with every outline of its drawings on it. A
 * drawing is placed by dragging any of its outlines, and sized and turned as one thing from the
 * fields beside the plan. Outlines are picked by a click (with Shift or Ctrl, more than one), by
 * dragging a box round them, or all of one wood, one group or one size at once, and the wood
 * chosen is given to all that are picked. Nothing is drawn here: the outlines come from SVG files.
 * Closes on Escape, on its ✕, or on Done.
 */
export function InlayEditor({ inlay, board, species, bit, first, onChange, onClose }: Props) {
  const size: [number, number] = [board.size[0], board.size[2]];
  const svg = useRef<SVGSVGElement>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [art, setArt] = useState<string | null>(first ?? inlay.art[0]?.id ?? null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const shapes = useMemo(() => placedShapes(inlay, size, bit), [inlay, size[0], size[1], bit]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = inlay.art.find((a) => a.id === art) ?? inlay.art[0];

  useEffect(() => {
    /** Close on Escape. */
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
      // A press that barely moves is a click, not a move.
      setDrag({ ...drag, by, moved: drag.moved || Math.hypot(by.x, by.y) > size[0] / 300 });
    } else setDrag({ ...drag, to: p });
  };
  /** The button came up: the drawing stays where it was dragged to, or what the box covers is picked. */
  const release = () => {
    if (!drag) return;
    setDrag(null);
    if (drag.kind === 'move') {
      const a = inlay.art.find((x) => x.id === drag.art);
      // Kept to a sixty-fourth, so the place can be read and typed again.
      const fine = (v: number) => Math.round(v * 64) / 64;
      if (a && drag.moved) onChange(withArtSet(inlay, a.id, { x: fine(a.x + drag.by.x), y: fine(a.y + drag.by.y) }));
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

  /** Pick every outline a test passes, in place of what is picked. */
  const pickWhere = (test: (s: Placed) => boolean) => setPicked(new Set(shapes.filter(test).map((s) => s.key)));
  const pickedShapes = shapes.filter((s) => picked.has(s.key));
  const pickedWoods = [...new Set(pickedShapes.map((s) => s.wood))];
  const roles = [...new Set(shapes.flatMap((s) => (s.role ? [s.role] : [])))];
  const off = new Set(offBoard(shapes, size).map((s) => s.key));
  const box = chosen ? artBox(chosen, size) : null;
  /** Change where or how big the chosen drawing is. */
  const setChosen = (patch: Parameters<typeof withArtSet>[2]) => chosen && onChange(withArtSet(inlay, chosen.id, patch));
  const margin = Math.max(size[0], size[1]) * 0.06;
  const hair = size[0] / 700;
  const moving = drag?.kind === 'move' && drag.moved ? drag : null;

  // Drawn over the whole window, outside the card that opened it, so a click in it is not a click on the card.
  return createPortal(
    <div className="modal-back" onClick={(e) => e.stopPropagation()}>
      <div className="modal inlay-editor" role="dialog" aria-label="Place the inlay">
        <header>
          <h2>Place the inlay and set its woods</h2>
          <button onClick={onClose} title="Close (Esc)">✕</button>
        </header>
        <div className="inlay-body">
          <svg
            ref={svg} className="inlay-plan" viewBox={`${-margin} ${-margin} ${size[0] + 2 * margin} ${size[1] + 2 * margin}`}
            onPointerDown={pressBoard} onPointerMove={move} onPointerUp={release} onPointerCancel={() => setDrag(null)}
          >
            <rect x={0} y={0} width={size[0]} height={size[1]} fill="#d9c8a6" />
            {top.map((f, i) => <polygon key={i} points={f.points} fill={speciesById(species, f.wood).color} stroke="rgba(40,30,20,0.25)" strokeWidth={hair / 2} />)}
            <g className="plan-names" fontSize={margin * 0.42} textAnchor="middle">
              <text x={size[0] / 2} y={-margin * 0.3}>Edge A</text>
              <text x={size[0] / 2} y={size[1] + margin * 0.7}>Edge B</text>
              <text x={-margin * 0.45} y={size[1] / 2} transform={`rotate(-90 ${-margin * 0.45} ${size[1] / 2})`}>End A</text>
              <text x={size[0] + margin * 0.55} y={size[1] / 2} transform={`rotate(90 ${size[0] + margin * 0.55} ${size[1] / 2})`}>End B</text>
            </g>
            {inlay.art.map((a) => (
              <g key={a.id} transform={moving?.art === a.id ? `translate(${moving.by.x} ${moving.by.y})` : undefined}>
                {shapes.filter((s) => s.art === a.id).map((s) => (
                  <path
                    key={s.key} d={s.d} data-key={s.key} className={`plan-shape${picked.has(s.key) ? ' picked' : ''}${off.has(s.key) ? ' off' : ''}`}
                    fill={speciesById(species, s.wood).color} strokeWidth={picked.has(s.key) ? hair * 2.5 : hair}
                    onPointerDown={(e) => pressShape(e, s)}
                  >
                    <title>{`${speciesById(species, s.wood).name}${s.role ? ` · ${s.role}` : ''}`}</title>
                  </path>
                ))}
                {box && chosen?.id === a.id && <rect className="plan-art" x={box.x} y={box.y} width={box.width} height={box.height} strokeWidth={hair} strokeDasharray={`${hair * 5} ${hair * 4}`} />}
              </g>
            ))}
            {drag?.kind === 'box' && (
              <rect
                className="plan-box" x={Math.min(drag.from.x, drag.to.x)} y={Math.min(drag.from.y, drag.to.y)}
                width={Math.abs(drag.to.x - drag.from.x)} height={Math.abs(drag.to.y - drag.from.y)} strokeWidth={hair}
              />
            )}
          </svg>
          <div className="inlay-side">
            <h3>Drawing</h3>
            {inlay.art.length > 1 && (
              <label className="field"><span>Which</span>
                <select aria-label="Drawing" value={chosen?.id ?? ''} onChange={(e) => setArt(e.target.value)}>
                  {inlay.art.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
            )}
            {chosen && box ? (
              <>
                <p className="note">{chosen.name}: {chosen.shapes.length} {chosen.shapes.length === 1 ? 'outline' : 'outlines'}. Drag any of them to move it.</p>
                <div className="row">
                  <Len label="From end A" value={box.x} min={-999} onChange={(v) => setChosen({ x: chosen.x + v - box.x })} />
                  <Len label="From edge A" value={box.y} min={-999} onChange={(v) => setChosen({ y: chosen.y + v - box.y })} />
                </div>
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
                  <button onClick={() => setChosen({ x: 0, y: 0 })} title="Put the middle of the drawing on the middle of the board">Centre</button>
                  <button onClick={() => setChosen({ turn: (chosen.turn ?? 0) + 1 })} title="Turn the drawing a quarter turn">Turn ⟳</button>
                  <button onClick={() => setChosen({ scale: 1 })} disabled={chosen.scale === 1} title="Back to the size the file says">True size</button>
                  <button
                    onClick={() => {
                      setPicked(new Set());
                      onChange(withoutArt(inlay, chosen.id));
                    }}
                    title="Take this drawing off the board"
                  >Remove</button>
                </div>
              </>
            ) : <p className="note">No drawing yet. Add an SVG file from the inlay's card.</p>}

            <h3>Woods</h3>
            <p className="note">
              Click an outline to pick it; Shift or Ctrl click to pick more; drag a box on the board to pick all it touches.
            </p>
            <div className="row">
              <button onClick={() => pickWhere(() => true)} disabled={!shapes.length}>Pick all</button>
              <button onClick={() => setPicked(new Set())} disabled={!picked.size}>Pick none</button>
              <button
                disabled={pickedShapes.length === 0}
                title="Pick every outline the same size as one that is picked"
                onClick={() => pickWhere((s) => pickedShapes.some((p) => Math.abs(p.box.width - s.box.width) < 0.002 && Math.abs(p.box.height - s.box.height) < 0.002))}
              >Same size</button>
            </div>
            <div className="chips">
              {inlayWoods(inlay).map(({ wood, count }) => (
                <button key={wood} className="pick-chip" onClick={() => pickWhere((s) => s.wood === wood)} title={`Pick every ${speciesById(species, wood).name} outline`}>
                  <i style={{ background: speciesById(species, wood).color }} />{speciesById(species, wood).name} ({count})
                </button>
              ))}
              {roles.map((role) => (
                <button key={role} className="pick-chip" onClick={() => pickWhere((s) => s.role === role)} title={`Pick every outline the file calls "${role}"`}>
                  {role} ({shapes.filter((s) => s.role === role).length})
                </button>
              ))}
            </div>
            <div className="row picked-wood">
              <span className="count">{picked.size ? `${picked.size} picked` : 'None picked'}</span>
              {picked.size > 0 && (
                <label className="field"><span>Their wood</span>
                  <select aria-label="Wood of the picked outlines" value={pickedWoods.length === 1 ? pickedWoods[0] : ''} onChange={(e) => e.target.value && onChange(withWood(inlay, picked, e.target.value))}>
                    {pickedWoods.length !== 1 && <option value="">Several woods</option>}
                    {species.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
              )}
            </div>
            {off.size > 0 && <p className="warning">{off.size} {off.size === 1 ? 'outline is' : 'outlines are'} not wholly on the board.</p>}
          </div>
        </div>
        <footer>
          <button className="primary" onClick={onClose}>Done</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
