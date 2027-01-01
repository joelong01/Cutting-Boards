import { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fieldLength, fieldMark, nudged, typedLength } from '../model/units';
import { UnitsContext } from './show';
import { woodLabel, woodsFound } from '../model/species';
import type { Selector, Species } from '../model/types';

interface LenProps {
  /** The size, or null for a field nothing has been typed into: it is shown empty, and an empty field is not a size of 0. */
  value: number | null;
  onChange: (v: number) => void;
  /** Called when the field is emptied, for a size that may be left unsaid. Without it an emptied field keeps the size it had. */
  onClear?: () => void;
  min?: number;
  /**
   * The most the size can be. A larger one is refused and the field marked, as text that is no
   * length is: it is never quietly made smaller, which would hide a number typed in the wrong unit.
   */
  max?: number;
  label?: string;
  /** What the field is, said to a screen reader, where it has no label of its own: a cell of a table, under its column's heading. */
  name?: string;
  title?: string;
  /** What an empty field shows in grey: what is used when nothing is typed. */
  placeholder?: string;
  disabled?: boolean;
  /**
   * Take up what is typed only on Enter, on leaving the field or on a click anywhere else, and
   * not after a pause in typing. For a size whose half-typed value would do something that the
   * finished one does not undo: `1` on the way to `1 1/2` in a board's thickness re-mills the wood.
   */
  onLeave?: boolean;
}

/** How long after the last keystroke a typed length is taken up, without waiting for Enter or a click elsewhere. */
const TYPING_PAUSE = 600;

/** The length fields on screen, each as what takes up its own typed text: see `takeUpTyping`. */
const fields = new Set<() => void>();

/**
 * Take up what has been typed in every length field and not yet taken, as leaving each field
 * would: for Save, which must save the design the screen shows. A figure typed in a field that
 * waits to be left is otherwise not in the design when Ctrl+S is pressed with the cursor still in
 * it. Text that is not a length is marked and left, as it is when the field is left.
 */
export function takeUpTyping() {
  for (const take of [...fields]) take();
}

/**
 * Length field, in the units of the `UnitsContext` it is under, which are the open design's unless
 * a part of the window provides others (the Origin's fields under Tools): fractions or decimals of
 * an inch, or millimetres. A number typed with the other unit's mark (`43mm` in an imperial design, `3/4"`
 * in a metric one) is converted to the design's units. Up/Down nudge by 1/16 inch or 1 mm; with
 * Shift, by 1/4 inch or 10 mm. What is typed takes effect on Enter, on leaving the field, or
 * after a short pause in typing: clicking or dragging the 3D view does not take the cursor out
 * of the field, so waiting to leave it could leave the board showing the old value. With
 * `onLeave` there is no pause: a press anywhere outside the field, the 3D view included, counts
 * as leaving it. A size under `min` or over `max` is not taken up, and the field is marked.
 * A field with no size yet (`value` null) is empty, and one that may be left unsaid (`onClear`)
 * goes back to having none when it is emptied: a 0 has to be typed to be a 0. Such a field, while
 * it is empty, is not nudged by Up or Down: empty means something there (`placeholder` says what),
 * and a slip of a key must not turn it into the smallest size the field takes.
 */
