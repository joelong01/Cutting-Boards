import { useState } from 'react';
import { baseOf, movedTo, placesOf, toBase, toPattern, withBase, withStripeAdded, withStripeMoved, withStripeRemoved, withStripeWidth, wholePlaces, withStripsMoved, withSymmetry, withWood, type Picked } from '../model/base';
import { dimensionsOf, isLocked, layupOf, milledStrips, sizingOf, withAlong, withLayup } from '../model/design';
import { changeStrip } from '../model/link';
import { blockSide, boardWidth } from '../model/blocks';
import { batchOf, expandStrips, splitOf } from '../model/pipeline';
import { newId } from '../model/presets';
import { speciesById } from '../model/species';
import type { Design, Layup, Species } from '../model/types';
import { Int, Len, SpeciesSelect } from './inputs';
import { useShow } from './show';

interface Props {
  design: Design;
  /** The card's number: 1, or the operations it covers when the wood on hand is resawn and planed before the strips are ripped. */
  number?: string;
  species: Species[];
  onChange: (d: Design) => void;
  /** Tell the user about a change they did not make directly. */
  onNotice: (text: string) => void;
  /** Whether the 3D view is showing this step's result, the first glue-up. */
  selected: boolean;
  /** Show the first glue-up in the 3D view. */
  onSelect: () => void;
  /** What is wrong with the strips as they stand, if anything: a strip thinner than the minimum, say. */
  warning?: string;
}

/**
 * Step 1 of the recipe, milling the strips for the first glue-up: stock size, the strip pattern,
 * custom woods, and a preview of the panel's width. A click anywhere in the card shows its step
 * in the 3D view: on its heading, a label, or a field, which takes the focus as well.
 *
 * A 3D board has a different card here, since its strips are ripped to a diamond section and are
 * all one size: the thickness of the boards they are ripped from, which sets the size of the
 * blocks, how long they are, and the three woods.
 *
 * A board that starts as one wood (`Layup.base`) lists its base wood, how wide its places are,
 * and then every place across the board, where one can be given another wood or split into
 * stripes; it has no pattern and no repeat.
 */
