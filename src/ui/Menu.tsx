import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

/**
 * One line of a menu. An `item` does something when picked: `hint` is said small under its
 * label, `keys` is its shortcut, and `remove` puts a small ✕ at its end, which the Delete key
 * also works. A `sub` opens another menu beside it, and says `empty` in it when it has no lines.
 * A `rule` is a line drawn between groups.
 */
export type MenuEntry =
  | { kind: 'item'; label: string; hint?: string; keys?: string; disabled?: boolean; onPick: () => void; remove?: { title: string; onRemove: () => void } }
  | { kind: 'sub'; label: string; items: MenuEntry[]; empty: string }
  | { kind: 'rule' };

/**
 * A menu, as the system's own menus work. The first line has the keyboard when it opens. Up and
 * Down move along the lines and go round at the ends, Home and End go to the first and the last,
 * Enter or Space picks, Right opens a submenu and Left or Escape closes it, and Escape closes the
 * menu. A line under the mouse has the keyboard, and a submenu opens when the mouse is on it.
 * `onClose` is told whether the keyboard should go back to what opened the menu: it should after
 * Escape, and not after Tab, which moves on.
 */
export function Menu({ label, items, onClose, sub = false }: { label: string; items: MenuEntry[]; onClose: (refocus: boolean) => void; sub?: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  // Which line's submenu is open, by its place in the list.
  const [open, setOpen] = useState<number | null>(null);
  /** The lines of this menu that can be picked, in order: not a submenu's. */
  const lines = () => [...(list.current?.querySelectorAll<HTMLElement>(':scope > .menu-row > [role="menuitem"]:not(:disabled)') ?? [])];
  /** The line at this place in the list. */
  const lineAt = (i: number) => list.current?.querySelectorAll<HTMLElement>(':scope > .menu-row')[i]?.querySelector<HTMLElement>('[role="menuitem"]');
  // The first line has the keyboard when the menu opens.
  useEffect(() => {
    lines()[0]?.focus();
  }, []);
  // A line taken off the list while it had the keyboard takes the keyboard with it: it goes to the first line left, or, when a
  // submenu has emptied, to the line that opened it.
  useEffect(() => {
    if (!list.current || list.current.contains(document.activeElement)) return;
    if (sub) lines()[0]?.focus();
    else (open !== null ? lineAt(open) : lines()[0])?.focus();
  });

  /** The keys of a menu. Each one it takes goes no further: an arrow must not also step the 3D view, nor Escape close what is behind. */
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = lines();
    const at = all.indexOf(document.activeElement as HTMLElement);
    /** Take the key, and with a place put the keyboard on that line, going round at the ends. */
    const take = (to?: number) => {
      e.preventDefault();
      e.stopPropagation();
      if (to !== undefined && all.length) all[(to + all.length) % all.length].focus();
    };
    if (e.key === 'ArrowDown') take(at + 1);
    else if (e.key === 'ArrowUp') take(at < 0 ? all.length - 1 : at - 1);
    else if (e.key === 'Home') take(0);
    else if (e.key === 'End') take(all.length - 1);
    else if (e.key === 'ArrowRight') take();
    else if (e.key === 'ArrowLeft') {
      take();
      // A submenu with nothing to pick leaves the keyboard on the line that opened it: Left closes it from there.
      if (open !== null) setOpen(null);
      else if (sub) onClose(true);
    } else if (e.key === 'Escape') {
      take();
      onClose(true);
    } else if (e.key === 'Tab') onClose(false);
  };

  return (
    <div ref={list} className={sub ? 'menu-list menu-sub' : 'dropdown menu-list'} role="menu" aria-label={label} onKeyDown={onKey}>
      {items.length === 0 && <p className="menu-empty">Nothing here.</p>}
      {items.map((entry, i) => {
        if (entry.kind === 'rule') return <hr key={i} />;
        if (entry.kind === 'sub') {
          return (
            <div className="menu-row" key={i} onMouseEnter={() => setOpen(i)}>
              <button
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={open === i}
                className={open === i ? 'on' : ''}
                onClick={() => setOpen(i)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowRight' && e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(i);
                }}
              >
                <span className="menu-label"><strong>{entry.label}</strong></span>
                <span className="menu-keys" aria-hidden="true">▸</span>
              </button>
              {open === i && (entry.items.length
                ? (
                  <Menu
                    sub
                    label={entry.label}
                    items={entry.items}
                    onClose={(refocus) => {
                      setOpen(null);
                      if (refocus) lineAt(i)?.focus();
                    }}
                  />
                )
                : <div className="menu-list menu-sub" role="menu" aria-label={entry.label}><p className="menu-empty">{entry.empty}</p></div>)}
            </div>
          );
        }
        const { remove } = entry;
        return (
          <div className="menu-row" key={i} onMouseEnter={(e) => { setOpen(null); e.currentTarget.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus(); }}>
            <button
              role="menuitem"
              disabled={entry.disabled}
              onClick={entry.onPick}
              onKeyDown={(e) => {
                // Enter and Space pick the line here, and go no further: Space would otherwise reach the app, where it plays the build.
                // Delete takes the line off its list, once for each press: a key held down must not empty the list.
                const pick = e.key === 'Enter' || e.key === ' ';
                if (!pick && !(remove && e.key === 'Delete')) return;
                e.preventDefault();
                e.stopPropagation();
                if (e.repeat) return;
                if (pick) entry.onPick();
                else remove!.onRemove();
              }}
            >
              <span className="menu-label"><strong>{entry.label}</strong>{entry.hint && <small>{entry.hint}</small>}</span>
              {entry.keys && <span className="menu-keys">{entry.keys}</span>}
            </button>
            {remove && <button className="menu-remove" tabIndex={-1} title={remove.title} aria-label={`${remove.title}: ${entry.label}`} onClick={remove.onRemove}>✕</button>}
          </div>
        );
      })}
    </div>
  );
}