export function Len({ value, onChange, onClear, min = 0, max = Infinity, label, name, title, placeholder, disabled, onLeave }: LenProps) {
  const units = useContext(UnitsContext);
  // One word for how the field writes its number, so the effects below run when that changes
  // and not on every new units object.
  const mode = fieldMark(units) === 'mm' ? 'metric' : units.decimal ? 'decimal' : 'fraction';
  /** A size as the field writes it: nothing for no size. */
  const shown = (v: number | null, u: typeof units) => (v === null ? '' : fieldLength(v, u));
  const [text, setText] = useState(shown(value, units));
  const [bad, setBad] = useState(false);
  // The newest text, value, units and handler, for the pause timer, which must not act on old ones.
  const live = useRef({ text, value, units, onChange, onClear });
  live.current = { text, value, units, onChange, onClear };
  const shownIn = useRef(mode);
  // True from a keystroke until what was typed is taken up or the field is rewritten from its
  // value. Only typed text is ever taken up: when the value is changed from outside, the text is
  // a render behind it, and the pause timer or a blur landing in that moment would otherwise put
  // the old value back as if it had been typed.
  const typing = useRef(false);
  useEffect(() => {
    // Leave the text alone when it already says this value: the change came from this field's
    // own pause timer, and rewriting "0.75" as "3/4" would move the cursor mid-edit. A change of
    // units always rewrites it.
    const typed = typedLength(live.current.text, units);
    if (shownIn.current !== mode || typed === null || value === null || Math.abs(typed - value) > 1e-9) {
      setText(shown(value, units));
      typing.current = false;
    }
    shownIn.current = mode;
    setBad(false);
  }, [value, mode]);
  // After a pause in typing, take up what is there if it is a valid length that differs, and mark
  // the field if it is not a length at all. Typing again clears the mark. Text that is only the
  // held size as the field writes it is not typing: 1.59 mm shown for 1/16 inch must not become
  // the size.
  useEffect(() => {
    if (onLeave) return undefined;
    const timer = setTimeout(() => {
      const now = live.current;
      if (!typing.current || now.text === shown(now.value, now.units)) return;
      // Emptied, a field that may be left unsaid has no size again.
      if (!now.text.trim() && now.onClear) {
        now.onClear();
        return;
      }
      const v = typedLength(now.text, now.units);
      if (v !== null && v >= min && v <= max && (now.value === null || Math.abs(v - now.value) > 1e-9)) now.onChange(v);
      // Text that is not a length, or is one out of range, is marked, so it is plain why the board did not change.
      else if ((v === null || v < min || v > max) && now.text.trim()) setBad(true);
    }, TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [text, min, max, onLeave]);
  /** Read the typed text and pass it up, rewritten in the design's units; mark the field bad and keep the old value when it is not a valid length. */
  const commit = () => {
    if (!typing.current || text === shown(value, units)) return;
    if (!text.trim() && onClear) {
      setBad(false);
      typing.current = false;
      onClear();
      return;
    }
    const v = typedLength(text, units);
    if (v === null || v < min || v > max) {
      setBad(true);
      return;
    }
    setBad(false);
    typing.current = false;
    setText(fieldLength(v, units));
    if (value === null || Math.abs(v - value) > 1e-9) onChange(v);
  };
  // A press outside an `onLeave` field takes up what was typed. The 3D view takes no focus, so
  // a click on it would not otherwise count as leaving the field.
  const box = useRef<HTMLSpanElement>(null);
  const leave = useRef(commit);
  leave.current = commit;
  // While it is on screen the field can be asked for what was typed in it (`takeUpTyping`).
  useEffect(() => {
    /** Take up this field's typed text as it is now. */
    const take = () => leave.current();
    fields.add(take);
    return () => {
      fields.delete(take);
    };
  }, []);
  useEffect(() => {
    if (!onLeave) return undefined;
    /** Take up the typed text when the press is outside this field. */
    const pressed = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) leave.current();
    };
    document.addEventListener('pointerdown', pressed, true);
    return () => document.removeEventListener('pointerdown', pressed, true);
  }, [onLeave]);
  const hint = mode === 'metric'
    ? 'Millimetres. For inches add the mark: 3/4". Up/Down arrows nudge by 1 mm.'
    : 'Fractions work: 1 1/2, 3/4, 0.125. For millimetres add mm: 43mm. Up/Down arrows nudge by 1/16.';
  const field = (
    <span ref={box} className={`len${bad ? ' bad' : ''}`} title={title ?? hint}>
      <input
        value={text}
        aria-label={name}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          typing.current = true;
          setText(e.target.value);
          setBad(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            // An empty field that may be left unsaid stays empty: there is no size to nudge.
            if (onClear && value === null && !text.trim()) return;
            const base = typedLength(text, units) ?? value ?? 0;
            onChange(Math.min(max, Math.max(min, nudged(base, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey, units))));
          }
        }}
      />
      <i>{fieldMark(units)}</i>
    </span>
  );
  return label ? <label className="field"><span>{label}</span>{field}</label> : field;
}

interface IntProps {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label?: string;
  /** What the field is, said to a screen reader, where it has no label of its own: a cell of a table, under its column's heading. */
  name?: string;
  disabled?: boolean;
  /** A tooltip for the field and its label. */
  title?: string;
}

