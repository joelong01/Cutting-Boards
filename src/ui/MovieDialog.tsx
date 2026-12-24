import { useEffect, useMemo, useRef, useState } from 'react';
import { CHECK_PACE, FRAME, PACES, clock, lengthOf, movieStop, movieType, shotsOf, type Pace } from '../model/movie';
import { fileSafe } from '../model/storage';
import type { Write } from '../model/tools';
import type { Species, Stage } from '../model/types';
import type { Units } from '../model/units';
import { movieMeasure, recordMovie, type MovieJob } from '../view/movie';

interface Props {
  /** The board's name: the movie's title and the name its file is offered under. */
  name: string;
  stages: Stage[];
  species: Species[];
  /** How the board's sizes are written, and how each tool's are: the movie's words are the instructions' own. */
  units: Units;
  write: Write;
  /** The space between loose slices and whether glue lines are drawn, as the view on screen has them. */
  gap: number;
  lines: boolean;
  /** For a stage, the slices its step picks out and whether its sides are named. */
  marks: MovieJob['marks'];
  /** Set by the automated checks, which cannot wait minutes: every shot is given a fraction of a second, and no pace is offered. */
  check?: boolean;
  onClose: () => void;
}

/** A recording that is finished: where the page holds it, what to call it, and how long and how big it is. */
interface Made { url: string; file: string; length: number; bytes: number }

/** A size of file for a person: "850 KB", "14.2 MB". */
const sizeOf = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

/**
 * Export → Movie of the build: asks how long each step should stay up, at Play's own speed unless another is chosen, records the movie while
 * showing it, and then offers the file to save. The movie is recorded as it plays, so the box
 * says how long that will take before it starts, and can be stopped while it runs. A movie that is
 * made and not yet saved is not lost to Escape or a click beside the box: only Close and the ✕ close it then.
 */
