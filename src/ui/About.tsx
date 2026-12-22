import { useEffect, useRef, useState } from 'react';
import { SAFETY_ACCEPT, SAFETY_BY, SAFETY_FIRST, SAFETY_MORE, SAFETY_QUOTE, SAFETY_TERMS, SAFETY_TERMS_TITLE, SAFETY_TITLE } from '../model/safety';
import { SOURCES, SOURCES_INTRO, SOURCES_TITLE } from '../model/sources';
import { APP_VERSION } from '../model/version';

interface Props {
  /** Put up unasked at a first launch, to be acknowledged: nothing closes it but OK, and OK waits for the tick. */
  first?: boolean;
  /** Called when the box is closed, or, at a first launch, when it has been acknowledged. */
  onClose: () => void;
}

/**
 * The About box: what the app is, its version, who designed it and how it was built, then shop
 * safety (Norm Abram's words, and what the app adds on hearing and dust), the terms the app is
 * used on, and, when it is opened from the toolbar, the published pages its steps and that
 * quotation are drawn from, each a link that opens outside the app. It says plainly that the code was written by an AI model, which is what anyone
 * using or reading it is entitled to know.
 *
 * The title and the buttons stay in view: in a window too small for the whole box only the words
 * between them scroll, so Close, and at a first launch the tick and OK, are never out of sight.
 * Page Up, Page Down, the arrows, Home and End scroll the words from anywhere in the box.
 *
 * Opened from the toolbar it closes on Escape, on its ✕, on Close, or on a click outside it. With
 * `first` it is the same box put up over the app the first time the app is opened: it says why it
 * is there, has a tick for "Acknowledged" and an OK button in place of Close, and nothing closes
 * it but OK, which does nothing until the tick is made.
 */
export function About({ first = false, onClose }: Props) {
  const [acknowledged, setAcknowledged] = useState(false);
  const tick = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (first) return;
    /** Close on Escape. */
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [first, onClose]);

  // At a first launch the keyboard starts on the tick, without the box being scrolled down to it past what there is to read. Opened from
  // the toolbar it starts on the words, so that the keys that scroll them do so at once and Tab goes on to the links and to Close.
  useEffect(() => {
    (first ? tick.current : body.current)?.focus({ preventScroll: true });
  }, [first]);

  /**
   * Scroll the words from the keyboard wherever in the box the keyboard is: at a first launch it starts on the tick, which is
   * outside the part that scrolls. With the keyboard on the words themselves the browser scrolls them, and this leaves it to.
   */
  const scrollWords = (e: React.KeyboardEvent) => {
    const words = body.current;
    if (!words || e.target === words) return;
    const page = Math.max(40, words.clientHeight - 40);
    const by: Record<string, number> = { PageDown: page, PageUp: -page, ArrowDown: 40, ArrowUp: -40, End: words.scrollHeight, Home: -words.scrollHeight };
    if (!(e.key in by)) return;
    e.preventDefault();
    words.scrollTop += by[e.key];
  };

  return (
    <div className={first ? 'modal-back safety-back' : 'modal-back'} onClick={first ? undefined : onClose}>
      <div
        className={first ? 'modal about safety-notice' : 'modal about'}
        role="dialog"
        aria-modal={first || undefined}
        aria-label="About Cutting Boards"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={scrollWords}
      >
        <header>
          <h2>Cutting Boards</h2>
          {!first && <button onClick={onClose} title="Close (Esc)">✕</button>}
        </header>
        {/* The words scroll between the title and the buttons, which stay in view however small the window is. */}
        <div ref={body} className="about-body" tabIndex={0} role="group" aria-label="About Cutting Boards: the text">
          <p className="version">Version {APP_VERSION}</p>
          {first && <p className="safety-first">{SAFETY_FIRST}</p>}
          <p><strong>Designed by Joe Long.</strong></p>
          <p>
            Joe designed and architected the app, and set and enforced its standards. Claude, an AI model made by Anthropic,
            wrote the code, the tests and the documentation to them, using Claude Code.
          </p>
          <h3>{SAFETY_TITLE}</h3>
          <blockquote>
            <p>“{SAFETY_QUOTE}”</p>
            <footer>{SAFETY_BY.who}, <cite>{SAFETY_BY.where}</cite></footer>
          </blockquote>
          <p className="safety-more">{SAFETY_MORE}</p>
          <h3>{SAFETY_TERMS_TITLE}</h3>
          {SAFETY_TERMS.map((words, i) => <p key={i} className="safety-terms">{words}</p>)}
          {/* Read at leisure, not acknowledged: the box of a first launch is kept to what has to be read before starting. */}
          {!first && (
            <>
              <h3>{SOURCES_TITLE}</h3>
              <p className="sources-intro">{SOURCES_INTRO}</p>
              {SOURCES.map((group) => (
                <p key={group.from} className="sources">
                  <strong>{group.from}.</strong> {group.used}{' '}
                  {group.sources.map((s, i) => (
                    <span key={s.url}>
                      {i > 0 && ' · '}
                      <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a>
                    </span>
                  ))}
                </p>
              ))}
            </>
          )}
        </div>
        {first ? (
          <>
            <p className="safety-accept">{SAFETY_ACCEPT}</p>
            <footer className="safety-ok">
              <label className="check">
                <input ref={tick} type="checkbox" aria-label="Acknowledged" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
                <span>Acknowledged</span>
              </label>
              <button className="primary" disabled={!acknowledged} onClick={onClose}>OK</button>
            </footer>
          </>
        ) : (
          <footer><button className="primary" onClick={onClose}>Close</button></footer>
        )}
      </div>
    </div>
  );
}
