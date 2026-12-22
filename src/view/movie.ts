// Draws and records the movie of a build from the shots `model/movie.ts` lays out: a 3D view of
// its own, at a fixed size and out of the page, is copied into each frame beside the step's
// words, and the browser's own recorder turns the frames into a file as they are drawn.
import { FRAME, LAYOUT, lengthOf, type LineKind, type Measure, type Shot } from '../model/movie';
import type { Species, Stage } from '../model/types';
import { BoardScene } from './scene';

/** The app's own colours (`:root` in styles.css), which a canvas cannot read from a stylesheet's variables without a lookup on every frame. */
const COLOR = { panel: '#fbf8f3', line: '#ddd3c4', ink: '#2b241d', dim: '#7a6d5f', accent: '#1f6fd0', warn: '#8a5a00' };

/** The colour each kind of line is written in: what a typed size means in the app's blue, a thing to check in its amber, as the instructions have them. */
const INK: Record<LineKind, string> = { summary: COLOR.ink, action: COLOR.ink, entered: COLOR.ink, means: COLOR.accent, check: COLOR.warn, intro: COLOR.dim };

/** The type the movie is set in, as a canvas wants it named: the app's own. */
const face = (px: number, bold: boolean) => `${bold ? '600 ' : ''}${px}px "Segoe UI", system-ui, sans-serif`;

/** How many bits a second the recorder is asked to keep within: enough for sharp type at 1080p, and a board that mostly holds still takes far less. */
const BITS = 2_500_000;

/** A measure of text made with a canvas, in the type `drawFrame` draws with, so the lines laid out fit when drawn. */
export function movieMeasure(): Measure {
  const g = document.createElement('canvas').getContext('2d')!;
  return (text, px, bold) => {
    g.font = face(px, bold);
    return g.measureText(text).width;
  };
}

/**
 * One frame: the board as the 3D view has just drawn it on the left, the shot's heading and
 * instructions in the panel on the right, and along the bottom the board's name and a bar that
 * has got `done` (0 to 1) of the way across.
 */
export function drawFrame(g: CanvasRenderingContext2D, board: CanvasImageSource, shot: Shot, name: string, done: number) {
  const { picture, panel, strip, pad, small, title, body, gap } = LAYOUT;
  // The board lies on the light the 3D view on screen has behind it (`.stage` in styles.css).
  const light = g.createRadialGradient(picture.x + picture.width / 2, picture.y + picture.height * 0.35, 0, picture.x + picture.width / 2, picture.y + picture.height * 0.35, picture.width * 0.75);
  light.addColorStop(0, '#fffdf9');
  light.addColorStop(1, '#e9e0d2');
  g.fillStyle = light;
  g.fillRect(0, 0, FRAME.width, FRAME.height);
  g.drawImage(board, picture.x, picture.y, picture.width, picture.height);
  g.fillStyle = COLOR.panel;
  g.fillRect(panel.x, panel.y, panel.width, panel.height);
  g.fillRect(strip.x, strip.y, strip.width, strip.height);
  g.fillStyle = COLOR.line;
  g.fillRect(panel.x, panel.y, 2, panel.height);
  g.fillRect(strip.x, strip.y, strip.width, 2);

  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const x = panel.x + pad;
  let y = panel.y + pad;
  /** Write one line of the heading or the instructions at the place reached, and move down by the room it takes. */
  const put = (text: string, at: number, px: number, line: number, bold: boolean, color: string) => {
    g.font = face(px, bold);
    g.fillStyle = color;
    g.fillText(text, at, y + line / 2);
    y += line;
  };
  put(shot.over, x, small.px, small.line, true, COLOR.accent);
  for (const t of shot.title) put(t, x, title.px, title.line, true, COLOR.ink);
  put(shot.under, x, small.px, small.line, false, COLOR.dim);
  y += gap;
  for (const l of shot.lines) {
    y += l.space * body.line;
    if (l.mark) {
      g.font = face(body.px, true);
      g.fillStyle = COLOR.dim;
      g.fillText(l.mark, x, y + body.line / 2);
    }
    put(l.text, x + (l.kind === 'action' ? body.indent : 0), body.px, body.line, false, INK[l.kind]);
  }

  // The strip: the board's name, the app's, and how far the movie has got.
  g.font = face(small.px, true);
  g.fillStyle = COLOR.ink;
  g.fillText(name, strip.x + pad, strip.y + strip.height / 2 + 2);
  g.font = face(small.px, false);
  g.fillStyle = COLOR.dim;
  g.textAlign = 'right';
  g.fillText('Made with Cutting Boards', strip.x + strip.width - pad, strip.y + strip.height / 2 + 2);
  g.fillStyle = COLOR.accent;
  g.fillRect(strip.x, strip.y, strip.width * Math.min(1, Math.max(0, done)), 4);
}

