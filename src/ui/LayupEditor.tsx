import { useState } from 'react';
import { dimensionsOf, isLocked, layupOf, milledStrips, sizingOf, withAlong, withLayup } from '../model/design';
import { changeStrip } from '../model/link';
import { blockSide, boardWidth } from '../model/blocks';
import { batchOf, expandStrips } from '../model/pipeline';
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
  const milled = milledStrips(layup, sizing.grid);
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
      <div className="strips">
        {layup.strips.map((s, i) => (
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
        <button onClick={() => set({ strips: [...layup.strips, { id: newId(), species: layup.strips.at(-1)?.species ?? 'maple', width: 1 }] })}>
          + Add strip
        </button>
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
      <div className="row">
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
      </div>
      <div className="strip-preview" title="The panel across its width">
        {strips.map((s, i) => (
          <i key={i} style={{ flex: s.width, background: speciesById(species, s.species).color }} />
        ))}
      </div>
      {/* The panel is the stock, not the board: where it is cross cut, say why it is longer than the board. */}
      <p className="note">
        {strips.length} strips make a panel {inches(width)} wide × {inches(batch ? batch.length : layup.length)} long.
        {batch && ` That is the Stock length, which is one board's, and ${batch.extra} more slice${batch.extra === 1 ? '' : 's'}: ${batch.boards > 1 ? `${batch.boards} boards` : 'one board'}${batch.spare ? ` and ${batch.spare} extra` : ''}.`}
        {design.steps.some((s) => s.type === 'crosscut') && ' The length is the stock to cut the slices from: the saw kerf between slices and the trim at each end come out of it.'}
      </p>
      {fitNote && <p className="note fit-note">{fitNote}</p>}
      {warning && <p className="warning">{text(warning)}</p>}
    </section>
  );
}