/** Whole-number field clamped to a range. */
export function Int({ value, onChange, min = 1, max = 999, label, name, disabled, title }: IntProps) {
  const field = (
    <input
      className="int"
      type="number"
      aria-label={name}
      disabled={disabled}
      min={min}
      max={max}
      value={value}
      onChange={(e) => {
        const v = Math.round(Number(e.target.value));
        if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
      }}
    />
  );
  return label ? <label className="field" title={title}><span>{label}</span>{field}</label> : field;
}

/**
 * The one control a wood is chosen with, wherever a wood is chosen. Shut, it is a button that shows the wood's colour and name, and
 * "NO" after the name of a wood that is not for boards. Open, it is a list with a box to search it at the top, which has the keyboard:
 * the woods boards are made from in the order of their names, then, under a heading, the woods they are not made from, each with its
 * reason (`woodsFound`). Typing narrows the list; Up and Down move along it, Enter picks the line they are on, Escape and a click
 * outside shut it. `none` adds a first line of that name that stands for no wood, and gives '' when picked; `several` says the things
 * the wood is for have more than one. A wood that no longer exists is shown as missing, not silently changed.
 */
export function WoodPicker({ value, species, onChange, name, none, several }: { value: string; species: Species[]; onChange: (id: string) => void; name?: string; none?: string; several?: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  // Where in the window the open list is, or null when it is shut.
  const [open, setOpen] = useState<{ left: number; top?: number; bottom?: number; width: number; height: number } | null>(null);
  const [query, setQuery] = useState('');
  // The id of the line Up and Down are on.
  const [mark, setMark] = useState(value);
  const current = species.find((s) => s.id === value);
  const found = woodsFound(species, query);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const noneShown = none !== undefined && words.every((w) => none.toLowerCase().includes(w));
  /** The ids of the lines that can be picked, from the top. */
  const ids = [...(noneShown ? [''] : []), ...found.boards.map((s) => s.id), ...found.not.map((s) => s.id)];
  const marked = ids.includes(mark) ? mark : ids[0];

  /** Shut the list, and with `refocus` give the keyboard back to the button. */
  const shut = (refocus: boolean) => {
    setOpen(null);
    if (refocus) button.current?.focus();
  };
  /**
   * Open the list under the button, or over it where there is more room there. All of it is inside the window: a button part out of
   * sight is brought into it first, and where neither side has room for a list worth reading the list lies over the button.
   */
  const show = () => {
    button.current!.scrollIntoView({ block: 'nearest' });
    const r = button.current!.getBoundingClientRect();
    const tall = window.innerHeight;
    const below = tall - r.bottom - 8;
    const above = r.top - 8;
    const up = below < 260 && above > below;
    const width = Math.min(Math.max(270, r.width), window.innerWidth - 8);
    const left = Math.max(4, Math.min(r.left, window.innerWidth - width - 4));
    const height = Math.min(400, tall - 8, Math.max(150, up ? above : below));
    setQuery('');
    setMark(several ? '' : value);
    setOpen(up ? { left, bottom: Math.min(tall - r.top + 2, tall - height - 4), width, height } : { left, top: Math.min(r.bottom + 2, tall - height - 4), width, height });
  };
  /** Choose a wood, by its id, and shut the list. Choosing the wood already chosen changes nothing. */
  const pick = (id: string) => {
    shut(true);
    if (several || id !== value) onChange(id);
  };

  // The search box has the keyboard while the list is open.
  useEffect(() => {
    if (open) search.current?.focus();
  }, [open !== null]); // eslint-disable-line react-hooks/exhaustive-deps
  // The line Up and Down are on is kept in sight.
  useEffect(() => {
    if (open) list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }, [open !== null, marked]); // eslint-disable-line react-hooks/exhaustive-deps
  // The keys of the open list are taken before anything else in the window hears them: Escape must shut the list and not the
  // dialog behind it, and an arrow must not step the board. The newest `keys` is the one called.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const at = ids.indexOf(marked);
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (e.key === 'Tab') return shut(false);
    if (!step && e.key !== 'Escape' && e.key !== 'Enter') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape') shut(true);
    else if (e.key === 'Enter') { if (marked !== undefined) pick(marked); }
    else if (ids.length) setMark(ids[(at + step + ids.length) % ids.length]);
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  /** One line of the list: a wood, or with no wood the line that stands for none. */
  const line = (id: string, s?: Species) => (
    <button
      key={id} type="button" role="option" tabIndex={-1} data-wood={id} aria-selected={!several && id === value}
      className={id === marked ? 'on' : ''} onMouseMove={() => setMark(id)} onClick={() => pick(id)}
    >
      {s ? <b style={{ background: s.color }} /> : <b className="no-wood" />}
      <span className="wood-name">{s ? s.name : none}</span>
      {s?.avoid && <small className="wood-no">NO: {s.avoid}</small>}
    </button>
  );
  /** Nothing done in the open list is heard by what the picker sits in: a card that is picked by a click, a dialog shut by one. */
  const kept = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <span className="species-select">
      <button
        ref={button} type="button" className="wood-button" aria-label={name} aria-haspopup="listbox" aria-expanded={open !== null} value={several ? '' : value}
        title={several ? undefined : current ? woodLabel(current) : undefined} onClick={() => (open ? shut(false) : show())}
      >
        <b className={several || (!current && value === '') ? 'no-wood' : ''} style={{ background: several ? undefined : current?.color ?? (value === '' ? undefined : '#999') }} />
        <span className="wood-name">{several ? 'Several woods' : current ? current.name : value === '' && none !== undefined ? none : `${value} (missing)`}</span>
        {!several && current?.avoid && <small className="wood-no">NO</small>}
        <span className="wood-caret" aria-hidden="true">▾</span>
      </button>
      {open && createPortal(
        <div className="wood-layer" onClick={kept} onPointerDown={kept} onMouseDown={kept} onContextMenu={(e) => { e.preventDefault(); kept(e); }} onKeyDown={kept}>
          <div className="wood-back" onPointerDown={() => shut(false)} onWheel={() => shut(false)} />
          <div className="wood-list" role="dialog" aria-label={name ? `${name}: the woods` : 'The woods'} style={{ left: open.left, top: open.top, bottom: open.bottom, width: open.width, maxHeight: open.height }}>
            <input ref={search} type="search" aria-label="Search the woods" placeholder="Search the woods" value={query} onChange={(e) => setQuery(e.target.value)} />
            <div ref={list} className="wood-lines" role="listbox" aria-label={name ?? 'Woods'}>
              {noneShown && line('')}
              {found.boards.map((s) => line(s.id, s))}
              {found.not.length > 0 && <div className="wood-rule" role="separator">Not for cutting boards</div>}
              {found.not.map((s) => line(s.id, s))}
              {ids.length === 0 && <p>No wood is called that. A wood of your own is added under Custom woods.</p>}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}

/** Editor for which slices a step applies to: all, every Nth, or hand-picked from numbered buttons. */
export function SelectorEditor({ sel, onChange, count }: { sel: Selector; onChange: (s: Selector) => void; count: number }) {
  return (
    <div className="selector">
      <label className="field">
        <span>Which slices</span>
        <select
          value={sel.mode}
          onChange={(e) => {
            const mode = e.target.value as Selector['mode'];
            if (mode === 'all') onChange({ mode });
            else if (mode === 'every') onChange({ mode, n: 2, offset: 1 });
            else onChange({ mode, indices: [] });
          }}
        >
          <option value="all">All</option>
          <option value="every">Every Nth</option>
          <option value="pick">Hand-picked</option>
        </select>
      </label>
      {sel.mode === 'every' && (
        <>
          <Int label="Every" value={sel.n} min={1} max={50} onChange={(n) => onChange({ ...sel, n })} />
          <Int label="Starting at slice" value={sel.offset + 1} min={1} max={Math.max(1, count)} onChange={(v) => onChange({ ...sel, offset: v - 1 })} />
        </>
      )}
      {sel.mode === 'pick' && (
        <div className="picks">
          {Array.from({ length: count }, (_, i) => (
            <button
              key={i}
              className={sel.indices.includes(i) ? 'on' : ''}
              onClick={() => onChange({ mode: 'pick', indices: toggle(sel.indices, i) })}
            >{i + 1}</button>
          ))}
          <small>Or click slices in the 3D view.</small>
        </div>
      )}
    </div>
  );
}

/** Add a number to a sorted list, or remove it if already there. */
export const toggle = (list: number[], i: number) =>
  (list.includes(i) ? list.filter((x) => x !== i) : [...list, i].sort((a, b) => a - b));
