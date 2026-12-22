import { useEffect, useRef, useState } from 'react';
import { SAFETY_ACCEPT, SAFETY_BY, SAFETY_FIRST, SAFETY_MORE, SAFETY_QUOTE, SAFETY_TERMS, SAFETY_TERMS_TITLE, SAFETY_TITLE } from '../model/safety';
import { APP_VERSION } from '../model/version';

interface Props {
  /** Put up unasked at a first launch, to be acknowledged: nothing closes it but OK, and OK waits for the tick. */
  first?: boolean;
  /** Called when the box is closed, or, at a first launch, when it has been acknowledged. */
  onClose: () => void;
}

/**
 * The About box: what the app is, its version, who designed it and how it was built, then shop
 * safety (Norm Abram's words, and what the app adds on hearing and dust) and the terms the app
 * is used on. It says plainly that the code was written by an AI model, which is what anyone
 * using or reading it is entitled to know.
 *
 * Opened from the toolbar it closes on Escape, on its ✕, on Close, or on a click outside it. With
 * `first` it is the same box put up over the app the first time the app is opened: it says why it
 * is there, has a tick for "Acknowledged" and an OK button in place of Close, and nothing closes
 * it but OK, which does nothing until the tick is made.
 */
export function About({ first = false, onClose }: Props) {
  const [acknowledged, setAcknowledged] = useState(false);
  const tick = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (first) return;
    /** Close on Escape. */
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [first, onClose]);

  // At a first launch the keyboard starts on the tick, without the box being scrolled down to it past what there is to read.
  useEffect(() => {
    if (first) tick.current?.focus({ preventScroll: true });
  }, [first]);

  return (
    <div className={first ? 'modal-back safety-back' : 'modal-back'} onClick={first ? undefined : onClose}>
      <div
        className={first ? 'modal about safety-notice' : 'modal about'}
        role="dialog"
        aria-modal={first || undefined}
        aria-label="About Cutting Boards"
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <h2>Cutting Boards</h2>
          {!first && <button onClick={onClose} title="Close (Esc)">✕</button>}
        </header>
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
