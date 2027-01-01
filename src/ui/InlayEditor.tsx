import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { OUTLINE_LEAST, OUTLINE_MOST, OUTLINE_WIDTH, boardFrame, grooveFrame, inlayWoods, offBoard, outlinesBox, placedShapes, snappedMove, withAnchor, withArt, withArtReplaced, withArtSet, withoutArt, withoutShapes, withOutlineHeld, withWood, type Placed } from '../model/inlay';
import { grooveBroken } from '../model/groove';
import { grooveTrack } from '../model/pilot';
import { speciesById } from '../model/species';
import { turnAdvice } from '../model/shaper';
import { fieldLength, fieldMark } from '../model/units';
import type { Anchor, GroovePath, Inlay, Species, Stage } from '../model/types';
import { drawingFromFile } from './inlayFile';
import { Len, WoodPicker } from './inputs';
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
  /** Which of the board's two sizes were typed in as measured: the plan marks each of those "as built". */
  measured?: { length: boolean; width: boolean };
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
 * picked: delete it, or give it a wood with the same picker of woods as beside the plan; the Delete key deletes what is picked too. Nothing is
 * drawn here: the outlines come from SVG files, which are added, replaced by a newer file and
 * removed from the list beside the plan or from the menu of a right click. Round the plan are the
 * sizes of what it shows: the board's length and width, marked "as built" when they were typed in
 * as measured, the length and width inside its juice groove, and under it in words how wide the
 * groove is and how far in from the board's edges. A drawing can be anchored to what its distances
 * are measured from, the juice groove or the board's edges, with a tick under them: it then goes
 * with that when an edit moves it (`withAnchors`), and while it is anchored it is measured from what
 * it is anchored to. Closes on Escape, on its ✕, or on Done.
 */