export function LayupEditor({ design, number = '1', species, onChange, onNotice, selected, onSelect, warning }: Props) {
  const layup = layupOf(design);
  const { len: inches, text } = useShow();
  /** Change some of the first step's settings, leaving the rest of the design alone. */
  const set = (patch: Partial<Layup>) => onChange(withLayup(design, patch));
  // While the board size is held, the repeat count and stock length are worked out, not typed.
  const held = design.autoFit !== false;
  // The preview and the sizes in the note are the strips as milled, which a fit may have narrowed.
  const sizing = sizingOf(design);
  // A chess board is as many squares wide as it is long: its repeat follows from that and is not typed.
  const chess = !!design.counts && !layup.blocks;
  // Several boards from this glue-up, or slices to spare: the panel is longer than one board's stock.
  const batch = batchOf(design);
  // Or several boards from one long glue-up that is cross cut into boards.
  const split = splitOf(design);
  const milled = milledStrips(layup, sizing.grid);
  // A board that starts as one wood, with its places, or null for a pattern that repeats.
  const base = baseOf(layup);
  const places = base ? placesOf(base) : [];
  const strips = expandStrips({ ...layup, strips: milled });
  /** What the fit changed from the sizes asked for, in words, or nothing when it changed nothing. */
  const fitNote = [
    Math.abs(sizing.scale - 1) > 1e-6
      ? `To finish at the target size, mill ${layup.strips.map((s, i) => (isLocked(s) ? '' : `${speciesById(species, s.species).name} ${inches(milled[i].width)} wide`)).filter((t, i, all) => t && all.indexOf(t) === i).join(', ')}.`
      : '',
    sizing.alongOn === 'thickness' && Math.abs(sizing.along) > 1e-6 ? `Mill the strips ${inches(withAlong(layup.thickness, sizing))} thick.` : '',
    sizing.alongOn === 'crosscut' && Math.abs(sizing.along) > 1e-6 ? `Cross cut the slices ${inches(withAlong(sizing.cut, sizing))} wide.` : '',
  ].filter(Boolean).join(' ');
  const width = strips.reduce((w, s) => w + s.width, 0);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#a06a3c');
  // A base wood with stripes: the rows picked to be moved together, the row last picked (a
  // Shift-click picks from it to the row clicked), what is being dragged, and where it would drop.
  // Rows are remembered by their strip's id, so a pick stays with its strip when the rows around
  // it change, and is forgotten when the strip is gone: after an undo, or with another design open.
  const [picked, setPicked] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [dragging, setDragging] = useState<Picked[] | null>(null);
  const [drop, setDrop] = useState<Picked | null>(null);

  /**
   * Change one strip's wood or width through the model, which also updates matching inserted
   * accent strips, and tell the user when it did.
   */
  const editStrip = (stripId: string, patch: { species?: string; width?: number }) => {
    const { design: next, followed } = changeStrip(design, stripId, patch);
    onChange(next);
    if (followed.species || followed.width) {
      const what = [followed.species && 'wood', followed.width && 'thickness'].filter(Boolean).join(' and ');
      onNotice(`The inserted accent strips matched this strip, so their ${what} changed too. Undo with Ctrl+Z.`);
    }
  };

  /** Swap strip i with its neighbour d places away, if there is one. */
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= layup.strips.length) return;
    const next = [...layup.strips];
    [next[i], next[j]] = [next[j], next[i]];
    set({ strips: next });
  };

  /** Whether two rows of the base are the same row. */
  const same = (a: Picked, b: Picked) => a.at === b.at && a.j === b.j;
  // The rows that can be picked and dragged, in order down the card: not the far half of a symmetrical board, which only follows the near half.
  const movable = places.filter((p) => !p.mirrored).flatMap((p) => p.strips.map((s, j) => ({ at: p.at, j, id: s.id })));
  // The rows picked that are still on the card, as rows.
  const chosen: Picked[] = movable.filter((r) => picked.includes(r.id));
  /** Pick a row with a click on its handle: alone, added or taken away with Ctrl, or with every row from the last one picked with Shift. */
  const pick = (id: string, e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
    const from = movable.findIndex((r) => r.id === anchor), to = movable.findIndex((r) => r.id === id);
    const now = movable.filter((r) => picked.includes(r.id)).map((r) => r.id);
    if (e.shiftKey && from >= 0) setPicked(movable.slice(Math.min(from, to), Math.max(from, to) + 1).map((r) => r.id));
    else if (e.ctrlKey || e.metaKey) setPicked(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
    else setPicked(now.length === 1 && now[0] === id ? [] : [id]);
    if (!e.shiftKey) setAnchor(id);
  };
  /** Drop what is being dragged where the pointer is, and let go of it and of what was picked. */
  const dropIt = () => {
    if (dragging && drop) onChange(withStripsMoved(design, dragging, drop));
    setDragging(null);
    setDrop(null);
    setPicked([]);
  };

  if (layup.blocks) {
    return (
      <section className={`step first${selected ? ' selected' : ''}`} onClick={onSelect}>
        <header title={layup.blocks.flat ? 'Show the strips, ripped and ready to glue' : 'Show the three boards, milled'}><em>{number}</em><strong>{layup.blocks.flat ? 'Rip the strips' : 'Mill the boards'}</strong></header>
        <div className="row">
          {layup.blocks.flat ? (
            <Len
              label="Strip width"
              value={layup.strips[0]?.width ?? 1}
              min={0.5}
              title="How wide the two face woods are ripped, which sets the size of the diamonds. The top wood's width follows from it."
              onChange={(width) => set({ strips: layup.strips.map((s, i) => (i % 2 ? s : { ...s, width })) })}
            />
          ) : (
            <Len
              label="Board thickness"
              value={layup.thickness}
              min={0.5}
              title="How thick the three boards are milled. Thicker boards make bigger blocks."
              onChange={(thickness) => set({ thickness })}
            />
          )}
          {layup.blocks.flat && (
            <Len
              label="Thickness"
              value={layup.thickness}
              min={0.25}
              disabled={held}
              title={held ? 'Set from the target thickness and what making it flat takes off. Untick "Keep the board at this size" to enter it yourself.' : undefined}
              onChange={(thickness) => set({ thickness })}
            />
          )}
          <Len
            label={layup.blocks.flat ? 'Strip length' : 'Board length'}
            value={layup.length}
            min={1}
            disabled={held}
            title={held ? 'Set from the target board size. Untick "Keep the board at this size" to enter it yourself.' : undefined}
            onChange={(length) => set({ length })}
          />
        </div>
        <div className="strips">
          {layup.strips.slice(0, 3).map((s, i) => (
            <div className="strip-row" key={s.id}>
              {layup.blocks?.flat ? (
                // The top wood is two of the four strips in the pattern: both change together.
                <SpeciesSelect value={s.species} species={species} onChange={(id) => set({ strips: layup.strips.map((x, n) => (x.id === s.id || (i === 1 && n === 3) ? { ...x, species: id } : x)) })} />
              ) : (
                <SpeciesSelect value={s.species} species={species} onChange={(id) => editStrip(s.id, { species: id })} />
              )}
              <small>{(layup.blocks?.flat ? ['left face', 'top', 'right face'] : ['first face', 'second face', 'third face'])[i]} of every block</small>
            </div>
          ))}
        </div>
        {layup.blocks.flat && (
          <div className="row">
            <Int label={held ? 'Repeats of the pattern (from target)' : 'Repeats of the pattern'} value={layup.repeat} min={1} max={40} disabled={held} onChange={(repeat) => set({ repeat })} />
          </div>
        )}
        <p className="note">
          {layup.blocks.flat
            ? `Flat strips, ripped square, in the order left, top, right, top: the two faces ${inches(layup.strips[0]?.width ?? 1)} wide and the top ${inches(layup.strips[1]?.width ?? 0.5)}, all ${inches(layup.thickness)} thick and ${inches(layup.length)} long. ${layup.repeat} repeats of the four: ${4 * layup.repeat} strips.`
            : `Three boards, one of each wood: ${inches(layup.thickness)} thick, ${inches(boardWidth(blockSide(layup.thickness), layup.repeat, dimensionsOf(design).kerf))} wide and ${inches(layup.length)} long.`}
        </p>
        {warning && <p className="warning">{text(warning)}</p>}
      </section>
    );
  }

  return (
    <section className={`step first${selected ? ' selected' : ''}`} onClick={onSelect}>
      <header title="Show the strips, ripped and ready to glue"><em>{number}</em><strong>Rip the strips</strong></header>
      <div className="row">
        <Len
          label="Stock length"
          value={layup.length}
          min={1}
          disabled={held}
          title={held ? 'Set from the target board size. Untick "Keep the board at this size" to enter it yourself.' : undefined}
          onChange={(length) => set({ length })}
        />
        <Len label="Thickness" value={layup.thickness} min={0.125} onChange={(thickness) => set({ thickness })} />
      </div>
      {/* A chess board is squares: it keeps its counts, and cannot be a base. */}
      {!chess && (
        <div className="row">
          <label className="field" title="Strips as listed is the strips below, in order, taken once or as many times as Repeat says. A base wood with stripes starts as a board of one wood, in strips all the same width; any of them can then be given another wood, or have stripes let into it. Either way a width typed for a strip changes that strip and no other.">
            <span>Layout</span>
            <select aria-label="Layout" value={base ? 'base' : 'pattern'} onChange={(e) => onChange(e.target.value === 'base' ? toBase(design) : toPattern(design, milled))}>
              <option value="pattern">Strips as listed</option>
              <option value="base">A base wood with stripes</option>
            </select>
          </label>
        </div>
      )}
      {base && (
        <div className="row base-wood">
          <label className="field"><span>Base wood</span>
            <SpeciesSelect name="Base wood" value={base.species} species={species} onChange={(id) => onChange(withBase(design, { species: id }))} />
          </label>
          <Len
            label="Strip width"
            value={base.width}
            min={0.25}
            title="How wide each strip of the base wood is. A place given another wood, or stripes, keeps the widths typed for it."
            onChange={(width) => onChange(withBase(design, { width }))}
          />
          <Int
            label={held ? 'Strips (from target)' : 'Strips'} value={base.count} min={1} max={80} disabled={held}
            title={held ? 'How many strips wide the base is, set from the board\'s width. Untick "Keep the board at this size" to enter it yourself.' : 'How many strips wide the base is.'}
            onChange={(count) => onChange(withBase(design, { count }))}
          />
          <label className="check" title="What is done to a strip on one side of the board is done to the strip opposite it on the other side, in a mirror. Untick it to change one side only.">
            <input type="checkbox" checked={base.symmetric} onChange={(e) => onChange(withSymmetry(design, e.target.checked))} />
            Symmetrical
          </label>
        </div>
      )}
      <div className={`strips${base ? ' places' : ''}`}>
        {places.map((p) => p.strips.map((s, j) => (
          <div
            className={`strip-row${p.plain ? ' plain' : ''}${chosen.some((r) => same(r, { at: p.at, j })) ? ' picked' : ''}${drop && dragging && !p.mirrored && drop.at === p.at && drop.j === j ? ' drop-before' : ''}${drop && dragging && !p.mirrored && drop.at === p.at && drop.j === j + 1 && j === p.strips.length - 1 ? ' drop-after' : ''}`}
            key={`${p.at}:${s.id}`}
            // The top half of a row is a drop before it, the bottom half a drop after it. Whole places
            // being dragged go before a place or after it, never into it, so the line is drawn there:
            // before only from the top half of the place's first row.
            onDragOver={(e) => {
              if (!dragging || !base || p.mirrored) return;
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              const low = e.clientY > box.top + box.height / 2;
              const to = wholePlaces(base, dragging) ? { at: p.at, j: j === 0 && !low ? 0 : p.strips.length } : { at: p.at, j: low ? j + 1 : j };
              if (!drop || !same(drop, to)) setDrop(to);
            }}
            onDrop={(e) => { e.preventDefault(); dropIt(); }}
          >
            {p.mirrored ? <span className="grip none" /> : (
              <button
                className="grip"
                draggable
                aria-label={`Move place ${p.at + 1}, strip ${j + 1}`}
                aria-pressed={chosen.some((r) => same(r, { at: p.at, j }))}
                title="Drag to move this strip. Click to pick it; Ctrl-click picks several and Shift-click a run, and dragging one of them moves them all together. Every strip of a place picked moves the place; some of them move into the place they are dropped in."
                onClick={(e) => { e.stopPropagation(); pick(s.id, e); }}
                // Dragging a row that is picked takes all that are picked; dragging another takes that one alone.
                onDragStart={(e) => {
                  e.dataTransfer?.setData('text/plain', `${p.at + 1}`);
                  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
                  setDragging(chosen.some((r) => same(r, { at: p.at, j })) ? chosen : [{ at: p.at, j }]);
                }}
                onDragEnd={() => { setDragging(null); setDrop(null); }}
              >⠿</button>
            )}
            <small className="place-no" title={`Place ${p.at + 1} of ${places.length}, counted across the board`}>{j === 0 ? p.at + 1 : ''}</small>
            <SpeciesSelect name={`Place ${p.at + 1}, strip ${j + 1}: wood`} value={s.species} species={species} onChange={(id) => onChange(withWood(design, p.at, j, id))} />
            <Len
              name={`Place ${p.at + 1}, strip ${j + 1}: width`}
              value={s.width}
              min={0.03125}
              disabled={p.plain}
              title={p.plain
                ? 'A place of the base wood is as wide as the base strips: set Strip width above. Give it another wood, or add a stripe to it, to type a width of its own.'
                : held
                  ? 'How wide this stripe is. No other stripe changes. The board is held at its size, so the strips of the base wood are milled narrower or wider to make up the difference.'
                  : 'How wide this stripe is. No other stripe changes: the board is wider or narrower by the difference.'}
              onChange={(width) => onChange(withStripeWidth(design, p.at, j, width))}
            />
            <span className="icons">
              {p.strips.length > 1 && <button title="Move up" disabled={movedTo(p.strips, j, -1) === null} onClick={() => onChange(withStripeMoved(design, p.at, j, -1))}>↑</button>}
              {p.strips.length > 1 && <button title="Move down" disabled={movedTo(p.strips, j, 1) === null} onClick={() => onChange(withStripeMoved(design, p.at, j, 1))}>↓</button>}
              <button title="Add a stripe to this place, after this one. Its width comes out of the base wood in this place; where there is none, the place is that much wider." aria-label={`Add a stripe to place ${p.at + 1}`} onClick={() => onChange(withStripeAdded(design, p.at, j))}>＋</button>
              <button title={p.strips.length > 1 ? 'Remove this stripe. Its width goes back to the base wood in this place; where there is none, the place is that much narrower.' : 'Put this place back to the base wood'} disabled={p.plain} onClick={() => onChange(withStripeRemoved(design, p.at, j))}>✕</button>
            </span>
          </div>
        )))}
        {!base && layup.strips.map((s, i) => (
          <div className="strip-row" key={s.id}>
            <SpeciesSelect
              value={s.species}
              species={species}
              onChange={(id) => editStrip(s.id, { species: id })}
            />
            <Len
              value={s.width}
              min={Math.max(0.03125, dimensionsOf(design).minWidth)}
              title={dimensionsOf(design).minWidth > 0 ? `Fractions work: 1 1/2, 3/4, 0.125. Nothing thinner than ${inches(dimensionsOf(design).minWidth)}, the minimum under Dimensions.` : undefined}
              onChange={(width) => editStrip(s.id, { width })}
            />
            {s.spacer && <small className="spacer-tag" title="This strip only holds a place: a later cross cut saws it out, so none of it is in the finished board. Use any cheap wood.">spacer</small>}
            <span className="icons">
              <button
                className={s.spacer ? 'on' : ''}
                aria-pressed={!!s.spacer}
                aria-label="Spacer"
                title="Spacer: a strip that only holds a place, because a later cut saws it out. Any cheap wood will do, it is never milled thinner than the saw kerf under Dimensions (a wider one is sawn out in two passes), and it is left out of the board's name."
                onClick={() => set({ strips: layup.strips.map((x) => (x.id === s.id ? { ...x, spacer: x.spacer ? undefined : true } : x)) })}
              >S</button>
              <button title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button title="Move down" disabled={i === layup.strips.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button title="Duplicate" onClick={() => set({ strips: [...layup.strips.slice(0, i + 1), { ...s, id: newId() }, ...layup.strips.slice(i + 1)] })}>⧉</button>
              <button title="Remove" disabled={layup.strips.length === 1} onClick={() => set({ strips: layup.strips.filter((x) => x.id !== s.id) })}>✕</button>
            </span>
          </div>
        ))}
      </div>
      <div className="row">
        {!base && (
          <button onClick={() => set({ strips: [...layup.strips, { id: newId(), species: layup.strips.at(-1)?.species ?? 'maple', width: 1 }] })}>
            + Add strip
          </button>
        )}
        <button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : '+ Custom wood'}</button>
      </div>
      {adding && (
        <div className="row custom">
          <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          <button
            disabled={!name.trim()}
            onClick={() => {
              onChange({ ...design, customSpecies: [...design.customSpecies, { id: `custom-${newId()}`, name: name.trim(), color, custom: true }] });
              setName('');
              setAdding(false);
            }}
          >Add</button>
        </div>
      )}
      {design.customSpecies.length > 0 && (
        <div className="chips">
          {design.customSpecies.map((s) => (
            <span key={s.id} className="chip">
              <b style={{ background: s.color }} />{s.name}
              <button title="Remove this wood" onClick={() => onChange({ ...design, customSpecies: design.customSpecies.filter((x) => x.id !== s.id) })}>✕</button>
            </span>
          ))}
        </div>
      )}
      {!base && <div className="row">
        <Int
          label={held ? 'Repeat (from target)' : 'Repeat pattern'} value={layup.repeat} min={1} max={80} disabled={held || chess}
          title={chess
            ? 'A chess board is as many squares wide as it is long, so its strips repeat as often as that takes and this is not typed. For spare strips to pick from, use Extra strips under Dimensions.'
            : 'How many times the strips above, taken in order, are repeated across the panel: two woods repeated 4 times is 8 strips. It sets how wide the board is. For spare strips to pick from, use Extra strips under Dimensions.'}
          onChange={(repeat) => set({ repeat })}
        />
        <label className="check" title="Adds the first strip once more at the far edge so the panel is symmetric.">
          <input type="checkbox" checked={layup.closeWithFirst} onChange={(e) => set({ closeWithFirst: e.target.checked })} />
          End with first strip
        </label>
      </div>}
      <div className="strip-preview" title="The panel across its width">
        {strips.map((s, i) => (
          <i key={i} style={{ flex: s.width, background: speciesById(species, s.species).color }} />
        ))}
      </div>
      {/* The panel is the stock, not the board: where it is cross cut, say why it is longer than the board. */}
      <p className="note">
        {strips.length} strips make a panel {inches(width)} wide × {inches(batch ? batch.length : split ? split.length : layup.length)} long.
        {split && ` That is the Stock length, which is one board's, and a board and a saw kerf more for each of the other ${split.boards - 1}: ${split.boards} boards.`}
        {batch && ` That is the Stock length, which is one board's, and ${batch.extra} more slice${batch.extra === 1 ? '' : 's'}: ${batch.boards > 1 ? `${batch.boards} boards` : 'one board'}${batch.spare ? ` and ${batch.spare} extra` : ''}.`}
        {design.steps.some((s) => s.type === 'crosscut') && ' The length is the stock to cut the slices from: the saw kerf between slices and the trim at each end come out of it.'}
      </p>
      {fitNote && <p className="note fit-note">{fitNote}</p>}
      {warning && <p className="warning">{text(warning)}</p>}
    </section>
  );
}