/** What a recording is made from: the shots and the stages they show, how the 3D view is to draw them, and where the frames go. */
export interface MovieJob {
  /** The canvas the frames are drawn on, which the page may show while they are recorded. It is made the size of a frame. */
  canvas: HTMLCanvasElement;
  shots: Shot[];
  stages: Stage[];
  species: Species[];
  /** The space drawn between loose slices, and whether glue lines are drawn: as the view on screen has them. */
  gap: number;
  lines: boolean;
  /** For a stage, the slices its step picks out, and whether its sides are named: what the view outlines and tags while that step is selected. */
  marks: (stage: number) => { highlights: number[]; edges: boolean };
  /** The board's name, written along the bottom of every frame. */
  name: string;
  /** The kind of file to record, as the browser's recorder names it. */
  mime: string;
  /** Told which shot is on screen and how many milliseconds of movie are recorded, a few times a second. */
  onProgress: (at: { shot: number; elapsed: number }) => void;
}

/**
 * Record the movie, as it plays: each shot's stage is shown in a 3D view of the movie's own,
 * animated from the stage before, every frame that view draws is copied beside the shot's words,
 * and the recorder keeps what is drawn. Resolves to the file once the last shot has had its
 * time. Time the page spends hidden is not recorded, because a hidden page draws nothing: the
 * recorder waits and goes on where it was. Aborting `signal` stops it and rejects with an AbortError.
 */
export function recordMovie(job: MovieJob, signal: AbortSignal): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    const { canvas, shots } = job;
    canvas.width = FRAME.width;
    canvas.height = FRAME.height;
    const g = canvas.getContext('2d');
    if (!g || !shots.length) {
      reject(new Error('There is nothing to record.'));
      return;
    }
    const board = document.createElement('canvas');
    let scene: BoardScene, recorder: MediaRecorder, stream: MediaStream;
    try {
      scene = new BoardScene(board, [LAYOUT.picture.width, LAYOUT.picture.height]);
      stream = canvas.captureStream(FRAME.fps);
      recorder = new MediaRecorder(stream, { mimeType: job.mime, videoBitsPerSecond: BITS });
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
      return;
    }
    scene.setSpecies(job.species);
    scene.setGap(job.gap);
    scene.setLines(job.lines);

    const total = lengthOf(shots), chunks: Blob[] = [];
    // `elapsed` is the movie's own clock: it runs only while the recorder does. `began` is when the shot on screen started, on that clock.
    let at = -1, elapsed = 0, began = 0, last = performance.now(), told = -Infinity, over = false;

    /** Put a shot on screen: its stage, animated from the one before when this is the first sight of it, outlined and tagged as its step asks. */
    const enter = (i: number) => {
      at = i;
      const shot = shots[i], marks = job.marks(shot.stage);
      scene.setEdgeLabels(marks.edges);
      if (shot.page === 0) scene.show(job.stages[shot.stage], shot.from === null ? null : job.stages[shot.from]);
      scene.setHighlights(marks.highlights);
    };
    /** Stop drawing and let go of the 3D view, the stream and the listeners, however the recording ended. */
    const release = () => {
      over = true;
      scene.dispose();
      for (const track of stream.getTracks()) track.stop();
      document.removeEventListener('visibilitychange', seen);
      signal.removeEventListener('abort', cancel);
    };
    /** A hidden page draws no frames: hold the recorder while it is hidden, and go on from the same moment of the movie when it is seen again. */
    const seen = () => {
      if (over) return;
      if (document.hidden && recorder.state === 'recording') recorder.pause();
      else if (!document.hidden && recorder.state === 'paused') {
        last = performance.now();
        recorder.resume();
      }
    };
    /** The owner stopped it: nothing is kept. */
    const cancel = () => {
      if (over) return;
      release();
      recorder.onstop = null;
      if (recorder.state !== 'inactive') recorder.stop();
      reject(new DOMException('The recording was stopped.', 'AbortError'));
    };

    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onerror = (e) => {
      if (over) return;
      release();
      reject((e as unknown as { error?: Error }).error ?? new Error('The recorder stopped with an error.'));
    };
    recorder.onstop = () => {
      release();
      resolve(new Blob(chunks, { type: job.mime.split(';')[0] }));
    };

    // Each frame the 3D view draws: move the movie's clock on, change shot when this one has had its time, and draw the frame the recorder takes.
    scene.onDraw = () => {
      if (over) return;
      const now = performance.now();
      if (recorder.state === 'recording') elapsed += now - last;
      last = now;
      const was = at;
      while (elapsed >= began + shots[at].move + shots[at].hold) {
        if (at + 1 >= shots.length) {
          // The last frame stays as it is while the recorder finishes the file.
          over = true;
          job.onProgress({ shot: at, elapsed: total });
          recorder.stop();
          return;
        }
        began += shots[at].move + shots[at].hold;
        enter(at + 1);
      }
      // The picture just drawn is still of the shot before: the frame is left as it was, and the new shot's words wait a frame for its board.
      if (at !== was) return;
      drawFrame(g, board, shots[at], job.name, elapsed / total);
      if (now - told > 250) {
        told = now;
        job.onProgress({ shot: at, elapsed });
      }
    };

    signal.addEventListener('abort', cancel);
    document.addEventListener('visibilitychange', seen);
    enter(0);
    // A second of movie at a time is handed over, so a long recording is not held in the recorder until the end.
    recorder.start(1000);
    seen();
    if (signal.aborted) cancel();
  });
}