export function MovieDialog({ name, stages, species, units, write, gap, lines, marks, check, onClose }: Props) {
  const [phase, setPhase] = useState<'ask' | 'recording' | 'done' | 'failed'>('ask');
  const [pace, setPace] = useState<keyof typeof PACES>('play');
  const [at, setAt] = useState({ shot: 0, elapsed: 0 });
  const [made, setMade] = useState<Made | null>(null);
  const [failed, setFailed] = useState('');
  // Whether the finished movie has been handed over to be saved: until then a stray key or click must not throw away minutes of recording.
  const [saved, setSaved] = useState(false);
  /** True while closing the box by Escape or by a click beside it would lose something: a recording under way, or a movie not yet saved. */
  const held = phase === 'recording' || (phase === 'done' && !saved);
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);

  const type = useMemo(() => movieType((mime) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)), []);
  const stop = useMemo(() => movieStop(stages), [stages]);
  const measure = useMemo(movieMeasure, []);
  /** The shots at a pace: worked out for every pace offered, so each can say how long its movie is. */
  const shotsAt = useMemo(() => {
    /** The movie's shots at one pace. */
    const at = (p: Pace) => shotsOf(stages, name, units, write, p, measure);
    return { play: at(PACES.play), quick: at(PACES.quick), read: at(PACES.read), check: at(CHECK_PACE) };
  }, [stages, name, units, write, measure]);
  const shots = check ? shotsAt.check : shotsAt[pace];
  const total = lengthOf(shots);

  // While it records: the movie is drawn on the canvas in the box, and what comes of it, a file or a failure, is kept.
  useEffect(() => {
    if (phase !== 'recording' || !canvas.current || !type) return;
    const going = new AbortController();
    recordMovie({ canvas: canvas.current, shots, stages, species, gap, lines, marks, name, mime: type.mime, onProgress: setAt }, going.signal).then(
      (blob) => {
        setMade({ url: URL.createObjectURL(blob), file: `${fileSafe(name)} - build.${type.ext}`, length: total, bytes: blob.size });
        setPhase('done');
      },
      (e) => {
        // Stopped by hand, or by the box closing: there is nothing to say.
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setFailed(e instanceof Error ? e.message : String(e));
        setPhase('failed');
      },
    );
    return () => going.abort();
    // The recording is of the board as it was when Record was pressed: nothing else restarts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // The file is held by the page until the box closes.
  useEffect(() => () => {
    if (made) URL.revokeObjectURL(made.url);
  }, [made]);

  // The keyboard starts in the box, and stays the box's: Escape closes it unless that would lose a movie, and no key reaches the
  // board behind it, where Space would start Play and the arrows change the step.
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
  }, [phase]);
  useEffect(() => {
    /** Keep the key from the page behind, and close on Escape when nothing would be lost by it. */
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape' && !held) onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [held, onClose]);

  const shot = shots[Math.min(at.shot, shots.length - 1)];
  return (
    <div className="modal-back" onClick={held ? undefined : onClose}>
      <div ref={box} className={`modal movie ${phase}`} role="dialog" aria-modal="true" aria-label="Movie of the build" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Movie of the build</h2>
          {phase !== 'recording' && <button onClick={onClose} title="Close (Esc)">✕</button>}
        </header>

        {phase === 'ask' && (
          <>
            <p>
              Every step of <strong>{name}</strong> as the 3D view plays it, with the step's instructions beside it: {stages.length} steps
              in a {FRAME.width} × {FRAME.height} movie{type ? `, saved as an ${type.says} file` : ''}.
            </p>
            {stop && <p className="error movie-stop">{stop}</p>}
            {!type && <p className="error movie-stop">This browser cannot record a movie. The desktop app can, and so can a current Chrome, Edge, Firefox or Safari.</p>}
            {!check && (
              <div className="movie-paces" role="radiogroup" aria-label="How long each step stays up">
                {(Object.keys(PACES) as (keyof typeof PACES)[]).map((key) => (
                  <label key={key} className={pace === key ? 'on' : ''}>
                    <input type="radio" name="movie-pace" checked={pace === key} onChange={() => setPace(key)} />
                    <span><strong>{PACES[key].label}, about {clock(lengthOf(shotsAt[key]))}:</strong> {PACES[key].says}</span>
                  </label>
                ))}
              </div>
            )}
            <p className="note">
              The movie is recorded as it plays, so making it takes as long as watching it: about {clock(total)}. Keep this window in view
              until it is done. Recording waits while the window is hidden or minimised.
            </p>
            <footer>
              <button onClick={onClose}>Cancel</button>
              <button className="primary movie-record" disabled={!type || !!stop} onClick={() => setPhase('recording')}>Record</button>
            </footer>
          </>
        )}

        {phase === 'recording' && (
          <>
            <canvas ref={canvas} className="movie-frame" width={FRAME.width} height={FRAME.height} aria-label="The movie as it is recorded" />
            <p className="movie-progress" role="status">
              <strong>{shot?.over || 'Title'}</strong>
              <span>{clock(Math.min(at.elapsed, total))} of {clock(total)}</span>
            </p>
            <progress max={total} value={Math.min(at.elapsed, total)} />
            <footer>
              <button className="movie-stop-button" onClick={onClose}>Stop and discard</button>
            </footer>
          </>
        )}

        {phase === 'done' && made && (
          <>
            <video className="movie-frame" src={made.url} controls playsInline />
            <p className="movie-made">The movie is ready: {clock(made.length)}, {sizeOf(made.bytes)}. It is kept only until this box is closed, so save it first.</p>
            <footer>
              <button onClick={onClose}>Close</button>
              <a className="button primary movie-save" href={made.url} download={made.file} onClick={() => setSaved(true)}>Save the movie…</a>
            </footer>
          </>
        )}

        {phase === 'failed' && (
          <>
            <p className="error movie-stop">The movie could not be recorded: {failed}</p>
            <footer>
              <button onClick={onClose}>Close</button>
              <button className="primary" onClick={() => setPhase('ask')}>Try again</button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