export function InlayEditor({ inlay, board, species, bit, first, groove, measured, onChange, onClose }: Props) {
  const size: [number, number] = [board.size[0], board.size[2]];
  // The inside of a groove in the top is the boundary the eye sees: distances start out measured from it.
  const inside = grooveFrame(groove);
  const [fromGrooveSaid, setFromGroove] = useState(true);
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
  // An anchored drawing is measured from what it is anchored to: those are the distances it keeps.
  const fromGroove = chosen?.anchor ? chosen.anchor === 'groove' : fromGrooveSaid;
  const frame = inside && fromGroove ? inside : boardFrame(size);
  /** What the distances are measured from, in words for a title. */
  const edgeOf = (side: string) => (inside && fromGroove ? `the inside of the juice groove along ${side}` : `${side} of the board`);
  // What a tick in Anchor anchors the chosen drawing to: what it is measured from.
  const anchorTo: Anchor = inside && fromGroove ? 'groove' : 'edges';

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
  // The line round the picked outlines, as the design has it: its wood ('' for none) and its width, each said only when they all agree.
  const pickedLines = inlay.art.flatMap((a) => a.shapes.filter((s) => picked.has(`${a.id}/${s.id}`)).map((s) => s.outline));
  const lineWoods = [...new Set(pickedLines.map((o) => o?.wood ?? ''))];
  const lineWidths = [...new Set(pickedLines.flatMap((o) => (o ? [o.width] : [])))];
  /** Whether every picked outline that has a line has its openings lined too. */
  const lineInside = pickedLines.some((o) => o) && pickedLines.every((o) => !o || o.inside === true);
  /**
   * Set the line round the picked outlines, or with `null` take it away. A line makes the pocket bigger, so each drawing it changes is
   * moved to stay as far as it was from what it is measured from: what it is anchored to, or what the distances here are measured from.
   */
  const setLine = (outline: { wood: string; width: number; inside?: boolean } | null) => onChange(withOutlineHeld(inlay, picked, outline, size, bit,
    (a) => (inside && (a.anchor ? a.anchor === 'groove' : fromGrooveSaid) ? inside : boardFrame(size))));
  /** Give the picked outlines a line of a wood round them, as wide as the one they have or as a line starts, or with no wood take it away. */
  const linePicked = (wood: string) => setLine(wood ? { wood, width: lineWidths.length === 1 ? lineWidths[0] : OUTLINE_WIDTH, inside: lineInside } : null);
  const roles = [...new Set(shapes.flatMap((s) => (s.role ? [s.role] : [])))];
  const off = new Set(offBoard(shapes, size).map((s) => s.key));
  // The box round the chosen drawing's outlines as they will be cut: what is measured from the board's edges.
  const box = chosen ? outlinesBox(shapes, chosen.id) : null;
  /** Change where or how big the chosen drawing is. */
  const setChosen = (patch: Parameters<typeof withArtSet>[2]) => chosen && onChange(withArtSet(inlay, chosen.id, patch));
  const margin = Math.max(size[0], size[1]) * 0.06;
  const hair = size[0] / 700;
  /** A length as the plan writes it: the figure a field would show, with its mark. */
  const len = (v: number) => `${fieldLength(v, show.units)}${fieldMark(show.units)}`;
  // The sizes written round the plan, each on a line of its own outside the board: nearest the board the length and
  // width inside the juice groove, whichever face it is in, then the board's own, then the names of its edges and ends.
  const a = groove ? groove.width / 2 : 0;
  const within = groove && { x0: groove.x0 + a, y0: groove.z0 + a, x1: groove.x1 - a, y1: groove.z1 - a };
  const rows = within ? { inside: margin * 0.45, board: margin * 1.1, names: margin * 1.8 } : { inside: 0, board: margin * 0.45, names: margin * 1.15 };
  // The plan's type is sized from the longer side of the board, so on a long narrow board the words after a figure can be longer than the
  // line the figure is on, and would hide it: such a line carries its figure alone. A letter is taken to be half as wide as the type is tall.
  const type = margin * 0.36;
  /** What a line `long` carries: the figure and the words after it when they fit on it with room to spare, the figure alone when they do not. */
  const figure = (v: number, words: string, long: number) => (`${len(v)}${words}`.length * type * 0.5 < long * 0.8 ? `${len(v)}${words}` : len(v));
  const sizes = [
    { name: 'board length', along: true, from: 0, to: size[0], out: rows.board, text: figure(size[0], measured?.length ? ' as built' : '', size[0]) },
    { name: 'board width', along: false, from: 0, to: size[1], out: rows.board, text: figure(size[1], measured?.width ? ' as built' : '', size[1]) },
    ...(within ? [
      { name: 'groove length', along: true, from: within.x0, to: within.x1, out: rows.inside, text: figure(within.x1 - within.x0, ' inside the groove', within.x1 - within.x0) },
      { name: 'groove width', along: false, from: within.y0, to: within.y1, out: rows.inside, text: figure(within.y1 - within.y0, ' inside the groove', within.y1 - within.y0) },
    ] : []),
  ];
  // The room round the board for those lines, and under it for the line that says where the groove is.
  const pad = { top: rows.names + margin * 0.5, left: rows.names + margin * 0.5, right: margin, bottom: groove ? margin * 1.7 : margin };
  // From each edge of the board to the groove's outer edge: end A, end B, edge A and edge B. A groove is cut one distance in all round.
  const margins = groove ? [groove.x0 - a, size[0] - groove.x1 - a, groove.z0 - a, size[1] - groove.z1 - a] : [];
  // The juice groove in words: how wide it is, and how far its outer edge is in from the board's edges, when that is one distance all round.
  const grooveSays = groove && `Juice groove${groove.bottom ? ', in the bottom face' : ''}: ${len(groove.width)} wide`
    + (margins.every((v) => Math.abs(v - margins[0]) < 1e-6) ? `, its outer edge ${len(margins[0])} in from every edge of the board.` : '.');
  // Those words are under the middle of the board, and no wider than the room there: on a board much wider than it is long they are set smaller, to stay inside the plan.
  const saysType = grooveSays ? Math.min(type, (size[0] + 2 * pad.right) * 0.96 / (grooveSays.length * 0.5)) : type;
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
            ref={svg} className="inlay-plan" viewBox={`${-pad.left} ${-pad.top} ${size[0] + pad.left + pad.right} ${size[1] + pad.top + pad.bottom}`}
            onPointerDown={pressBoard} onPointerMove={move} onPointerUp={release} onPointerCancel={() => setDrag(null)}
            onContextMenu={(e) => {
              // A right click off every outline: the menu for the board, which adds a drawing.
              e.preventDefault();
              setMenu({ x: e.clientX, y: e.clientY, art: null });
            }}
          >
            <rect x={0} y={0} width={size[0]} height={size[1]} fill="#d9c8a6" />
            {top.map((f, i) => <polygon key={i} points={f.points} fill={speciesById(species, f.wood).color} stroke="rgba(40,30,20,0.25)" strokeWidth={hair / 2} />)}
            {groove && !grooveBroken(groove) && <rect className={`plan-groove${groove.bottom ? ' under' : ''}`} x={groove.x0} y={groove.z0} width={groove.x1 - groove.x0} height={groove.z1 - groove.z0} rx={groove.rc} strokeWidth={groove.width} strokeDasharray={groove.bottom ? `${hair * 6} ${hair * 5}` : undefined}><title>{groove.bottom ? 'The juice groove, in the bottom face' : 'The juice groove'}</title></rect>}
            {/* A groove with a gap over a space for a sheet pan is a line with ends, or several: each is drawn as wide as the bit, its ends round as the bit leaves them. */}
            {groove && grooveBroken(groove) && grooveTrack(groove).map((d, i) => <path key={`groove${i}`} className={`plan-groove open${groove.bottom ? ' under' : ''}`} d={d} strokeWidth={groove.width} strokeLinecap={groove.bottom ? undefined : 'round'} strokeDasharray={groove.bottom ? `${hair * 6} ${hair * 5}` : undefined}><title>{groove.bottom ? 'The juice groove, in the bottom face' : 'The juice groove'}</title></path>)}
            <g className="plan-names" fontSize={margin * 0.42} textAnchor="middle">
              <text x={size[0] / 2} y={margin * 0.15 - rows.names}>Edge A{inlay.turned ? ' · you stand here at the Origin' : ''}</text>
              <text x={size[0] / 2} y={size[1] + margin * 0.7}>Edge B{inlay.turned ? '' : ' · you stand here at the Origin'}</text>
              <text x={margin * 0.15 - rows.names} y={size[1] / 2} transform={`rotate(-90 ${margin * 0.15 - rows.names} ${size[1] / 2})`}>End A</text>
              <text x={size[0] + margin * 0.55} y={size[1] / 2} transform={`rotate(90 ${size[0] + margin * 0.55} ${size[1] / 2})`}>End B</text>
            </g>
            {/* The sizes of the board and of the inside of its groove, each a line outside the board between two marks, its figure in the middle. */}
            <g className="plan-sizes" fontSize={type} strokeWidth={hair} textAnchor="middle">
              {sizes.map((d) => {
                const mid = (d.from + d.to) / 2, tick = margin * 0.15;
                return d.along ? (
                  <g key={d.name} data-size={d.name}>
                    <path d={`M${d.from} ${-d.out}H${d.to}M${d.from} ${tick - d.out}V${-d.out - tick}M${d.to} ${tick - d.out}V${-d.out - tick}`} />
                    <text x={mid} y={-d.out}>{d.text}</text>
                  </g>
                ) : (
                  <g key={d.name} data-size={d.name}>
                    <path d={`M${-d.out} ${d.from}V${d.to}M${tick - d.out} ${d.from}H${-d.out - tick}M${tick - d.out} ${d.to}H${-d.out - tick}`} />
                    <text x={-d.out} y={mid} transform={`rotate(-90 ${-d.out} ${mid})`}>{d.text}</text>
                  </g>
                );
              })}
              {grooveSays && <text className="plan-groove-says" fontSize={saysType} x={size[0] / 2} y={size[1] + margin * 1.3}>{grooveSays}</text>}
            </g>
            {inlay.art.map((a) => (
              <g key={a.id} transform={moving?.art === a.id ? `translate(${moving.by.x} ${moving.by.y})` : undefined}>
                {shapes.filter((s) => s.art === a.id).map((s) => (
                  <path
                    key={s.key} d={s.d} data-key={s.key} className={`plan-shape${picked.has(s.key) ? ' picked' : ''}${off.has(s.key) ? ' off' : ''}`}
                    fill={speciesById(species, s.wood).color} strokeWidth={picked.has(s.key) ? hair * 2.5 : hair}
                    onPointerDown={(e) => pressShape(e, s)} onContextMenu={(e) => openMenu(e, s)}
                  >
                    <title>{`${speciesById(species, s.wood).name}${s.outline ? `, with a line of ${speciesById(species, s.outline.wood).name} round it` : ''}${s.role ? ` · ${s.role}` : ''}`}</title>
                  </path>
                ))}
                {/* The line of another wood round an outline, drawn over it as the band it is cut as. It takes no click: the outline under it is what is picked. */}
                {shapes.filter((s) => s.art === a.id && s.outline).map((s) => (
                  <path key={`${s.key}~outline`} className="plan-band" d={s.outline!.rim} fill={speciesById(species, s.outline!.wood).color} strokeWidth={hair / 2} />
                ))}
                {/* And what lines or fills each opening of it, when the openings are lined too. */}
                {shapes.filter((s) => s.art === a.id && s.outline).flatMap((s) => s.outline!.inner.map((p, i) => (
                  <path key={`${s.key}~outline-${i + 1}`} className="plan-band inner" d={p.d} fill={speciesById(species, s.outline!.wood).color} strokeWidth={hair / 2} />
                )))}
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
                      <select aria-label="Distances are measured from" value={fromGroove ? 'groove' : 'edges'} onChange={(e) => {
                        setFromGroove(e.target.value === 'groove');
                        // An anchored drawing is then anchored to what was chosen.
                        if (chosen.anchor) onChange(withAnchor(inlay, chosen.id, e.target.value === 'groove' ? 'groove' : 'edges'));
                      }}>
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
                  <label className="check anchor" title={`Anchored, the drawing keeps its distance from the nearer end and the nearer edge of ${(chosen.anchor ?? anchorTo) === 'groove' ? 'the juice groove when the groove moves: a wider bit, or another margin' : 'the board when the board\'s size changes: a board measured as built, or another recipe'}. A drawing in the middle stays in the middle. Not anchored, it stays where it is from the middle of the board.`}>
                    <input
                      type="checkbox" checked={!!chosen.anchor}
                      onChange={(e) => {
                        // Unticked, the drawing is still measured from what it was anchored to: nothing but the anchor changes.
                        if (!e.target.checked && chosen.anchor) setFromGroove(chosen.anchor === 'groove');
                        onChange(withAnchor(inlay, chosen.id, e.target.checked ? anchorTo : undefined));
                      }}
                    />
                    {(chosen.anchor ?? anchorTo) === 'groove' ? 'Anchor to the juice groove' : 'Anchor to the board\'s edges'}
                  </label>
                  {chosen.anchor && <p className="note anchored">{chosen.anchor === 'groove' && !inside
                    ? 'Anchored to the juice groove, and the top of the board has none now: the drawing stays where it is. When there is a groove again it goes back to its distance from it, unless it is moved first.'
                    : `It keeps its distance from the nearer end and the nearer edge of ${chosen.anchor === 'groove' ? 'the groove when the groove moves' : 'the board when the board\'s size changes'}. In the middle, it stays in the middle.`}</p>}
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
                      <WoodPicker name="Wood of the picked outlines" value={pickedWoods.length === 1 ? pickedWoods[0] : ''} several={pickedWoods.length !== 1} species={species} onChange={(id) => id && onChange(withWood(inlay, picked, id))} />
                    </label>
                  )}
                  {pickedShapes.length > 0 && <button onClick={removePicked} title="Take the picked outlines off the board (Del). A right click on an outline offers the same.">Delete</button>}
                </div>
                {pickedShapes.length > 0 && (
                  <div className="row picked-line">
                    <label className="field" title="A line of another wood round the outside of each picked piece. The piece stays the size it is drawn: the line is added outside it, so the pocket is that much bigger all round, and a band of this wood and the piece are cut to fill it. An opening in a piece, where the board shows through, is not lined."><span>Outline</span>
                      <WoodPicker name="Wood of the line round the picked outlines" value={lineWoods.length === 1 ? lineWoods[0] : ''} several={lineWoods.length !== 1} none="None" species={species} onChange={linePicked} />
                    </label>
                    {lineWidths.length > 0 && lineWoods.length === 1 && (
                      <Len
                        label="Its width" name="Width of the line round the picked outlines" value={lineWidths.length === 1 ? lineWidths[0] : null} min={OUTLINE_LEAST} max={OUTLINE_MOST}
                        title="How wide the line is on the board, added outside the piece. Where two parts of a piece are closer than the line and the bit can get between, two toes, the gap is all line."
                        onChange={(v) => setLine({ wood: lineWoods[0], width: v, inside: lineInside })}
                      />
                    )}
                  </div>
                )}
                {lineWidths.length === 1 && lineWoods.length === 1 && lineWoods[0] !== '' && (
                  <label className="check picked-inside" title="Line each opening in the picked pieces too: the eyes and the mouth of a frog. The band goes inside the opening, so the board's wood that shows through it is smaller by the line all round. An opening too narrow to have anything left is filled with the line's wood.">
                    <input type="checkbox" aria-label="Line the openings of the picked outlines too" checked={lineInside} onChange={(e) => setLine({ wood: lineWoods[0], width: lineWidths[0], inside: e.target.checked })} />
                    Interior outline: line the openings too
                  </label>
                )}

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
                    <button key={wood} className="pick-chip" onClick={() => pickWhere((sh) => sh.wood === wood || sh.outline?.wood === wood)} title={`Pick every outline cut in ${speciesById(species, wood).name}, or with a line of it round it`}>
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
            style={{ left: Math.max(4, Math.min(menu.x, window.innerWidth - 230)), top: Math.max(4, Math.min(menu.y, window.innerHeight - (menu.art ? 210 : 50))) }}
            onContextMenu={(e) => e.preventDefault()}
          >
            {menu.art && (
              <>
                <button role="menuitem" className="plan-menu-delete" onClick={removePicked}>
                  <span>{pickedShapes.length > 1 ? `Delete ${pickedShapes.length} outlines` : 'Delete'}</span><kbd>Del</kbd>
                </button>
                <h4>{pickedShapes.length > 1 ? 'Their wood' : 'Its wood'}</h4>
                <div className="plan-menu-woods">
                  <WoodPicker name="Wood of the picked outlines, from the menu" value={pickedWoods.length === 1 ? pickedWoods[0] : ''} several={pickedWoods.length !== 1} species={species} onChange={(id) => id && woodPicked(id)} />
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
